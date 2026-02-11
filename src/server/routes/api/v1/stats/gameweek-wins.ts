import { defineEventHandler, createError } from 'h3';
import { supabase } from '../../../../supabase';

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

  // Group results by gameweek
  const byGameweek: Record<number, { owner: string; points: number }[]> = {};

  // data is typed as any[] with custom shape from select, so we cast to expected shape
  const results = data as unknown as { gameweek: number; owner: string; points: number }[];

  results.forEach((r) => {
    if (!byGameweek[r.gameweek]) byGameweek[r.gameweek] = [];
    byGameweek[r.gameweek].push(r);
  });

  Object.values(byGameweek).forEach((gwResults) => {
    if (gwResults.length === 0) return;

    let maxPoints = -1;
    gwResults.forEach((r) => {
      if (r.points > maxPoints) maxPoints = r.points;
    });

    const winners = gwResults.filter((r) => r.points === maxPoints);

    if (winners.length === 1 && maxPoints > 0) {
      const winner = winners[0].owner;
      wins[winner] = (wins[winner] || 0) + 1;
    } else if (winners.length > 1 && maxPoints > 0) {
      // It involves a draw
      // But wait, drawCount is global count of drawn gameweeks
    }
  });

  // Re-calculate to get draw count properly
  let draws = 0;
  Object.values(byGameweek).forEach((gwResults) => {
    if (gwResults.length === 0) return;
    const maxPoints = Math.max(...gwResults.map((r) => r.points));
    const winners = gwResults.filter((r) => r.points === maxPoints);
    if (winners.length > 1 && maxPoints > 0) {
      draws++;
    }
  });

  const sortedWins = Object.entries(wins)
    .map(([owner, wins]) => ({ owner, wins }))
    .sort((a, b) => b.wins - a.wins);

  return { stats: sortedWins, draws };
});
