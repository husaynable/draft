import { describe, expect, it } from 'vitest';
import {
  buildFallbackPerformanceMap,
  computeGameweekResults,
  extractUnprocessedGameweeks,
  indexLivePerformanceByFantasyId,
  parsePerformanceByGameweekPayload,
  type FplLiveElement,
  type PlayerGameweekPerformance,
  type UnprocessedPlayerRow,
} from '../../../supabase/functions/_shared/live-points-core';

describe('gameweek-results', () => {
  describe('extractUnprocessedGameweeks', () => {
    it('returns unique gameweeks for valid unprocessed players', () => {
      const rows: UnprocessedPlayerRow[] = [
        { pick_id: 1, player: 'Salah', gameweek: 14, fantasy_id: 328, is_captain: true },
        { pick_id: 2, player: 'Saka', gameweek: 14, fantasy_id: 17, is_captain: false },
        { pick_id: 3, player: 'Haaland', gameweek: 15, fantasy_id: 351, is_captain: false },
      ];

      expect(extractUnprocessedGameweeks(rows)).toEqual([14, 15]);
    });

    it('throws when a pick is missing fantasy_id or gameweek', () => {
      expect(() =>
        extractUnprocessedGameweeks([
          { pick_id: 10, player: 'Unknown', gameweek: 14, fantasy_id: null, is_captain: false },
        ]),
      ).toThrow('Pick 10 has no pick_id, fantasy_id, or gameweek');
    });
  });

  describe('indexLivePerformanceByFantasyId', () => {
    it('indexes live element total_points, minutes, and normalized explain stats', () => {
      const elements: FplLiveElement[] = [
        {
          id: 68,
          stats: { minutes: 90, total_points: 7 },
          explain: [
            {
              fixture: 101,
              stats: [
                { identifier: 'minutes', points: 2, value: 90 },
                { identifier: 'clean_sheets', points: 4, value: 1 },
                { identifier: 'bonus', points: 1, value: 1 },
                { identifier: 'bps', points: 0, value: 28 },
              ],
            },
          ],
        },
        { id: 328, stats: { minutes: 90, total_points: 12 } },
      ];

      const map = indexLivePerformanceByFantasyId(14, elements);
      expect(map.get(68)).toEqual({
        total_points: 7,
        minutes: 90,
        stats_json: {
          minutes: { value: 90, points: 2 },
          clean_sheets: { value: 1, points: 4 },
          bonus: { value: 1, points: 1 },
        },
      });
      expect(map.get(328)).toEqual({ total_points: 12, minutes: 90, stats_json: {} });
    });

    it('throws when elements array is empty or undefined', () => {
      expect(() => indexLivePerformanceByFantasyId(14, [])).toThrow(
        'FPL API returned no live elements for gameweek 14',
      );
      expect(() => indexLivePerformanceByFantasyId(14, undefined)).toThrow(
        'FPL API returned no live elements for gameweek 14',
      );
    });
  });

  describe('parsePerformanceByGameweekPayload', () => {
    it('parses rich explain payloads and legacy numeric maps while ignoring invalid entries', () => {
      const parsed = parsePerformanceByGameweekPayload({
        '14': {
          '68': {
            total_points: 7,
            minutes: 90,
            explain: [
              {
                fixture: 1,
                stats: [
                  { identifier: 'minutes', points: 2, value: 90 },
                  { identifier: 'goals_scored', points: 5, value: 1 },
                ],
              },
            ],
          },
          '328': 10,
          bad: 5,
          '99': 'not-a-number',
        },
        invalid: { '1': 2 },
      });

      expect(parsed.size).toBe(1);
      expect(parsed.get(14)?.get(68)).toEqual({
        total_points: 7,
        minutes: 90,
        stats_json: {
          minutes: { value: 90, points: 2 },
          goals_scored: { value: 1, points: 5 },
        },
      });
      expect(parsed.get(14)?.get(328)).toEqual({ total_points: 10, minutes: 0, stats_json: {} });
      expect(parsed.get(14)?.has(99)).toBe(false);
    });

    it('returns an empty map for non-object input', () => {
      expect(parsePerformanceByGameweekPayload(null).size).toBe(0);
      expect(parsePerformanceByGameweekPayload([]).size).toBe(0);
    });
  });

  describe('buildFallbackPerformanceMap', () => {
    const players: UnprocessedPlayerRow[] = [
      { pick_id: 1, player: 'Salah', gameweek: 14, fantasy_id: 328, is_captain: true },
      { pick_id: 2, player: 'Defender', gameweek: 14, fantasy_id: 68, is_captain: false },
    ];

    it('maps fantasy_id to raw_points, minutes, and stats_json when all picks exist', () => {
      const map = buildFallbackPerformanceMap(players, [
        {
          pick_id: 1,
          raw_points: 10,
          minutes: 90,
          stats_json: { goals_scored: { value: 1, points: 5 } },
        },
        {
          pick_id: 2,
          raw_points: 6,
          minutes: 85,
          stats_json: { clean_sheets: { value: 1, points: 4 } },
        },
      ]);

      expect(map?.get(328)).toEqual({
        total_points: 10,
        minutes: 90,
        stats_json: { goals_scored: { value: 1, points: 5 } },
      });
      expect(map?.get(68)).toEqual({
        total_points: 6,
        minutes: 85,
        stats_json: { clean_sheets: { value: 1, points: 4 } },
      });
    });

    it('returns null when any unprocessed pick is missing from live_pick_points', () => {
      const map = buildFallbackPerformanceMap(players, [{ pick_id: 1, raw_points: 10 }]);
      expect(map).toBeNull();
    });
  });

  describe('computeGameweekResults', () => {
    it('computes points, doubles captain score, and carries minutes and stats_json', () => {
      const rows: UnprocessedPlayerRow[] = [
        { pick_id: 1, player: 'Salah', gameweek: 14, fantasy_id: 328, is_captain: true },
        { pick_id: 2, player: 'Defender', gameweek: 14, fantasy_id: 68, is_captain: false },
        { pick_id: 3, player: 'Red Card', gameweek: 14, fantasy_id: 99, is_captain: true },
        { pick_id: 4, player: 'Did Not Play', gameweek: 14, fantasy_id: 101, is_captain: false },
      ];

      const performanceByGameweek = new Map<number, Map<number, PlayerGameweekPerformance>>([
        [
          14,
          indexLivePerformanceByFantasyId(14, [
            {
              id: 328,
              stats: { minutes: 90, total_points: 10 },
              explain: [
                {
                  fixture: 1,
                  stats: [
                    { identifier: 'minutes', points: 2, value: 90 },
                    { identifier: 'goals_scored', points: 5, value: 1 },
                    { identifier: 'assists', points: 3, value: 1 },
                  ],
                },
              ],
            },
            { id: 68, stats: { minutes: 90, total_points: 6 } },
            { id: 99, stats: { minutes: 20, total_points: -2 } },
            { id: 101, stats: { minutes: 0, total_points: 0 } },
          ]),
        ],
      ]);

      expect(computeGameweekResults(rows, performanceByGameweek)).toEqual([
        {
          pick_id: 1,
          points: 20,
          minutes: 90,
          stats_json: {
            minutes: { value: 90, points: 2 },
            goals_scored: { value: 1, points: 5 },
            assists: { value: 1, points: 3 },
          },
        },
        { pick_id: 2, points: 6, minutes: 90, stats_json: {} },
        { pick_id: 3, points: -4, minutes: 20, stats_json: {} },
        { pick_id: 4, points: 0, minutes: 0, stats_json: {} },
      ]);
    });

    it('throws if a player fantasy_id is not found in live data', () => {
      const rows: UnprocessedPlayerRow[] = [
        { pick_id: 5, player: 'Missing Player', gameweek: 14, fantasy_id: 999, is_captain: false },
      ];
      const performanceByGameweek = new Map<number, Map<number, PlayerGameweekPerformance>>([
        [
          14,
          indexLivePerformanceByFantasyId(14, [{ id: 68, stats: { minutes: 90, total_points: 6 } }]),
        ],
      ]);

      expect(() => computeGameweekResults(rows, performanceByGameweek)).toThrow(
        'Player Missing Player (fantasy_id=999) not found in FPL live data for gameweek 14',
      );
    });
  });
});
