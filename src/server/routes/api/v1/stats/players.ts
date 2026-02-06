import { defineEventHandler, createError, getQuery } from 'h3';
import { supabase } from '../../../../supabase';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const owner = query['owner'] as string | undefined;
  const pageSize = (query['pageSize'] as number | undefined) ?? 20;
  const page = (query['page'] as number | undefined) ?? 1;
  const sort = (query['sort'] as string | undefined) ?? 'points';
  const order = (query['order'] as string | undefined) ?? 'desc';

  let dbQuery;

  if (owner && owner !== 'all') {
    dbQuery = supabase.from('player_stats_by_owner').select('*').eq('owner', owner);
  } else {
    dbQuery = supabase.from('player_stats').select('*');
  }

  const { data, error } = await dbQuery
    .order(sort, { ascending: order === 'asc' })
    .range((page - 1) * pageSize, page * pageSize);

  if (error) {
    console.error(error);
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  return data;
});
