import { PicksModel } from 'src/server/routes/api/v1/picks';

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

  const def = stats['defensive_contribution']?.points ?? 0;
  if (def > 0) events.push('🛡️');

  const bonus = stats['bonus']?.points ?? 0;
  if (bonus > 0) events.push(`⭐${bonus}`);

  const yellow = stats['yellow_cards']?.value ?? 0;
  if (yellow > 0) events.push('🟨');

  const red = stats['red_cards']?.value ?? 0;
  if (red > 0) events.push('🟥');

  return events;
}
