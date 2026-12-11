export interface RawFplTeam {
  id: number;
  code: number;
  name: string;
  short_name: string;
}

export interface RawFplElement {
  id: number;
  first_name: string;
  second_name: string;
  web_name: string;
  team: number;
  element_type: number;
  photo: string;
}

export interface RawFplFixture {
  id: number;
  event: number | null;
  kickoff_time: string | null;
  started: boolean | null;
  finished: boolean;
  finished_provisional?: boolean;
  team_h: number;
  team_a: number;
  team_h_score: number | null;
  team_a_score: number | null;
  team_h_difficulty: number;
  team_a_difficulty: number;
}

export interface RawFplLiveStatBlock {
  minutes: number;
  goals_scored: number;
  assists: number;
  clean_sheets: number;
  goals_conceded: number;
  own_goals: number;
  penalties_saved: number;
  penalties_missed: number;
  yellow_cards: number;
  red_cards: number;
  saves: number;
  bonus: number;
  bps: number;
  ict_index: string;
  starts: number;
  expected_goals: string;
  expected_assists: string;
  total_points: number;
}

export interface RawFplLiveExplainStat {
  identifier: string;
  points: number;
  value: number;
}

export interface RawFplLiveExplain {
  fixture: number;
  stats: RawFplLiveExplainStat[];
}

export interface RawFplLiveElement {
  id: number;
  stats: RawFplLiveStatBlock;
  explain?: RawFplLiveExplain[];
}

export interface DbPlayerPositionInfo {
  fantasyId: number;
  positions: string[];
  name?: string;
  photoUrl?: string | null;
}

export interface FixtureTeamInfo {
  id: number;
  code: number;
  name: string;
  shortName: string;
  badgeUrl: string;
}

export interface ClubFixtureTag {
  fixtureId: number;
  opponentShortName: string;
  opponentName: string;
  isHome: boolean;
  difficulty: number;
  kickoffTime: string | null;
}

export interface CurrentGameweekFixture {
  id: number;
  kickoffTime: string | null;
  started: boolean;
  finished: boolean;
  homeTeam: FixtureTeamInfo;
  awayTeam: FixtureTeamInfo;
  homeScore: number | null;
  awayScore: number | null;
  homeDifficulty: number;
  awayDifficulty: number;
}

export type FplPositionCode = 'GK' | 'DEF' | 'MID' | 'FWD';

export interface FixturePlayerStat {
  fantasyId: number;
  name: string;
  fullName: string;
  photoUrl: string;
  /** Exact tactical position (e.g. LB, CB, RW, AM, ST) from DB/matchday, falling back to GK/DEF/MID/FWD */
  position: string;
  positionGroup: FplPositionCode;
  positions: string[];
  minutes: number;
  starts: number;
  points: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  saves: number;
  yellowCards: number;
  redCards: number;
  bonus: number;
  bps: number;
  ictIndex: string;
  expectedGoals: string;
  expectedAssists: string;
}

export interface FixtureTeamLineup {
  formation?: string | null;
  starters: FixturePlayerStat[];
  subs: FixturePlayerStat[];
}

export interface PreviousGameweekFixture {
  id: number;
  kickoffTime: string | null;
  started: boolean;
  finished: boolean;
  homeTeam: FixtureTeamInfo;
  awayTeam: FixtureTeamInfo;
  homeScore: number | null;
  awayScore: number | null;
  homeLineup: FixtureTeamLineup;
  awayLineup: FixtureTeamLineup;
}

export interface GameweekScheduleResponse {
  gameweek: number;
  currentFixtures: CurrentGameweekFixture[];
  fixtureByClub: Record<string, ClubFixtureTag[]>;
  previousGameweek: number | null;
  /** Up to 5 previous gameweeks in descending order, e.g. [13, 12, 11, 10, 9] */
  previousGameweeks: number[];
  previousFixtures: PreviousGameweekFixture[];
}

export interface GameweekHistoryResponse {
  gameweek: number;
  fixtures: PreviousGameweekFixture[];
}

const ELEMENT_TYPE_MAP: Record<number, FplPositionCode> = {
  1: 'GK',
  2: 'DEF',
  3: 'MID',
  4: 'FWD',
};

