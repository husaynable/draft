import { Component, inject, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DraftService } from '../core/draft.service';
import { AuthService } from '../core/auth.service';
import { authGuard } from '../core/auth.guard';
import { Router } from '@angular/router';

export const routeMeta = {
  canActivate: [authGuard],
};

export interface PlayerSearchResult {
  name: string;
  club: string;
  photo_url: string;
  selectedPos?: string;
  selectedPrice?: number;
}

@Component({
  selector: 'app-draft',
  standalone: true,
  imports: [CommonModule, FormsModule, NgOptimizedImage],
  template: `
    @let state = draftService.state();
    @if (state.isActive) {
      <div class="space-y-6 pb-20">
        <div class="flex items-center justify-between">
          <div>
            <h1 class="text-3xl font-bold tracking-tight">Драфт</h1>
            <p class="text-muted-foreground">Игровая неделя {{ state.gameweek }}</p>
          </div>

          @if (state.picksCount >= 22) {
            <button
              (click)="finishDraft()"
              class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
            >
              Завершить драфт
            </button>
          }
        </div>

        <!-- Turn & Budgets Info -->
        <div class="grid gap-4 md:grid-cols-3">
          <div
            class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-6 shadow-sm"
            [class.ring-2]="isMyTurn(state.currentTurn)"
            [class.ring-primary]="isMyTurn(state.currentTurn)"
          >
            <h3 class="mb-2 text-lg font-semibold">Очередь</h3>
            <p class="text-2xl font-bold" [class.text-primary]="isMyTurn(state.currentTurn)">
              {{ getTurnDisplayName(state.currentTurn) }}
            </p>
          </div>

          <div
            class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-6 shadow-sm"
          >
            <h3 class="mb-2 text-lg font-semibold text-red-600 dark:text-red-400">
              Бюджет Хусайна
            </h3>
            <p class="text-3xl font-bold">£{{ state.husBudget }}m</p>
          </div>

          <div
            class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-6 shadow-sm"
          >
            <h3 class="mb-2 text-lg font-semibold text-blue-600 dark:text-blue-400">
              Бюджет Сайда-Хусайна
            </h3>
            <p class="text-3xl font-bold">£{{ state.saidhusBudget }}m</p>
          </div>
        </div>

        <!-- Search Area (Only visible on current user's turn) -->
        @if (isMyTurn(state.currentTurn) && state.picksCount < 22) {
          <div class="bg-card mt-6 rounded-xl border p-6 shadow-sm">
            <h3 class="mb-4 text-lg font-semibold">Поиск игрока</h3>
            <div class="mb-4 flex gap-2">
              <input
                type="text"
                [(ngModel)]="searchQuery"
                (keyup.enter)="search()"
                placeholder="Введите имя игрока..."
                class="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              />
              <button
                (click)="search()"
                class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
              >
                Искать
              </button>
            </div>

            @if (searchResults().length > 0) {
              <div class="max-h-[400px] space-y-4 overflow-y-auto">
                @for (player of searchResults(); track player.name) {
                  <div
                    class="flex items-center justify-between border-b pb-4 last:border-0 last:pb-0"
                  >
                    <div class="flex items-center gap-4">
                      @if (player.photo_url) {
                        <div class="relative h-10 w-10 overflow-hidden rounded-full border">
                          <img
                            [ngSrc]="player.photo_url"
                            width="40"
                            height="40"
                            class="h-full w-full object-cover"
                            [alt]="player.name"
                          />
                        </div>
                      }
                      <div>
                        <p class="text-sm font-medium">{{ player.name }}</p>
                        <p class="text-muted-foreground text-xs">{{ player.club }}</p>
                      </div>
                    </div>

                    <div class="flex gap-2">
                      <select
                        class="border-input bg-background h-9 w-20 rounded-md border px-3 py-1 text-sm shadow-sm"
                        [(ngModel)]="player.selectedPos"
                      >
                        <option value="GK">GK</option>
                        <option value="LB">LB</option>
                        <option value="CB">CB</option>
                        <option value="RB">RB</option>
                        <option value="LM">LM</option>
                        <option value="CM">CM</option>
                        <option value="RM">RM</option>
                        <option value="LW">LW</option>
                        <option value="AM">AM</option>
                        <option value="RW">RW</option>
                        <option value="CF">CF</option>
                        <option value="ST">ST</option>
                      </select>

                      <input
                        type="number"
                        step="0.1"
                        class="border-input bg-background h-9 w-20 rounded-md border px-3 py-1 text-sm shadow-sm"
                        [(ngModel)]="player.selectedPrice"
                        placeholder="Цена"
                      />

                      <button
                        (click)="pick(player)"
                        [disabled]="draftService.loading()"
                        class="ring-offset-background focus-visible:ring-ring inline-flex h-9 items-center justify-center rounded-md bg-green-600 px-3 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-green-700 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
                      >
                        Забрать
                      </button>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        } @else if (!state.isActive) {
          <div class="bg-card mt-6 flex justify-center rounded-xl border p-6 text-center shadow-sm">
            <p class="text-lg">Нет активного драфта.</p>
          </div>
        }
      </div>
    }
  `,
})
export default class DraftPage implements OnInit, OnDestroy {
  protected readonly draftService = inject(DraftService);
  protected readonly authService = inject(AuthService);
  private router = inject(Router);

  searchQuery = '';
  searchResults = signal<PlayerSearchResult[]>([]);

  ngOnInit() {
    this.draftService.fetchState();
    this.draftService.listenForPicks();
  }

  ngOnDestroy() {
    this.draftService.unsubscribeFromPicks();
  }

  isMyTurn(turn: 'hus' | 'saidhus' | null): boolean {
    return turn === this.authService.currentUser();
  }

  getTurnDisplayName(turn: 'hus' | 'saidhus' | null): string {
    if (turn === 'hus') return 'Husain';
    if (turn === 'saidhus') return 'Said-Husain';
    return '-';
  }

  async search() {
    if (!this.searchQuery) return;
    try {
      const results = (await this.draftService.searchPlayers(
        this.searchQuery,
      )) as PlayerSearchResult[];
      // add default placeholders for pos and price
      for (const p of results) {
        p.selectedPos = 'GK';
        p.selectedPrice = 5.0;
      }
      this.searchResults.set(results);
    } catch (e) {
      console.error(e);
    }
  }

  async pick(player: PlayerSearchResult) {
    if (!player.selectedPos || !player.selectedPrice) {
      alert('Укажите позицию и цену');
      return;
    }

    try {
      await this.draftService.pickPlayer({
        gameweek: this.draftService.state().gameweek!,
        owner: this.authService.currentUser()!,
        player: player.name,
        club: player.club,
        position: player.selectedPos,
        price: player.selectedPrice,
        is_captain: false,
      });
      this.searchQuery = '';
      this.searchResults.set([]);
    } catch (e) {
      console.error(e);
      alert('Ошибка при выборе: ' + (e as Error).message);
    }
  }

  finishDraft() {
    // If the draft is completely finished, nav to index.
    // State is automatically deactivated when 22 picks are reached, so we just navigate.
    this.router.navigate(['/']);
  }
}
