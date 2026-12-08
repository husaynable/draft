// Pure, zero-dependency core logic for FPL live points diffing, Russian Telegram formatting,
// and fixture-aware smart scheduling. Shared by Deno Edge Functions and Vitest tests.

export type Owner = 'hus' | 'saidhus';

export interface LiveStatEntry {
  value: number;
  points: number;
}

export type LiveStatsMap = Record<string, LiveStatEntry>;

export interface FplExplainStat {
  identifier: string;
  points: number;
  value: number;
}

export interface FplExplainEntry {
  fixture: number;
  stats: FplExplainStat[];
}

export interface FplLiveElement {
  id: number;
  stats: {
    minutes: number;
    total_points: number;
    [key: string]: unknown;
  };
  explain?: FplExplainEntry[];
}

export interface FplLiveResponse {
  elements: FplLiveElement[];
}

export interface FplFixture {
  id: number;
  event: number | null;
  kickoff_time: string | null;
  started: boolean | null;
  finished: boolean;
  finished_provisional?: boolean;
  minutes?: number;
  team_h?: number;
  team_a?: number;
  team_h_score?: number | null;
  team_a_score?: number | null;
}

export interface PickWithFantasyId {
  pick_id: number;
  player: string;
  club: string;
  position: string;
  owner: Owner;
  is_captain: boolean;
  fantasy_id: number | null;
}

export interface StoredLivePointSnapshot {
  pick_id: number;
  raw_points: number;
  effective_points: number;
  minutes: number;
  stats_json: LiveStatsMap;
}

export interface StatEventDiff {
  identifier: string;
  prevValue: number;
  currValue: number;
  valueDiff: number;
  prevPoints: number;
  currPoints: number;
  pointsDiff: number;
}

export interface PickPointDiff {
  pickId: number;
  player: string;
  club: string;
  position: string;
  owner: Owner;
  isCaptain: boolean;
  prevRawPoints: number;
  currRawPoints: number;
  deltaRaw: number;
  prevEffectivePoints: number;
  currEffectivePoints: number;
  deltaEffective: number;
  minutes: number;
  statDiffs: StatEventDiff[];
}

export interface PickDiffEvaluation {
  snapshot: StoredLivePointSnapshot;
  shouldPersist: boolean;
  diff: PickPointDiff | null;
}

export interface ScheduleDecision {
  shouldPollLive: boolean;
  nextCheckAt: string | null;
  activeFixturesCount: number;
  isCompleted: boolean;
  reason: 'no_fixtures' | 'live' | 'post_match_bonus' | 'waiting_kickoff' | 'late_correction' | 'completed';
}

export type PlayerMatchStatus = 'upcoming' | 'live' | 'finished' | 'partial_upcoming' | 'blank';

export interface TelegramScorePickRow {
  name: string;
  club: string;
  position: string;
  owner: string;
  is_captain: boolean;
  points: number | null;
  live_stats?: LiveStatsMap;
  live_minutes?: number;
  match_status?: PlayerMatchStatus;
}

export interface LiveSyncStateSummary {
  active_fixtures_count: number;
  last_live_poll_at: string | null;
  next_check_at: string | null;
  is_completed: boolean;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const ESTIMATED_MATCH_DURATION_MS = 115 * MINUTE_MS;
const PRE_KICKOFF_LEAD_MS = 2 * MINUTE_MS;
const BONUS_WINDOW_AFTER_FT_MS = 120 * MINUTE_MS;
const LATE_CORRECTION_WINDOW_MS = 6 * HOUR_MS;

const POSITION_ORDER: Record<string, number> = {
  GK: 1,
  LB: 2,
  CB: 3,
  RB: 4,
  LM: 5,
  CM: 6,
  RM: 7,
  LW: 8,
  AM: 9,
  RW: 10,
  CF: 11,
  ST: 12,
};

export function normalizeOwner(owner: string | null | undefined): Owner {
  return owner?.toLowerCase() === 'saidhus' ? 'saidhus' : 'hus';
}

export function getManagerLabel(owner: Owner): string {
  return owner === 'hus' ? '🔴 Хусайн' : '🔵 Сайд-Хусайн';
}

export function getManagerName(owner: Owner): string {
  return owner === 'hus' ? 'Хусайн' : 'Сайд-Хусайн';
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function normalizeExplainStats(explain?: FplExplainEntry[] | null): LiveStatsMap {
  const result: LiveStatsMap = {};
  if (!explain || !Array.isArray(explain)) {
    return result;
  }

  for (const fixtureEntry of explain) {
    if (!fixtureEntry?.stats || !Array.isArray(fixtureEntry.stats)) continue;
    for (const stat of fixtureEntry.stats) {
      if (!stat?.identifier || stat.identifier === 'bps') continue;
      if (stat.points === 0 && stat.identifier !== 'minutes') continue;

      const existing = result[stat.identifier];
      if (existing) {
        existing.value += stat.value;
        existing.points += stat.points;
      } else {
        result[stat.identifier] = {
          value: stat.value,
          points: stat.points,
        };
      }
    }
  }

  return result;
}

export function parseStoredStats(raw: unknown): LiveStatsMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const parsed: LiveStatsMap = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const entry = val as Record<string, unknown>;
      const value = typeof entry['value'] === 'number' ? entry['value'] : 0;
      const points = typeof entry['points'] === 'number' ? entry['points'] : 0;
      parsed[key] = { value, points };
    }
  }
  return parsed;
}

