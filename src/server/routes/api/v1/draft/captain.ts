import { defineEventHandler, readBody, createError } from 'h3';
import { supabase, CURRENT_SEASON } from '../../../../supabase';

export interface CaptainModel {
  gameweek: number;
  owner: 'hus' | 'saidhus';
  player: string;
}

export default defineEventHandler(async (event) => {
  const body = await readBody<CaptainModel>(event);
  const { gameweek, owner, player } = body;

  if (!gameweek || !owner || !player) {
    throw createError({
      statusCode: 400,
      statusMessage: 'gameweek, owner and player are required',
    });
  }

  const { data: teamPicks, error } = await supabase
    .from('picks')
    .select('id, player, is_captain')
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', gameweek)
    .eq('owner', owner);

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message });
  }

  const target = (teamPicks || []).find((pick) => pick.player === player);
  if (!target) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Player not found in this team for the given gameweek',
    });
  }

  const idsToReset = (teamPicks || [])
    .filter((pick) => pick.is_captain && pick.id !== target.id)
    .map((pick) => pick.id);

  if (idsToReset.length > 0) {
    const { error: resetError } = await supabase
      .from('picks')
      .update({ is_captain: false })
      .in('id', idsToReset);

    if (resetError) {
      throw createError({ statusCode: 500, statusMessage: resetError.message });
    }
  }

  if (!target.is_captain) {
    const { error: setError } = await supabase
      .from('picks')
      .update({ is_captain: true })
      .eq('id', target.id);

    if (setError) {
      throw createError({ statusCode: 500, statusMessage: setError.message });
    }
  }

  return { success: true };
});
