import { PicksModel } from 'src/server/routes/api/v1/picks';

export interface StatBreakdownItem {
  identifier: string;
  label: string;
  rawPoints: number;
  effectivePoints: number;
}

export function getLiveBadges(pick: PicksModel): string[] {
  const badges: string[] = [];
  if (pick.live_minutes && pick.live_minutes > 0) {
    badges.push(`${pick.live_minutes}'`);
  }
  badges.push(...getCompactLiveEvents(pick));
  return badges;
}

export function getCompactLiveEvents(pick: PicksModel): string[] {
  const events: string[] = [];
  const stats = pick.live_stats;
  if (!stats) return events;

  const goals = stats['goals_scored']?.value ?? 0;
  if (goals > 0) events.push(goals > 1 ? `⚽${goals}` : '⚽');

  const assists = stats['assists']?.value ?? 0;
  if (assists > 0) events.push(assists > 1 ? `🎯${assists}` : '🎯');

  const cs = stats['clean_sheets']?.points ?? 0;
  if (cs > 0) events.push('🧤');

  const penSaved = stats['penalties_saved']?.value ?? 0;
  if (penSaved > 0) events.push(penSaved > 1 ? `🦸${penSaved}` : '🦸');

  const saves = stats['saves'];
  if (saves && saves.points > 0) events.push(`✋${saves.value}`);

  const def = stats['defensive_contribution']?.points ?? 0;
  if (def > 0) events.push('🛡️');

  const bonus = stats['bonus']?.points ?? 0;
  if (bonus > 0) events.push(`⭐${bonus}`);

  const yellow = stats['yellow_cards']?.value ?? 0;
  if (yellow > 0) events.push('🟨');

  const red = stats['red_cards']?.value ?? 0;
  if (red > 0) events.push('🟥');

  const ownGoals = stats['own_goals']?.value ?? 0;
  if (ownGoals > 0) events.push(ownGoals > 1 ? `🤦${ownGoals}` : '🤦');

  const penMissed = stats['penalties_missed']?.value ?? 0;
  if (penMissed > 0) events.push(penMissed > 1 ? `😬${penMissed}` : '😬');

  const conceded = stats['goals_conceded'];
  if (conceded && conceded.points < 0) events.push(`🥅${conceded.value}`);

  return events;
}

const STAT_DISPLAY_ORDER = [
  'goals_scored',
  'assists',
  'clean_sheets',
  'penalties_saved',
  'saves',
  'defensive_contribution',
  'bonus',
  'minutes',
  'yellow_cards',
  'red_cards',
  'own_goals',
  'penalties_missed',
  'goals_conceded',
];

export function getStatBreakdownItems(pick: PicksModel): StatBreakdownItem[] {
  const stats = pick.live_stats;
  if (!stats) return [];

  const multiplier = pick.is_captain ? 2 : 1;
  const items: StatBreakdownItem[] = [];

  for (const [identifier, entry] of Object.entries(stats)) {
    if (!entry) continue;
    if (entry.points === 0 && (identifier !== 'minutes' || entry.value === 0)) continue;

    items.push({
      identifier,
      label: formatActionLabel(identifier, entry.value),
      rawPoints: entry.points,
      effectivePoints: entry.points * multiplier,
    });
  }

  items.sort((a, b) => {
    const idxA = STAT_DISPLAY_ORDER.indexOf(a.identifier);
    const idxB = STAT_DISPLAY_ORDER.indexOf(b.identifier);
    const rankA = idxA === -1 ? 99 : idxA;
    const rankB = idxB === -1 ? 99 : idxB;
    return rankA - rankB;
  });

  return items;
}

function formatActionLabel(identifier: string, value: number): string {
  const mult = value > 1 ? ` ×${value}` : '';
  switch (identifier) {
    case 'minutes':
      return `⏱️ ${value}'`;
    case 'goals_scored':
      return `⚽ Гол${mult}`;
    case 'assists':
      return `🎯 Ассист${mult}`;
    case 'clean_sheets':
      return '🧤 Сухой матч';
    case 'saves':
      return `✋ Сейвы (${value})`;
    case 'penalties_saved':
      return `🦸 Сейв пенальти${mult}`;
    case 'defensive_contribution':
      return '🛡️ Оборона';
    case 'bonus':
      return '⭐ Бонус';
    case 'yellow_cards':
      return `🟨 Жёлтая${mult}`;
    case 'red_cards':
      return `🟥 Красная${mult}`;
    case 'own_goals':
      return `🤦 Автогол${mult}`;
    case 'penalties_missed':
      return `😬 Промах с пенальти${mult}`;
    case 'goals_conceded':
      return `🥅 Пропущено (${value})`;
    default:
      return `${identifier}${mult}`;
  }
}
