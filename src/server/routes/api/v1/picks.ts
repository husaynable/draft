import {
  defineEventHandler,
  getQuery,
  createError,
  setResponseHeader,
  EventHandlerRequest,
} from 'h3';
import { CURRENT_SEASON, supabase } from '../../../supabase';
import {
  parseStoredStats,
  type LiveStatsMap,
} from '../../../../../supabase/functions/_shared/live-points-core';

export interface PicksModel {
  gameweek: number;
  owner: string;
  points: number | null;
  name: string;
  club: string;
  photo_url: string;
  position: string;
  price: number;
  pick_order: number;
  is_captain: boolean;
  is_live?: boolean;
  live_minutes?: number;
  live_stats?: LiveStatsMap;
  live_updated_at?: string | null;
}

export interface RawPickResultRow extends PicksModel {
  minutes?: number | null;
  stats_json?: unknown;
}

export interface LiveOverlayInput {
  player: string;
  owner: string;
  effective_points: number;
  minutes: number;
  stats_json: unknown;
  updated_at: string;
}

export function hydrateStoredPickStats(rows: RawPickResultRow[]): PicksModel[] {
  return rows.map((row) => {
    const { minutes, stats_json, ...rest } = row;
    const hasStoredMinutes = typeof minutes === 'number' && Number.isFinite(minutes);
    const parsedStats =
      stats_json !== null && stats_json !== undefined ? parseStoredStats(stats_json) : undefined;
    const hasStoredStats = parsedStats !== undefined && Object.keys(parsedStats).length > 0;

    return {
      ...rest,
      ...(hasStoredMinutes ? { live_minutes: minutes } : {}),
      ...(hasStoredStats ? { live_stats: parsedStats } : {}),
    };
  });
}

export function overlayLivePointsOnPicks(
  picks: PicksModel[],
  liveEntries: LiveOverlayInput[],
): PicksModel[] {
  if (liveEntries.length === 0) {
    return picks;
  }

  const liveByKey = new Map<string, LiveOverlayInput>();
  for (const entry of liveEntries) {
    liveByKey.set(`${entry.owner.toLowerCase()}::${entry.player}`, entry);
  }

  return picks.map((pick) => {
    // Official finalized results always take precedence over live snapshots
    if (pick.points !== null && pick.points !== undefined) {
      return { ...pick, is_live: false };
    }

    const live = liveByKey.get(`${(pick.owner || '').toLowerCase()}::${pick.name}`);
    if (!live) {
      return pick;
    }

    return {
      ...pick,
      points: live.effective_points,
      is_live: true,
      live_minutes: live.minutes,
      live_stats: parseStoredStats(live.stats_json),
      live_updated_at: live.updated_at,
    };
  });
}

export default defineEventHandler<EventHandlerRequest, Promise<PicksModel[]>>(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store');

  const query = getQuery(event);
  const gameweek = Number(query['gameweek']);

  if (!gameweek) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Gameweek parameter is required',
    });
  }

  const { data, error } = await supabase
    .from('all_results_v2')
    .select('*')
    .eq('gameweek', gameweek);

  if (error) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  const rows = hydrateStoredPickStats((data ?? []) as RawPickResultRow[]);
  const hasUnprocessedPicks = rows.some((row) => row.points === null || row.points === undefined);

  if (!hasUnprocessedPicks) {
    return rows;
  }

  const [{ data: gwPicks, error: gwPicksError }, { data: liveRows, error: liveError }] =
    await Promise.all([
      supabase
        .from('picks')
        .select('id, player, owner')
        .eq('season', CURRENT_SEASON)
        .eq('gameweek', gameweek),
      supabase
        .from('live_pick_points')
        .select('pick_id, effective_points, minutes, stats_json, updated_at')
        .eq('season', CURRENT_SEASON)
        .eq('gameweek', gameweek),
    ]);

  if (gwPicksError || liveError || !gwPicks || !liveRows || liveRows.length === 0) {
    return rows;
  }

  const pickMetaById = new Map<number, { player: string; owner: string }>();
  for (const p of gwPicks) {
    pickMetaById.set(p.id, { player: p.player, owner: p.owner });
  }

  const liveEntries: LiveOverlayInput[] = [];
  for (const live of liveRows) {
    const meta = pickMetaById.get(live.pick_id);
    if (!meta) continue;
    liveEntries.push({
      player: meta.player,
      owner: meta.owner,
      effective_points: live.effective_points,
      minutes: live.minutes,
      stats_json: live.stats_json,
      updated_at: live.updated_at,
    });
  }

  return overlayLivePointsOnPicks(rows, liveEntries);
});
