import { defineEventHandler, createError, getQuery, EventHandlerRequest } from 'h3';
import { supabase } from '../../../../supabase';

interface PlayerStats {
  name: string | null;
  club: string | null;
  photo_url: string | null;
  total_points: number | null;
  total_picks: number | null;
  avg_points: number | null;
}

interface PlayerStatsByOwner extends PlayerStats {
  owner: string | null;
}

interface PlayerStatsResponse {
  players: PlayerStats[];
  total: number | null;
}

interface PlayerStatsByOwnerResponse {
  players: PlayerStatsByOwner[];
  total: number | null;
}

export default defineEventHandler<
  EventHandlerRequest,
  Promise<PlayerStatsResponse | PlayerStatsByOwnerResponse>
>(async (event) => {
  const query = getQuery(event);
  const owner = query['owner'] as string | undefined;
  const pageSize = (query['pageSize'] as number | undefined) ?? 20;
  const page = (query['page'] as number | undefined) ?? 1;
  const sort = (query['sort'] as string | undefined) ?? 'points';
  const order = (query['order'] as string | undefined) ?? 'desc';
  const search = query['search'] as string | undefined;

  let dbQuery;

  if (owner && owner !== 'all') {
    dbQuery = supabase
      .from('player_stats_by_owner')
      .select('*', { count: 'exact' })
      .eq('owner', owner);
  } else {
    dbQuery = supabase.from('player_stats').select('*', { count: 'exact' });
  }

  if (search) {
    dbQuery = dbQuery.ilike('name', `%${search}%`);
  }

  const { data, error, count } = await dbQuery
    .order(sort, { ascending: order === 'asc' })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (error) {
    console.error(error);
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  return {
    players: data,
    total: count,
  };
});
