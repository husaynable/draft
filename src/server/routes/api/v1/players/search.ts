import { defineEventHandler, getQuery, createError } from 'h3';
import { supabase } from '../../../../supabase';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const searchTerm = query['q'] as string;

  if (!searchTerm || searchTerm.length < 2) {
    return [];
  }

  const { data, error } = await supabase
    .from('players')
    .select('*')
    .ilike('name', `%${searchTerm}%`)
    .limit(20);

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message });
  }

  return data;
});