export function evaluatePickPointDiff(
  pick: PickWithFantasyId,
  prev: StoredLivePointSnapshot | undefined,
  liveElement: FplLiveElement | undefined,
): PickDiffEvaluation {
  const multiplier = pick.is_captain ? 2 : 1;
  const currRaw = liveElement?.stats?.total_points ?? 0;
  const currEffective = currRaw * multiplier;
  const currMinutes = liveElement?.stats?.minutes ?? 0;
  const currStats = normalizeExplainStats(liveElement?.explain);

  const snapshot: StoredLivePointSnapshot = {
    pick_id: pick.pick_id,
    raw_points: currRaw,
    effective_points: currEffective,
    minutes: currMinutes,
    stats_json: currStats,
  };

  const prevRaw = prev?.raw_points ?? 0;
  const prevEffective = prev?.effective_points ?? prevRaw * multiplier;
  const prevStats = prev?.stats_json ?? {};

  const identifiers = new Set([...Object.keys(prevStats), ...Object.keys(currStats)]);
  const statDiffs: StatEventDiff[] = [];
  let bonusPointsDiff = 0;
  let hasAnyStatDiff = false;

  for (const identifier of identifiers) {
    if (identifier === 'bps') continue;
    const prevEntry = prevStats[identifier] ?? { value: 0, points: 0 };
    const currEntry = currStats[identifier] ?? { value: 0, points: 0 };
    const pointsDiff = currEntry.points - prevEntry.points;
    const valueDiff = currEntry.value - prevEntry.value;

    if (pointsDiff !== 0) {
      hasAnyStatDiff = true;
      if (identifier === 'bonus') {
        // Persist bonus updates to the live snapshot, but suppress noisy bonus alerts
        bonusPointsDiff += pointsDiff;
        continue;
      }
      statDiffs.push({
        identifier,
        prevValue: prevEntry.value,
        currValue: currEntry.value,
        valueDiff,
        prevPoints: prevEntry.points,
        currPoints: currEntry.points,
        pointsDiff,
      });
    }
  }

  // Sort stat diffs so major scoring events appear before appearance minutes
  statDiffs.sort((a, b) => Math.abs(b.pointsDiff) - Math.abs(a.pointsDiff));

  const deltaRaw = currRaw - prevRaw - bonusPointsDiff;
  const deltaEffective = currEffective - prevEffective - bonusPointsDiff * multiplier;
  const hasNotifiableEvent = deltaEffective !== 0 || statDiffs.length > 0;
  const shouldPersist =
    !prev ||
    hasAnyStatDiff ||
    prevRaw !== currRaw ||
    prevEffective !== currEffective ||
    prev.minutes !== currMinutes;

  if (!hasNotifiableEvent) {
    return { snapshot, shouldPersist, diff: null };
  }

  return {
    snapshot,
    shouldPersist,
    diff: {
      pickId: pick.pick_id,
      player: pick.player,
      club: pick.club,
      position: pick.position,
      owner: pick.owner,
      isCaptain: pick.is_captain,
      prevRawPoints: prevRaw,
      currRawPoints: currRaw,
      deltaRaw,
      prevEffectivePoints: prevEffective,
      currEffectivePoints: currEffective,
      deltaEffective,
      minutes: currMinutes,
      statDiffs,
    },
  };
}

