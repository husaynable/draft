import {
  Component,
  computed,
  inject,
  resource,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, forkJoin, lastValueFrom } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideTrophy,
  lucideMedal,
  lucideSearch,
  lucideChevronUp,
  lucideChevronDown,
} from '@ng-icons/lucide';

interface TotalPointsStat {
  owner: string;
  points: number;
}

interface GameweekWinsResponse {
  stats: { owner: string; wins: number }[];
  draws: number;
}

interface PlayerStat {
  name: string;
  club: string;
  photo_url: string | null;
  total_points: number;
  total_picks: number;
  avg_points: number;
}

interface PlayersResponse {
  players: PlayerStat[];
  total: number;
}

import { authGuard } from '../core/auth.guard';

export const routeMeta = {
  canActivate: [authGuard],
};

@Component({
  selector: 'app-stats',
  standalone: true,
  imports: [CommonModule, NgIcon],
  providers: [
    provideIcons({
      lucideTrophy,
      lucideMedal,
      lucideSearch,
      lucideChevronUp,
      lucideChevronDown,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container mx-auto px-4 pb-12 sm:px-0">
      <h1 class="text-foreground mb-6 text-2xl font-extrabold tracking-tight md:mb-8 md:text-3xl">
        Статистика
      </h1>

      @if (loading()) {
        <div class="flex items-center justify-center py-12">
          <div
            class="border-primary h-10 w-10 animate-spin rounded-full border-4 border-t-transparent"
          ></div>
        </div>
      } @else {
        <div class="mb-8 grid grid-cols-1 gap-4 md:mb-12 lg:grid-cols-2 lg:gap-8">
          <!-- Total Points Card -->
          <div
            class="bg-card border-border text-card-foreground overflow-hidden rounded-xl border shadow-sm"
          >
            <div class="p-4 sm:p-6">
              <h2 class="text-foreground mb-4 flex items-center text-lg font-bold sm:text-xl">
                <ng-icon name="lucideTrophy" class="mr-2 h-5 w-5 text-yellow-500!" />
                Всего очков
              </h2>
              <div class="space-y-4 sm:space-y-5">
                @for (stat of totalPointsStats(); track stat.owner) {
                  <div>
                    <div class="mb-1 flex items-center justify-between">
                      <span class="text-muted-foreground text-sm font-semibold sm:text-base">{{
                        ownerNames[stat.owner]
                      }}</span>
                      <span class="text-foreground text-base font-bold sm:text-lg">{{
                        stat.points
                      }}</span>
                    </div>
                    <div class="bg-secondary h-2.5 w-full overflow-hidden rounded-full">
                      <div
                        class="h-2.5 rounded-full bg-blue-600"
                        [style.width.%]="(stat.points / maxTotalPoints()) * 100"
                      ></div>
                    </div>
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- Gameweek Wins Card -->
          <div
            class="bg-card border-border text-card-foreground overflow-hidden rounded-xl border shadow-sm"
          >
            <div class="p-4 sm:p-6">
              <h2 class="text-foreground mb-4 flex items-center text-lg font-bold sm:text-xl">
                <ng-icon name="lucideMedal" class="mr-2 h-5 w-5 text-green-500!" />
                Победы в игровых неделях
              </h2>
              <div class="space-y-4 sm:space-y-5">
                @for (stat of gameweekWinsStats(); track stat.owner) {
                  <div>
                    <div class="mb-1 flex items-center justify-between">
                      <span class="text-muted-foreground text-sm font-semibold sm:text-base">{{
                        ownerNames[stat.owner]
                      }}</span>
                      <span class="text-foreground text-base font-bold sm:text-lg">{{
                        stat.wins
                      }}</span>
                    </div>
                    <div class="bg-secondary h-2.5 w-full overflow-hidden rounded-full">
                      <div
                        class="h-2.5 rounded-full bg-green-600"
                        [style.width.%]="(stat.wins / totalGameweeks()) * 100"
                      ></div>
                    </div>
                  </div>
                }
                <div class="text-muted-foreground mt-4 text-right text-sm font-medium">
                  Ничьи: {{ drawCount() }}
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Player Statistics Table -->
        <div
          class="bg-card border-border text-card-foreground overflow-hidden rounded-xl border shadow-sm"
        >
          <div
            class="border-border flex flex-col justify-between gap-4 border-b p-4 sm:p-6 lg:flex-row lg:items-center"
          >
            <div>
              <h2 class="text-foreground text-lg font-bold sm:text-xl">Статистика игроков</h2>
              <p class="text-muted-foreground text-sm">Показатели</p>
            </div>

            <div class="flex w-full flex-col gap-3 sm:flex-row lg:w-auto">
              <div class="relative w-full sm:w-64">
                <div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                  <ng-icon name="lucideSearch" class="text-muted-foreground h-4 w-4" />
                </div>
                <input
                  type="text"
                  (input)="updateSearch($event)"
                  placeholder="Поиск игроков..."
                  class="bg-background border-border focus:ring-ring text-foreground placeholder:text-muted-foreground w-full rounded-md border py-1.5 pr-3 pl-9 text-sm transition-colors focus:ring-1 focus:outline-none"
                />
              </div>

              <div class="bg-muted flex w-fit self-start rounded-lg p-1 sm:self-auto">
                <button
                  (click)="setOwner('all')"
                  class="rounded-md px-3 py-1.5 text-sm font-medium transition-all"
                  [class]="
                    selectedOwner() === 'all'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  "
                >
                  Все
                </button>
                <button
                  (click)="setOwner('hus')"
                  class="rounded-md px-3 py-1.5 text-sm font-medium transition-all"
                  [class]="
                    selectedOwner() === 'hus'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  "
                >
                  Хусайн
                </button>
                <button
                  (click)="setOwner('saidhus')"
                  class="rounded-md px-3 py-1.5 text-sm font-medium transition-all"
                  [class]="
                    selectedOwner() === 'saidhus'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  "
                >
                  Сайд-Хусайн
                </button>
              </div>
            </div>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm whitespace-nowrap">
              <thead class="border-border bg-muted/50 border-b-2 tracking-wider uppercase">
                <tr>
                  <th
                    scope="col"
                    class="text-muted-foreground px-3 py-3 text-xs font-semibold sm:px-6 sm:py-4 sm:text-sm"
                  >
                    Место
                  </th>
                  <th
                    scope="col"
                    class="text-muted-foreground px-3 py-3 text-xs font-semibold sm:px-6 sm:py-4 sm:text-sm"
                  >
                    Игрок
                  </th>

                  <th
                    scope="col"
                    class="group hover:bg-muted cursor-pointer px-3 py-3 text-right text-xs font-semibold sm:px-6 sm:py-4 sm:text-sm"
                    (click)="toggleSort('total_picks')"
                  >
                    <div class="flex items-center justify-end gap-1">
                      <span
                        [class.text-foreground]="sortColumn() === 'total_picks'"
                        class="text-muted-foreground group-hover:text-foreground transition-colors"
                        >Выборы</span
                      >
                      @if (sortColumn() === 'total_picks') {
                        @if (sortDirection() === 'asc') {
                          <ng-icon
                            name="lucideChevronUp"
                            class="text-foreground h-3 w-3 sm:h-4 sm:w-4"
                          />
                        } @else {
                          <ng-icon
                            name="lucideChevronDown"
                            class="text-foreground h-3 w-3 sm:h-4 sm:w-4"
                          />
                        }
                      }
                    </div>
                  </th>

                  <th
                    scope="col"
                    class="group hover:bg-muted cursor-pointer px-3 py-3 text-right text-xs font-semibold sm:px-6 sm:py-4 sm:text-sm"
                    (click)="toggleSort('total_points')"
                  >
                    <div class="flex items-center justify-end gap-1">
                      <span
                        [class.text-foreground]="sortColumn() === 'total_points'"
                        class="text-muted-foreground group-hover:text-foreground transition-colors"
                        >Очки</span
                      >
                      @if (sortColumn() === 'total_points') {
                        @if (sortDirection() === 'asc') {
                          <ng-icon
                            name="lucideChevronUp"
                            class="text-foreground h-3 w-3 sm:h-4 sm:w-4"
                          />
                        } @else {
                          <ng-icon
                            name="lucideChevronDown"
                            class="text-foreground h-3 w-3 sm:h-4 sm:w-4"
                          />
                        }
                      }
                    </div>
                  </th>

                  <th
                    scope="col"
                    class="group hover:bg-muted cursor-pointer px-3 py-3 text-right text-xs font-semibold sm:px-6 sm:py-4 sm:text-sm"
                    (click)="toggleSort('avg_points')"
                  >
                    <div class="flex items-center justify-end gap-1">
                      <span
                        [class.text-foreground]="sortColumn() === 'avg_points'"
                        class="text-muted-foreground group-hover:text-foreground transition-colors"
                        >Очков за игру</span
                      >
                      @if (sortColumn() === 'avg_points') {
                        @if (sortDirection() === 'asc') {
                          <ng-icon
                            name="lucideChevronUp"
                            class="text-foreground h-3 w-3 sm:h-4 sm:w-4"
                          />
                        } @else {
                          <ng-icon
                            name="lucideChevronDown"
                            class="text-foreground h-3 w-3 sm:h-4 sm:w-4"
                          />
                        }
                      }
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-border divide-y">
                @if (playersResource.isLoading()) {
                  @for (i of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; track i) {
                    <tr class="animate-pulse">
                      <td class="px-3 py-3 sm:px-6 sm:py-4">
                        <div class="bg-secondary h-4 w-6 rounded"></div>
                      </td>
                      <td class="px-3 py-3 sm:px-6 sm:py-4">
                        <div class="flex items-center gap-2 sm:gap-3">
                          <div class="bg-secondary h-8 w-8 rounded-full sm:h-10 sm:w-10"></div>
                          <div class="space-y-2">
                            <div class="bg-secondary h-3 w-24 rounded sm:h-4"></div>
                            <div class="bg-secondary h-2.5 w-16 rounded sm:h-3"></div>
                          </div>
                        </div>
                      </td>
                      <td class="px-3 py-3 sm:px-6 sm:py-4">
                        <div class="bg-secondary ml-auto h-4 w-8 rounded"></div>
                      </td>
                      <td class="px-3 py-3 sm:px-6 sm:py-4">
                        <div class="bg-secondary ml-auto h-4 w-12 rounded"></div>
                      </td>
                      <td class="px-3 py-3 sm:px-6 sm:py-4">
                        <div class="bg-secondary ml-auto h-4 w-10 rounded"></div>
                      </td>
                    </tr>
                  }
                } @else {
                  @for (player of paginatedPlayerStats(); track player.name; let i = $index) {
                    <tr class="hover:bg-muted/50 transition-colors">
                      <td class="text-muted-foreground px-3 py-3 font-medium sm:px-6 sm:py-4">
                        {{ (currentPage() - 1) * pageSize() + i + 1 }}
                      </td>
                      <td class="px-3 py-3 sm:px-6 sm:py-4">
                        <div class="flex items-center gap-2 sm:gap-3">
                          @if (player.photo_url) {
                            <img
                              [src]="player.photo_url"
                              [alt]="player.name"
                              class="border-border h-8 w-8 rounded-full border object-cover sm:h-10 sm:w-10"
                            />
                          } @else {
                            <div
                              class="bg-secondary text-muted-foreground border-border flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold sm:h-10 sm:w-10 sm:text-sm"
                            >
                              {{ player.name.charAt(0) }}
                            </div>
                          }
                          <div>
                            <div class="text-foreground text-xs font-bold sm:text-sm">
                              {{ player.name }}
                            </div>
                            <div
                              class="text-muted-foreground text-[10px] font-medium tracking-wide uppercase sm:text-xs"
                            >
                              {{ player.club }}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td class="text-foreground px-3 py-3 text-right font-medium sm:px-6 sm:py-4">
                        {{ player.total_picks }}
                      </td>
                      <td class="text-foreground px-3 py-3 text-right font-bold sm:px-6 sm:py-4">
                        {{ player.total_points }}
                      </td>
                      <td class="px-3 py-3 text-right font-medium text-blue-600 sm:px-6 sm:py-4">
                        {{ player.avg_points | number: '1.1-1' }}
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>

          <!-- Pagination Controls -->
          <div
            class="border-border bg-muted/20 flex flex-col items-center justify-between gap-4 border-t px-4 py-4 sm:flex-row sm:gap-0 sm:px-6"
          >
            <div class="text-muted-foreground text-center text-sm sm:text-left">
              Показано {{ (currentPage() - 1) * pageSize() + 1 }} до
              {{ Math.min(currentPage() * pageSize(), totalCount()) }} из {{ totalCount() }} игроков
            </div>
            <div class="flex gap-2">
              <button
                (click)="prevPage()"
                [disabled]="currentPage() === 1"
                class="border-border bg-card hover:bg-muted/50 text-foreground rounded-md border px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:py-2"
              >
                Назад
              </button>
              <div
                class="text-foreground border-border bg-card flex items-center rounded-md border px-3 text-sm font-medium sm:px-4"
              >
                {{ currentPage() }} / {{ totalPages() }}
              </div>
              <button
                (click)="nextPage()"
                [disabled]="currentPage() === totalPages()"
                class="border-border bg-card hover:bg-muted/50 text-foreground rounded-md border px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:py-2"
              >
                Вперед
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

  // Signals for data from API
  totalPointsStats = signal<TotalPointsStat[]>([]);
  gameweekWinsStats = signal<{ owner: string; wins: number }[]>([]);
  drawCount = signal(0);
  // allPlayerStats = signal<PlayerStat[]>([]);

  ownerNames: Record<string, string> = {
    hus: 'Хусайн',
    saidhus: 'Сайд-Хусайн',
    all: 'Все',
  };

  maxTotalPoints = computed(() => Math.max(...this.totalPointsStats().map((s) => s.points), 1));

  totalGameweeks = computed(() => {
    const wins = this.gameweekWinsStats().reduce((sum, s) => sum + s.wins, 0);
    return wins + this.drawCount();
  });

  selectedOwner = signal<'all' | 'hus' | 'saidhus'>('all');
  sortColumn = signal<'total_picks' | 'total_points' | 'avg_points'>('total_points');
  sortDirection = signal<'asc' | 'desc'>('desc');
  searchQuery = signal('');
  debouncedSearchQuery = toSignal(
    toObservable(this.searchQuery).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );

  // Computed Stats for Players (Server-side filtered)
  playerStats = computed(() => {
    return this.playersResource.value()?.players ?? [];
  });

  pageSize = signal(20);
  currentPage = signal(1);
  protected Math = Math;

  paginatedPlayerStats = computed(() => {
    return this.playerStats();
  });

  totalCount = computed(() => this.playersResource.value()?.total ?? 0);

  totalPages = computed(() => Math.ceil(this.totalCount() / this.pageSize()));

  playersResource = resource({
    params: () => ({
      owner: this.selectedOwner(),
      page: this.currentPage(),
      pageSize: this.pageSize(),
      sort: this.sortColumn(),
      order: this.sortDirection(),
      search: this.debouncedSearchQuery(),
    }),
    loader: (params) =>
      lastValueFrom(
        this.http.get<PlayersResponse>('/api/v1/stats/players', { params: params.params }),
      ),
    defaultValue: { players: [], total: 0 },
  });

  nextPage() {
    if (this.currentPage() < this.totalPages()) {
      this.currentPage.update((p) => p + 1);
    }
  }

  prevPage() {
    if (this.currentPage() > 1) {
      this.currentPage.update((p) => p - 1);
    }
  }

  setOwner(owner: 'all' | 'hus' | 'saidhus') {
    this.selectedOwner.set(owner);
    this.currentPage.set(1);
  }

  toggleSort(column: 'total_picks' | 'total_points' | 'avg_points') {
    if (this.sortColumn() === column) {
      this.sortDirection.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortColumn.set(column);
      this.sortDirection.set('desc');
    }
  }

  updateSearch(event: Event) {
    const input = event.target as HTMLInputElement;
    this.searchQuery.set(input.value);
    // Note: Search only filters current page for now as per design
    // We don't reset to page 1 because we are filtering the *current* page view
  }

  constructor() {
    this.fetchStats();

    // effect(() => {
    //   this.fetchPlayerStats(this.selectedOwner(), this.currentPage(), this.pageSize(), this.sortColumn(), this.sortDirection());
    // });
  }

  async fetchStats() {
    this.loading.set(true);
    try {
      const [points, wins] = await firstValueFrom(
        forkJoin([
          this.http.get<TotalPointsStat[]>('/api/v1/stats/total-points'),
          this.http.get<GameweekWinsResponse>('/api/v1/stats/gameweek-wins'),
        ]),
      );

      this.totalPointsStats.set(points.sort((a, b) => b.points - a.points));
      this.gameweekWinsStats.set(wins.stats);
      this.drawCount.set(wins.draws);

      // Initial fetch of players
      // await this.fetchPlayerStats(this.selectedOwner(), this.currentPage(), this.pageSize());
    } catch (e) {
      console.error('Error fetching stats:', e);
    } finally {
      this.loading.set(false);
    }
  }

  // async fetchPlayerStats(owner: string, page: number, pageSize: number, sort: 'picks' | 'points' | 'avg', order: 'asc' | 'desc') {
  //   // We don't set global loading here to avoid disrupting the charts,
  //   // maybe we should add a tableLoading state?
  //   // For now we will just update the data.
  //   const url = owner === 'all' ? '/api/v1/stats/players' : `/api/v1/stats/players?owner=${owner}`;

  //   try {
  //     const players = await firstValueFrom(
  //       this.http.get<PlayerStatResponse[]>(url, { params: { page, pageSize, sort, order } }),
  //     );
  //     // Map response to match PlayerStat interface (renaming 'players' -> 'player')
  //     this.allPlayerStats.set(
  //       players.map((p) => ({
  //         ...p,
  //         player: p.players,
  //       })),
  //     );
  //   } catch (e) {
  //     console.error('Error fetching player stats:', e);
  //   }
  // }
}
