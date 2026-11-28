import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { H3Event } from 'h3';

const mockReadBody = vi.fn();
const mockFrom = vi.fn();
const mockSendPickPushNotifications = vi.fn();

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

vi.mock('../utils/web-push', () => ({
  sendPickPushNotifications: (...args: unknown[]) => mockSendPickPushNotifications(...args),
}));

import pickHandler, { PickModel } from '../routes/api/v1/draft/pick';

interface ExistingPickRow {
  id: number;
  owner: string;
  player: string;
  club: string;
  price?: number;
}

interface MockOptions {
  husBudget?: number;
  saidhusBudget?: number;
  gameweek?: number;
  previousGameweek?: number | null;
  prevResults?: { owner: string; points: number }[];
}

function setupSupabaseMocks(existingPicks: ExistingPickRow[], options: MockOptions = {}) {
  const gw = options.gameweek ?? 5;
  const prevGw = options.previousGameweek ?? null;

  const insertSingle = vi.fn().mockResolvedValue({
    data: { id: 999 },
    error: null,
  });
  const insertSelect = vi.fn().mockReturnValue({ single: insertSingle });
  const insert = vi.fn().mockReturnValue({ select: insertSelect });

  const eqGameweek = vi.fn().mockResolvedValue({
    data: existingPicks,
    error: null,
  });
  const eqSeason = vi.fn().mockReturnValue({ eq: eqGameweek });
  const picksSelect = vi.fn().mockReturnValue({ eq: eqSeason });

  const gwRows = [
    {
      gameweek: gw,
      hus_budget: options.husBudget ?? 300,
      saidhus_budget: options.saidhusBudget ?? 300,
    },
    ...(prevGw ? [{ gameweek: prevGw, hus_budget: 300, saidhus_budget: 300 }] : []),
  ];
  const gwLimit = vi.fn().mockResolvedValue({ data: gwRows, error: null });
  const gwOrder = vi.fn().mockReturnValue({ limit: gwLimit });
  const gwLte = vi.fn().mockReturnValue({ order: gwOrder });
  const gwEqSeason = vi.fn().mockReturnValue({ lte: gwLte });
  const gwSelect = vi.fn().mockReturnValue({ eq: gwEqSeason });

  const prevResultsEq = vi.fn().mockResolvedValue({
    data: options.prevResults ?? [],
    error: null,
  });
  const prevResultsSelect = vi.fn().mockReturnValue({ eq: prevResultsEq });

  mockFrom.mockImplementation((table: string) => {
    if (table === 'picks') {
      return { select: picksSelect, insert };
    }
    if (table === 'gameweeks') {
      return { select: gwSelect };
    }
    if (table === 'all_results_v2') {
      return { select: prevResultsSelect };
    }
    throw new Error(`Unexpected table: ${table}`);
  });

  return { insert };
}