export function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

export function formatStatDiffRussian(diff: StatEventDiff, isCaptain: boolean): string {
  const { identifier, pointsDiff, valueDiff, currValue, prevValue } = diff;
  const absVal = Math.abs(valueDiff);
  const countSuffix = absVal > 1 ? ` ×${absVal}` : '';
  const pointsSuffix = isCaptain ? `(${formatSigned(pointsDiff)} ×2)` : `(${formatSigned(pointsDiff)})`;

  let label: string;
  switch (identifier) {
    case 'goals_scored':
      label = pointsDiff > 0 ? `⚽ Гол${countSuffix}` : `❌ Гол отменён${countSuffix}`;
      break;
    case 'assists':
      label = pointsDiff > 0 ? `🎯 Ассист${countSuffix}` : `❌ Ассист отменён${countSuffix}`;
      break;
    case 'clean_sheets':
      label = pointsDiff > 0 ? '🧤 Сухой матч' : '💔 Сухой матч потерян';
      break;
    case 'goals_conceded':
      label = pointsDiff < 0 ? '🥅 Пропущено голов' : '✅ Отменён пропущенный гол';
      break;
    case 'saves':
      label = pointsDiff > 0 ? '🧤 Сейвы' : '❌ Сейвы пересчитаны';
      break;
    case 'penalties_saved':
      label = pointsDiff > 0 ? `🦸 Сейв пенальти${countSuffix}` : '❌ Сейв пенальти отменён';
      break;
    case 'penalties_missed':
      label = pointsDiff < 0 ? `😬 Незабитый пенальти${countSuffix}` : '✅ Пенальти пересчитан';
      break;
    case 'yellow_cards':
      label = pointsDiff < 0 ? '🟨 Жёлтая' : '✅ Жёлтая отменена';
      break;
    case 'red_cards':
      label = pointsDiff < 0 ? '🟥 Красная' : '✅ Красная отменена';
      break;
    case 'own_goals':
      label = pointsDiff < 0 ? `🤦 Автогол${countSuffix}` : '✅ Автогол отменён';
      break;
    case 'bonus':
      label = pointsDiff > 0 ? '⭐ Бонус' : '⭐ Бонус пересчитан';
      break;
    case 'defensive_contribution':
      label = pointsDiff > 0 ? '🛡️ Оборонительный вклад' : '🛡️ Оборона пересчитана';
      break;
    case 'minutes':
      if (pointsDiff > 0 && currValue >= 60 && prevValue < 60) {
        label = '⏱️ 60+ мин';
      } else if (pointsDiff > 0) {
        label = '⏱️ Выход на поле';
      } else {
        label = '⏱️ Минуты пересчитаны';
      }
      break;
    default:
      label = `📌 ${escapeHtml(identifier)}`;
      break;
  }

  return `${label} ${pointsSuffix}`;
}

export function formatLiveUpdateMessage(params: {
  gameweek: number;
  diffs: PickPointDiff[];
  husTotal: number;
  saidhusTotal: number;
}): string {
  const { gameweek, diffs, husTotal, saidhusTotal } = params;
  const sorted = [...diffs].sort((a, b) => {
    const absDiff = Math.abs(b.deltaEffective) - Math.abs(a.deltaEffective);
    if (absDiff !== 0) return absDiff;
    return b.deltaEffective - a.deltaEffective;
  });

  const lines: string[] = [`<b>⚡ LIVE · Игровая неделя ${gameweek}</b>`, ''];

  for (const d of sorted) {
    const badge = d.deltaEffective > 0 ? '🟢' : d.deltaEffective < 0 ? '🔴' : '🟡';
    const deltaStr = formatSigned(d.deltaEffective);
    const captainBadge = d.isCaptain ? ' ©' : '';
    const manager = getManagerLabel(d.owner);

    lines.push(
      `${badge} <b>${deltaStr}</b> · <b>${escapeHtml(d.player)}${captainBadge}</b> (${escapeHtml(d.club)}) — ${manager}`,
    );

    const reasons =
      d.statDiffs.length > 0
        ? d.statDiffs.map((sd) => formatStatDiffRussian(sd, d.isCaptain)).join(', ')
        : `Пересчёт очков (${formatSigned(d.deltaEffective)})`;

    lines.push(`${reasons} · Всего: <b>${d.currEffectivePoints}</b> оч.`);
    lines.push('');
  }

  lines.push(`📊 <b>Текущий счёт GW ${gameweek}:</b>`);
  lines.push(`🔴 Хусайн: <b>${husTotal}</b> — <b>${saidhusTotal}</b> :Сайд-Хусайн 🔵`);

  return lines.join('\n').trim();
}