const EXACT_POSITION_SORT_ORDER: Record<string, number> = {
  GK: 1,
  LB: 2,
  LWB: 2.5,
  CB: 3,
  DEF: 3.5,
  RB: 4,
  RWB: 4.5,
  DM: 5,
  CDM: 5.5,
  LM: 6,
  CM: 7,
  MID: 7.5,
  RM: 8,
  LW: 9,
  AM: 10,
  CAM: 10.5,
  RW: 11,
  CF: 12,
  SS: 12.5,
  ST: 13,
  FWD: 13.5,
};

export function getPreviousGameweekNumbers(gameweek: number, maxCount = 5): number[] {
  const result: number[] = [];
  for (let offset = 1; offset <= maxCount; offset++) {
    const prev = gameweek - offset;
    if (prev >= 1) {
      result.push(prev);
    }
  }
  return result;
}

export function resolvePositionGroup(position: string, fallback: FplPositionCode): FplPositionCode {
  const norm = (position || '').trim().toUpperCase();
  if (norm === 'GK') return 'GK';
  if (['LB', 'LWB', 'CB', 'RB', 'RWB', 'DEF'].includes(norm)) return 'DEF';
  if (['DM', 'CDM', 'LM', 'CM', 'RM', 'AM', 'CAM', 'MID'].includes(norm)) return 'MID';
  if (['LW', 'RW', 'CF', 'SS', 'ST', 'FWD'].includes(norm)) return 'FWD';
  return fallback;
}

function buildPhotoUrl(photo: string): string {
  const photoId = (photo || '').replace(/\.(jpg|jpeg|png)$/i, '').replace(/^p/i, '');
  if (!photoId) return '';
  return `https://resources.premierleague.com/premierleague25/photos/players/110x140/${photoId}.png`;
}

function buildTeamInfo(team: RawFplTeam | undefined, fallbackId: number): FixtureTeamInfo {
  if (!team) {
    return {
      id: fallbackId,
      code: 0,
      name: `Team ${fallbackId}`,
      shortName: `T${fallbackId}`,
      badgeUrl: '',
    };
  }
  return {
    id: team.id,
    code: team.code,
    name: team.name,
    shortName: team.short_name,
    badgeUrl: team.code
      ? `https://resources.premierleague.com/premierleague/badges/70/t${team.code}.png`
      : '',
  };
}

function compareKickoff(
  a: { kickoffTime: string | null; id: number },
  b: { kickoffTime: string | null; id: number },
): number {
  if (a.kickoffTime && b.kickoffTime) {
    const diff = Date.parse(a.kickoffTime) - Date.parse(b.kickoffTime);
    if (!Number.isNaN(diff) && diff !== 0) return diff;
  } else if (a.kickoffTime && !b.kickoffTime) {
    return -1;
  } else if (!a.kickoffTime && b.kickoffTime) {
    return 1;
  }
  return a.id - b.id;
}

function sortLineupPlayers(players: FixturePlayerStat[]): FixturePlayerStat[] {
  return [...players].sort((a, b) => {
    const posA = EXACT_POSITION_SORT_ORDER[a.position.toUpperCase()] ?? 99;
    const posB = EXACT_POSITION_SORT_ORDER[b.position.toUpperCase()] ?? 99;
    return (
      posA - posB ||
      b.points - a.points ||
      b.bps - a.bps ||
      b.minutes - a.minutes ||
      a.name.localeCompare(b.name)
    );
  });
}

