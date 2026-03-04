import { defineEventHandler, readBody, createError } from 'h3';
import { supabase } from '../../../../supabase';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const { gameweek, husBudget, saidhusBudget } = body;

  if (!gameweek) {
    throw createError({ statusCode: 400, statusMessage: 'Gameweek is required' });
  }

  const { data, error } = await supabase
    .from('gameweeks')
    .insert({
      gameweek,
      last_gameday: new Date().toISOString(),
      is_processed: false,
      hus_budget: husBudget || 300,
      saidhus_budget: saidhusBudget || 300,
    })
    .select()
    .single();

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message });
  }

  return data;
});