export function formatTrackingStartedMessage(params: {
  gameweek: number;
  husTotal: number;
  saidhusTotal: number;
}): string {
  const { gameweek, husTotal, saidhusTotal } = params;
  return [
    `<b>📡 Отслеживание GW ${gameweek} запущено</b>`,
    '',
    `📊 <b>Текущий счёт GW ${gameweek}:</b>`,
    `🔴 Хусайн: <b>${husTotal}</b> — <b>${saidhusTotal}</b> :Сайд-Хусайн 🔵`,
  ].join('\n');
}

export function formatCompactStatIcons(stats?: LiveStatsMap): string {
  if (!stats) return '';
  const parts: string[] = [];

  const goals = stats['goals_scored']?.value ?? 0;
  if (goals > 0) parts.push(goals > 1 ? `⚽${goals}` : '⚽');

  const assists = stats['assists']?.value ?? 0;
  if (assists > 0) parts.push(assists > 1 ? `🎯${assists}` : '🎯');

  const cs = stats['clean_sheets']?.points ?? 0;
  if (cs > 0) parts.push('🧤');

  const def = stats['defensive_contribution']?.points ?? 0;
  if (def > 0) parts.push('🛡️');

  const bonus = stats['bonus']?.points ?? 0;
  if (bonus > 0) parts.push(`⭐${bonus}`);

  const yellow = stats['yellow_cards']?.value ?? 0;
  if (yellow > 0) parts.push('🟨');

  const red = stats['red_cards']?.value ?? 0;
  if (red > 0) parts.push('🟥');

  const og = stats['own_goals']?.value ?? 0;
  if (og > 0) parts.push('🤦');

  return parts.join('');
}

export function formatScoreMessage(params: {
  gameweek: number;
  isLive: boolean;
  picks: TelegramScorePickRow[];
  updatedAt?: string | null;
}): string {
  const { gameweek, isLive, picks, updatedAt } = params;
  const husPicks = picks.filter((p) => normalizeOwner(p.owner) === 'hus');
  const saidhusPicks = picks.filter((p) => normalizeOwner(p.owner) === 'saidhus');

  const husTotal = husPicks.reduce((sum, p) => sum + (p.points ?? 0), 0);
  const saidhusTotal = saidhusPicks.reduce((sum, p) => sum + (p.points ?? 0), 0);

  const statusTag = isLive ? '⚡ LIVE' : '🏁 Итог';
  const lines: string[] = [
    `<b>${statusTag} · Счёт GW ${gameweek}</b>`,
    '',
    `🔴 Хусайн: <b>${husTotal}</b> — <b>${saidhusTotal}</b> :Сайд-Хусайн 🔵`,
  ];

  const diff = husTotal - saidhusTotal;
  if (diff > 0) {
    lines.push(`Лидирует Хусайн (+${diff})`);
  } else if (diff < 0) {
    lines.push(`Лидирует Сайд-Хусайн (+${Math.abs(diff)})`);
  } else {
    lines.push('Ничья 🤝');
  }

  const formatTop = (label: string, team: TelegramScorePickRow[]) => {
    const top = [...team]
      .filter((p) => (p.points ?? 0) !== 0)
      .sort((a, b) => (b.points ?? 0) - (a.points ?? 0))
      .slice(0, 3);
    if (top.length === 0) return;
    lines.push('');
    lines.push(`<b>${label}:</b>`);
    for (const p of top) {
      const cap = p.is_captain ? ' ©' : '';
      const icons = formatCompactStatIcons(p.live_stats);
      const iconsSuffix = icons ? ` ${icons}` : '';
      lines.push(`• ${escapeHtml(p.name)}${cap} (${escapeHtml(p.club)}) — <b>${p.points ?? 0}</b>${iconsSuffix}`);
    }
  };

  formatTop('🔴 Топ Хусайна', husPicks);
  formatTop('🔵 Топ Сайда-Хусайна', saidhusPicks);

  if (isLive && updatedAt) {
    lines.push('');
    lines.push(`<i>Обновлено: ${formatMoscowTime(updatedAt)} МСК</i>`);
  }

  return lines.join('\n');
}

