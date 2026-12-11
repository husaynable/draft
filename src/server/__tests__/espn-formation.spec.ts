import { describe, expect, it } from 'vitest';
import {
  findMatchingEspnEvent,
  mapEspnPosition,
  mergeFormationIntoLineup,
  parseEspnMatchFormations,
  type EspnScoreboardEvent,
  type EspnTeamRoster,
} from '../utils/espn-formation';
import type { FixtureTeamLineup } from '../utils/fpl-fixtures';

describe('espn-formation utilities', () => {
  it('matches ESPN events across FPL/ESPN abbreviation differences (MCI/MNC, MUN/MAN)', () => {
    const events: EspnScoreboardEvent[] = [
      {
        id: '401879214',
        competitions: [
          {
            competitors: [
              { homeAway: 'home', team: { abbreviation: 'BRE', displayName: 'Brentford' } },
              { homeAway: 'away', team: { abbreviation: 'MNC', displayName: 'Manchester City' } },
            ],
          },
        ],
      },
      {
        id: '401879210',
        competitions: [
          {
            competitors: [
              { homeAway: 'home', team: { abbreviation: 'MAN', displayName: 'Manchester United' } },
              { homeAway: 'away', team: { abbreviation: 'ARS', displayName: 'Arsenal' } },
            ],
          },
        ],
      },
    ];

    expect(findMatchingEspnEvent(events, 'BRE', 'MCI', 'Brentford', 'Man City')?.id).toBe(
      '401879214',
    );
    expect(findMatchingEspnEvent(events, 'MUN', 'ARS', 'Man Utd', 'Arsenal')?.id).toBe(
      '401879210',
    );
  });

  it('maps ESPN abbreviations accurately including 4-2-3-1 double-pivot slots', () => {
    expect(mapEspnPosition('G', '4-2-3-1', '1')).toBe('GK');
    expect(mapEspnPosition('CD-L', '4-2-3-1', '6')).toBe('CB');
    expect(mapEspnPosition('LB', '4-2-3-1', '3')).toBe('LB');
    expect(mapEspnPosition('RB', '4-2-3-1', '2')).toBe('RB');
    expect(mapEspnPosition('LM', '4-2-3-1', '4')).toBe('DM');
    expect(mapEspnPosition('RM', '4-2-3-1', '8')).toBe('DM');
    expect(mapEspnPosition('LM', '4-4-2', '11')).toBe('LM');
    expect(mapEspnPosition('AM-L', '4-2-3-1', '11')).toBe('LW');
    expect(mapEspnPosition('AM-R', '4-2-3-1', '7')).toBe('RW');
    expect(mapEspnPosition('AM', '4-2-3-1', '10')).toBe('AM');
    expect(mapEspnPosition('F', '4-2-3-1', '9')).toBe('ST');
  });

  it('parses ESPN rosters and merges matchday positions & formation onto FPL lineup starters', () => {
    const rosters: EspnTeamRoster[] = [
      {
        homeAway: 'home',
        formation: '4-2-3-1',
        roster: [
          {
            starter: true,
            formationPlace: '3',
            position: { abbreviation: 'LB' },
            athlete: { displayName: 'Jurriën Timber', lastName: 'Timber' },
          },
          {
            starter: true,
            formationPlace: '8',
            position: { abbreviation: 'RM' },
            athlete: { displayName: 'Moisés Caicedo', lastName: 'Caicedo' },
          },
          {
            starter: true,
            formationPlace: '7',
            position: { abbreviation: 'AM-R' },
            athlete: { displayName: 'Cole Palmer', lastName: 'Palmer' },
          },
        ],
      },
    ];

    const parsed = parseEspnMatchFormations(rosters);
    expect(parsed.home?.formation).toBe('4-2-3-1');

    const baseLineup: FixtureTeamLineup = {
      starters: [
        {
          fantasyId: 1,
          name: 'Timber',
          fullName: 'Jurrien Timber',
          photoUrl: '',
          position: 'RB',
          positionGroup: 'DEF',
          positions: ['RB', 'CB'],
          minutes: 90,
          starts: 1,
          points: 6,
          goals: 0,
          assists: 0,
          cleanSheets: 1,
          saves: 0,
          yellowCards: 0,
          redCards: 0,
          bonus: 0,
          bps: 25,
          ictIndex: '3.2',
          expectedGoals: '0.05',
          expectedAssists: '0.10',
        },
        {
          fantasyId: 2,
          name: 'Caicedo',
          fullName: 'Moises Caicedo',
          photoUrl: '',
          position: 'CM',
          positionGroup: 'MID',
          positions: ['DM', 'CM'],
          minutes: 90,
          starts: 1,
          points: 4,
          goals: 0,
          assists: 0,
          cleanSheets: 1,
          saves: 0,
          yellowCards: 0,
          redCards: 0,
          bonus: 0,
          bps: 22,
          ictIndex: '4.1',
          expectedGoals: '0.08',
          expectedAssists: '0.12',
        },
        {
          fantasyId: 3,
          name: 'Palmer',
          fullName: 'Cole Palmer',
          photoUrl: '',
          position: 'AM',
          positionGroup: 'MID',
          positions: ['AM', 'RW'],
          minutes: 90,
          starts: 1,
          points: 11,
          goals: 1,
          assists: 1,
          cleanSheets: 1,
          saves: 0,
          yellowCards: 0,
          redCards: 0,
          bonus: 3,
          bps: 42,
          ictIndex: '13.5',
          expectedGoals: '0.62',
          expectedAssists: '0.35',
        },
      ],
      subs: [],
    };

    const merged = mergeFormationIntoLineup(baseLineup, parsed.home);
    expect(merged.formation).toBe('4-2-3-1');
    expect(merged.starters[0].position).toBe('LB');
    expect(merged.starters[0].positionGroup).toBe('DEF');
    expect(merged.starters[1].position).toBe('DM');
    expect(merged.starters[1].positionGroup).toBe('MID');
    expect(merged.starters[2].position).toBe('RW');
    expect(merged.starters[2].positionGroup).toBe('FWD');
  });
});
