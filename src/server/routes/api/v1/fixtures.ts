import { defineEventHandler, getQuery, createError, setResponseHeader } from 'h3';
import {
  buildGameweekSchedule,
  getPreviousGameweekNumbers,
  type GameweekScheduleResponse,
  type RawFplFixture,
} from '../../../utils/fpl-fixtures';
import {
  fetchFplJson,
  getDbPlayerPositions,
  getFplBootstrapData,
  getGameweekHistoryFixtures,
} from '../../../utils/fpl-fixtures-server';

interface ScheduleCacheEntry {
  data: GameweekScheduleResponse;
  expiresAt: number;
}

const SCHEDULE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const scheduleCache = new Map<number, ScheduleCacheEntry>();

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

  const previousGameweeks = getPreviousGameweekNumbers(rawGw, 5);
  const previousGameweek = previousGameweeks[0] ?? null;

  try {
    const [bootstrap, playerPositions, currentFixtures, previousFixtures] = await Promise.all([
      getFplBootstrapData(),
      getDbPlayerPositions(),
      fetchFplJson<RawFplFixture[]>(
        `https://fantasy.premierleague.com/api/fixtures/?event=${rawGw}`,
      ),
      previousGameweek ? getGameweekHistoryFixtures(previousGameweek) : Promise.resolve([]),
    ]);

    const baseSchedule = buildGameweekSchedule({
      gameweek: rawGw,
      teams: bootstrap.teams,
      elements: bootstrap.elements,
      currentFixtures: Array.isArray(currentFixtures) ? currentFixtures : [],
      previousGameweek,
      previousFixtures: [],
      previousLiveElements: [],
      playerPositionsByFantasyId: playerPositions,
    });

    const schedule: GameweekScheduleResponse = {
      ...baseSchedule,
      previousGameweek,
      previousGameweeks,
      previousFixtures,
    };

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