export function resolvePlayerMatchStatus(
  fixtures: FplFixture[],
  teamId: number | null | undefined,
): PlayerMatchStatus | undefined {
  if (!teamId || fixtures.length === 0) {
    return undefined;
  }

  const teamFixtures = fixtures.filter((f) => f.team_h === teamId || f.team_a === teamId);
  if (teamFixtures.length === 0) {
    return 'blank';
  }

  const hasLive = teamFixtures.some((f) => f.started === true && !f.finished);
  if (hasLive) {
    return 'live';
  }

  const allUpcoming = teamFixtures.every((f) => !f.started && !f.finished);
  if (allUpcoming) {
    return 'upcoming';
  }

  const allFinished = teamFixtures.every((f) => f.finished);
  if (allFinished) {
    return 'finished';
  }

  // Double Gameweek: one fixture finished, another fixture still upcoming
  return 'partial_upcoming';
}

export function formatLineupsMessage(params: {
  gameweek: number;
  isLive: boolean;
  picks: TelegramScorePickRow[];
  updatedAt?: string | null;
}): string {
  const { gameweek, isLive, picks, updatedAt } = params;
  const sortTeam = (team: TelegramScorePickRow[]) =>
    [...team].sort((a, b) => {
      const posDiff = (POSITION_ORDER[a.position] ?? 99) - (POSITION_ORDER[b.position] ?? 99);
      if (posDiff !== 0) return posDiff;
      return (b.points ?? 0) - (a.points ?? 0);
    });

  const husTeam = sortTeam(picks.filter((p) => normalizeOwner(p.owner) === 'hus'));
  const saidhusTeam = sortTeam(picks.filter((p) => normalizeOwner(p.owner) === 'saidhus'));
  const husTotal = husTeam.reduce((sum, p) => sum + (p.points ?? 0), 0);
  const saidhusTotal = saidhusTeam.reduce((sum, p) => sum + (p.points ?? 0), 0);

  const statusTag = isLive ? '⚡ LIVE' : '🏁 Итог';
  const lines: string[] = [`<b>${statusTag} · Составы GW ${gameweek}</b>`, ''];

  const renderTeam = (header: string, total: number, team: TelegramScorePickRow[]) => {
    lines.push(`<b>${header} (${total} оч.)</b>`);
    for (const p of team) {
      const cap = p.is_captain ? ' ©' : '';
      const prefix = `<code>${escapeHtml(p.position.padEnd(2, ' '))}</code> ${escapeHtml(p.name)}${cap} · ${escapeHtml(p.club)}`;
      const minutes = p.live_minutes ?? 0;
      const icons = formatCompactStatIcons(p.live_stats);

      if (isLive && p.match_status === 'upcoming' && minutes === 0 && (p.points ?? 0) === 0) {
        lines.push(`${prefix} — ⏳`);
        continue;
      }

      if (isLive && p.match_status === 'blank' && minutes === 0 && (p.points ?? 0) === 0) {
        lines.push(`${prefix} — ⛔ (нет матча)`);
        continue;
      }

      const pts = p.points === null ? '—' : `${p.points}`;
      const extraParts: string[] = [];
      if (icons) extraParts.push(icons);

      if (isLive) {
        if (minutes > 0) {
          extraParts.push(`${minutes}'`);
        } else if (p.match_status === 'live') {
          extraParts.push(`🪑 0'`);
        } else if (p.match_status === 'finished') {
          extraParts.push('не играл');
        }
        if (p.match_status === 'partial_upcoming') {
          extraParts.push('⏳');
        }
      }

      const extraSuffix = extraParts.length > 0 ? ` (${extraParts.join(' ')})` : '';
      lines.push(`${prefix} — <b>${pts}</b>${extraSuffix}`);
    }
  };

  renderTeam('🔴 Хусайн', husTotal, husTeam);
  lines.push('');
  renderTeam('🔵 Сайд-Хусайн', saidhusTotal, saidhusTeam);

  if (isLive) {
    const hasUpcoming = picks.some(
      (p) => p.match_status === 'upcoming' || p.match_status === 'partial_upcoming',
    );
    if (hasUpcoming) {
      lines.push('');
      lines.push('<i>⏳ — матч ещё не начался</i>');
    }
    if (updatedAt) {
      if (!hasUpcoming) lines.push('');
      lines.push(`<i>Обновлено: ${formatMoscowTime(updatedAt)} МСК</i>`);
    }
  }

  return lines.join('\n');
}

