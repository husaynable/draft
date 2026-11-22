import type { SupabaseClient } from 'npm:@supabase/supabase-js@^2.45.4';
import type { Database, Json } from './database.types.ts';
import { fetchEventFixtures, fetchEventLive } from './fpl-client.ts';
import {
  computeNextCheckSchedule,
  evaluatePickPointDiff,
  formatLiveUpdateMessage,
  formatTrackingStartedMessage,
  normalizeOwner,
  parseStoredStats,
  type FplLiveElement,
  type PickPointDiff,
  type PickWithFantasyId,
  type StoredLivePointSnapshot,
} from './live-points-core.ts';
import { sendTelegramMessage } from './telegram-client.ts';

export type AdminClient = SupabaseClient<Database>;

export const CURRENT_SEASON = Deno.env.get('CURRENT_SEASON') || '2026-2027';

const FIXTURES_REFRESH_INTERVAL_MS = 5 * 60_000;

export interface LiveSyncOptions {
  force?: boolean;
  dryRun?: boolean;
  gameweek?: number;
  sendTelegram?: boolean;
}

export interface LiveSyncResult {
  skipped: boolean;
  reason?: string;
  season: string;
  gameweek: number | null;
  changesCount: number;
  persistedCount: number;
  isInitialSeed?: boolean;
  sentTelegram: boolean;
  nextCheckAt: string | null;
  activeFixturesCount: number;
  isCompleted: boolean;
  totals?: {
    hus: number;
    saidhus: number;
  };
  diffs?: PickPointDiff[];
  previewMessage?: string | null;
}