describe('POST /api/v1/draft/pick', () => {
  const basePayload: PickModel = {
    gameweek: 5,
    owner: 'hus',
    player: 'Bukayo Saka',
    club: 'ARS',
    position: 'RW',
    price: 120,
    is_captain: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows picking a 3rd player from the same club on manager turn', async () => {
    const { insert } = setupSupabaseMocks([
      { id: 1, owner: 'hus', player: 'Saliba', club: 'ARS', price: 40 },
      { id: 2, owner: 'saidhus', player: 'Haaland', club: 'MCI', price: 100 },
      { id: 3, owner: 'hus', player: 'Odegaard', club: 'ARS', price: 60 },
      { id: 4, owner: 'saidhus', player: 'Salah', club: 'LIV', price: 70 },
    ]);
    mockReadBody.mockResolvedValue(basePayload);

    const result = await pickHandler({} as H3Event);

    expect(result).toEqual({ id: 999 });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        owner: 'hus',
        club: 'ARS',
        pick_order: 3,
      }),
    );
    expect(mockSendPickPushNotifications).toHaveBeenCalledWith({
      pickId: 999,
      owner: 'hus',
      player: 'Bukayo Saka',
      club: 'ARS',
      position: 'RW',
      price: 120,
      isDraftComplete: false,
    });
  });

  it('rejects picking a 4th player from the same club for the same manager', async () => {
    const { insert } = setupSupabaseMocks([
      { id: 1, owner: 'hus', player: 'Saliba', club: 'ARS', price: 20 },
      { id: 2, owner: 'saidhus', player: 'Haaland', club: 'MCI', price: 20 },
      { id: 3, owner: 'hus', player: 'Gabriel', club: 'ars', price: 20 },
      { id: 4, owner: 'saidhus', player: 'Salah', club: 'LIV', price: 20 },
      { id: 5, owner: 'hus', player: 'Rice', club: ' ARS ', price: 20 },
      { id: 6, owner: 'saidhus', player: 'Palmer', club: 'CHE', price: 20 },
    ]);
    mockReadBody.mockResolvedValue(basePayload);

    await expect(pickHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Maximum 3 players from the same club (ARS) allowed per team',
    });
    expect(insert).not.toHaveBeenCalled();
    expect(mockSendPickPushNotifications).not.toHaveBeenCalled();
  });

  it('allows the other manager to pick from a club even if the opponent already has 3 players from it', async () => {
    const { insert } = setupSupabaseMocks([
      { id: 1, owner: 'hus', player: 'Haaland', club: 'MCI', price: 50 },
      { id: 2, owner: 'saidhus', player: 'Saliba', club: 'ARS', price: 30 },
      { id: 3, owner: 'hus', player: 'Palmer', club: 'CHE', price: 50 },
      { id: 4, owner: 'saidhus', player: 'Gabriel', club: 'ARS', price: 30 },
      { id: 5, owner: 'hus', player: 'Salah', club: 'LIV', price: 50 },
      { id: 6, owner: 'saidhus', player: 'Rice', club: 'ARS', price: 30 },
    ]);
    mockReadBody.mockResolvedValue(basePayload);

    const result = await pickHandler({} as H3Event);

    expect(result).toEqual({ id: 999 });
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('rejects out-of-turn picks with 409', async () => {
    const { insert } = setupSupabaseMocks([
      { id: 1, owner: 'hus', player: 'Saliba', club: 'ARS', price: 50 },
    ]);
    mockReadBody.mockResolvedValue(basePayload); // totalPicks = 1 -> saidhus's turn

    await expect(pickHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 409,
      statusMessage: 'Not your turn: waiting for saidhus',
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it('rejects drafting a player already picked in the same gameweek', async () => {
    const { insert } = setupSupabaseMocks([
      { id: 1, owner: 'hus', player: 'Saliba', club: 'ARS', price: 50 },
      { id: 2, owner: 'saidhus', player: 'Bukayo Saka', club: 'ARS', price: 120 },
    ]);
    mockReadBody.mockResolvedValue(basePayload);

    await expect(pickHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 409,
      statusMessage: 'Player Bukayo Saka has already been drafted in this gameweek',
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it('rejects picks exceeding remaining manager budget', async () => {
    const { insert } = setupSupabaseMocks(
      [
        { id: 1, owner: 'hus', player: 'Haaland', club: 'MCI', price: 200 },
        { id: 2, owner: 'saidhus', player: 'Salah', club: 'LIV', price: 100 },
      ],
      { husBudget: 300 },
    );
    mockReadBody.mockResolvedValue({ ...basePayload, price: 120 }); // only £100m left

    await expect(pickHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Insufficient budget (100m left, costs 120m)',
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it('still rejects when manager already has 11 players', async () => {
    const clubs = ['ARS', 'ARS', 'ARS', 'MCI', 'MCI', 'MCI', 'LIV', 'LIV', 'LIV', 'CHE', 'CHE'];
    const { insert } = setupSupabaseMocks(
      clubs.map((club, index) => ({
        id: index + 1,
        owner: 'hus',
        player: `Player ${index + 1}`,
        club,
        price: 10,
      })),
    );
    mockReadBody.mockResolvedValue({ ...basePayload, club: 'TOT', player: 'Son' });

    await expect(pickHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Manager team is full (11 players)',
    });
    expect(insert).not.toHaveBeenCalled();
  });
});
