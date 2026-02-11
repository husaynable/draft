import { defineEventHandler, createError } from 'h3';
import { supabase } from '../../../supabase';

export default defineEventHandler(async (event) => {
  const { data, error } = await supabase
    .from('all_results_with_gw')
    .select('*');

  if (error) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  return data;
});
