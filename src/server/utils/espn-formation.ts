import {
  resolvePositionGroup,
  type FixturePlayerStat,
  type FixtureTeamLineup,
} from './fpl-fixtures';

export interface EspnScoreboardEvent {
  id: string;
  date?: string;
  competitions?: {
    competitors?: {
      homeAway?: string;
      team?: {
        abbreviation?: string;
        displayName?: string;
        shortDisplayName?: string;
      };
    }[];
  }[];
}

export interface EspnRosterEntry {
  starter?: boolean;
  formationPlace?: string;
  position?: {
    abbreviation?: string;
    displayName?: string;
  };
  athlete?: {
    displayName?: string;
    shortName?: string;
    fullName?: string;
    lastName?: string;
  };
}

export interface EspnTeamRoster {
  homeAway?: string;
  formation?: string;
  team?: {
    abbreviation?: string;
    displayName?: string;
  };
  roster?: EspnRosterEntry[];
}

export interface MatchFormationSlot {
  displayName: string;
  lastName: string;
  position: string;
  formationPlace: number | null;
}

export interface TeamMatchFormation {
  formation: string | null;
  slots: MatchFormationSlot[];
}

export interface MatchFormationResponse {
  home: TeamMatchFormation | null;
  away: TeamMatchFormation | null;
}

const ABBR_ALIASES: Record<string, string[]> = {
  MCI: ['MNC', 'MCI', 'MAN CITY', 'MANCHESTER CITY'],
  MUN: ['MAN', 'MUN', 'MAN UTD', 'MANCHESTER UNITED'],
  NFO: ['NFO', 'NOTTM FOREST', 'NOTTINGHAM FOREST'],
  TOT: ['TOT', 'SPURS', 'TOTTENHAM', 'TOTTENHAM HOTSPUR'],
  NEW: ['NEW', 'NEWCASTLE', 'NEWCASTLE UNITED'],
  WHU: ['WHU', 'WEST HAM', 'WEST HAM UNITED'],
  WOL: ['WOL', 'WOLVES', 'WOLVERHAMPTON'],
  BHA: ['BHA', 'BRIGHTON'],
  AVL: ['AVL', 'ASTON VILLA'],
  CRY: ['CRY', 'CRYSTAL PALACE'],
  BOU: ['BOU', 'BOURNEMOUTH', 'AFC BOURNEMOUTH'],
  IPS: ['IPS', 'IPSWICH', 'IPSWICH TOWN'],
  LEI: ['LEI', 'LEICESTER', 'LEICESTER CITY'],
  LEE: ['LEE', 'LEEDS', 'LEEDS UNITED'],
  SOU: ['SOU', 'SOUTHAMPTON'],
  SUN: ['SUN', 'SUNDERLAND'],
  COV: ['COV', 'COVENTRY', 'COVENTRY CITY'],
  HUL: ['HUL', 'HULL', 'HULL CITY'],
  BUR: ['BUR', 'BURNLEY'],
};

