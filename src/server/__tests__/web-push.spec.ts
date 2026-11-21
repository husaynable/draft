import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockSetVapidDetails = vi.fn();
const mockSendNotification = vi.fn();
const mockFrom = vi.fn();

vi.mock('web-push', () => ({
  setVapidDetails: (...args: unknown[]) => mockSetVapidDetails(...args),
  sendNotification: (...args: unknown[]) => mockSendNotification(...args),
}));

vi.mock('../supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

import { buildPickNotificationContent, sendPickPushNotifications } from '../utils/web-push';

describe('web-push notifications', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env['VAPID_PUBLIC_KEY'] = 'test-public-key';
    process.env['VAPID_PRIVATE_KEY'] = 'test-private-key';
    process.env['VAPID_SUBJECT'] = 'mailto:test@example.com';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('builds Russian notification copy for in-progress and completed drafts', () => {
    const inProgress = buildPickNotificationContent({
      pickId: 10,
      owner: 'hus',
      player: 'Bukayo Saka',
      club: 'ARS',
      position: 'RW',
      price: 120,
      isDraftComplete: false,
    });
    expect(inProgress.title).toBe('Хусайн сделал пик — ваша очередь!');
    expect(inProgress.body).toBe('Bukayo Saka (ARS, RW) — £120m');
    expect(inProgress.tag).toBe('draft-pick-10');

    const completed = buildPickNotificationContent({
      pickId: 22,
      owner: 'saidhus',
      player: 'Erling Haaland',
      club: 'MCI',
      position: 'ST',
      price: 180,
      isDraftComplete: true,
    });
    expect(completed.title).toBe('Сайд-Хусайн завершил драфт!');
  });

  it('skips sending when VAPID keys are not configured', async () => {
    delete process.env['VAPID_PUBLIC_KEY'];
    delete process.env['VAPID_PRIVATE_KEY'];

    await sendPickPushNotifications({
      pickId: 1,
      owner: 'hus',
      player: 'Saka',
      club: 'ARS',
      position: 'RW',
      price: 120,
      isDraftComplete: false,
    });

    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockSendNotification).not.toHaveBeenCalled();
  });

  it('sends push notification to the opponent and cleans up expired 410 subscriptions', async () => {
    const eqOwner = vi.fn().mockResolvedValue({
      data: [
        { id: 1, endpoint: 'https://push.example/valid', p256dh: 'k1', auth: 'a1' },
        { id: 2, endpoint: 'https://push.example/expired', p256dh: 'k2', auth: 'a2' },
      ],
      error: null,
    });
    const select = vi.fn().mockReturnValue({ eq: eqOwner });
    const deleteIn = vi.fn().mockResolvedValue({ error: null });
    const del = vi.fn().mockReturnValue({ in: deleteIn });

    mockFrom.mockReturnValue({ select, delete: del });

    mockSendNotification.mockImplementation((sub: { endpoint: string }) => {
      if (sub.endpoint === 'https://push.example/expired') {
        return Promise.reject({ statusCode: 410 });
      }
      return Promise.resolve();
    });

    await sendPickPushNotifications({
      pickId: 7,
      owner: 'hus',
      player: 'Cole Palmer',
      club: 'CHE',
      position: 'AM',
      price: 110,
      isDraftComplete: false,
    });

    expect(eqOwner).toHaveBeenCalledWith('owner', 'saidhus');
    expect(mockSetVapidDetails).toHaveBeenCalledWith(
      'mailto:test@example.com',
      'test-public-key',
      'test-private-key',
    );
    expect(mockSendNotification).toHaveBeenCalledTimes(2);
    expect(deleteIn).toHaveBeenCalledWith('endpoint', ['https://push.example/expired']);
  });
});
