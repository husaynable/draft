import { ChangeDetectionStrategy, Component, inject, input, signal, effect, ElementRef, afterNextRender, INJECTOR } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { PlayerHistoryModel } from 'src/server/routes/api/v1/stats/player-history';
import { OverlayRef } from '@angular/cdk/overlay';

@Component({
    selector: 'app-player-stats-popover',
    standalone: true,
    imports: [CommonModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="bg-card text-card-foreground w-80 rounded-lg border shadow-lg p-4">
      <div class="flex flex-col gap-2">
        <h3 class="font-semibold leading-none tracking-tight">{{ playerName() }}</h3>
        <p class="text-sm text-muted-foreground">История выступлений</p>
      </div>
      
      <div class="mt-4">
        @if (loading()) {
            <div class="flex justify-center py-4">
               <div class="border-primary h-6 w-6 animate-spin rounded-full border-2 border-t-transparent"></div>
            </div>
        } @else if (error()) {
            <div class="text-destructive text-sm">{{ error() }}</div>
        } @else {
            <div class="rounded-md border">
              <table class="w-full text-sm">
                <thead>
                  <tr class="border-b bg-muted/50 transition-colors hover:bg-muted/50">
                    <th class="h-10 px-4 text-left align-middle font-medium text-muted-foreground">GW</th>
                    <th class="h-10 px-4 text-left align-middle font-medium text-muted-foreground">Owner</th>
                    <th class="h-10 px-4 text-right align-middle font-medium text-muted-foreground">Pts</th>
                    <th class="h-10 px-4 text-right align-middle font-medium text-muted-foreground">£</th>
                  </tr>
                </thead>
                <tbody>
                  @for (stat of history(); track stat.gameweek) {
                    <tr class="border-b transition-colors hover:bg-muted/50 last:border-0 text-foreground">
                      <td class="p-2 px-4 align-middle">{{ stat.gameweek }}</td>
                      <td class="p-2 px-4 align-middle">{{ stat.owner }}</td>
                      <td class="p-2 px-4 text-right align-middle font-bold">{{ stat.points }}</td>
                      <td class="p-2 px-4 text-right align-middle">{{ stat.price }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            
            <div class="mt-4 flex justify-between text-sm font-medium">
               <span>Всего очков:</span>
               <span>{{ totalPoints() }}</span>
            </div>
             <div class="flex justify-between text-sm font-medium text-muted-foreground">
               <span>Очков за игру:</span>
               <span>{{ avgPoints() }}</span>
            </div>
        }
      </div>
    </div>
  `,
})
export class PlayerStatsPopoverComponent {
    private http = inject(HttpClient);
    private overlayRef = inject(OverlayRef);
    private injector = inject(INJECTOR);

    playerName = input.required<string>();

    history = signal<PlayerHistoryModel[]>([]);
    loading = signal(false);
    error = signal<string | null>(null);

    totalPoints = signal(0);
    avgPoints = signal('0.0');

    constructor() {
        effect(() => {
            const name = this.playerName();
            if (name) {
                this.fetchHistory(name);
            }
        });
    }

    async fetchHistory(name: string) {
        this.loading.set(true);
        this.error.set(null);
        try {
            const data = await firstValueFrom(
                this.http.get<PlayerHistoryModel[]>('/api/v1/stats/player-history', { params: { name } })
            );
            this.history.set(data);

            const total = data.reduce((sum, item) => sum + item.points, 0);
            this.totalPoints.set(total);
            this.avgPoints.set((total / (data.length || 1)).toFixed(1));
        } catch (e) {
            console.error('Error fetching player history:', e);
            this.error.set('Failed to load history');
        } finally {
            this.loading.set(false);
            afterNextRender(() => {
                this.overlayRef?.updatePosition();
            }, { injector: this.injector });
        }
    }
}
