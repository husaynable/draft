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
  club: string;
}

function setupSupabaseMocks(existingPicks: ExistingPickRow[]) {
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
  const select = vi.fn().mockReturnValue({ eq: eqSeason });

  mockFrom.mockImplementation((table: string) => {
    if (table === 'picks') {
      return { select, insert };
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

  it('allows picking a 3rd player from the same club', async () => {
    const { insert } = setupSupabaseMocks([
      { id: 1, owner: 'hus', club: 'ARS' },
      { id: 2, owner: 'hus', club: 'ARS' },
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
      { id: 1, owner: 'hus', club: 'ARS' },
      { id: 2, owner: 'hus', club: 'ars' },
      { id: 3, owner: 'hus', club: ' ARS ' },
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
      { id: 1, owner: 'saidhus', club: 'ARS' },
      { id: 2, owner: 'saidhus', club: 'ARS' },
      { id: 3, owner: 'saidhus', club: 'ARS' },
    ]);
    mockReadBody.mockResolvedValue(basePayload);

    const result = await pickHandler({} as H3Event);

    expect(result).toEqual({ id: 999 });
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('still rejects when manager already has 11 players', async () => {
    const clubs = ['ARS', 'ARS', 'ARS', 'MCI', 'MCI', 'MCI', 'LIV', 'LIV', 'LIV', 'CHE', 'CHE'];
    const { insert } = setupSupabaseMocks(
      clubs.map((club, index) => ({ id: index + 1, owner: 'hus', club })),
    );
    mockReadBody.mockResolvedValue({ ...basePayload, club: 'TOT', player: 'Son' });

    await expect(pickHandler({} as H3Event)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Manager team is full (11 players)',
    });
    expect(insert).not.toHaveBeenCalled();
  });
});
