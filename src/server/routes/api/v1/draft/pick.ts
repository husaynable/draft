import { defineEventHandler, readBody, createError } from 'h3';
import { supabase, CURRENT_SEASON } from '../../../../supabase';
import tmPrices from '../../../../../../public/tm-market-values.json';

interface TmInfo {
  market_value_m: number;
  formatted: string;
  tm_name: string;
}

const tmRecord = tmPrices as Record<string, TmInfo>;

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
    .select('id, owner')
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', gameweek);

  const totalPicks = existingPicks?.length || 0;
  if (totalPicks >= 22) {
    throw createError({ statusCode: 400, statusMessage: 'Draft is full' });
  }

  const ownerPicks = (existingPicks || []).filter((p) => p.owner === owner);
  if (ownerPicks.length >= 11) {
    throw createError({ statusCode: 400, statusMessage: 'Manager team is full (11 players)' });
  }

  const pick_order = ownerPicks.length + 1;

  let pickPrice = typeof price === 'number' ? price : parseFloat(String(price));
  if (isNaN(pickPrice) || pickPrice <= 0) {
    const { data: playerDb } = await supabase
      .from('players')
      .select('fantasy_id')
      .eq('season', CURRENT_SEASON)
      .eq('name', player)
      .single();

    if (playerDb?.fantasy_id && tmRecord[String(playerDb.fantasy_id)]) {
      pickPrice = tmRecord[String(playerDb.fantasy_id)].market_value_m;
    } else {
      pickPrice = 5;
    }
  } else {
    pickPrice = Math.round(pickPrice * 10) / 10;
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
      price: pickPrice,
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
