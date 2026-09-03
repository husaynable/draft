import { defineEventHandler, readBody, createError } from 'h3';
import { supabase, CURRENT_SEASON } from '../../../../supabase';

export interface PickModel {
  gameweek: number;
  owner: 'hus' | 'saidhus';
  player: string;
  club: string;
  position: string;
  price: number;
  is_captain: boolean;
}

export default defineEventHandler(async (event) => {
  const body = await readBody<PickModel>(event);
  const { gameweek, owner, player, club, position, price, is_captain } = body;

  const { data: existingPicks } = await supabase
    .from('picks')
    .select('id')
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', gameweek);

  const pick_order = (existingPicks?.length || 0) + 1;

  if (pick_order > 22) {
    throw createError({ statusCode: 400, statusMessage: 'Draft is full' });
  }

  const { data, error } = await supabase
    .from('picks')
    .insert({
      gameweek,
      season: CURRENT_SEASON,
      owner,
      player,
      club,
      position,
      price,
      is_captain: is_captain || false,
      pick_order,
    })
    .select()
    .single();

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message });
  }

  return data;
});
