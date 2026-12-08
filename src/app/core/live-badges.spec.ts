import { describe, expect, it } from 'vitest';
import { getCompactLiveEvents, getLiveBadges, getStatBreakdownItems } from './live-badges';
import type { PicksModel } from 'src/server/routes/api/v1/picks';

function makePick(overrides: Partial<PicksModel> = {}): PicksModel {
  return {
    gameweek: 14,
    owner: 'hus',
    points: 10,
    name: 'Bukayo Saka',
    club: 'ARS',
    photo_url: '',
    position: 'RW',
    price: 100,
    pick_order: 1,
    is_captain: false,
    ...overrides,
  };
}

describe('live-badges', () => {
  it('renders minutes and compact scoring action icons for stored or live stats', () => {
    const pick = makePick({
      live_minutes: 90,
      live_stats: {
        minutes: { value: 90, points: 2 },
        goals_scored: { value: 2, points: 10 },
        assists: { value: 1, points: 3 },
        bonus: { value: 3, points: 3 },
        yellow_cards: { value: 1, points: -1 },
      },
    });

    expect(getCompactLiveEvents(pick)).toEqual(['⚽2', '🎯', '⭐3', '🟨']);
    expect(getLiveBadges(pick)).toEqual(["90'", '⚽2', '🎯', '⭐3', '🟨']);
  });

  it('includes goalkeeper saves, penalty actions, and goals conceded when they affect points', () => {
    const gkPick = makePick({
      position: 'GK',
      live_minutes: 90,
      live_stats: {
        saves: { value: 6, points: 2 },
        penalties_saved: { value: 1, points: 5 },
        goals_conceded: { value: 2, points: -1 },
      },
    });

    expect(getCompactLiveEvents(gkPick)).toEqual(['🦸', '✋6', '🥅2']);
  });

  it('produces sorted stat breakdown items with captain multiplier applied', () => {
    const captainPick = makePick({
      is_captain: true,
      live_minutes: 90,
      live_stats: {
        minutes: { value: 90, points: 2 },
        bonus: { value: 3, points: 3 },
        goals_scored: { value: 1, points: 5 },
        yellow_cards: { value: 1, points: -1 },
      },
    });

    expect(getStatBreakdownItems(captainPick)).toEqual([
      { identifier: 'goals_scored', label: '⚽ Гол', rawPoints: 5, effectivePoints: 10 },
      { identifier: 'bonus', label: '⭐ Бонус', rawPoints: 3, effectivePoints: 6 },
      { identifier: 'minutes', label: "⏱️ 90'", rawPoints: 2, effectivePoints: 4 },
      { identifier: 'yellow_cards', label: '🟨 Жёлтая', rawPoints: -1, effectivePoints: -2 },
    ]);
  });
});
