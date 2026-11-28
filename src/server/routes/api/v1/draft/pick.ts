import { defineEventHandler, readBody, createError } from 'h3';
import { supabase, CURRENT_SEASON } from '../../../../supabase';
import { sendPickPushNotifications } from '../../../../utils/web-push';
import {
  getCurrentTurn,
  normalizeDraftOwner,
  resolveFirstPickOwner,
} from '../../../../utils/draft-turn';
import tmPrices from '../../../../../../public/tm-market-values.json';

interface TmInfo {
  market_value_m: number;
  formatted: string;
  tm_name: string;
}

const tmRecord = tmPrices as Record<string, TmInfo>;

export const MAX_PLAYERS_PER_CLUB = 3;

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

  const normalizedOwner = normalizeDraftOwner(owner);
  if (!gameweek || !normalizedOwner || !player?.trim() || !position?.trim()) {
    throw createError({
      statusCode: 400,
      statusMessage: 'gameweek, owner, player, and position are required',
    });
  }

  const [{ data: existingPicks, error: existingPicksError }, { data: gws, error: gwError }] =
    await Promise.all([
      supabase
        .from('picks')
        .select('id, owner, player, club, price')
        .eq('season', CURRENT_SEASON)
        .eq('gameweek', gameweek),
      supabase
        .from('gameweeks')
        .select('gameweek, hus_budget, saidhus_budget')
        .eq('season', CURRENT_SEASON)
        .lte('gameweek', gameweek)
        .order('gameweek', { ascending: false })
        .limit(2),
    ]);

  if (existingPicksError) {
    throw createError({ statusCode: 500, statusMessage: existingPicksError.message });
  }
  if (gwError) {
    throw createError({ statusCode: 500, statusMessage: gwError.message });
  }

  const currentGwRow = (gws || []).find((g) => g.gameweek === gameweek);
  if (!currentGwRow) {
    throw createError({ statusCode: 404, statusMessage: `Gameweek ${gameweek} not found` });
  }

  const totalPicks = existingPicks?.length || 0;
  if (totalPicks >= 22) {
    throw createError({ statusCode: 400, statusMessage: 'Draft is full' });
  }

  const ownerPicks = (existingPicks || []).filter(
    (p) => normalizeDraftOwner(p.owner) === normalizedOwner,
  );
  if (ownerPicks.length >= 11) {
    throw createError({ statusCode: 400, statusMessage: 'Manager team is full (11 players)' });
  }

  const previousGameweek = (gws || []).find((g) => g.gameweek < gameweek)?.gameweek ?? null;
  const firstPickOwner = await resolveFirstPickOwner(gameweek, previousGameweek);
  const expectedTurn = getCurrentTurn(firstPickOwner, totalPicks);
  if (expectedTurn !== normalizedOwner) {
    throw createError({
      statusCode: 409,
      statusMessage: `Not your turn: waiting for ${expectedTurn}`,
    });
  }

  const normalizedPlayer = player.trim().toLowerCase();
  const duplicatePick = (existingPicks || []).find(
    (p) => p.player?.trim().toLowerCase() === normalizedPlayer,
  );
  if (duplicatePick) {
    throw createError({
      statusCode: 409,
      statusMessage: `Player ${player.trim()} has already been drafted in this gameweek`,
    });
  }

  const normalizedClub = club?.trim().toLowerCase();
  if (normalizedClub) {
    const sameClubPicksCount = ownerPicks.filter(
      (p) => p.club?.trim().toLowerCase() === normalizedClub,
    ).length;

    if (sameClubPicksCount >= MAX_PLAYERS_PER_CLUB) {
      throw createError({
        statusCode: 400,
        statusMessage: `Maximum ${MAX_PLAYERS_PER_CLUB} players from the same club (${club.trim()}) allowed per team`,
      });
    }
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

  const rawInitialBudget =
    normalizedOwner === 'hus' ? currentGwRow.hus_budget : currentGwRow.saidhus_budget;
  const initialBudget =
    rawInitialBudget !== null &&
    rawInitialBudget !== undefined &&
    !Number.isNaN(Number(rawInitialBudget))
      ? Number(rawInitialBudget)
      : 300;
  const ownerSpent = ownerPicks.reduce((sum, p) => sum + (Number(p.price) || 0), 0);
  const remainingBudget = Number((initialBudget - ownerSpent).toFixed(2));

  if (pickPrice > remainingBudget) {
    throw createError({
      statusCode: 400,
      statusMessage: `Insufficient budget (${remainingBudget}m left, costs ${pickPrice}m)`,
      message: `Insufficient budget: £${remainingBudget}m left, player costs £${pickPrice}m`,
    });
  }

  const { data, error } = await supabase
    .from('picks')
    .insert({
      gameweek,
      season: CURRENT_SEASON,
      owner: normalizedOwner,
      player: player.trim(),
      club,
      position: position.trim(),
      price: pickPrice,
      is_captain: is_captain || false,
      pick_order,
    })
    .select()
    .single();

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message });
  }

  try {
    await sendPickPushNotifications({
      pickId: data.id,
      owner: normalizedOwner,
      player: player.trim(),
      club,
      position: position.trim(),
      price: pickPrice,
      isDraftComplete: totalPicks + 1 >= 22,
    });
  } catch (pushError) {
    console.error('Unexpected error while sending pick push notification:', pushError);
  }

  return data;
});
