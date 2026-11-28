import { defineEventHandler, createError, setResponseHeader } from 'h3';
import { supabase, CURRENT_SEASON } from '../../../../supabase';
import {
  DraftOwner,
  findLastPick,
  getCurrentTurn,
  normalizeDraftOwner,
  resolveFirstPickOwner,
} from '../../../../utils/draft-turn';

export interface LastPickSummary {
  id: number;
  owner: DraftOwner;
  player: string;
  club: string;
  position: string;
  price: number;
  pick_order: number;
}

export type DraftState =
  | {
      isActive: true;
      gameweek: number | null;
      currentTurn: DraftOwner | null;
      husBudget: number;
      saidhusBudget: number;
      picksCount: number;
      lastPick?: LastPickSummary | null;
    }
  | {
      isActive: false;
      gameweek: number | null;
      currentTurn: DraftOwner | null;
      husBudgetLeft: number;
      saidhusBudgetLeft: number;
      picksCount: number;
      lastPick?: LastPickSummary | null;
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
      lastPick: null,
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

  const initialHusBudget =
    latestGw.hus_budget !== null &&
    latestGw.hus_budget !== undefined &&
    !Number.isNaN(Number(latestGw.hus_budget))
      ? Number(latestGw.hus_budget)
      : 300;
  const initialSaidhusBudget =
    latestGw.saidhus_budget !== null &&
    latestGw.saidhus_budget !== undefined &&
    !Number.isNaN(Number(latestGw.saidhus_budget))
      ? Number(latestGw.saidhus_budget)
      : 300;

  if (!isActive) {
    return {
      isActive: false,
      gameweek: latestGw.gameweek,
      currentTurn: null,
      husBudgetLeft: Number((initialHusBudget - husSpent).toFixed(2)),
      saidhusBudgetLeft: Number((initialSaidhusBudget - saidhusSpent).toFixed(2)),
      picksCount: 22,
      lastPick: null,
    };
  }

  const previousGameweek = gws.length > 1 ? gws[1].gameweek : null;
  const firstPickOwner = await resolveFirstPickOwner(latestGw.gameweek, previousGameweek);
  const currentTurn = getCurrentTurn(firstPickOwner, picksCount);

  const latestPickRow = findLastPick(picks);
  const latestPickOwner = normalizeDraftOwner(latestPickRow?.owner);
  const lastPick: LastPickSummary | null =
    latestPickRow && latestPickOwner
      ? {
          id: latestPickRow.id,
          owner: latestPickOwner,
          player: latestPickRow.player,
          club: latestPickRow.club,
          position: latestPickRow.position,
          price: Number(latestPickRow.price || 0),
          pick_order: latestPickRow.pick_order,
        }
      : null;

  return {
    isActive: true,
    gameweek: latestGw.gameweek,
    currentTurn,
    husBudget: Number((initialHusBudget - husSpent).toFixed(2)),
    saidhusBudget: Number((initialSaidhusBudget - saidhusSpent).toFixed(2)),
    picksCount,
    lastPick,
  };
});
