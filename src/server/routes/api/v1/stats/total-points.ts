import { defineEventHandler, createError } from 'h3';
import { supabase } from '../../../../supabase';

export default defineEventHandler(async () => {
  const { data, error } = await supabase.from('results').select('owner, points:points.sum()');

  if (error) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  return data;
});
