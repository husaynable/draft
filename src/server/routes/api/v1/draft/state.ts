import { defineEventHandler, createError, setResponseHeader } from 'h3';
import { supabase, CURRENT_SEASON } from '../../../../supabase';

export type DraftState =
  | {
      isActive: true;
      gameweek: number | null;
      currentTurn: 'hus' | 'saidhus' | null;
      husBudget: number;
      saidhusBudget: number;
      picksCount: number;
    }
  | {
      isActive: false;
      gameweek: number | null;
      currentTurn: 'hus' | 'saidhus' | null;
      husBudgetLeft: number;
      saidhusBudgetLeft: number;
      picksCount: number;
    };

export default defineEventHandler(async (event): Promise<DraftState> => {
  setResponseHeader(event, 'Cache-Control', 'no-store');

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
    return {
      isActive: false,
      gameweek: null,
      currentTurn: null,
      husBudgetLeft: 300,
      saidhusBudgetLeft: 300,
      picksCount: 0,
    };
  }

  const latestGw = gws[0];

  const { data: picks, error: picksError } = await supabase
    .from('picks')
    .select('*')
    .eq('season', CURRENT_SEASON)
    .eq('gameweek', latestGw.gameweek)
    .order('pick_order', { ascending: true });

  if (picksError) {
    throw createError({ statusCode: 500, statusMessage: picksError.message });
  }

  const picksCount = picks ? picks.length : 0;

  const isActive = picksCount < 22;

  let husSpent = 0;
  let saidhusSpent = 0;
  if (picks) {
    husSpent = picks.filter((p) => p.owner === 'hus').reduce((sum, p) => sum + (p.price || 0), 0);
    saidhusSpent = picks
      .filter((p) => p.owner === 'saidhus')
      .reduce((sum, p) => sum + (p.price || 0), 0);
  }

  if (!isActive) {
    return {
      isActive: false,
      gameweek: latestGw.gameweek,
      currentTurn: null,
      husBudgetLeft: Number((Number(latestGw.hus_budget || 300) - husSpent).toFixed(2)),
      saidhusBudgetLeft: Number((Number(latestGw.saidhus_budget || 300) - saidhusSpent).toFixed(2)),
      picksCount: 22,
    };
  }

  let firstPickOwner: 'hus' | 'saidhus' = 'hus';

  if (latestGw.gameweek > 1 && gws.length > 1) {
    const { data: prevResults } = await supabase
      .from('all_results_v2')
      .select('owner, points')
      .eq('gameweek', gws[1].gameweek);

    if (prevResults && prevResults.length > 0) {
      const husPoints = prevResults
        .filter((p) => p.owner === 'hus')
        .reduce((sum, p) => sum + (p.points || 0), 0);
      const saidhusPoints = prevResults
        .filter((p) => p.owner === 'saidhus')
        .reduce((sum, p) => sum + (p.points || 0), 0);
      if (saidhusPoints > husPoints) {
        firstPickOwner = 'saidhus';
      }
    }
  }

  const isFirstOwnerTurn = picksCount % 2 === 0;
  const currentTurn = isFirstOwnerTurn
    ? firstPickOwner
    : firstPickOwner === 'hus'
      ? 'saidhus'
      : 'hus';

  const initialHusBudget = Number(latestGw.hus_budget) || 100;
  const initialSaidhusBudget = Number(latestGw.saidhus_budget) || 100;

  return {
    isActive: true,
    gameweek: latestGw.gameweek,
    currentTurn,
    husBudget: Number((initialHusBudget - husSpent).toFixed(2)),
    saidhusBudget: Number((initialSaidhusBudget - saidhusSpent).toFixed(2)),
    picksCount,
  };
});
