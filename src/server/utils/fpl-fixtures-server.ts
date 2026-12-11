import { createError } from 'h3';
import { CURRENT_SEASON, supabase } from '../supabase';
import {
  buildPreviousGameweekFixtures,
  type DbPlayerPositionInfo,
  type PreviousGameweekFixture,
  type RawFplElement,
  type RawFplFixture,
  type RawFplLiveElement,
  type RawFplTeam,
} from './fpl-fixtures';

export const FPL_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

interface BootstrapCache {
  teams: RawFplTeam[];
  elements: RawFplElement[];
  expiresAt: number;
}

interface PlayerPositionsCache {
  byFantasyId: Map<number, DbPlayerPositionInfo>;
  expiresAt: number;
}

interface HistoryCacheEntry {
  fixtures: PreviousGameweekFixture[];
  expiresAt: number;
}

const BOOTSTRAP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const POSITIONS_TTL_MS = 10 * 60 * 1000; // 10 minutes
const HISTORY_TTL_MS = 10 * 60 * 1000; // 10 minutes

let bootstrapCache: BootstrapCache | null = null;
let positionsCache: PlayerPositionsCache | null = null;
const historyCache = new Map<number, HistoryCacheEntry>();

export async function fetchFplJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: FPL_HEADERS });
  if (!res.ok) {
    throw createError({
      statusCode: res.status,
      statusMessage: `FPL API error (${res.status}): ${res.statusText}`,
    });
  }
  return (await res.json()) as T;
}

export async function getFplBootstrapData(): Promise<{
  teams: RawFplTeam[];
  elements: RawFplElement[];
}> {
  const now = Date.now();
  if (bootstrapCache && bootstrapCache.expiresAt > now) {
    return { teams: bootstrapCache.teams, elements: bootstrapCache.elements };
  }

  const data = await fetchFplJson<{ teams?: RawFplTeam[]; elements?: RawFplElement[] }>(
    'https://fantasy.premierleague.com/api/bootstrap-static/',
  );

  const teams = Array.isArray(data.teams) ? data.teams : [];
  const elements = Array.isArray(data.elements) ? data.elements : [];

  bootstrapCache = {
    teams,
    elements,
    expiresAt: now + BOOTSTRAP_TTL_MS,
  };

  return { teams, elements };
}

export async function getDbPlayerPositions(): Promise<Map<number, DbPlayerPositionInfo>> {
  const now = Date.now();
  if (positionsCache && positionsCache.expiresAt > now) {
    return positionsCache.byFantasyId;
  }

  const byFantasyId = new Map<number, DbPlayerPositionInfo>();
  try {
    const { data, error } = await supabase
      .from('players')
      .select('fantasy_id, positions, name, photo_url')
      .eq('season', CURRENT_SEASON)
      .not('fantasy_id', 'is', null);

    if (!error && Array.isArray(data)) {
      for (const row of data) {
        const fid = Number(row.fantasy_id);
        if (!Number.isInteger(fid) || fid <= 0) continue;
        byFantasyId.set(fid, {
          fantasyId: fid,
          positions: Array.isArray(row.positions) ? row.positions : [],
          name: row.name || undefined,
          photoUrl: row.photo_url ?? null,
        });
      }
    }
  } catch (err) {
    console.warn('Could not load exact player positions from Supabase, using FPL fallback:', err);
  }

  positionsCache = {
    byFantasyId,
    expiresAt: now + POSITIONS_TTL_MS,
  };

  return byFantasyId;
}

export async function getGameweekHistoryFixtures(
  targetGw: number,
): Promise<PreviousGameweekFixture[]> {
  const now = Date.now();
  const cached = historyCache.get(targetGw);
  if (cached && cached.expiresAt > now) {
    return cached.fixtures;
  }

  const [bootstrap, playerPositions, gwFixtures, gwLive] = await Promise.all([
    getFplBootstrapData(),
    getDbPlayerPositions(),
    fetchFplJson<RawFplFixture[]>(
      `https://fantasy.premierleague.com/api/fixtures/?event=${targetGw}`,
    ).catch(() => [] as RawFplFixture[]),
    fetchFplJson<{ elements?: RawFplLiveElement[] }>(
      `https://fantasy.premierleague.com/api/event/${targetGw}/live/`,
    )
      .then((res) => (Array.isArray(res.elements) ? res.elements : []))
      .catch(() => [] as RawFplLiveElement[]),
  ]);

  const fixtures = buildPreviousGameweekFixtures({
    teams: bootstrap.teams,
    elements: bootstrap.elements,
    fixtures: Array.isArray(gwFixtures) ? gwFixtures : [],
    liveElements: gwLive,
    playerPositionsByFantasyId: playerPositions,
  });

  historyCache.set(targetGw, {
    fixtures,
    expiresAt: now + HISTORY_TTL_MS,
  });

  return fixtures;
}
