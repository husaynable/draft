import { defineEventHandler, getQuery, createError } from 'h3';
import { supabase, CURRENT_SEASON } from '../../../../supabase';
import tmPrices from '../../../../../../public/tm-market-values.json';

interface TmInfo {
  market_value_m: number;
  formatted: string;
  tm_name: string;
}

const tmRecord = tmPrices as Record<string, TmInfo>;

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const searchTerm = query['q'] as string;

  if (!searchTerm || searchTerm.length < 2) {
    return [];
  }

  const { data, error } = await supabase.rpc('search_players', {
    search_term: searchTerm.trim(),
    season_param: CURRENT_SEASON,
  });

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message });
  }

  return (data || []).map((player) => {
    const tm = player.fantasy_id ? tmRecord[String(player.fantasy_id)] : null;
    return {
      ...player,
      market_value: tm ? tm.market_value_m : null,
      tm_formatted: tm ? tm.formatted : null,
    };
  });
});