function buildPlayerStatForFixture(
  element: RawFplElement,
  live: RawFplLiveElement,
  fixtureId: number,
  dbPlayer: DbPlayerPositionInfo | undefined,
): FixturePlayerStat | null {
  const explainList = Array.isArray(live.explain) ? live.explain : [];
  const matchingExplain = explainList.find((e) => e.fixture === fixtureId);

  const isDoubleGw = explainList.length > 1 && matchingExplain !== undefined;

  let minutes = live.stats.minutes ?? 0;
  let points = live.stats.total_points ?? 0;
  let goals = live.stats.goals_scored ?? 0;
  let assists = live.stats.assists ?? 0;
  let cleanSheets = live.stats.clean_sheets ?? 0;
  let saves = live.stats.saves ?? 0;
  let yellowCards = live.stats.yellow_cards ?? 0;
  let redCards = live.stats.red_cards ?? 0;
  let bonus = live.stats.bonus ?? 0;
  let starts = live.stats.starts ?? 0;

  if (isDoubleGw && matchingExplain) {
    const byId = new Map(matchingExplain.stats.map((s) => [s.identifier, s]));
    minutes = byId.get('minutes')?.value ?? 0;
    points = matchingExplain.stats.reduce((sum, s) => sum + (s.points ?? 0), 0);
    goals = byId.get('goals_scored')?.value ?? 0;
    assists = byId.get('assists')?.value ?? 0;
    cleanSheets = byId.get('clean_sheets')?.value ?? 0;
    saves = byId.get('saves')?.value ?? 0;
    yellowCards = byId.get('yellow_cards')?.value ?? 0;
    redCards = byId.get('red_cards')?.value ?? 0;
    bonus = byId.get('bonus')?.value ?? 0;
    starts = starts >= 2 || minutes >= 45 ? 1 : 0;
  }

  if (minutes <= 0 && starts <= 0) {
    return null;
  }

  const fplGroup: FplPositionCode = ELEMENT_TYPE_MAP[element.element_type] ?? 'MID';
  const dbPositions = (dbPlayer?.positions ?? [])
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);
  const exactPosition = dbPositions.length > 0 ? dbPositions[0] : fplGroup;
  const positionGroup = resolvePositionGroup(exactPosition, fplGroup);

  const fullName =
    dbPlayer?.name?.trim() ||
    `${element.first_name || ''} ${element.second_name || ''}`.trim() ||
    element.web_name;

  return {
    fantasyId: element.id,
    name: element.web_name,
    fullName,
    photoUrl: dbPlayer?.photoUrl?.trim() || buildPhotoUrl(element.photo),
    position: exactPosition,
    positionGroup,
    positions: dbPositions,
    minutes,
    starts,
    points,
    goals,
    assists,
    cleanSheets,
    saves,
    yellowCards,
    redCards,
    bonus,
    bps: live.stats.bps ?? 0,
    ictIndex: live.stats.ict_index ?? '0.0',
    expectedGoals: live.stats.expected_goals ?? '0.00',
    expectedAssists: live.stats.expected_assists ?? '0.00',
  };
}

export function buildPreviousGameweekFixtures(params: {
  teams: RawFplTeam[];
  elements: RawFplElement[];
  fixtures: RawFplFixture[];
  liveElements: RawFplLiveElement[];
  playerPositionsByFantasyId?: ReadonlyMap<number, DbPlayerPositionInfo>;
}): PreviousGameweekFixture[] {
  const teamById = new Map<number, RawFplTeam>(params.teams.map((t) => [t.id, t]));
  const elementById = new Map<number, RawFplElement>(params.elements.map((e) => [e.id, e]));
  const dbMap = params.playerPositionsByFantasyId ?? new Map<number, DbPlayerPositionInfo>();

  const liveByFixture = new Map<number, RawFplLiveElement[]>();
  const liveByTeamFallback = new Map<number, RawFplLiveElement[]>();

  for (const liveEl of params.liveElements) {
    const explainList = Array.isArray(liveEl.explain) ? liveEl.explain : [];
    if (explainList.length > 0) {
      for (const exp of explainList) {
        const list = liveByFixture.get(exp.fixture) ?? [];
        list.push(liveEl);
        liveByFixture.set(exp.fixture, list);
      }
    } else if ((liveEl.stats?.minutes ?? 0) > 0 || (liveEl.stats?.starts ?? 0) > 0) {
      const meta = elementById.get(liveEl.id);
      if (meta) {
        const list = liveByTeamFallback.get(meta.team) ?? [];
        list.push(liveEl);
        liveByTeamFallback.set(meta.team, list);
      }
    }
  }

  return params.fixtures
    .map((f) => {
      const homeTeam = buildTeamInfo(teamById.get(f.team_h), f.team_h);
      const awayTeam = buildTeamInfo(teamById.get(f.team_a), f.team_a);

      const matchedLive = liveByFixture.get(f.id) ?? [];
      const seenIds = new Set<number>();
      const candidates: RawFplLiveElement[] = [];

      for (const item of matchedLive) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          candidates.push(item);
        }
      }

      if (candidates.length === 0) {
        for (const teamId of [f.team_h, f.team_a]) {
          for (const item of liveByTeamFallback.get(teamId) ?? []) {
            if (!seenIds.has(item.id)) {
              seenIds.add(item.id);
              candidates.push(item);
            }
          }
        }
      }

      const homeStarters: FixturePlayerStat[] = [];
      const homeSubs: FixturePlayerStat[] = [];
      const awayStarters: FixturePlayerStat[] = [];
      const awaySubs: FixturePlayerStat[] = [];

      for (const liveEl of candidates) {
        const element = elementById.get(liveEl.id);
        if (!element) continue;
        if (element.team !== f.team_h && element.team !== f.team_a) continue;

        const stat = buildPlayerStatForFixture(element, liveEl, f.id, dbMap.get(element.id));
        if (!stat) continue;

        const isHome = element.team === f.team_h;
        if (stat.starts > 0) {
          (isHome ? homeStarters : awayStarters).push(stat);
        } else {
          (isHome ? homeSubs : awaySubs).push(stat);
        }
      }

      return {
        id: f.id,
        kickoffTime: f.kickoff_time,
        started: Boolean(f.started),
        finished: Boolean(f.finished || f.finished_provisional),
        homeTeam,
        awayTeam,
        homeScore: f.team_h_score,
        awayScore: f.team_a_score,
        homeLineup: {
          starters: sortLineupPlayers(homeStarters),
          subs: sortLineupPlayers(homeSubs),
        },
        awayLineup: {
          starters: sortLineupPlayers(awayStarters),
          subs: sortLineupPlayers(awaySubs),
        },
      };
    })
    .sort(compareKickoff);
}

