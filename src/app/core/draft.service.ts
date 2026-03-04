import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { PickModel } from '../../server/routes/api/v1/draft/pick';
import { lastValueFrom } from 'rxjs';
import { DraftState } from '../../server/routes/api/v1/draft/state';

@Injectable({
  providedIn: 'root',
})
export class DraftService {
  private http = inject(HttpClient);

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

  async searchPlayers(query: string): Promise<unknown[]> {
    if (!query || query.length < 2) return [];
    return lastValueFrom(
      this.http.get<unknown[]>('/api/v1/players/search', { params: { q: query } }),
    );
  }
}
