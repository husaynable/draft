import {
  defineEventHandler,
  getQuery,
  createError,
  setResponseHeader,
  EventHandlerRequest,
} from 'h3';
import { supabase } from '../../../supabase';

export interface PicksModel {
  gameweek: number;
  owner: string;
  points: number;
  name: string;
  club: string;
  photo_url: string;
  position: string;
  price: number;
  pick_order: number;
  is_captain: boolean;
}

export default defineEventHandler<EventHandlerRequest, Promise<PicksModel[]>>(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store');

  const query = getQuery(event);
  const gameweek = Number(query['gameweek']);

  if (!gameweek) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Gameweek parameter is required',
    });
  }

  const { data, error } = await supabase
    .from('all_results_v2')
    .select('*')
    .eq('gameweek', gameweek);

  if (error) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  return data as PicksModel[];
});
