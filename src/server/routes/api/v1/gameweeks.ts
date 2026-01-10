import { defineEventHandler, createError } from 'h3';
import { supabase } from '../../../supabase';

export default defineEventHandler(async (event) => {
  const { data, error } = await supabase
    .from('results')
    .select('gameweek')
    .order('gameweek', { ascending: false });

  if (error) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  const uniqueGws = [...new Set(data.map((d) => d.gameweek))];
  return uniqueGws;
});