export function formatGameweekStatusMessage(params: {
  gameweek: number;
  fixtures: FplFixture[];
  syncState: LiveSyncStateSummary | null;
  now: Date;
}): string {
  const { gameweek, fixtures, syncState, now } = params;
  const nowMs = now.getTime();

  const liveFixtures = fixtures.filter((f) => f.started && !f.finished);
  const finishedFixtures = fixtures.filter((f) => f.finished);
  const upcomingFixtures = fixtures
    .filter((f) => !f.started && !f.finished && f.kickoff_time)
    .sort((a, b) => Date.parse(a.kickoff_time!) - Date.parse(b.kickoff_time!));

  const lines: string[] = [
    `<b>📅 Статус игровой недели ${gameweek}</b>`,
    '',
    `• Всего матчей: <b>${fixtures.length}</b>`,
    `• Идут сейчас: <b>${liveFixtures.length}</b>`,
    `• Завершены: <b>${finishedFixtures.length}</b>`,
    `• Ожидаются: <b>${upcomingFixtures.length}</b>`,
  ];

  const nextFixture = upcomingFixtures.find((f) => Date.parse(f.kickoff_time!) > nowMs);
  if (nextFixture?.kickoff_time) {
    lines.push(`• Ближайший матч: <b>${formatMoscowDateTime(nextFixture.kickoff_time)} МСК</b>`);
  }

  if (syncState) {
    lines.push('');
    if (syncState.is_completed) {
      lines.push('• Мониторинг: ✅ Завершён');
    } else if (syncState.next_check_at) {
      lines.push(`• Следующая проверка: <b>${formatMoscowDateTime(syncState.next_check_at)} МСК</b>`);
    }
    if (syncState.last_live_poll_at) {
      lines.push(`• Последнее обновление: ${formatMoscowDateTime(syncState.last_live_poll_at)} МСК`);
    }
  }

  return lines.join('\n');
}

export function formatHelpMessage(): string {
  return [
    '<b>🤖 EPL Fantasy Draft Bot</b>',
    '',
    'Бот в реальном времени присылает обновления по очкам выбранных игроков (голы, ассисты, карточки, сухие матчи, оборонительный вклад и пересчёты).',
    '',
    '<b>Команды:</b>',
    '/score [тур] — текущий счёт и лидеры тура',
    '/lineups [тур] — полные составы обеих команд с очками',
    '/gw — статус матчей и расписание проверок тура',
    '/live — принудительно обновить live-очки прямо сейчас',
    '/help — список команд',
  ].join('\n');
}

export function parseTelegramCommand(text: string | undefined): { command: string; args: string[] } | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return null;

  const parts = trimmed.split(/\s+/);
  const rawCommand = parts[0] ?? '';
  const command = rawCommand.split('@')[0]?.toLowerCase() ?? '';
  if (!command) return null;

  return {
    command,
    args: parts.slice(1),
  };
}