export async function runLivePointsSync(
  admin: AdminClient,
  options: LiveSyncOptions = {},
): Promise<LiveSyncResult> {
  const now = new Date();
  const nowIso = now.toISOString();
  const force = Boolean(options.force);
  const dryRun = Boolean(options.dryRun);
  const shouldSendTelegram = options.sendTelegram !== false;

  // 1. Determine target active (unprocessed) gameweek
  let targetGameweek = options.gameweek ?? null;
  if (!targetGameweek) {
    const { data: gwRow, error: gwError } = await admin
      .from('gameweeks')
      .select('gameweek')
      .eq('season', CURRENT_SEASON)
      .eq('is_processed', false)
      .order('gameweek', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (gwError) throw gwError;
    if (!gwRow) {
      return {
        skipped: true,
        reason: 'no_unprocessed_gameweek',
        season: CURRENT_SEASON,
        gameweek: null,
        changesCount: 0,
        persistedCount: 0,
        sentTelegram: false,
        nextCheckAt: null,
        activeFixturesCount: 0,
        isCompleted: true,
      };
    }
    targetGameweek = gwRow.gameweek;
  }

  // 2. Load picks for the gameweek and resolve fantasy_id from players
  const { data: pickRows, error: picksError } = await admin
    .from('picks')
    .select('id, player, club, position, owner, is_captain')
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', targetGameweek);

  if (picksError) throw picksError;

  if (!pickRows || pickRows.length === 0) {
    return {
      skipped: true,
      reason: 'no_picks',
      season: CURRENT_SEASON,
      gameweek: targetGameweek,
      changesCount: 0,
      persistedCount: 0,
      sentTelegram: false,
      nextCheckAt: null,
      activeFixturesCount: 0,
      isCompleted: false,
    };
  }

  const playerNames = [...new Set(pickRows.map((p) => p.player))];
  const { data: playerRows, error: playersError } = await admin
    .from('players')
    .select('name, fantasy_id')
    .eq('season', CURRENT_SEASON)
    .in('name', playerNames);

  if (playersError) throw playersError;

  const fantasyIdByName = new Map<string, number | null>();
  for (const row of playerRows ?? []) {
    fantasyIdByName.set(row.name, row.fantasy_id);
  }

  const picks: PickWithFantasyId[] = pickRows.map((row) => ({
    pick_id: row.id,
    player: row.player,
    club: row.club,
    position: row.position,
    owner: normalizeOwner(row.owner),
    is_captain: row.is_captain,
    fantasy_id: fantasyIdByName.get(row.player) ?? null,
  }));

  // 3. Load current sync state
  const { data: syncState, error: syncError } = await admin
    .from('live_sync_state')
    .select('*')
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', targetGameweek)
    .maybeSingle();

  if (syncError) throw syncError;

  // 4. Refresh fixtures schedule when stale, forced, or returning from sleep
  const fixturesCheckedMs = syncState?.fixtures_checked_at
    ? Date.parse(syncState.fixtures_checked_at)
    : 0;
  const needFixtureRefresh =
    force ||
    !syncState?.fixtures_checked_at ||
    syncState.active_fixtures_count === 0 ||
    now.getTime() - fixturesCheckedMs >= FIXTURES_REFRESH_INTERVAL_MS;

  let shouldPollLive = true;
  let nextCheckAt: string | null = new Date(now.getTime() + 60_000).toISOString();
  let activeFixturesCount = syncState?.active_fixtures_count ?? 0;
  let isCompleted = syncState?.is_completed ?? false;
  let fixturesCheckedAt = syncState?.fixtures_checked_at ?? nowIso;
  let scheduleReason = 'live';

  if (needFixtureRefresh) {
    const fixtures = await fetchEventFixtures(targetGameweek);
    const schedule = computeNextCheckSchedule(fixtures, now);
    shouldPollLive = schedule.shouldPollLive;
    nextCheckAt = schedule.nextCheckAt;
    activeFixturesCount = schedule.activeFixturesCount;
    isCompleted = schedule.isCompleted;
    fixturesCheckedAt = nowIso;
    scheduleReason = schedule.reason;
  }

  if (!shouldPollLive && !force) {
    if (!dryRun) {
      const { error: upsertStateError } = await admin.from('live_sync_state').upsert(
        {
          season: CURRENT_SEASON,
          gameweek: targetGameweek,
          next_check_at: nextCheckAt,
          fixtures_checked_at: fixturesCheckedAt,
          active_fixtures_count: activeFixturesCount,
          last_live_poll_at: syncState?.last_live_poll_at ?? null,
          is_completed: isCompleted,
          updated_at: nowIso,
        },
        { onConflict: 'season,gameweek' },
      );
      if (upsertStateError) throw upsertStateError;
    }

    return {
      skipped: true,
      reason: scheduleReason,
      season: CURRENT_SEASON,
      gameweek: targetGameweek,
      changesCount: 0,
      persistedCount: 0,
      sentTelegram: false,
      nextCheckAt,
      activeFixturesCount,
      isCompleted,
    };
  }

  // 5. Fetch all players' live points in a single FPL request
  const liveResponse = await fetchEventLive(targetGameweek);
  const liveByFantasyId = new Map<number, FplLiveElement>();
  for (const el of liveResponse.elements ?? []) {
    liveByFantasyId.set(el.id, el);
  }

  // 6. Load previous snapshots
  const { data: existingRows, error: existingError } = await admin
    .from('live_pick_points')
    .select('pick_id, raw_points, effective_points, minutes, stats_json')
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', targetGameweek);

  if (existingError) throw existingError;

  const isInitialSeed = !existingRows || existingRows.length === 0;
  const prevByPickId = new Map<number, StoredLivePointSnapshot>();
  for (const row of existingRows ?? []) {
    prevByPickId.set(row.pick_id, {
      pick_id: row.pick_id,
      raw_points: row.raw_points,
      effective_points: row.effective_points,
      minutes: row.minutes,
      stats_json: parseStoredStats(row.stats_json),
    });
  }

  // 7. Compute diffs and live totals
  const diffs: PickPointDiff[] = [];
  const upsertRows: Database['public']['Tables']['live_pick_points']['Insert'][] = [];
  let husTotal = 0;
  let saidhusTotal = 0;

  for (const pick of picks) {
    const prev = prevByPickId.get(pick.pick_id);
    const liveEl = pick.fantasy_id !== null ? liveByFantasyId.get(pick.fantasy_id) : undefined;
    const evaluation = evaluatePickPointDiff(pick, prev, liveEl);

    if (pick.owner === 'hus') {
      husTotal += evaluation.snapshot.effective_points;
    } else {
      saidhusTotal += evaluation.snapshot.effective_points;
    }

    if (evaluation.shouldPersist) {
      upsertRows.push({
        pick_id: evaluation.snapshot.pick_id,
        season: CURRENT_SEASON,
        gameweek: targetGameweek,
        raw_points: evaluation.snapshot.raw_points,
        effective_points: evaluation.snapshot.effective_points,
        minutes: evaluation.snapshot.minutes,
        stats_json: evaluation.snapshot.stats_json as unknown as Json,
        updated_at: nowIso,
      });
    }

    if (evaluation.diff) {
      diffs.push(evaluation.diff);
    }
  }

  // 8. Persist updated live snapshots (triggers Supabase Realtime for the Angular UI)
  if (!dryRun && upsertRows.length > 0) {
    const { error: upsertLiveError } = await admin
      .from('live_pick_points')
      .upsert(upsertRows, { onConflict: 'pick_id' });
    if (upsertLiveError) throw upsertLiveError;
  }

  // 9. Build and optionally send Telegram message
  let message: string | null = null;
  if (isInitialSeed) {
    if (husTotal !== 0 || saidhusTotal !== 0) {
      message = formatTrackingStartedMessage({
        gameweek: targetGameweek,
        husTotal,
        saidhusTotal,
      });
    }
  } else if (diffs.length > 0) {
    message = formatLiveUpdateMessage({
      gameweek: targetGameweek,
      diffs,
      husTotal,
      saidhusTotal,
    });
  }

  let sentTelegram = false;
  if (message && shouldSendTelegram && !dryRun) {
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    const chatId = Deno.env.get('TELEGRAM_CHAT_ID');
    if (botToken && chatId) {
      await sendTelegramMessage(botToken, chatId, message);
      sentTelegram = true;
    } else {
      console.warn('Skipping Telegram alert: missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID');
    }
  }

  // 10. Persist sync state
  if (!dryRun) {
    const { error: stateUpsertError } = await admin.from('live_sync_state').upsert(
      {
        season: CURRENT_SEASON,
        gameweek: targetGameweek,
        next_check_at: nextCheckAt,
        fixtures_checked_at: fixturesCheckedAt,
        active_fixtures_count: activeFixturesCount,
        last_live_poll_at: nowIso,
        is_completed: isCompleted,
        updated_at: nowIso,
      },
      { onConflict: 'season,gameweek' },
    );
    if (stateUpsertError) throw stateUpsertError;
  }

  return {
    skipped: false,
    reason: scheduleReason,
    season: CURRENT_SEASON,
    gameweek: targetGameweek,
    changesCount: diffs.length,
    persistedCount: upsertRows.length,
    isInitialSeed,
    sentTelegram,
    nextCheckAt,
    activeFixturesCount,
    isCompleted,
    totals: { hus: husTotal, saidhus: saidhusTotal },
    diffs,
    ...(dryRun ? { previewMessage: message } : {}),
  };
}
