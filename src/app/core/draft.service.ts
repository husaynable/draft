import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { PickModel } from '../../server/routes/api/v1/draft/pick';
import { lastValueFrom } from 'rxjs';
import { DraftState } from '../../server/routes/api/v1/draft/state';
import type { GameweekScheduleResponse } from '../../server/utils/fpl-fixtures';
import { SupabaseService } from './supabase.service';
import { NotificationService, RealtimePickRecord } from './notification.service';
import { RealtimeChannel } from '@supabase/supabase-js';

const RESUME_SYNC_COOLDOWN_MS = 500;

@Injectable({
  providedIn: 'root',
})
export class DraftService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly http = inject(HttpClient);
  private readonly supabaseService = inject(SupabaseService);
  private readonly notificationService = inject(NotificationService);

  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private picksChannel: RealtimeChannel | null = null;
  private channelSubscribed = false;
  private hasSubscribedOnce = false;
  private lifecycleListenersAttached = false;
  private resumeSyncPromise: Promise<void> | null = null;
  private lastResumeSyncAt = 0;

  // Core state
  state = signal<DraftState>({
    isActive: false,
    gameweek: null,
    currentTurn: null,
    husBudgetLeft: 300,
    saidhusBudgetLeft: 300,
    picksCount: 0,
    lastPick: null,
  });

  loading = signal(false);
  error = signal<string | null>(null);
  picksVersion = signal(0);

  private readonly handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      void this.syncAfterResume();
    }
  };

  private readonly handleWindowResume = () => {
    void this.syncAfterResume();
  };

  private readonly handlePageShow = (event: PageTransitionEvent) => {
    if (event.persisted) {
      void this.syncAfterResume();
    }
  };

  async fetchState(options?: { silent?: boolean }) {
    const silent = options?.silent ?? false;
    if (!silent) {
      this.loading.set(true);
    }
    this.error.set(null);
    try {
      const state = await lastValueFrom(this.http.get<DraftState>('/api/v1/draft/state'));
      if (state) {
        this.state.set(state);
      }
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Error fetching draft state');
    } finally {
      if (!silent) {
        this.loading.set(false);
      }
    }
  }

  async startDraft(gameweek: number, husBudget: number, saidhusBudget: number) {
    this.loading.set(true);
    this.error.set(null);
    try {
      await lastValueFrom(
        this.http.post('/api/v1/draft/start', { gameweek, husBudget, saidhusBudget }),
      );
      await this.fetchState();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Error starting draft');
      throw e;
    } finally {
      this.loading.set(false);
    }
  }

  async pickPlayer(payload: Partial<PickModel>) {
    this.loading.set(true);
    this.error.set(null);
    try {
      await lastValueFrom(this.http.post('/api/v1/draft/pick', payload));
      await this.fetchState();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Error picking player');
      throw e;
    } finally {
      this.loading.set(false);
    }
  }

  async undoLastPick(gameweek: number, owner: 'hus' | 'saidhus', pickId?: number) {
    this.loading.set(true);
    this.error.set(null);
    try {
      await lastValueFrom(
        this.http.post('/api/v1/draft/undo', {
          gameweek,
          owner,
          ...(pickId !== undefined ? { pickId } : {}),
        }),
      );
      await this.fetchState({ silent: true });
      this.picksVersion.update((v) => v + 1);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Error undoing last pick');
      throw e;
    } finally {
      this.loading.set(false);
    }
  }

  async setCaptain(gameweek: number, owner: 'hus' | 'saidhus', player: string) {
    this.loading.set(true);
    this.error.set(null);
    try {
      await lastValueFrom(this.http.post('/api/v1/draft/captain', { gameweek, owner, player }));
      await this.fetchState();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Error setting captain');
      throw e;
    } finally {
      this.loading.set(false);
    }
  }

  async searchPlayers(query: string): Promise<unknown[]> {
    if (!query || query.length < 2) return [];
    return lastValueFrom(
      this.http.get<unknown[]>('/api/v1/players/search', { params: { q: query } }),
    );
  }

  async getGameweekSchedule(gameweek: number): Promise<GameweekScheduleResponse> {
    return lastValueFrom(
      this.http.get<GameweekScheduleResponse>('/api/v1/fixtures', {
        params: { gameweek: String(gameweek) },
      }),
    );
  }

  listenForPicks() {
    this.attachLifecycleListeners();

    if (this.picksChannel && this.isChannelHealthy()) {
      return;
    }

    if (this.picksChannel) {
      this.teardownChannel();
    }

    this.subscribePicksChannel();
  }

  unsubscribeFromPicks() {
    this.detachLifecycleListeners();
    this.teardownChannel();
    this.hasSubscribedOnce = false;
    this.lastResumeSyncAt = 0;
  }

  async syncAfterResume(options?: { force?: boolean }): Promise<void> {
    if (this.resumeSyncPromise) {
      return this.resumeSyncPromise;
    }

    const now = Date.now();
    if (!options?.force && now - this.lastResumeSyncAt < RESUME_SYNC_COOLDOWN_MS) {
      return;
    }

    let resolveSync!: () => void;
    this.resumeSyncPromise = new Promise<void>((resolve) => {
      resolveSync = resolve;
    });

    try {
      if (!this.picksChannel || !this.isChannelHealthy()) {
        this.teardownChannel();
        this.subscribePicksChannel();
      }
      await this.fetchState({ silent: true });
      this.picksVersion.update((v) => v + 1);
    } finally {
      this.lastResumeSyncAt = Date.now();
      this.resumeSyncPromise = null;
      resolveSync();
    }
  }

  private isChannelHealthy(): boolean {
    if (!this.picksChannel) {
      return false;
    }
    const channelState = (this.picksChannel as { state?: string }).state;
    if (channelState === 'closed' || channelState === 'errored' || channelState === 'leaving') {
      return false;
    }
    if (!this.channelSubscribed && this.hasSubscribedOnce) {
      return false;
    }
    return true;
  }

  private subscribePicksChannel() {
    const channel = this.supabaseService.supabase
      .channel('public:draft_picks')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'picks' }, (payload) => {
        console.log('Realtime pick received:', payload);
        const record = payload.new as Partial<RealtimePickRecord> | null;
        const currentGw = this.state().gameweek;
        if (
          record &&
          record.id &&
          record.owner &&
          record.player &&
          (!currentGw || !record.gameweek || Number(record.gameweek) === currentGw)
        ) {
          const projectedTotalPicks = this.state().picksCount + 1;
          this.notificationService.notifyOpponentPick(
            {
              id: Number(record.id),
              owner: String(record.owner),
              player: String(record.player),
              club: String(record.club || ''),
              position: String(record.position || ''),
              price: Number(record.price || 0),
              gameweek: Number(record.gameweek || currentGw || 0),
            },
            projectedTotalPicks >= 22,
          );
        }
        // When a new pick is made, fetch the latest state to update UI
        void this.fetchState({ silent: true });
        this.picksVersion.update((v) => v + 1);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'picks' }, (payload) => {
        console.log('Realtime pick update received:', payload);
        this.picksVersion.update((v) => v + 1);
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'picks' }, (payload) => {
        console.log('Realtime pick delete received:', payload);
        const deletedId = Number((payload.old as { id?: number } | null)?.id);
        if (Number.isInteger(deletedId) && deletedId > 0) {
          this.notificationService.dismissToast?.(deletedId);
        }
        void this.fetchState({ silent: true });
        this.picksVersion.update((v) => v + 1);
      });

    this.picksChannel = channel;

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        const isReconnect = this.hasSubscribedOnce && !this.channelSubscribed;
        this.channelSubscribed = true;
        this.hasSubscribedOnce = true;
        console.log('Successfully subscribed to realtime draft picks!');
        if (isReconnect && !this.resumeSyncPromise) {
          void this.syncAfterResume({ force: true });
        }
      } else if (status === 'CLOSED' || status === 'TIMED_OUT' || status === 'CHANNEL_ERROR') {
        this.channelSubscribed = false;
      }
    });
  }

  private teardownChannel() {
    if (!this.picksChannel) {
      return;
    }
    const channel = this.picksChannel;
    this.picksChannel = null;
    this.channelSubscribed = false;

    const client = this.supabaseService.supabase as {
      removeChannel?: (ch: RealtimeChannel) => unknown;
    };
    if (typeof client.removeChannel === 'function') {
      void client.removeChannel(channel);
    } else {
      void channel.unsubscribe();
    }
    console.log('Unsubscribed from realtime draft picks.');
  }

  private attachLifecycleListeners() {
    if (!this.isBrowser || this.lifecycleListenersAttached) {
      return;
    }
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('focus', this.handleWindowResume);
    window.addEventListener('online', this.handleWindowResume);
    window.addEventListener('pageshow', this.handlePageShow);
    this.lifecycleListenersAttached = true;
  }

  private detachLifecycleListeners() {
    if (!this.isBrowser || !this.lifecycleListenersAttached) {
      return;
    }
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('focus', this.handleWindowResume);
    window.removeEventListener('online', this.handleWindowResume);
    window.removeEventListener('pageshow', this.handlePageShow);
    this.lifecycleListenersAttached = false;
  }
}
