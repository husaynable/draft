import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Database } from '../../shared/database';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-stats',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="container mx-auto">
      <h1 class="text-2xl font-bold mb-6">Statistics</h1>

      @if (loading()) {
        <div class="flex items-center justify-center py-8">
           <div class="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
        </div>
      } @else {
        <div class="grid grid-cols-1 md:grid-cols-2 gap-8">

          <!-- Total Points Card -->
          <div class="border p-6 rounded shadow">
            <h2 class="text-xl font-bold mb-4 text-gray-800">Total Points</h2>
            <div class="space-y-4">
              @for (stat of totalPointsStats(); track stat.owner) {
                <div class="flex justify-between items-center">
                  <span class="text-lg font-medium">{{ stat.owner }}</span>
                  <span class="text-2xl font-bold text-blue-600">{{ stat.points }}</span>
                </div>
                <!-- Simple bar chart visual -->
                <div class="w-full bg-gray-200 rounded-full h-2.5">
                  <div class="bg-blue-600 h-2.5 rounded-full" [style.width.%]="(stat.points / maxTotalPoints()) * 100"></div>
                </div>
              }
            </div>
          </div>

          <!-- Gameweek Wins Card -->
          <div class="border p-6 rounded shadow">
            <h2 class="text-xl font-bold mb-4 text-gray-800">Gameweek Wins</h2>
            <div class="space-y-4">
              @for (stat of gameweekWinsStats(); track stat.owner) {
                <div class="flex justify-between items-center">
                  <span class="text-lg font-medium">{{ stat.owner }}</span>
                  <span class="text-2xl font-bold text-green-600">{{ stat.wins }}</span>
                </div>
                 <div class="w-full bg-gray-200 rounded-full h-2.5">
                  <div class="bg-green-600 h-2.5 rounded-full" [style.width.%]="(stat.wins / totalGameweeks()) * 100"></div>
                </div>
              }
              <div class="text-sm text-gray-500 mt-2 text-right">
                Draws: {{ drawCount() }}
              </div>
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
  allResults = signal<Database["public"]["Tables"]["results"]["Row"][]>([]);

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
    let draws = 0;

    const gameweeks = [...new Set(this.allResults().map(r => r.gameweek))];

    gameweeks.forEach(gw => {
      const gwResults = this.allResults().filter(r => r.gameweek === gw);

      const gwPoints: Record<string, number> = {};
      owners.forEach(o => {
        gwPoints[o] = gwResults.filter(r => r.owner === o).reduce((sum, r) => sum + r.points, 0);
      });

      // Find winner
      let maxPoints = -1;
      let winner = null;
      let isDraw = false;

      owners.forEach(o => {
        if (gwPoints[o] > maxPoints) {
          maxPoints = gwPoints[o];
          winner = o;
          isDraw = false;
        } else if (gwPoints[o] === maxPoints) {
          isDraw = true;
        }
      });

      if (isDraw) {
        draws++;
      } else if (winner) {
        wins[winner]++;
      }
    });

    return Object.entries(wins)
      .map(([owner, count]) => ({ owner, wins: count }))
      .sort((a, b) => b.wins - a.wins);
  });

  drawCount = computed(() => {
     // Recalculate draws strictly for the view (or store it in a signal if needed efficiently)
     // For simplicity, re-running logic or extracting it.
     // Let's just do a quick calc here as the dataset is small.
     let draws = 0;
     const gameweeks = [...new Set(this.allResults().map(r => r.gameweek))];
     const owners = this.uniqueOwners();

     gameweeks.forEach(gw => {
       const gwResults = this.allResults().filter(r => r.gameweek === gw);
       const gwPoints = owners.map(o => gwResults.filter(r => r.owner === o).reduce((sum, r) => sum + r.points, 0));
       // If all have same points (and more than 0 points total involved to be safe? No, 0-0 is a draw)
       if (gwPoints.every(p => p === gwPoints[0]) && gwPoints.length > 0) {
         draws++;
       }
       // Note: logic above handles > 2 people draws, but strictly for 2 people:
       else if (gwPoints.length === 2 && gwPoints[0] === gwPoints[1]) {
           // handled by every
       }
       // Wait, my previous logic in gameweekWinsStats was: maxPoints check.
       // If top 2 are tied, it's a draw.
       // Let's stick to simple for 2 users:
       // ownerA vs ownerB.
     });
     // actually the previous computed calculated wins correctly, I can just subtract total wins from total gameweeks to get draws?
     // Yes, totalGW - sum(wins) = draws.
     const totalWins = this.gameweekWinsStats().reduce((sum, s) => sum + s.wins, 0);
     return gameweeks.length - totalWins;
  });

  totalGameweeks = computed(() => new Set(this.allResults().map(r => r.gameweek)).size);


  constructor() {
    this.fetchStats();
  }

  async fetchStats() {
    this.loading.set(true);
    try {
      const data = await firstValueFrom(
        this.http.get<Database["public"]["Tables"]["results"]["Row"][]>('/api/v1/stats')
      );
      this.allResults.set(data);
    } catch (e) {
      console.error('Error fetching stats:', e);
    } finally {
      this.loading.set(false);
    }
  }
}
