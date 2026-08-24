import { defineEventHandler, createError, getHeader } from 'h3';
import { supabase } from '../../../supabase';

export default defineEventHandler(async (event) => {
  // Optional security check: if CRON_SECRET is set on Vercel, verify authorization header
  const cronSecret = process.env['CRON_SECRET'];
  if (cronSecret) {
    const authHeader = getHeader(event, 'authorization');
    if (authHeader !== `Bearer ${cronSecret}`) {
      throw createError({
        statusCode: 401,
        statusMessage: 'Unauthorized',
      });
    }
  }

  const start = Date.now();
  const { data, error } = await supabase.from('gameweeks').select('gameweek').limit(1);

  if (error) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  return {
    status: 'ok',
    message: 'Supabase database pinged successfully',
    timestamp: new Date().toISOString(),
    durationMs: Date.now() - start,
    rows: data?.length ?? 0,
  };
});
