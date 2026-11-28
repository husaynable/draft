import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { H3Event } from 'h3';

const mockFrom = vi.fn();
const mockSetResponseHeader = vi.fn();

vi.mock('h3', async (importOriginal) => {
  const actual = await importOriginal<typeof import('h3')>();
  return {
    ...actual,
    setResponseHeader: (...args: unknown[]) => mockSetResponseHeader(...args),
  };
});

vi.mock('../supabase', () => ({
  CURRENT_SEASON: '2026-2027',
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

import stateHandler from '../routes/api/v1/draft/state';

describe('GET /api/v1/draft/state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('includes lastPick based on highest pick id during an active draft', async () => {
    const gwLimit = vi.fn().mockResolvedValue({
      data: [{ gameweek: 1, season: '2026-2027', hus_budget: 300, saidhus_budget: 300 }],
      error: null,
    });
    const gwOrder = vi.fn().mockReturnValue({ limit: gwLimit });
    const gwEq = vi.fn().mockReturnValue({ order: gwOrder });

    const picksOrder = vi.fn().mockResolvedValue({
      data: [
        {
          id: 55,
          owner: 'saidhus',
          player: 'Erling Haaland',
          club: 'MCI',
          position: 'ST',
          price: 180,
          pick_order: 1,
        },
        {
          id: 50,
          owner: 'hus',
          player: 'Bukayo Saka',
          club: 'ARS',
          position: 'RW',
          price: 120,
          pick_order: 1,
        },
      ],
      error: null,
    });
    const picksEqGw = vi.fn().mockReturnValue({ order: picksOrder });
    const picksEqSeason = vi.fn().mockReturnValue({ eq: picksEqGw });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'gameweeks') {
        return { select: vi.fn().mockReturnValue({ eq: gwEq }) };
      }
      if (table === 'picks') {
        return { select: vi.fn().mockReturnValue({ eq: picksEqSeason }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const state = await stateHandler({} as H3Event);

    expect(state).toEqual({
      isActive: true,
      gameweek: 1,
      currentTurn: 'hus',
      husBudget: 180,
      saidhusBudget: 120,
      picksCount: 2,
      lastPick: {
        id: 55,
        owner: 'saidhus',
        player: 'Erling Haaland',
        club: 'MCI',
        position: 'ST',
        price: 180,
        pick_order: 1,
      },
    });
  });

  it('sets lastPick to null when no picks exist or draft is completed', async () => {
    const gwLimit = vi.fn().mockResolvedValue({
      data: [{ gameweek: 1, season: '2026-2027', hus_budget: 300, saidhus_budget: 300 }],
      error: null,
    });
    const gwOrder = vi.fn().mockReturnValue({ limit: gwLimit });
    const gwEq = vi.fn().mockReturnValue({ order: gwOrder });

    const picksOrder = vi.fn().mockResolvedValue({
      data: Array.from({ length: 22 }, (_, i) => ({
        id: i + 1,
        owner: i % 2 === 0 ? 'hus' : 'saidhus',
        player: `Player ${i + 1}`,
        club: 'ARS',
        position: 'CM',
        price: 10,
        pick_order: Math.floor(i / 2) + 1,
      })),
      error: null,
    });
    const picksEqGw = vi.fn().mockReturnValue({ order: picksOrder });
    const picksEqSeason = vi.fn().mockReturnValue({ eq: picksEqGw });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'gameweeks') {
        return { select: vi.fn().mockReturnValue({ eq: gwEq }) };
      }
      if (table === 'picks') {
        return { select: vi.fn().mockReturnValue({ eq: picksEqSeason }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const state = await stateHandler({} as H3Event);

    expect(state.isActive).toBe(false);
    expect(state.lastPick).toBeNull();
  });

  it('preserves explicit zero budgets and falls back consistently to 300 when null', async () => {
    const gwLimit = vi.fn().mockResolvedValue({
      data: [{ gameweek: 1, season: '2026-2027', hus_budget: 0, saidhus_budget: null }],
      error: null,
    });
    const gwOrder = vi.fn().mockReturnValue({ limit: gwLimit });
    const gwEq = vi.fn().mockReturnValue({ order: gwOrder });

    const picksOrder = vi.fn().mockResolvedValue({ data: [], error: null });
    const picksEqGw = vi.fn().mockReturnValue({ order: picksOrder });
    const picksEqSeason = vi.fn().mockReturnValue({ eq: picksEqGw });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'gameweeks') {
        return { select: vi.fn().mockReturnValue({ eq: gwEq }) };
      }
      if (table === 'picks') {
        return { select: vi.fn().mockReturnValue({ eq: picksEqSeason }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const state = await stateHandler({} as H3Event);
    expect(state.isActive).toBe(true);
    if (state.isActive) {
      expect(state.husBudget).toBe(0);
      expect(state.saidhusBudget).toBe(300);
    }
  });
});
