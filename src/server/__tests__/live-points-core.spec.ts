import { describe, expect, it } from 'vitest';
import {
  computeNextCheckSchedule,
  evaluatePickPointDiff,
  formatGameweekStatusMessage,
  formatLineupsMessage,
  formatLiveUpdateMessage,
  formatScoreMessage,
  normalizeExplainStats,
  parseTelegramCommand,
  resolvePlayerMatchStatus,
  type FplFixture,
  type PickWithFantasyId,
  type StoredLivePointSnapshot,
  type TelegramScorePickRow,
} from '../../../supabase/functions/_shared/live-points-core';

describe('live-points-core', () => {
  describe('normalizeExplainStats', () => {
    it('aggregates stats across Double Gameweek fixtures and ignores raw bps', () => {
      const stats = normalizeExplainStats([
        {
          fixture: 101,
          stats: [
            { identifier: 'minutes', points: 2, value: 90 },
            { identifier: 'goals_scored', points: 5, value: 1 },
            { identifier: 'bps', points: 0, value: 32 },
          ],
        },
        {
          fixture: 112,
          stats: [
            { identifier: 'minutes', points: 2, value: 75 },
            { identifier: 'goals_scored', points: 5, value: 1 },
            { identifier: 'defensive_contribution', points: 2, value: 13 },
          ],
        },
      ]);

      expect(stats).toEqual({
        minutes: { value: 165, points: 4 },
        goals_scored: { value: 2, points: 10 },
        defensive_contribution: { value: 13, points: 2 },
      });
      expect(stats['bps']).toBeUndefined();
    });
  });

  describe('evaluatePickPointDiff', () => {
    const captainPick: PickWithFantasyId = {
      pick_id: 1,
      player: 'Erling Haaland',
      club: 'MCI',
      position: 'ST',
      owner: 'saidhus',
      is_captain: true,
      fantasy_id: 351,
    };

    const defenderPick: PickWithFantasyId = {
      pick_id: 2,
      player: 'William Saliba',
      club: 'ARS',
      position: 'CB',
      owner: 'hus',
      is_captain: false,
      fantasy_id: 12,
    };

    it('doubles point delta for captains on goal scored', () => {
      const prev: StoredLivePointSnapshot = {
        pick_id: 1,
        raw_points: 2,
        effective_points: 4,
        minutes: 62,
        stats_json: { minutes: { value: 62, points: 2 } },
      };

      const res = evaluatePickPointDiff(captainPick, prev, {
        id: 351,
        stats: { minutes: 68, total_points: 6 },
        explain: [
          {
            fixture: 50,
            stats: [
              { identifier: 'minutes', points: 2, value: 68 },
              { identifier: 'goals_scored', points: 4, value: 1 },
            ],
          },
        ],
      });

      expect(res.shouldPersist).toBe(true);
      expect(res.diff).not.toBeNull();
      expect(res.diff?.deltaRaw).toBe(4);
      expect(res.diff?.deltaEffective).toBe(8);
      expect(res.diff?.currEffectivePoints).toBe(12);
      expect(res.diff?.statDiffs).toEqual([
        {
          identifier: 'goals_scored',
          prevValue: 0,
          currValue: 1,
          valueDiff: 1,
          prevPoints: 0,
          currPoints: 4,
          pointsDiff: 4,
        },
      ]);
    });

    it('captures negative deltas when a defender loses a clean sheet and gets booked', () => {
      const prev: StoredLivePointSnapshot = {
        pick_id: 2,
        raw_points: 6,
        effective_points: 6,
        minutes: 70,
        stats_json: {
          minutes: { value: 70, points: 2 },
          clean_sheets: { value: 1, points: 4 },
        },
      };

      const res = evaluatePickPointDiff(defenderPick, prev, {
        id: 12,
        stats: { minutes: 74, total_points: 1 },
        explain: [
          {
            fixture: 51,
            stats: [
              { identifier: 'minutes', points: 2, value: 74 },
              { identifier: 'yellow_cards', points: -1, value: 1 },
            ],
          },
        ],
      });

      expect(res.diff?.deltaEffective).toBe(-5);
      expect(res.diff?.currEffectivePoints).toBe(1);
      expect(res.diff?.statDiffs.map((d) => [d.identifier, d.pointsDiff])).toEqual([
        ['clean_sheets', -4],
        ['yellow_cards', -1],
      ]);
    });

    it('captures net-zero combined events (60+ min +1 and yellow card -1)', () => {
      const prev: StoredLivePointSnapshot = {
        pick_id: 2,
        raw_points: 1,
        effective_points: 1,
        minutes: 58,
        stats_json: { minutes: { value: 58, points: 1 } },
      };

      const res = evaluatePickPointDiff(defenderPick, prev, {
        id: 12,
        stats: { minutes: 61, total_points: 1 },
        explain: [
          {
            fixture: 51,
            stats: [
              { identifier: 'minutes', points: 2, value: 61 },
              { identifier: 'yellow_cards', points: -1, value: 1 },
            ],
          },
        ],
      });

      expect(res.diff).not.toBeNull();
      expect(res.diff?.deltaEffective).toBe(0);
      expect(res.diff?.statDiffs).toHaveLength(2);
    });

    it('returns null diff when only minutes tick without crossing a points threshold', () => {
      const prev: StoredLivePointSnapshot = {
        pick_id: 2,
        raw_points: 1,
        effective_points: 1,
        minutes: 25,
        stats_json: { minutes: { value: 25, points: 1 } },
      };

      const res = evaluatePickPointDiff(defenderPick, prev, {
        id: 12,
        stats: { minutes: 40, total_points: 1 },
        explain: [
          {
            fixture: 51,
            stats: [
              { identifier: 'minutes', points: 1, value: 40 },
              { identifier: 'bps', points: 0, value: 14 },
            ],
          },
        ],
      });

      expect(res.diff).toBeNull();
      expect(res.shouldPersist).toBe(true);
      expect(res.snapshot.minutes).toBe(40);
    });

    it('filters out pure bonus point fluctuations while still persisting snapshot points', () => {
      const prev: StoredLivePointSnapshot = {
        pick_id: 2,
        raw_points: 1,
        effective_points: 1,
        minutes: 45,
        stats_json: { minutes: { value: 45, points: 1 } },
      };

      // Bonus +1 added
      const added = evaluatePickPointDiff(defenderPick, prev, {
        id: 12,
        stats: { minutes: 48, total_points: 2 },
        explain: [
          {
            fixture: 51,
            stats: [
              { identifier: 'minutes', points: 1, value: 48 },
              { identifier: 'bonus', points: 1, value: 1 },
            ],
          },
        ],
      });

      expect(added.diff).toBeNull();
      expect(added.shouldPersist).toBe(true);
      expect(added.snapshot.raw_points).toBe(2);
      expect(added.snapshot.effective_points).toBe(2);
      expect(added.snapshot.stats_json['bonus']).toEqual({ value: 1, points: 1 });

      // Bonus -1 removed on next poll (also verify captain multiplier handling)
      const capPrev: StoredLivePointSnapshot = {
        pick_id: 1,
        raw_points: 7,
        effective_points: 14,
        minutes: 70,
        stats_json: {
          minutes: { value: 70, points: 2 },
          goals_scored: { value: 1, points: 4 },
          bonus: { value: 1, points: 1 },
        },
      };

      const removed = evaluatePickPointDiff(captainPick, capPrev, {
        id: 351,
        stats: { minutes: 74, total_points: 6 },
        explain: [
          {
            fixture: 50,
            stats: [
              { identifier: 'minutes', points: 2, value: 74 },
              { identifier: 'goals_scored', points: 4, value: 1 },
            ],
          },
        ],
      });

      expect(removed.diff).toBeNull();
      expect(removed.shouldPersist).toBe(true);
      expect(removed.snapshot.effective_points).toBe(12);
    });

    it('excludes bonus delta from combined goal + bonus events while keeping total points accurate', () => {
      const prev: StoredLivePointSnapshot = {
        pick_id: 1,
        raw_points: 2,
        effective_points: 4,
        minutes: 62,
        stats_json: { minutes: { value: 62, points: 2 } },
      };

      const res = evaluatePickPointDiff(captainPick, prev, {
        id: 351,
        stats: { minutes: 68, total_points: 8 },
        explain: [
          {
            fixture: 50,
            stats: [
              { identifier: 'minutes', points: 2, value: 68 },
              { identifier: 'goals_scored', points: 4, value: 1 },
              { identifier: 'bonus', points: 2, value: 2 },
            ],
          },
        ],
      });

      expect(res.shouldPersist).toBe(true);
      expect(res.diff).not.toBeNull();
      expect(res.diff?.deltaRaw).toBe(4);
      expect(res.diff?.deltaEffective).toBe(8);
      expect(res.diff?.currEffectivePoints).toBe(16);
      expect(res.diff?.statDiffs.map((s) => s.identifier)).toEqual(['goals_scored']);
    });
  });

  describe('Russian Telegram formatting', () => {
    it('formats a batched live update with captain multiplier, HTML escaping, and H2H score', () => {
      const msg = formatLiveUpdateMessage({
        gameweek: 12,
        husTotal: 42,
        saidhusTotal: 46,
        diffs: [
          {
            pickId: 1,
            player: 'Haaland <Test>',
            club: 'MCI',
            position: 'ST',
            owner: 'saidhus',
            isCaptain: true,
            prevRawPoints: 2,
            currRawPoints: 6,
            deltaRaw: 4,
            prevEffectivePoints: 4,
            currEffectivePoints: 12,
            deltaEffective: 8,
            minutes: 68,
            statDiffs: [
              {
                identifier: 'goals_scored',
                prevValue: 0,
                currValue: 1,
                valueDiff: 1,
                prevPoints: 0,
                currPoints: 4,
                pointsDiff: 4,
              },
            ],
          },
          {
            pickId: 2,
            player: 'Saliba',
            club: 'ARS',
            position: 'CB',
            owner: 'hus',
            isCaptain: false,
            prevRawPoints: 6,
            currRawPoints: 1,
            deltaRaw: -5,
            prevEffectivePoints: 6,
            currEffectivePoints: 1,
            deltaEffective: -5,
            minutes: 74,
            statDiffs: [
              {
                identifier: 'clean_sheets',
                prevValue: 1,
                currValue: 0,
                valueDiff: -1,
                prevPoints: 4,
                currPoints: 0,
                pointsDiff: -4,
              },
              {
                identifier: 'yellow_cards',
                prevValue: 0,
                currValue: 1,
                valueDiff: 1,
                prevPoints: 0,
                currPoints: -1,
                pointsDiff: -1,
              },
            ],
          },
        ],
      });

      expect(msg).toContain('<b>⚡ LIVE · Игровая неделя 12</b>');
      expect(msg).toContain('🟢 <b>+8</b> · <b>Haaland &lt;Test&gt; ©</b> (MCI) — 🔵 Сайд-Хусайн');
      expect(msg).toContain('⚽ Гол (+4 ×2) · Всего: <b>12</b> оч.');
      expect(msg).toContain('🔴 <b>-5</b> · <b>Saliba</b> (ARS) — 🔴 Хусайн');
      expect(msg).toContain('💔 Сухой матч потерян (-4), 🟨 Жёлтая (-1)');
      expect(msg).toContain('🔴 Хусайн: <b>42</b> — <b>46</b> :Сайд-Хусайн 🔵');
    });

    it('formats /score and /lineups messages accurately', () => {
      const picks: TelegramScorePickRow[] = [
        {
          name: 'Salah',
          club: 'LIV',
          position: 'RW',
          owner: 'hus',
          is_captain: true,
          points: 20,
          live_minutes: 90,
          live_stats: { goals_scored: { value: 1, points: 5 }, bonus: { value: 3, points: 3 } },
        },
        {
          name: 'Raya',
          club: 'ARS',
          position: 'GK',
          owner: 'saidhus',
          is_captain: false,
          points: 6,
          live_minutes: 90,
          live_stats: { clean_sheets: { value: 1, points: 4 } },
        },
      ];

      const score = formatScoreMessage({
        gameweek: 12,
        isLive: true,
        picks,
        updatedAt: '2026-11-22T15:30:00Z',
      });
      expect(score).toContain('⚡ LIVE · Счёт GW 12');
      expect(score).toContain('Лидирует Хусайн (+14)');
      expect(score).toContain('Salah © (LIV) — <b>20</b> ⚽⭐3');

      const lineups = formatLineupsMessage({
        gameweek: 12,
        isLive: true,
        picks,
        updatedAt: '2026-11-22T15:30:00Z',
      });
      expect(lineups).toContain('Составы GW 12');
      expect(lineups).toContain('<code>RW</code> Salah © · LIV — <b>20</b> (⚽⭐3 90\')');
      expect(lineups).toContain('<code>GK</code> Raya · ARS — <b>6</b> (🧤 90\')');
    });

    it('distinguishes not-played-yet players from 0-point players in /lineups', () => {
      const fixtures: FplFixture[] = [
        { id: 1, event: 12, kickoff_time: '2026-11-22T16:30:00Z', started: false, finished: false, team_h: 11, team_a: 12 },
        { id: 2, event: 12, kickoff_time: '2026-11-22T14:00:00Z', started: true, finished: false, team_h: 1, team_a: 2 },
        { id: 3, event: 12, kickoff_time: '2026-11-21T15:00:00Z', started: true, finished: true, team_h: 6, team_a: 7 },
      ];

      expect(resolvePlayerMatchStatus(fixtures, 11)).toBe('upcoming');
      expect(resolvePlayerMatchStatus(fixtures, 1)).toBe('live');
      expect(resolvePlayerMatchStatus(fixtures, 6)).toBe('finished');
      expect(resolvePlayerMatchStatus(fixtures, 19)).toBe('blank');

      const lineups = formatLineupsMessage({
        gameweek: 12,
        isLive: true,
        picks: [
          {
            name: 'Haaland',
            club: 'MCI',
            position: 'ST',
            owner: 'hus',
            is_captain: true,
            points: 0,
            live_minutes: 0,
            match_status: 'upcoming',
          },
          {
            name: 'Saliba',
            club: 'ARS',
            position: 'CB',
            owner: 'hus',
            is_captain: false,
            points: 0,
            live_minutes: 78,
            live_stats: { yellow_cards: { value: 1, points: -1 } },
            match_status: 'finished',
          },
          {
            name: 'Foden',
            club: 'MCI',
            position: 'CM',
            owner: 'saidhus',
            is_captain: false,
            points: 0,
            live_minutes: 0,
            match_status: 'live',
          },
          {
            name: 'Udogie',
            club: 'TOT',
            position: 'LB',
            owner: 'saidhus',
            is_captain: false,
            points: 0,
            live_minutes: 0,
            match_status: 'finished',
          },
        ],
      });

      expect(lineups).toContain('<code>ST</code> Haaland © · MCI — ⏳');
      expect(lineups).toContain('<code>CB</code> Saliba · ARS — <b>0</b> (🟨 78\')');
      expect(lineups).toContain('<code>CM</code> Foden · MCI — <b>0</b> (🪑 0\')');
      expect(lineups).toContain('<code>LB</code> Udogie · TOT — <b>0</b> (не играл)');
      expect(lineups).toContain('⏳ — матч ещё не начался');
    });

    it('formats /gw status message and parses bot commands with @username suffix', () => {
      const now = new Date('2026-11-22T15:00:00Z');
      const status = formatGameweekStatusMessage({
        gameweek: 12,
        now,
        fixtures: [
          { id: 1, event: 12, kickoff_time: '2026-11-22T14:00:00Z', started: true, finished: false },
          { id: 2, event: 12, kickoff_time: '2026-11-22T16:30:00Z', started: false, finished: false },
        ],
        syncState: {
          active_fixtures_count: 1,
          last_live_poll_at: '2026-11-22T14:59:00Z',
          next_check_at: '2026-11-22T15:01:00Z',
          is_completed: false,
        },
      });
      expect(status).toContain('Идут сейчас: <b>1</b>');
      expect(status).toContain('Ожидаются: <b>1</b>');

      expect(parseTelegramCommand('/score@epl_draft_bot 12')).toEqual({
        command: '/score',
        args: ['12'],
      });
      expect(parseTelegramCommand('/lineups')).toEqual({ command: '/lineups', args: [] });
      expect(parseTelegramCommand('Привет всем')).toBeNull();
    });
  });

  describe('computeNextCheckSchedule', () => {
    it('sleeps until 2 minutes before earliest kickoff when no matches have started', () => {
      const now = new Date('2026-11-21T10:00:00Z');
      const fixtures: FplFixture[] = [
        { id: 1, event: 12, kickoff_time: '2026-11-21T12:30:00Z', started: false, finished: false },
        { id: 2, event: 12, kickoff_time: '2026-11-21T15:00:00Z', started: false, finished: false },
      ];

      const decision = computeNextCheckSchedule(fixtures, now);
      expect(decision.shouldPollLive).toBe(false);
      expect(decision.reason).toBe('waiting_kickoff');
      expect(decision.nextCheckAt).toBe('2026-11-21T12:28:00.000Z');
      expect(decision.isCompleted).toBe(false);
    });

    it('polls every 1 minute while fixtures are live', () => {
      const now = new Date('2026-11-21T15:20:00Z');
      const fixtures: FplFixture[] = [
        { id: 1, event: 12, kickoff_time: '2026-11-21T15:00:00Z', started: true, finished: false },
        { id: 2, event: 12, kickoff_time: '2026-11-22T14:00:00Z', started: false, finished: false },
      ];

      const decision = computeNextCheckSchedule(fixtures, now);
      expect(decision.shouldPollLive).toBe(true);
      expect(decision.reason).toBe('live');
      expect(decision.activeFixturesCount).toBe(1);
      expect(decision.nextCheckAt).toBe('2026-11-21T15:21:00.000Z');
    });

    it('polls every 2 minutes during the post-match bonus window', () => {
      const now = new Date('2026-11-21T17:15:00Z'); // ~20m after estimated FT (15:00 + 115m = 16:55)
      const fixtures: FplFixture[] = [
        {
          id: 1,
          event: 12,
          kickoff_time: '2026-11-21T15:00:00Z',
          started: true,
          finished: true,
          finished_provisional: true,
        },
        { id: 2, event: 12, kickoff_time: '2026-11-22T14:00:00Z', started: false, finished: false },
      ];

      const decision = computeNextCheckSchedule(fixtures, now);
      expect(decision.shouldPollLive).toBe(true);
      expect(decision.reason).toBe('post_match_bonus');
      expect(decision.nextCheckAt).toBe('2026-11-21T17:17:00.000Z');
    });

    it('sleeps overnight between Saturday post-match window and Sunday kickoff', () => {
      const now = new Date('2026-11-21T20:00:00Z'); // > 2h after Saturday FT
      const fixtures: FplFixture[] = [
        { id: 1, event: 12, kickoff_time: '2026-11-21T15:00:00Z', started: true, finished: true },
        { id: 2, event: 12, kickoff_time: '2026-11-22T14:00:00Z', started: false, finished: false },
      ];

      const decision = computeNextCheckSchedule(fixtures, now);
      expect(decision.shouldPollLive).toBe(false);
      expect(decision.reason).toBe('waiting_kickoff');
      expect(decision.nextCheckAt).toBe('2026-11-22T13:58:00.000Z');
    });

    it('runs hourly late-correction checks for 6h after the last fixture, then marks completed', () => {
      const fixtures: FplFixture[] = [
        { id: 1, event: 12, kickoff_time: '2026-11-22T16:30:00Z', started: true, finished: true },
      ];
      // Estimated end = 18:25Z; 2h bonus ends 20:25Z; 6h late correction ends 00:25Z next day

      const duringLateCheck = computeNextCheckSchedule(fixtures, new Date('2026-11-22T22:00:00Z'));
      expect(duringLateCheck.shouldPollLive).toBe(true);
      expect(duringLateCheck.reason).toBe('late_correction');
      expect(duringLateCheck.isCompleted).toBe(false);
      expect(duringLateCheck.nextCheckAt).toBe('2026-11-22T23:00:00.000Z');

      const afterLateCheck = computeNextCheckSchedule(fixtures, new Date('2026-11-23T02:00:00Z'));
      expect(afterLateCheck.shouldPollLive).toBe(false);
      expect(afterLateCheck.reason).toBe('completed');
      expect(afterLateCheck.isCompleted).toBe(true);
      expect(afterLateCheck.nextCheckAt).toBeNull();
    });
  });
});
