import { Component, computed, inject, signal, effect } from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { SupabaseService } from '../core/supabase.service';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, FormsModule, NgOptimizedImage],
  template: `
    <div class="container mx-auto">
      <h1 class="text-2xl font-bold mb-4">Gameweek Results</h1>

      @if (error()) {
        <div class="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative mb-4" role="alert">
          <strong class="font-bold">Error: </strong>
          <span class="block sm:inline">{{ error() }}</span>
        </div>
      }

      <div class="mb-6 flex flex-wrap gap-4 items-end">
        <div>
          <label for="gw-select" class="block mb-2 font-medium">Select Gameweek:</label>
          @if (gameweeks().length === 0 && !loading() && !error()) {
            <div class="text-gray-500 italic">No gameweek data found.</div>
          } @else {
            <select
              id="gw-select"
              [ngModel]="selectedGameweek()"
              (ngModelChange)="selectedGameweek.set($event)"
              class="border p-2 rounded min-w-[150px]"
            >
              @for (gw of gameweeks(); track gw) {
                <option [value]="gw">Gameweek {{ gw }}</option>
              }
            </select>
          }
        </div>

        @if (gameweeks().length > 0) {
          <div>
            <label for="sort-select" class="block mb-2 font-medium">Sort By:</label>
            <select
              id="sort-select"
              [ngModel]="sortOption()"
              (ngModelChange)="sortOption.set($event)"
              class="border p-2 rounded min-w-[150px]"
            >
              <option value="position">Position</option>
              <option value="points">Points</option>
              <option value="pick_order">Pick Order</option>
              <option value="price">Price</option>
            </select>
          </div>
        }
      </div>

      @if (loading()) {
        <p>Loading...</p>
      } @else {
        <div class="grid grid-cols-1 md:grid-cols-2 gap-8">
          <!-- Husain Team -->
          <div class="border p-4 rounded shadow">
            <h2 class="text-xl font-bold mb-4 text-blue-600">Husain's Team</h2>
            <div class="text-2xl font-bold mb-4 flex justify-between items-baseline">
              <span>Points: {{ myTotalPoints() }}</span>
              <span class="text-lg text-green-600 font-semibold">Value: £{{ myTotalPrice() }}m</span>
            </div>
            <div class="space-y-2">
              @for (pick of myTeam(); track pick.id) {
                <div class="flex items-center justify-between border-b pb-2">
                  <div class="flex items-center gap-2">
                    @if (pick.players?.photo_url) {
                      <img
                        [ngSrc]="pick.players.photo_url"
                        width="40"
                        height="40"
                        class="rounded-full"
                        alt="{{ pick.player }}"
                      />
                    }
                    <div>
                      <div class="font-medium">
                        {{ pick.player }}
                        @if (pick.is_captain) { <span class="text-yellow-500 font-bold">(C)</span> }
                      </div>
                      <div class="text-sm text-gray-500">
                        {{ pick.position }} - {{ pick.players?.club }}
                        @if (pick.pick_order) { <span class="text-xs text-gray-400 ml-1">Pick: {{ pick.pick_order }}</span> }
                        @if (pick.price) { <span class="text-xs text-green-600 ml-1">£{{ pick.price }}m</span> }
                      </div>
                    </div>
                  </div>
                  <div class="font-bold text-lg">{{ pick.points }}</div>
                </div>
              }
            </div>
          </div>

          <!-- Said-Husain Team -->
          <div class="border p-4 rounded shadow">
            <h2 class="text-xl font-bold mb-4 text-red-600">Said-Husain's Team</h2>
            <div class="text-2xl font-bold mb-4 flex justify-between items-baseline">
              <span>Points: {{ brotherTotalPoints() }}</span>
              <span class="text-lg text-green-600 font-semibold">Value: £{{ brotherTotalPrice() }}m</span>
            </div>
            <div class="space-y-2">
              @for (pick of brotherTeam(); track pick.id) {
                <div class="flex items-center justify-between border-b pb-2">
                  <div class="flex items-center gap-2">
                    @if (pick.players?.photo_url) {
                       <img
                        [ngSrc]="pick.players.photo_url"
                        width="40"
                        height="40"
                        class="rounded-full"
                        alt="{{ pick.player }}"
                      />
                    }
                    <div>
                      <div class="font-medium">
                        {{ pick.player }}
                        @if (pick.is_captain) { <span class="text-yellow-500 font-bold">(C)</span> }
                      </div>
                      <div class="text-sm text-gray-500">
                        {{ pick.position }} - {{ pick.players?.club }}
                        @if (pick.pick_order) { <span class="text-xs text-gray-400 ml-1">Pick: {{ pick.pick_order }}</span> }
                        @if (pick.price) { <span class="text-xs text-green-600 ml-1">£{{ pick.price }}m</span> }
                      </div>
                    </div>
                  </div>
                  <div class="font-bold text-lg">{{ pick.points }}</div>
                </div>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export default class IndexPage {
  private supabase = inject(SupabaseService).client;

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
    const { data, error } = await this.supabase
      .from('results')
      .select('gameweek')
      .order('gameweek', { ascending: false });

    if (error) {
      console.error('Error fetching gameweeks:', error);
      this.error.set(error.message);
      return;
    }

    if (data) {
      const uniqueGws = [...new Set(data.map(d => d.gameweek))];
      this.gameweeks.set(uniqueGws);
      if (uniqueGws.length > 0 && !this.selectedGameweek()) {
        this.selectedGameweek.set(uniqueGws[0]);
      }
    }
  }

  async fetchPicks(gw: number) {
    this.loading.set(true);
    this.error.set(null);
    const { data, error } = await this.supabase
      .from('results')
      .select('*, players(photo_url, club)')
      .eq('gameweek', gw);

    if (error) {
      console.error('Error fetching picks:', error);
      this.error.set(error.message);
    } else if (data) {
      this.picks.set(data);
    }
    this.loading.set(false);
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
