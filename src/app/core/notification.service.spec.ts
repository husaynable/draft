import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService, RealtimePickRecord } from './notification.service';
import { AuthService, UserIdentifier } from './auth.service';

describe('NotificationService', () => {
  let service: NotificationService;
  let currentUserSignal: ReturnType<typeof signal<UserIdentifier>>;
  const originalNotification = globalThis.Notification;

  const opponentPick: RealtimePickRecord = {
    id: 42,
    owner: 'saidhus',
    player: 'Erling Haaland',
    club: 'MCI',
    position: 'ST',
    price: 180,
    gameweek: 5,
  };

  beforeEach(() => {
    localStorage.clear();
    currentUserSignal = signal<UserIdentifier>('hus');

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        {
          provide: AuthService,
          useValue: { currentUser: currentUserSignal },
        },
      ],
    });

    service = TestBed.inject(NotificationService);
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      writable: true,
      value: originalNotification,
    });
    vi.restoreAllMocks();
  });

  it('creates an in-app toast for opponent picks and ignores own picks', () => {
    service.notifyOpponentPick({ ...opponentPick, id: 1, owner: 'hus' }, false);
    expect(service.toasts()).toHaveLength(0);

    service.notifyOpponentPick(opponentPick, false);
    expect(service.toasts()).toHaveLength(1);
    expect(service.toasts()[0]).toMatchObject({
      id: 42,
      owner: 'saidhus',
      ownerDisplayName: 'Сайд-Хусайн',
      player: 'Erling Haaland',
      isDraftComplete: false,
    });
  });

  it('deduplicates notifications for the same pick id', () => {
    service.notifyOpponentPick(opponentPick, false);
    service.notifyOpponentPick(opponentPick, false);

    expect(service.toasts()).toHaveLength(1);
  });

  it('shows a browser notification when tab is backgrounded and push is not subscribed', () => {
    const notificationCtor = vi.fn();
    Object.defineProperty(notificationCtor, 'permission', { value: 'granted', configurable: true });
    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      writable: true,
      value: notificationCtor,
    });

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    service.permission.set('granted');
    service.notificationsEnabled.set(true);
    service.isPushSubscribed.set(false);

    service.notifyOpponentPick(opponentPick, false);

    expect(notificationCtor).toHaveBeenCalledWith(
      'Сайд-Хусайн сделал пик — ваша очередь!',
      expect.objectContaining({
        body: 'Erling Haaland (MCI, ST) — £180m',
        tag: 'draft-pick-42',
      }),
    );
  });

  it('suppresses duplicate client browser notification when web push is already subscribed', () => {
    const notificationCtor = vi.fn();
    Object.defineProperty(notificationCtor, 'permission', { value: 'granted', configurable: true });
    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      writable: true,
      value: notificationCtor,
    });

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    service.permission.set('granted');
    service.notificationsEnabled.set(true);
    service.isPushSubscribed.set(true);

    service.notifyOpponentPick(opponentPick, false);

    expect(service.toasts()).toHaveLength(1);
    expect(notificationCtor).not.toHaveBeenCalled();
  });

  it('toggles sound preference and persists it in localStorage', () => {
    expect(service.soundEnabled()).toBe(true);
    service.toggleSound();
    expect(service.soundEnabled()).toBe(false);
    expect(localStorage.getItem('draft_sound_enabled')).toBe('false');
  });
});
