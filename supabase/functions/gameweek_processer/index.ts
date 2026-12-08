import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@^2.45.4';
import type { Database, Json as DbJson } from '../_shared/database.types.ts';
import { fetchEventLive } from '../_shared/fpl-client.ts';
import {
  buildFallbackPerformanceMap,
  computeGameweekResults,
  extractUnprocessedGameweeks,
  indexLivePerformanceByFantasyId,
  parsePerformanceByGameweekPayload,
  type PlayerGameweekPerformance,
  type UnprocessedPlayerRow,
} from '../_shared/live-points-core.ts';

type DB = Database;
type Json = Record<string, unknown> | unknown[] | string | number | boolean | null;

const CURRENT_SEASON = Deno.env.get('CURRENT_SEASON') || '2026-2027';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') as string;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') as string;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env var');
}

console.info('server started');

const admin: SupabaseClient<DB> = createClient<DB>(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

// Helper: basic auth via header X-Function-Secret (optional)
const FUNCTION_SECRET = Deno.env.get('FUNCTION_SECRET');
function isAuthorized(req: Request): boolean {
  if (!FUNCTION_SECRET) return true; // if not set, allow (dev). Set in prod.
  return req.headers.get('X-Function-Secret') === FUNCTION_SECRET;
}

interface BackfillTarget extends UnprocessedPlayerRow {
  result_id: number;
}

Deno.serve(async (req: Request) => {
  try {
    if (!isAuthorized(req)) {
      return new Response('Unauthorized', { status: 401 });
    }

    const method = req.method.toUpperCase();

    if (method !== 'GET' && method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    let listOnly = false;
    let listBackfill = false;
    let backfill = false;
    let providedPerfByGw = new Map<number, Map<number, PlayerGameweekPerformance>>();
    if (method === 'POST') {
      const bodyText = await req.text();
      if (bodyText.trim()) {
        const body = JSON.parse(bodyText) as Record<string, unknown>;
        listOnly = body['listOnly'] === true;
        listBackfill = body['listBackfill'] === true;
        backfill = body['backfill'] === true;
        providedPerfByGw = parsePerformanceByGameweekPayload(body['pointsByGameweek']);
      }
    }

    if (listBackfill || backfill) {
      return await handleBackfill(listBackfill, providedPerfByGw);
    }

    const { data: unprocessedPlayers, error } = await admin.from('unprocessed_players').select('*');
    if (error) throw error;

    if (!unprocessedPlayers || unprocessedPlayers.length === 0) {
      return json({ pending: [], gameweeks: [], count: 0 });
    }

    const gameweeks = extractUnprocessedGameweeks(unprocessedPlayers);

    if (listOnly) {
      return json({ pending: unprocessedPlayers, gameweeks, count: unprocessedPlayers.length });
    }

    const { performanceByGameweek, sources } = await resolvePerformanceByGameweek(
      gameweeks,
      unprocessedPlayers,
      providedPerfByGw,
    );

    const playersResults = computeGameweekResults(unprocessedPlayers, performanceByGameweek);

    const { error: insertError } = await admin.from('results').insert(
      playersResults.map((r) => ({
        pick_id: r.pick_id,
        points: r.points,
        minutes: r.minutes,
        stats_json: r.stats_json as unknown as DbJson,
      })),
    );
    if (insertError) throw insertError;

    return json({ pending: unprocessedPlayers, count: unprocessedPlayers.length, sources });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: formatError(e) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

function formatError(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object') {
    const obj = e as Record<string, unknown>;
    const parts = [obj['code'], obj['message'], obj['details'], obj['hint']].filter(Boolean);
    if (parts.length > 0) return parts.join(' | ');
    try {
      return JSON.stringify(e);
    } catch {
      return String(e);
    }
  }
  return String(e);
}

async function handleBackfill(
  listOnly: boolean,
  providedPerfByGw: Map<number, Map<number, PlayerGameweekPerformance>>,
) {
  const { data: pickRows, error: picksError } = await admin
    .from('picks')
    .select('id, gameweek, season, player, is_captain')
    .eq('season', CURRENT_SEASON);

  if (picksError) throw picksError;

  const allPicks = pickRows ?? [];
  if (allPicks.length === 0) {
    return json({ pending: [], gameweeks: [], count: 0 });
  }

  const pickIds = allPicks.map((p) => p.id);
  const resultIdByPickId = new Map<number, number>();
  for (let i = 0; i < pickIds.length; i += 100) {
    const chunk = pickIds.slice(i, i + 100);
    const { data: resultRows, error: resultsError } = await admin
      .from('results')
      .select('id, pick_id')
      .in('pick_id', chunk)
      .is('stats_json', null);

    if (resultsError) throw resultsError;

    for (const r of resultRows ?? []) {
      if (r.pick_id !== null) {
        resultIdByPickId.set(r.pick_id, r.id);
      }
    }
  }

  if (resultIdByPickId.size === 0) {
    return json({ pending: [], gameweeks: [], count: 0 });
  }

  const fantasyIdByName = new Map<string, number | null>();
  for (let from = 0; ; from += 1000) {
    const { data: playerRows, error: playersError } = await admin
      .from('players')
      .select('name, fantasy_id')
      .eq('season', CURRENT_SEASON)
      .range(from, from + 999);

    if (playersError) throw playersError;

    for (const pl of playerRows ?? []) {
      fantasyIdByName.set(pl.name, pl.fantasy_id);
    }
    if (!playerRows || playerRows.length < 1000) break;
  }

  const targets: BackfillTarget[] = [];
  for (const p of allPicks) {
    const resultId = resultIdByPickId.get(p.id);
    if (!resultId) continue;
    const fantasyId = fantasyIdByName.get(p.player) ?? null;
    if (!fantasyId) continue;
    targets.push({
      result_id: resultId,
      pick_id: p.id,
      gameweek: p.gameweek,
      season: p.season,
      player: p.player,
      is_captain: p.is_captain,
      fantasy_id: fantasyId,
    });
  }

  if (targets.length === 0) {
    return json({ pending: [], gameweeks: [], count: 0 });
  }

  const gameweeks = extractUnprocessedGameweeks(targets).sort((a, b) => a - b);

  if (listOnly) {
    return json({ pending: targets, gameweeks, count: targets.length });
  }

  const { performanceByGameweek, sources } = await resolvePerformanceByGameweek(
    gameweeks,
    targets,
    providedPerfByGw,
  );

  let updated = 0;
  for (const target of targets) {
    const perf = performanceByGameweek.get(target.gameweek!)?.get(target.fantasy_id!);
    if (!perf) continue;

    const { error: updateError } = await admin
      .from('results')
      .update({
        minutes: perf.minutes,
        stats_json: perf.stats_json as unknown as DbJson,
      })
      .eq('id', target.result_id);

    if (updateError) throw updateError;
    updated += 1;
  }

  return json({ pending: targets, count: updated, sources });
}

async function resolvePerformanceByGameweek(
  gameweeks: number[],
  players: UnprocessedPlayerRow[],
  providedPerfByGw: Map<number, Map<number, PlayerGameweekPerformance>>,
) {
  const performanceByGameweek = new Map<number, Map<number, PlayerGameweekPerformance>>();
  const sources: Record<string, 'payload' | 'fpl' | 'live_pick_points'> = {};

  for (const gw of gameweeks) {
    const gwPlayers = players.filter((p) => p.gameweek === gw);
    const provided = providedPerfByGw.get(gw);
    if (provided && gwPlayers.every((p) => p.fantasy_id !== null && provided.has(p.fantasy_id))) {
      performanceByGameweek.set(gw, provided);
      sources[String(gw)] = 'payload';
      continue;
    }

    try {
      const liveResponse = await fetchEventLive(gw);
      performanceByGameweek.set(gw, indexLivePerformanceByFantasyId(gw, liveResponse.elements));
      sources[String(gw)] = 'fpl';
    } catch (fplError) {
      const fallback = await loadCompletedLivePointsFallback(gw, gwPlayers);
      if (!fallback) {
        throw fplError;
      }
      console.warn(
        `FPL fetch failed for GW${gw} (${String(fplError)}); using completed live_pick_points snapshot.`,
      );
      performanceByGameweek.set(gw, fallback);
      sources[String(gw)] = 'live_pick_points';
    }
  }

  return { performanceByGameweek, sources };
}

async function loadCompletedLivePointsFallback(
  gameweek: number,
  gwPlayers: UnprocessedPlayerRow[],
): Promise<Map<number, PlayerGameweekPerformance> | null> {
  const season = gwPlayers[0]?.season;
  if (!season) return null;

  const { data: syncState, error: syncError } = await admin
    .from('live_sync_state')
    .select('is_completed')
    .eq('season', season)
    .eq('gameweek', gameweek)
    .maybeSingle();

  if (syncError || !syncState?.is_completed) {
    return null;
  }

  const { data: liveRows, error: liveError } = await admin
    .from('live_pick_points')
    .select('pick_id, raw_points, minutes, stats_json')
    .eq('season', season)
    .eq('gameweek', gameweek);

  if (liveError || !liveRows || liveRows.length === 0) {
    return null;
  }

  return buildFallbackPerformanceMap(gwPlayers, liveRows);
}

function json(body: Json, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json', Connection: 'keep-alive' },
    ...init,
  });
}
