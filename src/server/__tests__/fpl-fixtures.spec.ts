import { describe, expect, it } from 'vitest';
import {
  buildGameweekSchedule,
  type RawFplElement,
  type RawFplFixture,
  type RawFplLiveElement,
  type RawFplTeam,
} from '../utils/fpl-fixtures';

const TEAMS: RawFplTeam[] = [
  { id: 1, code: 3, name: 'Arsenal', short_name: 'ARS' },
  { id: 2, code: 94, name: 'Brentford', short_name: 'BRE' },
  { id: 3, code: 43, name: 'Man City', short_name: 'MCI' },
];

const ELEMENTS: RawFplElement[] = [
  {
    id: 101,
    first_name: 'David',
    second_name: 'Raya',
    web_name: 'Raya',
    team: 1,
    element_type: 1,
    photo: '154561.jpg',
  },
  {
    id: 102,
    first_name: 'Bukayo',
    second_name: 'Saka',
    web_name: 'Saka',
    team: 1,
    element_type: 3,
    photo: '223340.jpg',
  },
  {
    id: 103,
    first_name: 'Gabriel',
    second_name: 'Martinelli',
    web_name: 'Martinelli',
    team: 1,
    element_type: 3,
    photo: '444145.jpg',
  },
  {
    id: 201,
    first_name: 'Bryan',
    second_name: 'Mbeumo',
    web_name: 'Mbeumo',
    team: 2,
    element_type: 3,
    photo: '446008.jpg',
  },
  {
    id: 301,
    first_name: 'Erling',
    second_name: 'Haaland',
    web_name: 'Haaland',
    team: 3,
    element_type: 4,
    photo: '223094.jpg',
  },
];

function createLiveStats(overrides: Partial<RawFplLiveElement['stats']> = {}) {
  return {
    minutes: 90,
    goals_scored: 0,
    assists: 0,
    clean_sheets: 0,
    goals_conceded: 0,
    own_goals: 0,
    penalties_saved: 0,
    penalties_missed: 0,
    yellow_cards: 0,
    red_cards: 0,
    saves: 0,
    bonus: 0,
    bps: 20,
    ict_index: '4.5',
    starts: 1,
    expected_goals: '0.10',
    expected_assists: '0.05',
    total_points: 2,
    ...overrides,
  };
}