export function normalizeMatchText(str: string | null | undefined): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ø/gi, 'o')
    .replace(/æ/gi, 'ae')
    .replace(/œ/gi, 'oe')
    .replace(/ß/g, 'ss')
    .replace(/đ/g, 'd')
    .replace(/ł/g, 'l')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/[^a-z0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function teamMatches(
  espnTeam: { abbreviation?: string; displayName?: string; shortDisplayName?: string } | undefined,
  shortName: string,
  fullName: string,
): boolean {
  if (!espnTeam) return false;
  const targetShort = shortName.trim().toUpperCase();
  const targetFullNorm = normalizeMatchText(fullName);
  const espnAbbr = (espnTeam.abbreviation || '').trim().toUpperCase();
  const espnFullNorm = normalizeMatchText(espnTeam.displayName);
  const espnShortNorm = normalizeMatchText(espnTeam.shortDisplayName);

  if (targetShort && espnAbbr === targetShort) return true;
  if (targetFullNorm && (espnFullNorm === targetFullNorm || espnShortNorm === targetFullNorm)) {
    return true;
  }
  if (
    targetFullNorm &&
    espnFullNorm &&
    (espnFullNorm.includes(targetFullNorm) || targetFullNorm.includes(espnFullNorm))
  ) {
    return true;
  }

  const aliases = ABBR_ALIASES[targetShort] ?? [];
  for (const alias of aliases) {
    const aliasUpper = alias.toUpperCase();
    const aliasNorm = normalizeMatchText(alias);
    if (espnAbbr === aliasUpper || espnFullNorm.includes(aliasNorm)) {
      return true;
    }
  }

  return false;
}

export function findMatchingEspnEvent(
  events: EspnScoreboardEvent[],
  homeShort: string,
  awayShort: string,
  homeName: string,
  awayName: string,
): EspnScoreboardEvent | null {
  for (const event of events) {
    const competitors = event.competitions?.[0]?.competitors ?? [];
    const home = competitors.find((c) => c.homeAway === 'home')?.team;
    const away = competitors.find((c) => c.homeAway === 'away')?.team;
    if (
      teamMatches(home, homeShort, homeName) &&
      teamMatches(away, awayShort, awayName)
    ) {
      return event;
    }
  }
  return null;
}

/**
 * Maps ESPN's soccer position abbreviation + formation context into our app's exact position taxonomy
 * (GK, LB, LWB, CB, RB, RWB, DM, CM, LM, RM, LW, AM, RW, CF, ST).
 */
export function mapEspnPosition(
  espnAbbr: string | undefined,
  formation?: string | null,
  formationPlace?: string | null,
): string {
  const code = (espnAbbr || '').trim().toUpperCase();
  const cleanFormation = (formation || '').trim();
  const place = Number(formationPlace || '');

  switch (code) {
    case 'G':
    case 'GK':
      return 'GK';
    case 'LB':
      return 'LB';
    case 'LWB':
      return 'LWB';
    case 'RB':
      return 'RB';
    case 'RWB':
      return 'RWB';
    case 'CD':
    case 'CD-L':
    case 'CD-R':
    case 'CB':
    case 'D':
    case 'SW':
      return 'CB';
    case 'CDM':
    case 'DM':
    case 'DM-L':
    case 'DM-R':
    case 'LDM':
    case 'RDM':
      return 'DM';
    case 'CM':
    case 'CM-L':
    case 'CM-R':
    case 'LCM':
    case 'RCM':
    case 'M':
      return 'CM';
    case 'LM':
      // In double-pivot shapes (4-2-3-1, 3-4-2-1, 4-2-2-2), ESPN labels the central pivot slots 4/8 as LM/RM
      if (
        (cleanFormation.startsWith('4-2-3-1') ||
          cleanFormation.startsWith('4-2-2-2') ||
          cleanFormation.startsWith('3-4-2-1')) &&
        (place === 4 || place === 8)
      ) {
        return 'DM';
      }
      return 'LM';
    case 'RM':
      if (
        (cleanFormation.startsWith('4-2-3-1') ||
          cleanFormation.startsWith('4-2-2-2') ||
          cleanFormation.startsWith('3-4-2-1')) &&
        (place === 4 || place === 8)
      ) {
        return 'DM';
      }
      return 'RM';
    case 'AM':
    case 'CAM':
      return 'AM';
    case 'AM-L':
    case 'LW':
    case 'LF':
    case 'F-L':
      return 'LW';
    case 'AM-R':
    case 'RW':
    case 'RF':
    case 'F-R':
      return 'RW';
    case 'CF':
    case 'CF-L':
    case 'CF-R':
      return 'CF';
    case 'F':
    case 'ST':
    case 'SS':
      return 'ST';
    default:
      return 'CM';
  }
}

export function parseEspnMatchFormations(rosters: EspnTeamRoster[]): MatchFormationResponse {
  const parseTeam = (rosterObj: EspnTeamRoster | undefined): TeamMatchFormation | null => {
    if (!rosterObj) return null;
    const formation = rosterObj.formation?.trim() || null;
    const starters = (rosterObj.roster ?? []).filter((r) => r.starter === true);
    const slots: MatchFormationSlot[] = starters.map((entry) => {
      const displayName =
        entry.athlete?.displayName || entry.athlete?.fullName || entry.athlete?.shortName || '';
      const lastName =
        entry.athlete?.lastName ||
        displayName.split(/\s+/).filter(Boolean).slice(-1)[0] ||
        '';
      const placeNum = Number(entry.formationPlace);
      return {
        displayName,
        lastName,
        position: mapEspnPosition(entry.position?.abbreviation, formation, entry.formationPlace),
        formationPlace: Number.isFinite(placeNum) && placeNum > 0 ? placeNum : null,
      };
    });

    if (!formation && slots.length === 0) return null;
    return { formation, slots };
  };

  const homeRoster = rosters.find((r) => r.homeAway === 'home');
  const awayRoster = rosters.find((r) => r.homeAway === 'away');

  return {
    home: parseTeam(homeRoster),
    away: parseTeam(awayRoster),
  };
}

function findBestFormationSlot(
  player: FixturePlayerStat,
  slots: MatchFormationSlot[],
  usedIndices: Set<number>,
): { index: number; slot: MatchFormationSlot } | null {
  const fullNorm = normalizeMatchText(player.fullName);
  const webNorm = normalizeMatchText(player.name);
  const fullParts = fullNorm.split(' ').filter(Boolean);
  const playerLast = fullParts.length > 0 ? fullParts[fullParts.length - 1] : webNorm;

  // Pass 1: exact full name match
  for (let i = 0; i < slots.length; i++) {
    if (usedIndices.has(i)) continue;
    const slotFull = normalizeMatchText(slots[i].displayName);
    if (slotFull && (slotFull === fullNorm || slotFull === webNorm)) {
      return { index: i, slot: slots[i] };
    }
  }

  // Pass 2: web_name contained in ESPN displayName or surname match with first initial
  for (let i = 0; i < slots.length; i++) {
    if (usedIndices.has(i)) continue;
    const slotFull = normalizeMatchText(slots[i].displayName);
    const slotLast = normalizeMatchText(slots[i].lastName);
    if (webNorm.length >= 3 && (slotFull.includes(webNorm) || slotLast === webNorm)) {
      return { index: i, slot: slots[i] };
    }
    if (playerLast.length >= 3 && slotLast === playerLast) {
      return { index: i, slot: slots[i] };
    }
  }

  return null;
}

/**
 * Overlays official matchday formation & per-starter positions onto an existing FPL/DB lineup.
 */
export function mergeFormationIntoLineup(
  lineup: FixtureTeamLineup,
  teamFormation: TeamMatchFormation | null | undefined,
): FixtureTeamLineup {
  if (!teamFormation) return lineup;

  const usedIndices = new Set<number>();
  const enrichedStarters = lineup.starters.map((player) => {
    const match = findBestFormationSlot(player, teamFormation.slots, usedIndices);
    if (!match) return player;
    usedIndices.add(match.index);
    return {
      ...player,
      position: match.slot.position,
      positionGroup: resolvePositionGroup(match.slot.position, player.positionGroup),
    };
  });

  return {
    formation: teamFormation.formation ?? lineup.formation ?? null,
    starters: enrichedStarters,
    subs: lineup.subs,
  };
}
