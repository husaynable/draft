import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { PickModel } from '../../server/routes/api/v1/draft/pick';
import { lastValueFrom } from 'rxjs';
import { DraftState } from '../../server/routes/api/v1/draft/state';
import { SupabaseService } from './supabase.service';
import { NotificationService, RealtimePickRecord } from './notification.service';
import { RealtimeChannel } from '@supabase/supabase-js';

@Injectable({
  providedIn: 'root',
})
export class DraftService {
  private http = inject(HttpClient);
  private supabaseService = inject(SupabaseService);
  private notificationService = inject(NotificationService);
  private picksChannel: RealtimeChannel | null = null;

  // Core state
  state = signal<DraftState>({
    isActive: false,
    gameweek: null,
    currentTurn: null,
    husBudgetLeft: 300,
    saidhusBudgetLeft: 300,
    picksCount: 0,
  });

  loading = signal(false);
  error = signal<string | null>(null);
  picksVersion = signal(0);

  async fetchState() {
    this.loading.set(true);
    this.error.set(null);
    try {
      const state = await lastValueFrom(this.http.get<DraftState>('/api/v1/draft/state'));
      if (state) {
        this.state.set(state);
      }
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Error fetching draft state');
    } finally {
      this.loading.set(false);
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

  listenForPicks() {
    // Prevent multiple subscriptions
    if (this.picksChannel) {
      return;
    }

    this.picksChannel = this.supabaseService.supabase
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
        this.fetchState();
        this.picksVersion.update((v) => v + 1);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'picks' }, (payload) => {
        console.log('Realtime pick update received:', payload);
        this.picksVersion.update((v) => v + 1);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('Successfully subscribed to realtime draft picks!');
        }
      });
  }

  unsubscribeFromPicks() {
    if (this.picksChannel) {
      this.picksChannel.unsubscribe();
      this.picksChannel = null;
      console.log('Unsubscribed from realtime draft picks.');
    }
  }
}
