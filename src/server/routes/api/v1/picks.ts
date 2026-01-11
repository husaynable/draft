import { defineEventHandler, getQuery, createError } from 'h3';
import { supabase } from '../../../supabase';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const gameweek = Number(query['gameweek']);

  if (!gameweek) {
     throw createError({
      statusCode: 400,
      statusMessage: 'Gameweek parameter is required',
    });
  }

  const { data, error } = await supabase
    .from('results')
    .select('*, players(photo_url, club)')
    .eq('gameweek', gameweek);

  if (error) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  return data;
});
