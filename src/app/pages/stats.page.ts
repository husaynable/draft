import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Database } from '../../shared/database';
import { firstValueFrom } from 'rxjs';

type ResultWithPlayer = Database["public"]["Tables"]["results"]["Row"] & {
  players: Pick<Database["public"]["Tables"]["players"]["Row"], 'name' | 'club' | 'photo_url'> | null
};

@Component({
  selector: 'app-stats',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="container mx-auto px-4 sm:px-0 pb-12">
      <h1 class="text-2xl md:text-3xl font-extrabold mb-6 md:mb-8 text-foreground tracking-tight">Statistics</h1>

      @if (loading()) {
        <div class="flex items-center justify-center py-12">
           <div class="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
        </div>
      } @else {
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-8 mb-8 md:mb-12">

          <!-- Total Points Card -->
          <div class="bg-card border border-border text-card-foreground shadow-sm rounded-xl overflow-hidden">
             <div class="p-4 sm:p-6">
                <h2 class="text-lg sm:text-xl font-bold mb-4 text-foreground flex items-center">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 mr-2 text-yellow-500"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>
                  Total Points
                </h2>
                <div class="space-y-4 sm:space-y-5">
                  @for (stat of totalPointsStats(); track stat.owner) {
                    <div>
                      <div class="flex justify-between items-center mb-1">
                        <span class="text-sm sm:text-base font-semibold text-muted-foreground">{{ ownerNames[stat.owner] }}</span>
                        <span class="text-base sm:text-lg font-bold text-foreground">{{ stat.points }}</span>
                      </div>
                      <div class="w-full bg-secondary rounded-full h-2.5 overflow-hidden">
                        <div class="bg-blue-600 h-2.5 rounded-full" [style.width.%]="(stat.points / maxTotalPoints()) * 100"></div>
                      </div>
                    </div>
                  }
                </div>
             </div>
          </div>

          <!-- Gameweek Wins Card -->
          <div class="bg-card border border-border text-card-foreground shadow-sm rounded-xl overflow-hidden">
             <div class="p-4 sm:p-6">
                <h2 class="text-lg sm:text-xl font-bold mb-4 text-foreground flex items-center">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 mr-2 text-green-500"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>
                  Gameweek Wins
                </h2>
                <div class="space-y-4 sm:space-y-5">
                  @for (stat of gameweekWinsStats(); track stat.owner) {
                    <div>
                      <div class="flex justify-between items-center mb-1">
                        <span class="text-sm sm:text-base font-semibold text-muted-foreground">{{ ownerNames[stat.owner] }}</span>
                        <span class="text-base sm:text-lg font-bold text-foreground">{{ stat.wins }}</span>
                      </div>
                      <div class="w-full bg-secondary rounded-full h-2.5 overflow-hidden">
                        <div class="bg-green-600 h-2.5 rounded-full" [style.width.%]="(stat.wins / totalGameweeks()) * 100"></div>
                      </div>
                    </div>
                  }
                  <div class="text-sm font-medium text-muted-foreground mt-4 text-right">
                    Draws: {{ drawCount() }}
                  </div>
                </div>
             </div>
          </div>

        </div>

        <!-- Player Statistics Table -->
         <div class="bg-card border border-border text-card-foreground shadow-sm rounded-xl overflow-hidden">
            <div class="p-4 sm:p-6 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 class="text-lg sm:text-xl font-bold text-foreground">Player Statistics</h2>
                <p class="text-sm text-muted-foreground">Performance metrics</p>
              </div>
              
              <div class="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
                <div class="relative w-full sm:w-64">
                  <div class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </div>
                  <input 
                    type="text" 
                    (input)="updateSearch($event)"
                    placeholder="Search players..." 
                    class="w-full pl-9 pr-3 py-1.5 text-sm bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-ring text-foreground placeholder:text-muted-foreground transition-colors"
                  >
                </div>

                <div class="flex bg-muted rounded-lg p-1 self-start sm:self-auto w-fit">
                  <button 
                    (click)="setOwner('all')"
                    class="px-3 py-1.5 text-sm font-medium rounded-md transition-all"
                    [class]="selectedOwner() === 'all' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
                  >
                    All
                  </button>
                  <button 
                    (click)="setOwner('hus')"
                    class="px-3 py-1.5 text-sm font-medium rounded-md transition-all"
                    [class]="selectedOwner() === 'hus' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
                  >
                    Husain
                  </button>
                  <button 
                    (click)="setOwner('saidhus')"
                    class="px-3 py-1.5 text-sm font-medium rounded-md transition-all"
                    [class]="selectedOwner() === 'saidhus' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
                  >
                    Said-Husain
                  </button>
                </div>
              </div>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm whitespace-nowrap">
                <thead class="uppercase tracking-wider border-b-2 border-border bg-muted/50">
                  <tr>
                    <th scope="col" class="px-3 py-3 sm:px-6 sm:py-4 font-semibold text-muted-foreground text-xs sm:text-sm">Rank</th>
                    <th scope="col" class="px-3 py-3 sm:px-6 sm:py-4 font-semibold text-muted-foreground text-xs sm:text-sm">Player</th>
                    
                    <th scope="col" class="px-3 py-3 sm:px-6 sm:py-4 font-semibold text-right text-xs sm:text-sm cursor-pointer group hover:bg-muted" (click)="toggleSort('picks')">
                      <div class="flex items-center justify-end gap-1">
                        <span [class.text-foreground]="sortColumn() === 'picks'" class="text-muted-foreground group-hover:text-foreground transition-colors">Picks</span>
                        @if (sortColumn() === 'picks') {
                           @if (sortDirection() === 'asc') {
                             <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3 sm:w-4 sm:h-4 text-foreground"><path d="m18 15-6-6-6 6"/></svg>
                           } @else {
                             <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3 sm:w-4 sm:h-4 text-foreground"><path d="m6 9 6 6 6-6"/></svg>
                           }
                        }
                      </div>
                    </th>

                    <th scope="col" class="px-3 py-3 sm:px-6 sm:py-4 font-semibold text-right text-xs sm:text-sm cursor-pointer group hover:bg-muted" (click)="toggleSort('points')">
                      <div class="flex items-center justify-end gap-1">
                        <span [class.text-foreground]="sortColumn() === 'points'" class="text-muted-foreground group-hover:text-foreground transition-colors">Pts</span>
                        @if (sortColumn() === 'points') {
                           @if (sortDirection() === 'asc') {
                             <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3 sm:w-4 sm:h-4 text-foreground"><path d="m18 15-6-6-6 6"/></svg>
                           } @else {
                             <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3 sm:w-4 sm:h-4 text-foreground"><path d="m6 9 6 6 6-6"/></svg>
                           }
                        }
                      </div>
                    </th>

                    <th scope="col" class="px-3 py-3 sm:px-6 sm:py-4 font-semibold text-right text-xs sm:text-sm cursor-pointer group hover:bg-muted" (click)="toggleSort('avg')">
                      <div class="flex items-center justify-end gap-1">
                        <span [class.text-foreground]="sortColumn() === 'avg'" class="text-muted-foreground group-hover:text-foreground transition-colors">Avg</span>
                         @if (sortColumn() === 'avg') {
                           @if (sortDirection() === 'asc') {
                             <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3 sm:w-4 sm:h-4 text-foreground"><path d="m18 15-6-6-6 6"/></svg>
                           } @else {
                             <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3 sm:w-4 sm:h-4 text-foreground"><path d="m6 9 6 6 6-6"/></svg>
                           }
                        }
                      </div>
                    </th>

                  </tr>
                </thead>
                <tbody class="divide-y divide-border">
                  @for (player of paginatedPlayerStats(); track player.player.name; let i = $index) {
                    <tr class="hover:bg-muted/50 transition-colors">
                      <td class="px-3 py-3 sm:px-6 sm:py-4 text-muted-foreground font-medium">{{ (currentPage() - 1) * pageSize() + i + 1 }}</td>
                      <td class="px-3 py-3 sm:px-6 sm:py-4">
                        <div class="flex items-center gap-2 sm:gap-3">
                           @if (player.player.photo_url) {
                            <img [src]="player.player.photo_url" [alt]="player.player.name" class="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover border border-border">
                           } @else {
                            <div class="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-secondary flex items-center justify-center text-muted-foreground font-bold border border-border text-xs sm:text-sm">
                              {{ player.player.name.charAt(0) }}
                            </div>
                           }
                           <div>
                             <div class="font-bold text-foreground text-xs sm:text-sm">{{ player.player.name }}</div>
                             <div class="text-[10px] sm:text-xs text-muted-foreground font-medium uppercase tracking-wide">{{ player.player.club }}</div>
                           </div>
                        </div>
                      </td>
                      <td class="px-3 py-3 sm:px-6 sm:py-4 font-medium text-foreground text-right">{{ player.picks }}</td>
                      <td class="px-3 py-3 sm:px-6 sm:py-4 font-bold text-foreground text-right">{{ player.points }}</td>
                      <td class="px-3 py-3 sm:px-6 sm:py-4 font-medium text-blue-600 text-right">{{ player.avg | number:'1.1-1' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            
            <!-- Pagination Controls -->
            <div class="flex flex-col sm:flex-row items-center justify-between px-4 sm:px-6 py-4 border-t border-border bg-muted/20 gap-4 sm:gap-0">
              <div class="text-sm text-muted-foreground text-center sm:text-left">
                Showing {{ (currentPage() - 1) * pageSize() + 1 }} to {{ Math.min(currentPage() * pageSize(), playerStats().length) }} of {{ playerStats().length }} results
              </div>
              <div class="flex gap-2">
                <button 
                  (click)="prevPage()" 
                  [disabled]="currentPage() === 1"
                  class="px-3 py-1.5 sm:px-4 sm:py-2 text-sm font-medium rounded-md border border-border bg-card hover:bg-muted/50 disabled:opacity-50 disabled:cursor-not-allowed text-foreground transition-colors"
                >
                  Previous
                </button>
                <div class="flex items-center px-3 sm:px-4 text-sm font-medium text-foreground border border-border rounded-md bg-card">
                  {{ currentPage() }} / {{ totalPages() }}
                </div>
                <button 
                  (click)="nextPage()" 
                  [disabled]="currentPage() === totalPages()"
                  class="px-3 py-1.5 sm:px-4 sm:py-2 text-sm font-medium rounded-md border border-border bg-card hover:bg-muted/50 disabled:opacity-50 disabled:cursor-not-allowed text-foreground transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
         </div>
      }
    </div>
  `,
})
export default class StatsPage {
  private http = inject(HttpClient);

  loading = signal(true);
  allResults = signal<ResultWithPlayer[]>([]);

  ownerNames: Record<string, string> = {
    hus: 'Husain',
    saidhus: 'Said Husain',
    all: 'All'
  };

  // Computed Stats
  uniqueOwners = computed(() => [...new Set(this.allResults().map(r => r.owner))]);

  totalPointsStats = computed(() => {
    const owners = this.uniqueOwners();
    const stats = owners.map(owner => ({
      owner,
      points: this.allResults()
        .filter(r => r.owner === owner)
        .reduce((sum, r) => sum + r.points, 0)
    }));
    return stats.sort((a, b) => b.points - a.points);
  });

  maxTotalPoints = computed(() => Math.max(...this.totalPointsStats().map(s => s.points), 1));

  gameweekWinsStats = computed(() => {
    const wins: Record<string, number> = {};
    const owners = this.uniqueOwners();
    owners.forEach(o => wins[o] = 0);

    const gameweeks = [...new Set(this.allResults().map(r => r.gameweek))];

    gameweeks.forEach(gw => {
      const gwResults = this.allResults().filter(r => r.gameweek === gw);
      const gwPoints: Record<string, number> = {};
      owners.forEach(o => {
        gwPoints[o] = gwResults.filter(r => r.owner === o).reduce((sum, r) => sum + r.points, 0);
      });

      let maxPoints = -1;

      // Determine max points first
      Object.keys(gwPoints).forEach(o => {
          if (gwPoints[o] > maxPoints) maxPoints = gwPoints[o];
      });

      // Determine winners (could be multiple if draw)
      const winners = Object.keys(gwPoints).filter(o => gwPoints[o] === maxPoints);
      
      if (winners.length === 1 && maxPoints > 0) {
          wins[winners[0]]++;
      }
      // If winners.length > 1, it's a draw, no one gets a win stat increment
    });

    return Object.entries(wins)
      .map(([owner, count]) => ({ owner, wins: count }))
      .sort((a, b) => b.wins - a.wins);
  });

  drawCount = computed(() => {
     let draws = 0;
     const gameweeks = [...new Set(this.allResults().map(r => r.gameweek))];
     const owners = this.uniqueOwners();

     gameweeks.forEach(gw => {
       const gwResults = this.allResults().filter(r => r.gameweek === gw);
       const gwPoints = owners.map(o => gwResults.filter(r => r.owner === o).reduce((sum, r) => sum + r.points, 0));
       
       // Simple draw logic: if max points are shared by > 1 person.
       const max = Math.max(...gwPoints);
       const winners = gwPoints.filter(p => p === max);
       if (winners.length > 1 && max > 0) {
           draws++;
       }
     });
     return draws;
  });

  totalGameweeks = computed(() => new Set(this.allResults().map(r => r.gameweek)).size);

  selectedOwner = signal<'all' | 'hus' | 'saidhus'>('all');
  sortColumn = signal<'picks' | 'points' | 'avg'>('points');
  sortDirection = signal<'asc' | 'desc'>('desc');
  searchQuery = signal('');

  playerStats = computed(() => {
      const stats = new Map<string, { player: NonNullable<ResultWithPlayer['players']>, picks: number, points: number }>();
      const filter = this.selectedOwner();
      const search = this.searchQuery().toLowerCase();
      
      this.allResults().forEach(r => {
          if (!r.players) return;
          if (filter !== 'all' && r.owner !== filter) return;

          const key = r.players.name;
          // Pre-filter here or post-filter? 
          // Post-filter is better for aggregated searching if we wanted that, 
          // but pre-filter is efficient if we want to search names.
          // Wait, if we filter here, we only aggregate matching picks? 
          // The problem asks to "search by player name". 
          // Usually this means filter the visible list of players.
          // If we filter raw results, player might disappear if they match but some picks don't? No, name is constant.
          // However, efficient to filter after aggregation so we check unique names once.
          
          const current = stats.get(key) || { player: r.players, picks: 0, points: 0 };
          
          stats.set(key, {
              player: r.players,
              picks: current.picks + 1,
              points: current.points + r.points
          });
      });

      let result = Array.from(stats.values())
        .map(s => ({
            ...s,
            avg: s.points / s.picks
        }));
        
      if (search) {
        result = result.filter(s => s.player.name.toLowerCase().includes(search));
      }

      const col = this.sortColumn();
      const dir = this.sortDirection();

      return result.sort((a, b) => {
        const valA = a[col];
        const valB = b[col];
        return dir === 'asc' ? valA - valB : valB - valA;
      });
  });

  pageSize = signal(20);
  currentPage = signal(1);
  protected Math = Math;

  paginatedPlayerStats = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize();
    const end = start + this.pageSize();
    return this.playerStats().slice(start, end);
  });

  totalPages = computed(() => Math.ceil(this.playerStats().length / this.pageSize()));

  nextPage() {
    if (this.currentPage() < this.totalPages()) {
      this.currentPage.update(p => p + 1);
    }
  }

  prevPage() {
    if (this.currentPage() > 1) {
      this.currentPage.update(p => p - 1);
    }
  }

  setOwner(owner: 'all' | 'hus' | 'saidhus') {
    this.selectedOwner.set(owner);
    this.currentPage.set(1);
  }

  toggleSort(column: 'picks' | 'points' | 'avg') {
    if (this.sortColumn() === column) {
      this.sortDirection.update(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortColumn.set(column);
      this.sortDirection.set('desc');
    }
  }

  updateSearch(event: Event) {
    const input = event.target as HTMLInputElement;
    this.searchQuery.set(input.value);
    this.currentPage.set(1);
  }

  constructor() {
    this.fetchStats();
  }

  async fetchStats() {
    this.loading.set(true);
    try {
      const data = await firstValueFrom(
        this.http.get<ResultWithPlayer[]>('/api/v1/stats')
      );
      this.allResults.set(data);
    } catch (e) {
      console.error('Error fetching stats:', e);
    } finally {
      this.loading.set(false);
    }
  }
}