export function computeNextCheckSchedule(fixtures: FplFixture[], now: Date): ScheduleDecision {
  const nowMs = now.getTime();

  if (!fixtures || fixtures.length === 0) {
    return {
      shouldPollLive: false,
      nextCheckAt: new Date(nowMs + 6 * HOUR_MS).toISOString(),
      activeFixturesCount: 0,
      isCompleted: false,
      reason: 'no_fixtures',
    };
  }

  let liveCount = 0;
  let postMatchBonusCount = 0;
  let earliestUpcomingKickoffMs: number | null = null;
  let latestEstimatedEndMs: number | null = null;

  for (const fixture of fixtures) {
    const kickoffMs = fixture.kickoff_time ? Date.parse(fixture.kickoff_time) : Number.NaN;
    const hasValidKickoff = !Number.isNaN(kickoffMs);
    const estimatedEndMs = hasValidKickoff ? kickoffMs + ESTIMATED_MATCH_DURATION_MS : Number.NaN;

    if (hasValidKickoff) {
      if (latestEstimatedEndMs === null || estimatedEndMs > latestEstimatedEndMs) {
        latestEstimatedEndMs = estimatedEndMs;
      }
    }

    const isActivelyLive =
      (fixture.started === true && !fixture.finished && !fixture.finished_provisional) ||
      (hasValidKickoff &&
        kickoffMs <= nowMs + PRE_KICKOFF_LEAD_MS &&
        !fixture.finished &&
        !fixture.finished_provisional);

    if (isActivelyLive) {
      liveCount += 1;
      continue;
    }

    const isInBonusWindow =
      (fixture.finished_provisional === true && !fixture.finished) ||
      (fixture.finished &&
        hasValidKickoff &&
        nowMs >= kickoffMs &&
        nowMs <= estimatedEndMs + BONUS_WINDOW_AFTER_FT_MS);

    if (isInBonusWindow) {
      postMatchBonusCount += 1;
      continue;
    }

    if (!fixture.finished && !fixture.started && hasValidKickoff && kickoffMs > nowMs + PRE_KICKOFF_LEAD_MS) {
      if (earliestUpcomingKickoffMs === null || kickoffMs < earliestUpcomingKickoffMs) {
        earliestUpcomingKickoffMs = kickoffMs;
      }
    }
  }

  if (liveCount > 0) {
    return {
      shouldPollLive: true,
      nextCheckAt: new Date(nowMs + MINUTE_MS).toISOString(),
      activeFixturesCount: liveCount,
      isCompleted: false,
      reason: 'live',
    };
  }

  if (postMatchBonusCount > 0) {
    return {
      shouldPollLive: true,
      nextCheckAt: new Date(nowMs + 2 * MINUTE_MS).toISOString(),
      activeFixturesCount: 0,
      isCompleted: false,
      reason: 'post_match_bonus',
    };
  }

  if (earliestUpcomingKickoffMs !== null) {
    const wakeAt = Math.max(nowMs + MINUTE_MS, earliestUpcomingKickoffMs - PRE_KICKOFF_LEAD_MS);
    return {
      shouldPollLive: false,
      nextCheckAt: new Date(wakeAt).toISOString(),
      activeFixturesCount: 0,
      isCompleted: false,
      reason: 'waiting_kickoff',
    };
  }

  // All fixtures are finished (or have no future kickoffs)
  if (latestEstimatedEndMs !== null && nowMs <= latestEstimatedEndMs + LATE_CORRECTION_WINDOW_MS) {
    return {
      shouldPollLive: true,
      nextCheckAt: new Date(nowMs + HOUR_MS).toISOString(),
      activeFixturesCount: 0,
      isCompleted: false,
      reason: 'late_correction',
    };
  }

  return {
    shouldPollLive: false,
    nextCheckAt: null,
    activeFixturesCount: 0,
    isCompleted: true,
    reason: 'completed',
  };
}

function formatMoscowTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Europe/Moscow',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatMoscowDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export interface UnprocessedPlayerRow {
  pick_id: number | null;
  player: string | null;
  gameweek: number | null;
  fantasy_id: number | null;
  is_captain: boolean | null;
  season?: string | null;
}

export interface LivePickPointsFallbackRow {
  pick_id: number;
  raw_points: number;
  minutes?: number | null;
  stats_json?: unknown;
}

export interface PlayerGameweekPerformance {
  total_points: number;
  minutes: number;
  stats_json: LiveStatsMap;
}

export interface ComputedPickResult {
  pick_id: number;
  points: number;
  minutes: number;
  stats_json: LiveStatsMap;
}

export function extractUnprocessedGameweeks(players: UnprocessedPlayerRow[]): number[] {
  const gameweeks = new Set<number>();
  for (const player of players) {
    if (!player?.pick_id || !player?.fantasy_id || !player?.gameweek) {
      throw new Error(`Pick ${player?.pick_id ?? '?'} has no pick_id, fantasy_id, or gameweek`);
    }
    gameweeks.add(player.gameweek);
  }
  return [...gameweeks];
}

export function indexLivePerformanceByFantasyId(
  gameweek: number,
  elements: FplLiveElement[] | undefined,
): Map<number, PlayerGameweekPerformance> {
  if (!elements || elements.length === 0) {
    throw new Error(`FPL API returned no live elements for gameweek ${gameweek}`);
  }
  const map = new Map<number, PlayerGameweekPerformance>();
  for (const el of elements) {
    if (typeof el.stats?.total_points === 'number' && Number.isFinite(el.stats.total_points)) {
      const minutes =
        typeof el.stats.minutes === 'number' && Number.isFinite(el.stats.minutes)
          ? el.stats.minutes
          : 0;
      map.set(el.id, {
        total_points: el.stats.total_points,
        minutes,
        stats_json: normalizeExplainStats(el.explain),
      });
    }
  }
  return map;
}

