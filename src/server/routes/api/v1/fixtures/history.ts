import { defineEventHandler, getQuery, createError, setResponseHeader } from 'h3';
import type { GameweekHistoryResponse } from '../../../../utils/fpl-fixtures';
import { getGameweekHistoryFixtures } from '../../../../utils/fpl-fixtures-server';

export default defineEventHandler(async (event): Promise<GameweekHistoryResponse> => {
  const query = getQuery(event);
  const rawGw = Number(query['gameweek']);

  if (!Number.isInteger(rawGw) || rawGw < 1 || rawGw > 38) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Valid gameweek parameter (1-38) is required',
    });
  }

  try {
    const fixtures = await getGameweekHistoryFixtures(rawGw);
    setResponseHeader(event, 'Cache-Control', 'public, max-age=300');
    return {
      gameweek: rawGw,
      fixtures,
    };
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err?.statusCode) throw error;
    throw createError({
      statusCode: 500,
      statusMessage: err?.message || 'Failed to fetch EPL gameweek history',
    });
  }
});
