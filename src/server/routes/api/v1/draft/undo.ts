import { defineEventHandler, readBody, createError } from 'h3';
import { supabase, CURRENT_SEASON } from '../../../../supabase';
import {
  DraftOwner,
  findLastPick,
  getCurrentTurn,
  normalizeDraftOwner,
  resolveFirstPickOwner,
} from '../../../../utils/draft-turn';

export interface UndoPickModel {
  gameweek: number;
  owner: DraftOwner;
  pickId?: number;
}

export default defineEventHandler(async (event) => {
  const body = await readBody<UndoPickModel>(event);
  const gameweek = Number(body?.gameweek);
  const normalizedOwner = normalizeDraftOwner(body?.owner);
  const requestedPickId =
    body?.pickId !== undefined && body?.pickId !== null ? Number(body.pickId) : undefined;

  if (!Number.isInteger(gameweek) || gameweek <= 0 || !normalizedOwner) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Valid gameweek and owner are required',
    });
  }

  if (requestedPickId !== undefined && (!Number.isInteger(requestedPickId) || requestedPickId <= 0)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid pickId',
    });
  }

  const { data: gws, error: gwError } = await supabase
    .from('gameweeks')
    .select('*')
    .eq('season', CURRENT_SEASON)
    .order('gameweek', { ascending: false })
    .limit(2);

  if (gwError) {
    throw createError({ statusCode: 500, statusMessage: gwError.message });
  }

  if (!gws || gws.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No active draft found' });
  }

  const latestGw = gws[0];
  if (latestGw.gameweek !== gameweek) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Can only undo picks in the active gameweek',
    });
  }

  if (latestGw.is_processed) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Gameweek is already processed',
    });
  }

  const { data: picks, error: picksError } = await supabase
    .from('picks')
    .select('*')
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', latestGw.gameweek);

  if (picksError) {
    throw createError({ statusCode: 500, statusMessage: picksError.message });
  }

  const picksCount = picks?.length ?? 0;
  if (picksCount === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No picks to undo' });
  }

  if (picksCount >= 22) {
    throw createError({ statusCode: 400, statusMessage: 'Draft is already completed' });
  }

  const previousGameweek = gws.length > 1 ? gws[1].gameweek : null;
  const firstPickOwner = await resolveFirstPickOwner(latestGw.gameweek, previousGameweek);
  const currentTurn = getCurrentTurn(firstPickOwner, picksCount);

  if (currentTurn === normalizedOwner) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Cannot undo: it is already your turn',
    });
  }

  const lastPick = findLastPick(picks);
  if (!lastPick) {
    throw createError({ statusCode: 400, statusMessage: 'No picks to undo' });
  }

  if (normalizeDraftOwner(lastPick.owner) !== normalizedOwner) {
    throw createError({
      statusCode: 403,
      statusMessage: 'You can only undo your own last pick',
    });
  }

  if (requestedPickId !== undefined && lastPick.id !== requestedPickId) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Last pick has changed, cannot undo',
    });
  }

  const { data: deletedPick, error: deleteError } = await supabase
    .from('picks')
    .delete()
    .eq('id', lastPick.id)
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', latestGw.gameweek)
    .eq('owner', lastPick.owner)
    .select()
    .maybeSingle();

  if (deleteError) {
    throw createError({ statusCode: 500, statusMessage: deleteError.message });
  }

  if (!deletedPick) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Pick was already undone',
    });
  }

  return {
    success: true,
    undonePick: deletedPick,
  };
});