export function buildGameweekSchedule(params: {
  gameweek: number;
  teams: RawFplTeam[];
  elements: RawFplElement[];
  currentFixtures: RawFplFixture[];
  previousGameweek: number | null;
  previousFixtures: RawFplFixture[];
  previousLiveElements: RawFplLiveElement[];
  playerPositionsByFantasyId?: ReadonlyMap<number, DbPlayerPositionInfo>;
}): GameweekScheduleResponse {
  const teamById = new Map<number, RawFplTeam>(params.teams.map((t) => [t.id, t]));

  const currentFixtures: CurrentGameweekFixture[] = params.currentFixtures
    .map((f) => ({
      id: f.id,
      kickoffTime: f.kickoff_time,
      started: Boolean(f.started),
      finished: Boolean(f.finished || f.finished_provisional),
      homeTeam: buildTeamInfo(teamById.get(f.team_h), f.team_h),
      awayTeam: buildTeamInfo(teamById.get(f.team_a), f.team_a),
      homeScore: f.team_h_score,
      awayScore: f.team_a_score,
      homeDifficulty: f.team_h_difficulty ?? 3,
      awayDifficulty: f.team_a_difficulty ?? 3,
    }))
    .sort(compareKickoff);

  const fixtureByClub: Record<string, ClubFixtureTag[]> = {};
  const addClubTag = (team: FixtureTeamInfo, tag: ClubFixtureTag) => {
    const keys = new Set([team.shortName.trim().toUpperCase(), team.name.trim().toUpperCase()]);
    for (const key of keys) {
      if (!key) continue;
      if (!fixtureByClub[key]) {
        fixtureByClub[key] = [];
      }
      fixtureByClub[key].push(tag);
    }
  };

  for (const fix of currentFixtures) {
    addClubTag(fix.homeTeam, {
      fixtureId: fix.id,
      opponentShortName: fix.awayTeam.shortName,
      opponentName: fix.awayTeam.name,
      isHome: true,
      difficulty: fix.homeDifficulty,
      kickoffTime: fix.kickoffTime,
    });
    addClubTag(fix.awayTeam, {
      fixtureId: fix.id,
      opponentShortName: fix.homeTeam.shortName,
      opponentName: fix.homeTeam.name,
      isHome: false,
      difficulty: fix.awayDifficulty,
      kickoffTime: fix.kickoffTime,
    });
  }

  const previousFixtures = buildPreviousGameweekFixtures({
    teams: params.teams,
    elements: params.elements,
    fixtures: params.previousFixtures,
    liveElements: params.previousLiveElements,
    playerPositionsByFantasyId: params.playerPositionsByFantasyId,
  });

  return {
    gameweek: params.gameweek,
    currentFixtures,
    fixtureByClub,
    previousGameweek: params.previousGameweek,
    previousGameweeks: getPreviousGameweekNumbers(params.gameweek, 5),
    previousFixtures,
  };
}
