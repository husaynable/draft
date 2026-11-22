import { describe, expect, it } from 'vitest';
import { overlayLivePointsOnPicks, type PicksModel } from '../routes/api/v1/picks';

describe('overlayLivePointsOnPicks', () => {
  const basePick: PicksModel = {
    gameweek: 12,
    owner: 'hus',
    points: null,
    name: 'Cole Palmer',
    club: 'CHE',
    photo_url: 'https://example.com/palmer.png',
    position: 'AM',
    price: 110,
    pick_order: 1,
    is_captain: true,
  };

  it('overlays live points and stats onto unprocessed picks with null points', () => {
    const result = overlayLivePointsOnPicks(
      [basePick],
      [
        {
          player: 'Cole Palmer',
          owner: 'hus',
          effective_points: 16,
          minutes: 78,
          stats_json: {
            minutes: { value: 78, points: 2 },
            goals_scored: { value: 1, points: 5 },
          },
          updated_at: '2026-11-22T15:30:00Z',
        },
      ],
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.points).toBe(16);
    expect(result[0]?.is_live).toBe(true);
    expect(result[0]?.live_minutes).toBe(78);
    expect(result[0]?.live_stats?.['goals_scored']).toEqual({ value: 1, points: 5 });
    expect(result[0]?.live_updated_at).toBe('2026-11-22T15:30:00Z');
  });

  it('keeps finalized official points when pick.points is already non-null', () => {
    const finalized: PicksModel = { ...basePick, points: 22 };
    const result = overlayLivePointsOnPicks(
      [finalized],
      [
        {
          player: 'Cole Palmer',
          owner: 'hus',
          effective_points: 16,
          minutes: 78,
          stats_json: {},
          updated_at: '2026-11-22T15:30:00Z',
        },
      ],
    );

    expect(result[0]?.points).toBe(22);
    expect(result[0]?.is_live).toBe(false);
    expect(result[0]?.live_minutes).toBeUndefined();
  });
});
