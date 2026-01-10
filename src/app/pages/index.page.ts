import { Component, computed, inject, signal, effect } from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { BrnSelectImports } from '@spartan-ng/brain/select';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, FormsModule, NgOptimizedImage, BrnSelectImports, HlmSelectImports],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col gap-2">
        <h1 class="text-3xl font-bold tracking-tight">Gameweek Results</h1>
        <p class="text-muted-foreground">View detailed breakdown of points and picks per gameweek.</p>
      </div>

      @if (error()) {
        <div class="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive" role="alert">
          <div class="flex items-center gap-2 font-semibold">
            <span>Error</span>
          </div>
          <div class="text-sm opacity-90">{{ error() }}</div>
        </div>
      }

      <div class="flex flex-wrap items-end gap-4 rounded-lg border bg-card p-4 shadow-sm">
        <div class="flex flex-col space-y-1.5">
          <label for="gw-select" class="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">Gameweek</label>
          @if (gameweeks().length === 0 && !loading() && !error()) {
            <div class="text-sm text-muted-foreground italic">No gameweek data found.</div>
          } @else {
            <brn-select
              id="gw-select"
              class="inline-block"
              [ngModel]="selectedGameweek()"
              (ngModelChange)="selectedGameweek.set($event)"
            >
              <hlm-select-trigger class="w-full min-w-45">
                <hlm-select-value />
              </hlm-select-trigger>
              <hlm-select-content>
                @for (gw of gameweeks(); track gw) {
                  <hlm-option [value]="gw">Gameweek {{ gw }}</hlm-option>
                }
              </hlm-select-content>
            </brn-select>
          }
        </div>

        @if (gameweeks().length > 0) {
          <div class="flex flex-col space-y-1.5">
            <label for="sort-select" class="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">Sort By</label>
            <brn-select
              id="sort-select"
              class="inline-block"
              [ngModel]="sortOption()"
              (ngModelChange)="sortOption.set($event)"
            >
              <hlm-select-trigger class="w-full min-w-45">
                <hlm-select-value />
              </hlm-select-trigger>
              <hlm-select-content>
                <hlm-option value="position">Position</hlm-option>
                <hlm-option value="points">Points</hlm-option>
                <hlm-option value="pick_order">Pick Order</hlm-option>
                <hlm-option value="price">Price</hlm-option>
              </hlm-select-content>
            </brn-select>
          </div>
        }
      </div>

      @if (loading()) {
        <div class="flex items-center justify-center py-8">
           <div class="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
        </div>
      } @else {
        <div class="grid gap-6 md:grid-cols-2">
          <!-- Husain Team -->
          <div class="rounded-xl border bg-card text-card-foreground shadow-sm">
            <div class="flex flex-col space-y-1.5 p-6 pb-2">
              <h3 class="text-2xl font-semibold leading-none tracking-tight text-red-600 dark:text-red-400">Husain's Team</h3>
              <div class="flex items-center justify-between pt-2">
                 <span class="text-sm text-muted-foreground">Total Points</span>
                 <span class="text-2xl font-bold">{{ myTotalPoints() }}</span>
              </div>
               <div class="flex items-center justify-between">
                 <span class="text-sm text-muted-foreground">Team Value</span>
                 <span class="text-sm font-medium text-green-600 dark:text-green-400">£{{ myTotalPrice() }}m</span>
              </div>
            </div>
            <div class="p-6 pt-2">
              <div class="space-y-4">
                @for (pick of myTeam(); track pick.id) {
                  <div class="flex items-center justify-between border-b border-border pb-4 last:border-0 last:pb-0">
                    <div class="flex items-center gap-4">
                      @if (pick.players?.photo_url) {
                        <div class="relative h-10 w-10 overflow-hidden rounded-full border border-border">
                            <img
                              [ngSrc]="pick.players.photo_url"
                              width="40"
                              height="40"
                              class="h-full w-full object-cover"
                              alt="{{ pick.player }}"
                            />
                        </div>
                      }
                      <div class="space-y-1">
                        <p class="text-sm font-medium leading-none">
                          {{ pick.player }}
                          @if (pick.is_captain) { <span class="text-yellow-600 dark:text-yellow-400 font-bold ml-1 text-xs">©</span> }
                        </p>
                        <div class="flex items-center gap-2 text-xs text-muted-foreground">
                          <span class="font-semibold">{{ pick.position }}</span>
                          <span>•</span>
                          <span>{{ pick.players?.club }}</span>
                           @if (pick.pick_order) {
                             <span>•</span>
                             <span>Pick {{ pick.pick_order }}</span>
                           }
                           @if (pick.price) {
                             <span>•</span>
                             <span class="text-green-600 dark:text-green-500">£{{ pick.price }}m</span>
                           }
                        </div>
                      </div>
                    </div>
                    <div class="font-bold text-lg tabular-nums">{{ pick.points }}</div>
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- Said-Husain Team -->
           <div class="rounded-xl border bg-card text-card-foreground shadow-sm">
            <div class="flex flex-col space-y-1.5 p-6 pb-2">
              <h3 class="text-2xl font-semibold leading-none tracking-tight text-blue-600 dark:text-blue-400">Said-Husain's Team</h3>
               <div class="flex items-center justify-between pt-2">
                 <span class="text-sm text-muted-foreground">Total Points</span>
                 <span class="text-2xl font-bold">{{ brotherTotalPoints() }}</span>
              </div>
               <div class="flex items-center justify-between">
                 <span class="text-sm text-muted-foreground">Team Value</span>
                 <span class="text-sm font-medium text-green-600 dark:text-green-400">£{{ brotherTotalPrice() }}m</span>
              </div>
            </div>
             <div class="p-6 pt-2">
              <div class="space-y-4">
                @for (pick of brotherTeam(); track pick.id) {
                  <div class="flex items-center justify-between border-b border-border pb-4 last:border-0 last:pb-0">
                    <div class="flex items-center gap-4">
                      @if (pick.players?.photo_url) {
                        <div class="relative h-10 w-10 overflow-hidden rounded-full border border-border">
                          <img
                            [ngSrc]="pick.players.photo_url"
                            width="40"
                            height="40"
                            class="h-full w-full object-cover"
                            alt="{{ pick.player }}"
                          />
                        </div>
                      }
                      <div class="space-y-1">
                        <p class="text-sm font-medium leading-none">
                          {{ pick.player }}
                          @if (pick.is_captain) { <span class="text-yellow-600 dark:text-yellow-400 font-bold ml-1 text-xs">©</span> }
                        </p>
                         <div class="flex items-center gap-2 text-xs text-muted-foreground">
                          <span class="font-semibold">{{ pick.position }}</span>
                          <span>•</span>
                          <span>{{ pick.players?.club }}</span>
                           @if (pick.pick_order) {
                             <span>•</span>
                             <span>Pick {{ pick.pick_order }}</span>
                           }
                           @if (pick.price) {
                             <span>•</span>
                             <span class="text-green-600 dark:text-green-500">£{{ pick.price }}m</span>
                           }
                        </div>
                      </div>
                    </div>
                    <div class="font-bold text-lg tabular-nums">{{ pick.points }}</div>
                  </div>
                }
              </div>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export default class IndexPage {
  private http = inject(HttpClient);

  gameweeks = signal<number[]>([]);
  selectedGameweek = signal<number | null>(null);
  picks = signal<any[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);
  sortOption = signal<'position' | 'points' | 'pick_order' | 'price'>('position');

  myTeam = computed(() =>
    this.sortPicks(this.picks().filter(p => p.owner.toLowerCase() === 'hus'))
  );

  brotherTeam = computed(() =>
    this.sortPicks(this.picks().filter(p => p.owner.toLowerCase() === 'saidhus'))
  );

  myTotalPoints = computed(() => this.myTeam().reduce((sum, p) => sum + p.points, 0));
  brotherTotalPoints = computed(() => this.brotherTeam().reduce((sum, p) => sum + p.points, 0));

  myTotalPrice = computed(() =>
    parseFloat(this.myTeam().reduce((sum, p) => sum + (p.price || 0), 0).toFixed(1))
  );
  brotherTotalPrice = computed(() =>
    parseFloat(this.brotherTeam().reduce((sum, p) => sum + (p.price || 0), 0).toFixed(1))
  );

  constructor() {
    this.fetchGameweeks();

    effect(() => {
      const gw = this.selectedGameweek();
      if (gw) {
        this.fetchPicks(gw);
      }
    });
  }

  async fetchGameweeks() {
    try {
      const uniqueGws = await firstValueFrom(this.http.get<number[]>('/api/v1/gameweeks'));
      this.gameweeks.set(uniqueGws);
      if (uniqueGws.length > 0 && !this.selectedGameweek()) {
        this.selectedGameweek.set(uniqueGws[0]);
      }
    } catch (e: any) {
      console.error('Error fetching gameweeks:', e);
      this.error.set(e.message || 'Failed to fetch gameweeks');
    }
  }

  async fetchPicks(gw: number) {
    this.loading.set(true);
    this.error.set(null);
    try {
      const data = await firstValueFrom(
        this.http.get<any[]>('/api/v1/picks', { params: { gameweek: gw.toString() } })
      );
      this.picks.set(data);
    } catch (e: any) {
      console.error('Error fetching picks:', e);
      this.error.set(e.message || 'Failed to fetch picks');
    } finally {
      this.loading.set(false);
    }
  }

  private sortPicks(picks: any[]) {
    const sorted = [...picks];
    const option = this.sortOption();
    return sorted.sort((a, b) => {
      if (option === 'points') {
        // Primary sort: Points (desc)
        const pointDiff = b.points - a.points;
        if (pointDiff !== 0) return pointDiff;
        // Secondary sort: Position (asc)
        return this.positionOrder(a.position) - this.positionOrder(b.position);
      } else if (option === 'pick_order') {
        // Primary sort: Pick Order (asc)
        return (a.pick_order || 999) - (b.pick_order || 999);
      } else if (option === 'price') {
        // Primary sort: Price (desc)
        return (b.price || 0) - (a.price || 0);
      } else {
        // Primary sort: Position (asc)
        const posDiff = this.positionOrder(a.position) - this.positionOrder(b.position);
        if (posDiff !== 0) return posDiff;
        // Secondary sort: Points (desc)
        return b.points - a.points;
      }
    });
  }

  private positionOrder(pos: string): number {
    const order: Record<string, number> = { 'GK': 1, 'LB': 2, 'CB': 3, 'RB': 4, 'LM': 5, 'CM': 6, 'RM': 7, 'LW': 8, 'AM': 9, 'RW': 10, 'CF': 11, 'ST': 12, };
    return order[pos] || 99;
  }
}
