import { defineEventHandler, createError } from 'h3';
import { supabase } from '../../../supabase';

export default defineEventHandler(async (event) => {
  const { data, error } = await supabase
    .from('results')
    .select('*, players(name, club, photo_url)');

  if (error) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  return data;
});