export function parsePerformanceByGameweekPayload(
  raw: unknown,
): Map<number, Map<number, PlayerGameweekPerformance>> {
  const result = new Map<number, Map<number, PlayerGameweekPerformance>>();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return result;
  }

  for (const [gwKey, playersRaw] of Object.entries(raw as Record<string, unknown>)) {
    const gw = Number(gwKey);
    if (!Number.isInteger(gw) || gw <= 0) continue;
    if (!playersRaw || typeof playersRaw !== 'object' || Array.isArray(playersRaw)) continue;

    const gwMap = new Map<number, PlayerGameweekPerformance>();
    for (const [fantasyIdKey, entryVal] of Object.entries(playersRaw as Record<string, unknown>)) {
      const fantasyId = Number(fantasyIdKey);
      if (!Number.isInteger(fantasyId) || fantasyId <= 0) continue;

      if (typeof entryVal === 'number' && Number.isFinite(entryVal)) {
        gwMap.set(fantasyId, { total_points: entryVal, minutes: 0, stats_json: {} });
        continue;
      }

      if (entryVal && typeof entryVal === 'object' && !Array.isArray(entryVal)) {
        const obj = entryVal as Record<string, unknown>;
        const totalPoints = obj['total_points'];
        if (typeof totalPoints !== 'number' || !Number.isFinite(totalPoints)) continue;

        const minutes =
          typeof obj['minutes'] === 'number' && Number.isFinite(obj['minutes'])
            ? obj['minutes']
            : 0;
        const statsJson = Array.isArray(obj['explain'])
          ? normalizeExplainStats(obj['explain'] as FplExplainEntry[])
          : parseStoredStats(obj['stats_json']);

        gwMap.set(fantasyId, {
          total_points: totalPoints,
          minutes,
          stats_json: statsJson,
        });
      }
    }

    if (gwMap.size > 0) {
      result.set(gw, gwMap);
    }
  }

  return result;
}

export function buildFallbackPerformanceMap(
  players: UnprocessedPlayerRow[],
  livePickRows: LivePickPointsFallbackRow[],
): Map<number, PlayerGameweekPerformance> | null {
  if (players.length === 0 || livePickRows.length === 0) {
    return null;
  }

  const byPickId = new Map<number, LivePickPointsFallbackRow>();
  for (const row of livePickRows) {
    if (typeof row.raw_points === 'number' && Number.isFinite(row.raw_points)) {
      byPickId.set(row.pick_id, row);
    }
  }

  const map = new Map<number, PlayerGameweekPerformance>();
  for (const player of players) {
    if (!player.pick_id || !player.fantasy_id) return null;
    const row = byPickId.get(player.pick_id);
    if (!row) {
      return null;
    }
    map.set(player.fantasy_id, {
      total_points: row.raw_points,
      minutes: typeof row.minutes === 'number' && Number.isFinite(row.minutes) ? row.minutes : 0,
      stats_json: parseStoredStats(row.stats_json),
    });
  }

  return map;
}

export function computeGameweekResults(
  players: UnprocessedPlayerRow[],
  performanceByGameweek: Map<number, Map<number, PlayerGameweekPerformance>>,
): ComputedPickResult[] {
  const results: ComputedPickResult[] = [];

  for (const player of players) {
    if (!player?.pick_id || !player?.fantasy_id || !player?.gameweek) {
      throw new Error(`Pick ${player?.pick_id ?? '?'} has no pick_id, fantasy_id, or gameweek`);
    }

    const perf = performanceByGameweek.get(player.gameweek)?.get(player.fantasy_id);
    if (!perf || typeof perf.total_points !== 'number' || !Number.isFinite(perf.total_points)) {
      throw new Error(
        `Player ${player.player} (fantasy_id=${player.fantasy_id}) not found in FPL live data for gameweek ${player.gameweek}`,
      );
    }

    results.push({
      pick_id: player.pick_id,
      points: perf.total_points * (player.is_captain ? 2 : 1),
      minutes: perf.minutes,
      stats_json: perf.stats_json,
    });
  }

  return results;
}