describe('buildGameweekSchedule', () => {
  it('sorts current fixtures chronologically and builds fixtureByClub lookup by short and full name', () => {
    const currentFixtures: RawFplFixture[] = [
      {
        id: 20,
        event: 14,
        kickoff_time: '2026-12-13T16:30:00Z',
        started: false,
        finished: false,
        team_h: 3,
        team_a: 2,
        team_h_score: null,
        team_a_score: null,
        team_h_difficulty: 2,
        team_a_difficulty: 5,
      },
      {
        id: 19,
        event: 14,
        kickoff_time: '2026-12-12T15:00:00Z',
        started: false,
        finished: false,
        team_h: 1,
        team_a: 3,
        team_h_score: null,
        team_a_score: null,
        team_h_difficulty: 4,
        team_a_difficulty: 4,
      },
    ];

    const result = buildGameweekSchedule({
      gameweek: 14,
      teams: TEAMS,
      elements: ELEMENTS,
      currentFixtures,
      previousGameweek: null,
      previousFixtures: [],
      previousLiveElements: [],
    });

    expect(result.currentFixtures.map((f) => f.id)).toEqual([19, 20]);
    expect(result.fixtureByClub['ARS']).toEqual([
      {
        fixtureId: 19,
        opponentShortName: 'MCI',
        opponentName: 'Man City',
        isHome: true,
        difficulty: 4,
        kickoffTime: '2026-12-12T15:00:00Z',
      },
    ]);
    expect(result.fixtureByClub['ARSENAL']).toEqual(result.fixtureByClub['ARS']);
    // Man City has 2 fixtures (Double Gameweek)
    expect(result.fixtureByClub['MCI']).toHaveLength(2);
    expect(result.fixtureByClub['MCI'][0]).toMatchObject({
      opponentShortName: 'ARS',
      isHome: false,
      difficulty: 4,
    });
    expect(result.fixtureByClub['MCI'][1]).toMatchObject({
      opponentShortName: 'BRE',
      isHome: true,
      difficulty: 2,
    });
  });

  it('builds previous GW lineups split into starters and subs sorted by position and points', () => {
    const previousFixtures: RawFplFixture[] = [
      {
        id: 10,
        event: 13,
        kickoff_time: '2026-12-05T15:00:00Z',
        started: true,
        finished: true,
        team_h: 1,
        team_a: 2,
        team_h_score: 2,
        team_a_score: 0,
        team_h_difficulty: 2,
        team_a_difficulty: 4,
      },
    ];

    const previousLiveElements: RawFplLiveElement[] = [
      {
        id: 102, // Saka (MID starter, 12 pts)
        stats: createLiveStats({
          goals_scored: 1,
          assists: 1,
          bonus: 3,
          bps: 44,
          total_points: 12,
          starts: 1,
        }),
        explain: [{ fixture: 10, stats: [{ identifier: 'minutes', points: 2, value: 90 }] }],
      },
      {
        id: 101, // Raya (GK starter, 6 pts)
        stats: createLiveStats({
          clean_sheets: 1,
          saves: 3,
          bps: 28,
          total_points: 6,
          starts: 1,
        }),
        explain: [{ fixture: 10, stats: [{ identifier: 'minutes', points: 2, value: 90 }] }],
      },
      {
        id: 103, // Martinelli (MID sub, 18 mins, 1 pt)
        stats: createLiveStats({
          minutes: 18,
          starts: 0,
          bps: 7,
          total_points: 1,
        }),
        explain: [{ fixture: 10, stats: [{ identifier: 'minutes', points: 1, value: 18 }] }],
      },
      {
        id: 201, // Mbeumo (BRE away starter)
        stats: createLiveStats({
          minutes: 90,
          starts: 1,
          yellow_cards: 1,
          bps: 14,
          total_points: 1,
        }),
        explain: [{ fixture: 10, stats: [{ identifier: 'minutes', points: 2, value: 90 }] }],
      },
    ];

    const result = buildGameweekSchedule({
      gameweek: 14,
      teams: TEAMS,
      elements: ELEMENTS,
      currentFixtures: [],
      previousGameweek: 13,
      previousFixtures,
      previousLiveElements,
      playerPositionsByFantasyId: new Map([
        [101, { fantasyId: 101, positions: ['GK'] }],
        [102, { fantasyId: 102, positions: ['RW', 'RM'] }],
        [103, { fantasyId: 103, positions: ['LW', 'ST'] }],
        [201, { fantasyId: 201, positions: ['RW', 'CF'] }],
      ]),
    });

    expect(result.previousGameweek).toBe(13);
    expect(result.previousGameweeks).toEqual([13, 12, 11, 10, 9]);
    expect(result.previousFixtures).toHaveLength(1);
    const match = result.previousFixtures[0];

    expect(match.homeLineup.starters.map((p) => p.name)).toEqual(['Raya', 'Saka']);
    expect(match.homeLineup.starters[0].position).toBe('GK');
    expect(match.homeLineup.starters[1]).toMatchObject({
      position: 'RW',
      positionGroup: 'FWD',
      positions: ['RW', 'RM'],
      points: 12,
      bps: 44,
      goals: 1,
      assists: 1,
      bonus: 3,
    });
    expect(match.homeLineup.subs.map((p) => p.name)).toEqual(['Martinelli']);
    expect(match.homeLineup.subs[0].position).toBe('LW');
    expect(match.homeLineup.subs[0].minutes).toBe(18);
    expect(match.awayLineup.starters.map((p) => p.name)).toEqual(['Mbeumo']);
    expect(match.awayLineup.starters[0].position).toBe('RW');
    expect(match.awayLineup.starters[0].yellowCards).toBe(1);
  });

  it('extracts per-fixture stats cleanly when a player has two explain entries (Double GW)', () => {
    const previousFixtures: RawFplFixture[] = [
      {
        id: 10,
        event: 13,
        kickoff_time: '2026-12-05T15:00:00Z',
        started: true,
        finished: true,
        team_h: 3,
        team_a: 2,
        team_h_score: 3,
        team_a_score: 0,
        team_h_difficulty: 2,
        team_a_difficulty: 5,
      },
      {
        id: 11,
        event: 13,
        kickoff_time: '2026-12-08T19:45:00Z',
        started: true,
        finished: true,
        team_h: 1,
        team_a: 3,
        team_h_score: 1,
        team_a_score: 1,
        team_h_difficulty: 4,
        team_a_difficulty: 4,
      },
    ];

    const previousLiveElements: RawFplLiveElement[] = [
      {
        id: 301, // Haaland played both fixtures
        stats: createLiveStats({
          minutes: 170,
          goals_scored: 2,
          starts: 2,
          bps: 55,
          total_points: 12,
        }),
        explain: [
          {
            fixture: 10,
            stats: [
              { identifier: 'minutes', points: 2, value: 80 },
              { identifier: 'goals_scored', points: 8, value: 2 },
            ],
          },
          {
            fixture: 11,
            stats: [{ identifier: 'minutes', points: 2, value: 90 }],
          },
        ],
      },
    ];

    const result = buildGameweekSchedule({
      gameweek: 14,
      teams: TEAMS,
      elements: ELEMENTS,
      currentFixtures: [],
      previousGameweek: 13,
      previousFixtures,
      previousLiveElements,
    });

    expect(result.previousFixtures[0].homeLineup.starters[0]).toMatchObject({
      name: 'Haaland',
      minutes: 80,
      goals: 2,
      points: 10,
    });
    expect(result.previousFixtures[1].awayLineup.starters[0]).toMatchObject({
      name: 'Haaland',
      minutes: 90,
      goals: 0,
      points: 2,
    });
  });
});
