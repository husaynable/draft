import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DraftService } from './draft.service';
import { SupabaseService } from './supabase.service';
import { NotificationService } from './notification.service';
import { DraftState } from '../../server/routes/api/v1/draft/state';

interface MockChannel {
  state: string;
  on: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  unsubscribe: ReturnType<typeof vi.fn>;
  emitStatus: (status: string) => void;
}

function createMockChannel(): MockChannel {
  let statusCallback: ((status: string) => void) | null = null;
  const channel: MockChannel = {
    state: 'joined',
    on: vi.fn(),
    subscribe: vi.fn((cb: (status: string) => void) => {
      statusCallback = cb;
      cb('SUBSCRIBED');
      return channel;
    }),
    unsubscribe: vi.fn(),
    emitStatus: (status: string) => {
      if (status === 'CLOSED' || status === 'TIMED_OUT' || status === 'CHANNEL_ERROR') {
        channel.state = 'closed';
      } else if (status === 'SUBSCRIBED') {
        channel.state = 'joined';
      }
      statusCallback?.(status);
    },
  };
  channel.on.mockReturnValue(channel);
  return channel;
}

describe('DraftService inactive tab resume & realtime recovery', () => {
  let service: DraftService;
  let httpMock: HttpTestingController;
  let channels: MockChannel[];
  let removeChannelSpy: ReturnType<typeof vi.fn>;

  const updatedState: DraftState = {
    isActive: true,
    gameweek: 5,
    currentTurn: 'hus',
    husBudget: 250,
    saidhusBudget: 210,
    picksCount: 6,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-21T12:00:00Z'));
    channels = [];
    removeChannelSpy = vi.fn();

    const mockSupabase = {
      channel: vi.fn(() => {
        const ch = createMockChannel();
        channels.push(ch);
        return ch;
      }),
      removeChannel: removeChannelSpy,
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SupabaseService, useValue: { supabase: mockSupabase } },
        { provide: NotificationService, useValue: { notifyOpponentPick: vi.fn() } },
      ],
    });

    service = TestBed.inject(DraftService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    service.unsubscribeFromPicks();
    vi.useRealTimers();
    vi.restoreAllMocks();
    httpMock.verify();
  });

  it('refreshes state and bumps picksVersion when returning to an inactive tab', async () => {
    service.listenForPicks();
    expect(service.picksVersion()).toBe(0);

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    httpMock.expectNone('/api/v1/draft/state');

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));

    const req = httpMock.expectOne('/api/v1/draft/state');
    req.flush(updatedState);
    await vi.advanceTimersByTimeAsync(0);

    expect(service.state()).toEqual(updatedState);
    expect(service.picksVersion()).toBe(1);
    expect(service.loading()).toBe(false);
  });

  it('deduplicates back-to-back visibilitychange and focus events', async () => {
    service.listenForPicks();

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));

    const req = httpMock.expectOne('/api/v1/draft/state');
    req.flush(updatedState);
    await vi.advanceTimersByTimeAsync(0);

    expect(service.picksVersion()).toBe(1);

    // After cooldown, focusing again syncs fresh state
    vi.advanceTimersByTime(600);
    window.dispatchEvent(new Event('focus'));

    const secondReq = httpMock.expectOne('/api/v1/draft/state');
    secondReq.flush({ ...updatedState, picksCount: 7 });
    await vi.advanceTimersByTimeAsync(0);

    expect(service.state().picksCount).toBe(7);
    expect(service.picksVersion()).toBe(2);
  });

  it('re-subscribes a dropped realtime channel when returning to the tab', async () => {
    service.listenForPicks();
    expect(channels).toHaveLength(1);

    channels[0].emitStatus('CLOSED');

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));

    expect(removeChannelSpy).toHaveBeenCalledWith(channels[0]);
    expect(channels).toHaveLength(2);

    const req = httpMock.expectOne('/api/v1/draft/state');
    req.flush(updatedState);
    await vi.advanceTimersByTimeAsync(0);

    expect(service.picksVersion()).toBe(1);
  });

  it('syncs missed picks automatically when realtime reconnects after a drop', async () => {
    service.listenForPicks();

    channels[0].emitStatus('CHANNEL_ERROR');
    channels[0].emitStatus('SUBSCRIBED');

    const req = httpMock.expectOne('/api/v1/draft/state');
    req.flush(updatedState);
    await vi.advanceTimersByTimeAsync(0);

    expect(service.state()).toEqual(updatedState);
    expect(service.picksVersion()).toBe(1);
  });

  it('stops syncing on resume after unsubscribeFromPicks is called', () => {
    service.listenForPicks();
    service.unsubscribeFromPicks();

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('online'));

    httpMock.expectNone('/api/v1/draft/state');
  });
});
