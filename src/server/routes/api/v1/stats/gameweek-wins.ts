import { defineEventHandler, createError } from 'h3';
import { supabase } from '../../../../supabase';

export interface GameweekBreakdown {
  gameweek: number;
  hus: number;
  saidhus: number;
}

export default defineEventHandler(async () => {
  const { data, error } = await supabase
    .from('all_results_with_gw')
    .select('gameweek, owner, points:points.sum()');

  if (error) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message,
    });
  }

  const wins: Record<string, number> = {};
  const byGameweek: Record<number, { owner: string; points: number }[]> = {};

  const results = (data ?? []) as unknown as {
    gameweek: number;
    owner: string;
    points: number | null;
  }[];

  results.forEach((r) => {
    if (!byGameweek[r.gameweek]) byGameweek[r.gameweek] = [];
    byGameweek[r.gameweek].push({
      owner: r.owner,
      points: Number(r.points) || 0,
    });
  });

  let draws = 0;
  const gameweeks: GameweekBreakdown[] = [];

  Object.entries(byGameweek)
    .map(([gw, entries]) => ({ gameweek: Number(gw), entries }))
    .sort((a, b) => a.gameweek - b.gameweek)
    .forEach(({ gameweek, entries }) => {
      if (entries.length === 0) return;

      const hus = entries.find((e) => e.owner.toLowerCase() === 'hus')?.points ?? 0;
      const saidhus = entries.find((e) => e.owner.toLowerCase() === 'saidhus')?.points ?? 0;

      if (hus > 0 || saidhus > 0) {
        gameweeks.push({ gameweek, hus, saidhus });
      }

      const maxPoints = Math.max(...entries.map((r) => r.points));
      const winners = entries.filter((r) => r.points === maxPoints);

      if (winners.length === 1 && maxPoints > 0) {
        const winner = winners[0].owner;
        wins[winner] = (wins[winner] || 0) + 1;
      } else if (winners.length > 1 && maxPoints > 0) {
        draws++;
      }
    });

  const sortedWins = Object.entries(wins)
    .map(([owner, count]) => ({ owner, wins: count }))
    .sort((a, b) => b.wins - a.wins);

  return { stats: sortedWins, draws, gameweeks };
});
