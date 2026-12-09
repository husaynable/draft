import { defineEventHandler, getQuery, createError, setResponseHeader } from 'h3';
import {
  buildGameweekSchedule,
  type GameweekScheduleResponse,
  type RawFplElement,
  type RawFplFixture,
  type RawFplLiveElement,
  type RawFplTeam,
} from '../../../utils/fpl-fixtures';

const FPL_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

interface BootstrapCache {
  teams: RawFplTeam[];
  elements: RawFplElement[];
  expiresAt: number;
}

interface ScheduleCacheEntry {
  data: GameweekScheduleResponse;
  expiresAt: number;
}

const BOOTSTRAP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SCHEDULE_TTL_MS = 2 * 60 * 1000; // 2 minutes

let bootstrapCache: BootstrapCache | null = null;
const scheduleCache = new Map<number, ScheduleCacheEntry>();

async function fetchFplJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: FPL_HEADERS });
  if (!res.ok) {
    throw createError({
      statusCode: res.status,
      statusMessage: `FPL API error (${res.status}): ${res.statusText}`,
    });
  }
  return (await res.json()) as T;
}

async function getBootstrapData(): Promise<{ teams: RawFplTeam[]; elements: RawFplElement[] }> {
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

export default defineEventHandler(async (event): Promise<GameweekScheduleResponse> => {
  const query = getQuery(event);
  const rawGw = Number(query['gameweek']);

  if (!Number.isInteger(rawGw) || rawGw < 1 || rawGw > 38) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Valid gameweek parameter (1-38) is required',
    });
  }

  const now = Date.now();
  const cached = scheduleCache.get(rawGw);
  if (cached && cached.expiresAt > now) {
    setResponseHeader(event, 'Cache-Control', 'public, max-age=120');
    return cached.data;
  }

  const previousGameweek = rawGw > 1 ? rawGw - 1 : null;

  try {
    const [bootstrap, currentFixtures, prevFixturesResult, prevLiveResult] = await Promise.all([
      getBootstrapData(),
      fetchFplJson<RawFplFixture[]>(
        `https://fantasy.premierleague.com/api/fixtures/?event=${rawGw}`,
      ),
      previousGameweek
        ? fetchFplJson<RawFplFixture[]>(
            `https://fantasy.premierleague.com/api/fixtures/?event=${previousGameweek}`,
          ).catch(() => [] as RawFplFixture[])
        : Promise.resolve([] as RawFplFixture[]),
      previousGameweek
        ? fetchFplJson<{ elements?: RawFplLiveElement[] }>(
            `https://fantasy.premierleague.com/api/event/${previousGameweek}/live/`,
          )
            .then((res) => (Array.isArray(res.elements) ? res.elements : []))
            .catch(() => [] as RawFplLiveElement[])
        : Promise.resolve([] as RawFplLiveElement[]),
    ]);

    const schedule = buildGameweekSchedule({
      gameweek: rawGw,
      teams: bootstrap.teams,
      elements: bootstrap.elements,
      currentFixtures: Array.isArray(currentFixtures) ? currentFixtures : [],
      previousGameweek,
      previousFixtures: prevFixturesResult,
      previousLiveElements: prevLiveResult,
    });

    scheduleCache.set(rawGw, {
      data: schedule,
      expiresAt: now + SCHEDULE_TTL_MS,
    });

    setResponseHeader(event, 'Cache-Control', 'public, max-age=120');
    return schedule;
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err?.statusCode) throw error;
    throw createError({
      statusCode: 500,
      statusMessage: err?.message || 'Failed to fetch EPL gameweek schedule',
    });
  }
});
