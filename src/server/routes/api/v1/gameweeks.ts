import { defineEventHandler, createError } from 'h3';
import { supabase } from '../../../supabase';

export default defineEventHandler(async () => {
  const { data, error } = await supabase
    .from('all_results_with_gw')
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
