import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { H3Event } from 'h3';

const mockReadBody = vi.fn();
const mockFrom = vi.fn();

vi.mock('h3', async (importOriginal) => {
  const actual = await importOriginal<typeof import('h3')>();
  return {
    ...actual,
    readBody: (...args: unknown[]) => mockReadBody(...args),
  };
});

vi.mock('../supabase', () => ({
  CURRENT_SEASON: '2026-2027',
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

import undoHandler, { UndoPickModel } from '../routes/api/v1/draft/undo';

interface GameweekRow {
  gameweek: number;
  season: string;
  is_processed: boolean;
  hus_budget: number;
  saidhus_budget: number;
}

interface PickRow {
  id: number;
  gameweek: number;
  season: string;
  owner: string;
  player: string;
  club: string;
  position: string;
  price: number;
  pick_order: number;
  is_captain: boolean;
}

interface PrevResultRow {
  owner: string;
  points: number;
}

function setupMocks(options: {
  gameweeks: GameweekRow[];
  picks: PickRow[];
  prevResults?: PrevResultRow[];
  deletedPick?: PickRow | null;
}) {
  const gwLimit = vi.fn().mockResolvedValue({ data: options.gameweeks, error: null });
  const gwOrder = vi.fn().mockReturnValue({ limit: gwLimit });
  const gwEq = vi.fn().mockReturnValue({ order: gwOrder });
  const gwSelect = vi.fn().mockReturnValue({ eq: gwEq });

  const picksEqGw = vi.fn().mockResolvedValue({ data: options.picks, error: null });
  const picksEqSeason = vi.fn().mockReturnValue({ eq: picksEqGw });
  const picksSelect = vi.fn().mockReturnValue({ eq: picksEqSeason });

  const deleteMaybeSingle = vi.fn().mockResolvedValue({
    data:
      options.deletedPick !== undefined
        ? options.deletedPick
        : options.picks.length > 0
          ? options.picks.reduce((a, b) => (b.id > a.id ? b : a))
          : null,
    error: null,
  });
  const deleteSelect = vi.fn().mockReturnValue({ maybeSingle: deleteMaybeSingle });
  const deleteEqOwner = vi.fn().mockReturnValue({ select: deleteSelect });
  const deleteEqGw = vi.fn().mockReturnValue({ eq: deleteEqOwner });
  const deleteEqSeason = vi.fn().mockReturnValue({ eq: deleteEqGw });
  const deleteEqId = vi.fn().mockReturnValue({ eq: deleteEqSeason });
  const picksDelete = vi.fn().mockReturnValue({ eq: deleteEqId });

  const prevEqGw = vi.fn().mockResolvedValue({ data: options.prevResults ?? [], error: null });
  const prevSelect = vi.fn().mockReturnValue({ eq: prevEqGw });

  mockFrom.mockImplementation((table: string) => {
    if (table === 'gameweeks') {
      return { select: gwSelect };
    }
    if (table === 'picks') {
      return { select: picksSelect, delete: picksDelete };
    }
    if (table === 'all_results_v2') {
      return { select: prevSelect };
    }
    throw new Error(`Unexpected table: ${table}`);
  });

  return {
    picksDelete,
    deleteEqId,
    deleteEqOwner,
  };
}

function makePick(overrides: Partial<PickRow> & { id: number; owner: 'hus' | 'saidhus' }): PickRow {
  return {
    gameweek: 5,
    season: '2026-2027',
    player: `Player ${overrides.id}`,
    club: 'ARS',
    position: 'CM',
    price: 50,
    pick_order: 1,
    is_captain: false,
    ...overrides,
  };
}

describe('POST /api/v1/draft/undo', () => {
  const gw5: GameweekRow = {
    gameweek: 5,
    season: '2026-2027',
    is_processed: false,
    hus_budget: 300,
    saidhus_budget: 300,
  };
  const gw4: GameweekRow = {
    gameweek: 4,
    season: '2026-2027',
    is_processed: true,
    hus_budget: 300,
    saidhus_budget: 300,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('undoes the last pick when user just picked and turn went to opponent', async () => {
    const lastPick = makePick({ id: 101, owner: 'hus', player: 'Bukayo Saka', pick_order: 1 });
    const { picksDelete, deleteEqId } = setupMocks({
      gameweeks: [gw5, gw4],
      picks: [lastPick],
      prevResults: [
        { owner: 'hus', points: 65 },
        { owner: 'saidhus', points: 50 },
      ],
    });
    const payload: UndoPickModel = { gameweek: 5, owner: 'hus', pickId: 101 };
    mockReadBody.mockResolvedValue(payload);

    const result = await undoHandler({} as H3Event);

    expect(result).toEqual({ success: true, undonePick: lastPick });
    expect(picksDelete).toHaveBeenCalledTimes(1);
    expect(deleteEqId).toHaveBeenCalledWith('id', 101);
  });

  it('selects the chronologically latest pick by highest id even when pick_order ties', async () => {
    const husPick = makePick({ id: 201, owner: 'hus', player: 'Saka', pick_order: 1 });
    const saidhusPick = makePick({ id: 202, owner: 'saidhus', player: 'Haaland', pick_order: 1 });
    const { deleteEqId } = setupMocks({
      gameweeks: [gw5, gw4],
      // Deliberately out of id order (e.g. after Postgres heap update on captaincy)
      picks: [saidhusPick, husPick],
      prevResults: [
        { owner: 'hus', points: 70 },
        { owner: 'saidhus', points: 40 },
      ],
    });
    mockReadBody.mockResolvedValue({ gameweek: 5, owner: 'saidhus', pickId: 202 });

    const result = await undoHandler({} as H3Event);

    expect(result).toEqual({ success: true, undonePick: saidhusPick });
    expect(deleteEqId).toHaveBeenCalledWith('id', 202);
  });

  it('handles gameweeks where saidhus picked first based on previous GW points', async () => {
    const firstPick = makePick({ id: 301, owner: 'saidhus', player: 'Salah', pick_order: 1 });
    const { deleteEqId } = setupMocks({
      gameweeks: [gw5, gw4],
      picks: [firstPick],
      prevResults: [
        { owner: 'hus', points: 45 },
        { owner: 'saidhus', points: 80 },
      ],
    });
    mockReadBody.mockResolvedValue({ gameweek: 5, owner: 'saidhus', pickId: 301 });

    const result = await undoHandler({} as H3Event);

    expect(result).toEqual({ success: true, undonePick: firstPick });
    expect(deleteEqId).toHaveBeenCalledWith('id', 301);
  });

  it('rejects undo with 409 when it is already the requesting user turn (opponent already picked)', async () => {
    const husPick = makePick({ id: 201, owner: 'hus', pick_order: 1 });
    const saidhusPick = makePick({ id: 202, owner: 'saidhus', pick_order: 1 });
    const { picksDelete } = setupMocks({
      gameweeks: [gw5, gw4],
      picks: [husPick, saidhusPick],
      prevResults: [
        { owner: 'hus', points: 60 },
        { owner: 'saidhus', points: 50 },
      ],
    });
    mockReadBody.mockResolvedValue({ gameweek: 5, owner: 'hus', pickId: 201 });

    await expect(undoHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 409,
      statusMessage: 'Cannot undo: it is already your turn',
    });
    expect(picksDelete).not.toHaveBeenCalled();
  });

  it('rejects undo with 409 when requested pickId no longer matches the latest pick', async () => {
    const pick1 = makePick({ id: 10, owner: 'hus', pick_order: 1 });
    const pick2 = makePick({ id: 11, owner: 'saidhus', pick_order: 1 });
    const pick3 = makePick({ id: 12, owner: 'hus', pick_order: 2 });
    const { picksDelete } = setupMocks({
      gameweeks: [gw5, gw4],
      picks: [pick1, pick2, pick3],
      prevResults: [
        { owner: 'hus', points: 60 },
        { owner: 'saidhus', points: 50 },
      ],
    });
    mockReadBody.mockResolvedValue({ gameweek: 5, owner: 'hus', pickId: 10 });

    await expect(undoHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 409,
      statusMessage: 'Last pick has changed, cannot undo',
    });
    expect(picksDelete).not.toHaveBeenCalled();
  });

  it('rejects undo when the draft is already completed (22 picks)', async () => {
    const picks = Array.from({ length: 22 }, (_, i) =>
      makePick({
        id: i + 1,
        owner: i % 2 === 0 ? 'hus' : 'saidhus',
        pick_order: Math.floor(i / 2) + 1,
      }),
    );
    const { picksDelete } = setupMocks({
      gameweeks: [gw5, gw4],
      picks,
    });
    mockReadBody.mockResolvedValue({ gameweek: 5, owner: 'saidhus', pickId: 22 });

    await expect(undoHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Draft is already completed',
    });
    expect(picksDelete).not.toHaveBeenCalled();
  });

  it('rejects undo when there are no picks yet', async () => {
    const { picksDelete } = setupMocks({
      gameweeks: [gw5],
      picks: [],
    });
    mockReadBody.mockResolvedValue({ gameweek: 5, owner: 'hus' });

    await expect(undoHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'No picks to undo',
    });
    expect(picksDelete).not.toHaveBeenCalled();
  });

  it('rejects undo for non-active gameweek or processed gameweek', async () => {
    setupMocks({
      gameweeks: [gw5],
      picks: [makePick({ id: 1, owner: 'hus' })],
    });
    mockReadBody.mockResolvedValue({ gameweek: 4, owner: 'hus' });

    await expect(undoHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Can only undo picks in the active gameweek',
    });

    setupMocks({
      gameweeks: [{ ...gw5, is_processed: true }],
      picks: [makePick({ id: 1, owner: 'hus' })],
    });
    mockReadBody.mockResolvedValue({ gameweek: 5, owner: 'hus' });

    await expect(undoHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Gameweek is already processed',
    });
  });

  it('rejects invalid payload', async () => {
    mockReadBody.mockResolvedValue({ gameweek: 0, owner: 'unknown' });

    await expect(undoHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Valid gameweek and owner are required',
    });
  });
});
