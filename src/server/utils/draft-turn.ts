import { supabase } from '../supabase';

export type DraftOwner = 'hus' | 'saidhus';

export function normalizeDraftOwner(owner: string | null | undefined): DraftOwner | null {
  const normalized = owner?.trim().toLowerCase();
  if (normalized === 'hus' || normalized === 'saidhus') {
    return normalized;
  }
  return null;
}

export function getCurrentTurn(firstPickOwner: DraftOwner, picksCount: number): DraftOwner {
  const isFirstOwnerTurn = picksCount % 2 === 0;
  return isFirstOwnerTurn ? firstPickOwner : firstPickOwner === 'hus' ? 'saidhus' : 'hus';
}

export async function resolveFirstPickOwner(
  latestGameweek: number,
  previousGameweek?: number | null,
): Promise<DraftOwner> {
  if (latestGameweek <= 1 || !previousGameweek) {
    return 'hus';
  }

  const { data: prevResults } = await supabase
    .from('all_results_v2')
    .select('owner, points')
    .eq('gameweek', previousGameweek);

  if (prevResults && prevResults.length > 0) {
    const husPoints = prevResults
      .filter((p) => p.owner === 'hus')
      .reduce((sum, p) => sum + (p.points || 0), 0);
    const saidhusPoints = prevResults
      .filter((p) => p.owner === 'saidhus')
      .reduce((sum, p) => sum + (p.points || 0), 0);

    if (saidhusPoints > husPoints) {
      return 'saidhus';
    }
  }

  return 'hus';
}

export function findLastPick<T extends { id: number }>(picks: T[] | null | undefined): T | null {
  if (!picks || picks.length === 0) {
    return null;
  }

  let latest = picks[0];
  for (let i = 1; i < picks.length; i++) {
    if (picks[i].id > latest.id) {
      latest = picks[i];
    }
  }
  return latest;
}
