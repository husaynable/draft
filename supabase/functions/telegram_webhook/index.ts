import { createClient } from 'npm:@supabase/supabase-js@^2.45.4';
import type { Database } from '../_shared/database.types.ts';
import { fetchBootstrapTeamLookup, fetchEventFixtures } from '../_shared/fpl-client.ts';
import {
  formatGameweekStatusMessage,
  formatHelpMessage,
  formatLineupsMessage,
  formatScoreMessage,
  parseStoredStats,
  parseTelegramCommand,
  resolvePlayerMatchStatus,
  type TelegramScorePickRow,
} from '../_shared/live-points-core.ts';
import { CURRENT_SEASON, runLivePointsSync } from '../_shared/live-sync-runner.ts';
import { sendTelegramMessage } from '../_shared/telegram-client.ts';

interface TelegramUpdate {
  message?: {
    message_id: number;
    chat: {
      id: number;
      type: string;
    };
    text?: string;
  };
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') as string;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') as string;
const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') || '';
const TELEGRAM_CHAT_ID = Deno.env.get('TELEGRAM_CHAT_ID') || '';
const TELEGRAM_WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') || '';

const admin = createClient<Database>(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

function okJson(payload: Record<string, unknown> = { ok: true }) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function resolveTargetGameweek(arg?: string): Promise<number | null> {
  if (arg) {
    const parsed = Number.parseInt(arg, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 38) {
      return parsed;
    }
  }

  const { data, error } = await admin
    .from('gameweeks')
    .select('gameweek')
    .eq('season', CURRENT_SEASON)
    .order('gameweek', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data?.gameweek ?? null;
}

async function loadGameweekPicksWithPoints(
  gameweek: number,
  options: { includeMatchStatus?: boolean } = {},
): Promise<{
  picks: TelegramScorePickRow[];
  isLive: boolean;
  updatedAt: string | null;
}> {
  const { data: pickRows, error: picksError } = await admin
    .from('picks')
    .select('id, player, club, position, owner, is_captain')
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', gameweek);

  if (picksError) throw picksError;

  const pickIds = (pickRows ?? []).map((p) => p.id);
  if (pickIds.length === 0) {
    return { picks: [], isLive: false, updatedAt: null };
  }

  // Check finalized results first
  const { data: resultRows, error: resultsError } = await admin
    .from('results')
    .select('pick_id, points, minutes, stats_json')
    .in('pick_id', pickIds);

  if (resultsError) throw resultsError;

  const resultByPickId = new Map<
    number,
    { points: number; minutes: number | null; stats_json: unknown }
  >();
  for (const r of resultRows ?? []) {
    if (r.pick_id !== null) {
      resultByPickId.set(r.pick_id, {
        points: r.points,
        minutes: r.minutes,
        stats_json: r.stats_json,
      });
    }
  }

  const isFinalized = resultByPickId.size === pickIds.length;
  if (isFinalized) {
    return {
      isLive: false,
      updatedAt: null,
      picks: (pickRows ?? []).map((p) => {
        const res = resultByPickId.get(p.id);
        return {
          name: p.player,
          club: p.club,
          position: p.position,
          owner: p.owner,
          is_captain: p.is_captain,
          points: res?.points ?? 0,
          live_minutes: res?.minutes ?? undefined,
          live_stats: res?.stats_json ? parseStoredStats(res.stats_json) : undefined,
        };
      }),
    };
  }

  // Fall back to live_pick_points for unprocessed gameweeks
  const { data: liveRows, error: liveError } = await admin
    .from('live_pick_points')
    .select('pick_id, effective_points, minutes, stats_json, updated_at')
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', gameweek);

  if (liveError) throw liveError;

  const liveByPickId = new Map<
    number,
    { effective_points: number; minutes: number; stats_json: unknown; updated_at: string }
  >();
  let latestUpdatedAt: string | null = null;
  for (const l of liveRows ?? []) {
    liveByPickId.set(l.pick_id, l);
    if (!latestUpdatedAt || l.updated_at > latestUpdatedAt) {
      latestUpdatedAt = l.updated_at;
    }
  }

  // Optionally resolve each player's fixture status so /lineups distinguishes
  // players whose match hasn't kicked off yet (⏳) from players who scored 0 pts.
  let fixtures: Awaited<ReturnType<typeof fetchEventFixtures>> = [];
  let teamLookup: Awaited<ReturnType<typeof fetchBootstrapTeamLookup>> | null = null;
  const fantasyIdByName = new Map<string, number | null>();

  if (options.includeMatchStatus) {
    try {
      const playerNames = [...new Set((pickRows ?? []).map((p) => p.player))];
      const [fetchedFixtures, fetchedLookup, playersResult] = await Promise.all([
        fetchEventFixtures(gameweek),
        fetchBootstrapTeamLookup(),
        admin
          .from('players')
          .select('name, fantasy_id')
          .eq('season', CURRENT_SEASON)
          .in('name', playerNames),
      ]);
      fixtures = fetchedFixtures;
      teamLookup = fetchedLookup;
      for (const row of playersResult.data ?? []) {
        fantasyIdByName.set(row.name, row.fantasy_id);
      }
    } catch (err) {
      console.warn('Failed to resolve fixture statuses for /lineups:', err);
    }
  }

  return {
    isLive: true,
    updatedAt: latestUpdatedAt,
    picks: (pickRows ?? []).map((p) => {
      const finalRes = resultByPickId.get(p.id);
      const live = liveByPickId.get(p.id);
      let matchStatus: TelegramScorePickRow['match_status'];

      if (teamLookup && fixtures.length > 0) {
        const fantasyId = fantasyIdByName.get(p.player);
        const teamId =
          (fantasyId != null ? teamLookup.teamIdByFantasyId.get(fantasyId) : undefined) ??
          teamLookup.teamIdByShortName.get(p.club.toUpperCase());
        matchStatus = resolvePlayerMatchStatus(fixtures, teamId);
      }

      return {
        name: p.player,
        club: p.club,
        position: p.position,
        owner: p.owner,
        is_captain: p.is_captain,
        points: finalRes?.points ?? live?.effective_points ?? null,
        live_minutes: finalRes?.minutes ?? live?.minutes ?? 0,
        live_stats: finalRes?.stats_json
          ? parseStoredStats(finalRes.stats_json)
          : live
            ? parseStoredStats(live.stats_json)
            : undefined,
        match_status: matchStatus,
      };
    }),
  };
}

Deno.serve(async (req: Request) => {
  try {
    if (req.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    if (TELEGRAM_WEBHOOK_SECRET) {
      const secretHeader = req.headers.get('X-Telegram-Bot-Api-Secret-Token');
      if (secretHeader !== TELEGRAM_WEBHOOK_SECRET) {
        return new Response('Unauthorized', { status: 401 });
      }
    }

    if (!TELEGRAM_BOT_TOKEN) {
      console.error('Missing TELEGRAM_BOT_TOKEN');
      return okJson({ ok: false, error: 'missing_bot_token' });
    }

    const update = (await req.json()) as TelegramUpdate;
    const message = update.message;
    if (!message?.text || !message.chat) {
      return okJson({ ignored: 'non_text_update' });
    }

    // Strictly restrict bot responses to the configured group chat
    if (TELEGRAM_CHAT_ID && String(message.chat.id) !== String(TELEGRAM_CHAT_ID)) {
      return okJson({ ignored: 'unauthorized_chat' });
    }

    const parsed = parseTelegramCommand(message.text);
    if (!parsed) {
      return okJson({ ignored: 'not_a_command' });
    }

    const replyOptions = { replyToMessageId: message.message_id };

    switch (parsed.command) {
      case '/help':
      case '/start': {
        await sendTelegramMessage(
          TELEGRAM_BOT_TOKEN,
          message.chat.id,
          formatHelpMessage(),
          replyOptions,
        );
        return okJson({ handled: parsed.command });
      }

      case '/score': {
        const gw = await resolveTargetGameweek(parsed.args[0]);
        if (!gw) {
          await sendTelegramMessage(
            TELEGRAM_BOT_TOKEN,
            message.chat.id,
            'Пока нет активных игровых недель в текущем сезоне.',
            replyOptions,
          );
          return okJson({ handled: '/score', empty: true });
        }

        const { picks, isLive, updatedAt } = await loadGameweekPicksWithPoints(gw);
        if (picks.length === 0) {
          await sendTelegramMessage(
            TELEGRAM_BOT_TOKEN,
            message.chat.id,
            `Для игровой недели ${gw} ещё нет выбранных игроков.`,
            replyOptions,
          );
          return okJson({ handled: '/score', empty: true });
        }

        const text = formatScoreMessage({ gameweek: gw, isLive, picks, updatedAt });
        await sendTelegramMessage(TELEGRAM_BOT_TOKEN, message.chat.id, text, replyOptions);
        return okJson({ handled: '/score', gameweek: gw });
      }

      case '/lineups': {
        const gw = await resolveTargetGameweek(parsed.args[0]);
        if (!gw) {
          await sendTelegramMessage(
            TELEGRAM_BOT_TOKEN,
            message.chat.id,
            'Пока нет активных игровых недель в текущем сезоне.',
            replyOptions,
          );
          return okJson({ handled: '/lineups', empty: true });
        }

        const { picks, isLive, updatedAt } = await loadGameweekPicksWithPoints(gw, {
          includeMatchStatus: true,
        });
        if (picks.length === 0) {
          await sendTelegramMessage(
            TELEGRAM_BOT_TOKEN,
            message.chat.id,
            `Для игровой недели ${gw} ещё нет выбранных игроков.`,
            replyOptions,
          );
          return okJson({ handled: '/lineups', empty: true });
        }

        const text = formatLineupsMessage({ gameweek: gw, isLive, picks, updatedAt });
        await sendTelegramMessage(TELEGRAM_BOT_TOKEN, message.chat.id, text, replyOptions);
        return okJson({ handled: '/lineups', gameweek: gw });
      }

      case '/gw': {
        const gw = await resolveTargetGameweek(parsed.args[0]);
        if (!gw) {
          await sendTelegramMessage(
            TELEGRAM_BOT_TOKEN,
            message.chat.id,
            'Пока нет активных игровых недель в текущем сезоне.',
            replyOptions,
          );
          return okJson({ handled: '/gw', empty: true });
        }

        const [fixtures, syncStateResult] = await Promise.all([
          fetchEventFixtures(gw),
          admin
            .from('live_sync_state')
            .select('active_fixtures_count, last_live_poll_at, next_check_at, is_completed')
            .eq('season', CURRENT_SEASON)
            .eq('gameweek', gw)
            .maybeSingle(),
        ]);

        if (syncStateResult.error) throw syncStateResult.error;

        const text = formatGameweekStatusMessage({
          gameweek: gw,
          fixtures,
          syncState: syncStateResult.data,
          now: new Date(),
        });
        await sendTelegramMessage(TELEGRAM_BOT_TOKEN, message.chat.id, text, replyOptions);
        return okJson({ handled: '/gw', gameweek: gw });
      }

      case '/live': {
        const syncResult = await runLivePointsSync(admin, {
          force: true,
          sendTelegram: false,
        });

        if (!syncResult.gameweek || syncResult.skipped) {
          await sendTelegramMessage(
            TELEGRAM_BOT_TOKEN,
            message.chat.id,
            'Сейчас нет активной незавершённой игровой недели с пиками для live-обновления.',
            replyOptions,
          );
          return okJson({ handled: '/live', skipped: true });
        }

        const { picks, isLive, updatedAt } = await loadGameweekPicksWithPoints(syncResult.gameweek);
        const scoreText = formatScoreMessage({
          gameweek: syncResult.gameweek,
          isLive,
          picks,
          updatedAt,
        });
        const prefix =
          syncResult.changesCount > 0
            ? `✅ Обновлено (новых изменений: ${syncResult.changesCount})\n\n`
            : '✅ Данные актуальны (новых изменений нет)\n\n';

        await sendTelegramMessage(
          TELEGRAM_BOT_TOKEN,
          message.chat.id,
          `${prefix}${scoreText}`,
          replyOptions,
        );
        return okJson({ handled: '/live', gameweek: syncResult.gameweek });
      }

      default:
        return okJson({ ignored: 'unknown_command' });
    }
  } catch (err) {
    console.error('telegram_webhook error:', err);
    // Always return 200 to Telegram on internal command error to avoid infinite retry storms
    return okJson({ ok: false, error: String(err) });
  }
});
