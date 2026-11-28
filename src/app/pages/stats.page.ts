import {
  Component,
  DestroyRef,
  Injector,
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
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideTrophy,
  lucideMedal,
  lucideSearch,
  lucideChevronUp,
  lucideChevronDown,
  lucideTrendingUp,
} from '@ng-icons/lucide';
import { authGuard } from '../core/auth.guard';
import { createPhotoFallbackState, getPlayerInitials } from '../core/player-photo';
import { getOwnerDisplayName } from '../core/positions';
import { PlayerStatsPopoverComponent } from '../components/player-stats-popover.component';
import type { GameweekBreakdown } from 'src/server/routes/api/v1/stats/gameweek-wins';

interface TotalPointsStat {
  owner: string;
  points: number;
}

interface GameweekWinsResponse {
  stats: { owner: string; wins: number }[];
  draws: number;
  gameweeks?: GameweekBreakdown[];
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

export const routeMeta = {
  canActivate: [authGuard],
};

@Component({
  selector: 'app-stats',
  imports: [CommonModule, NgIcon],
  providers: [
    provideIcons({
      lucideTrophy,
      lucideMedal,
      lucideSearch,
      lucideChevronUp,
      lucideChevronDown,
      lucideTrendingUp,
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
        <div class="mb-6 grid grid-cols-1 gap-4 md:mb-8 lg:grid-cols-2 lg:gap-6">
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
                      <span
                        class="text-sm font-semibold sm:text-base"
                        [class.text-red-600]="isHus(stat.owner)"
                        [class.dark:text-red-400]="isHus(stat.owner)"
                        [class.text-blue-600]="!isHus(stat.owner)"
                        [class.dark:text-blue-400]="!isHus(stat.owner)"
                        >{{ formatOwner(stat.owner) }}</span
                      >
                      <span class="text-foreground text-base font-bold tabular-nums sm:text-lg">{{
                        stat.points
                      }}</span>
                    </div>
                    <div class="bg-secondary h-2.5 w-full overflow-hidden rounded-full">
                      <div
                        class="h-2.5 rounded-full transition-all duration-300"
                        [class.bg-red-500]="isHus(stat.owner)"
                        [class.bg-blue-500]="!isHus(stat.owner)"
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
                <ng-icon name="lucideMedal" class="mr-2 h-5 w-5 text-emerald-500!" />
                Победы в игровых неделях
              </h2>
              <div class="space-y-4 sm:space-y-5">
                @for (stat of gameweekWinsStats(); track stat.owner) {
                  <div>
                    <div class="mb-1 flex items-center justify-between">
                      <span
                        class="text-sm font-semibold sm:text-base"
                        [class.text-red-600]="isHus(stat.owner)"
                        [class.dark:text-red-400]="isHus(stat.owner)"
                        [class.text-blue-600]="!isHus(stat.owner)"
                        [class.dark:text-blue-400]="!isHus(stat.owner)"
                        >{{ formatOwner(stat.owner) }}</span
                      >
                      <span class="text-foreground text-base font-bold tabular-nums sm:text-lg">{{
                        stat.wins
                      }}</span>
                    </div>
                    <div class="bg-secondary h-2.5 w-full overflow-hidden rounded-full">
                      <div
                        class="h-2.5 rounded-full transition-all duration-300"
                        [class.bg-red-500]="isHus(stat.owner)"
                        [class.bg-blue-500]="!isHus(stat.owner)"
                        [style.width.%]="
                          totalGameweeks() > 0 ? (stat.wins / totalGameweeks()) * 100 : 0
                        "
                      ></div>
                    </div>
                  </div>
                }
                <div class="text-muted-foreground mt-4 text-right text-sm font-medium tabular-nums">
                  Ничьи: {{ drawCount() }}
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Gameweek-by-Gameweek H2H Breakdown -->
        @if (gameweekBreakdown().length > 0) {
          <div
            class="bg-card border-border text-card-foreground mb-6 overflow-hidden rounded-xl border p-4 shadow-sm md:mb-8 sm:p-6"
          >
            <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="text-foreground flex items-center text-lg font-bold sm:text-xl">
                  <ng-icon name="lucideTrendingUp" class="text-primary mr-2 h-5 w-5" />
                  Динамика по турам
                </h2>
                <p class="text-muted-foreground text-xs sm:text-sm">
                  Очки менеджеров в каждой сыгранной игровой неделе
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-3 text-xs font-medium">
                <span class="inline-flex items-center gap-1.5">
                  <span class="h-2.5 w-2.5 rounded-full bg-red-500"></span>
                  Хусайн (ср. {{ avgHusPerGw() }})
                </span>
                <span class="inline-flex items-center gap-1.5">
                  <span class="h-2.5 w-2.5 rounded-full bg-blue-500"></span>
                  Сайд-Хусайн (ср. {{ avgSaidhusPerGw() }})
                </span>
              </div>
            </div>

            <!-- Highlights Strip -->
            <div class="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              @if (bestGameweek(); as best) {
                <div class="bg-muted/50 rounded-lg border px-3 py-2">
                  <div class="text-muted-foreground text-[11px] font-medium">Лучший тур</div>
                  <div class="mt-0.5 text-sm font-bold tabular-nums">
                    {{ best.points }} очк.
                    <span
                      class="ml-1 text-xs font-semibold"
                      [class.text-red-600]="best.owner === 'hus'"
                      [class.dark:text-red-400]="best.owner === 'hus'"
                      [class.text-blue-600]="best.owner === 'saidhus'"
                      [class.dark:text-blue-400]="best.owner === 'saidhus'"
                    >
                      {{ formatOwner(best.owner) }} · GW {{ best.gameweek }}
                    </span>
                  </div>
                </div>
              }
              @if (biggestWin(); as margin) {
                <div class="bg-muted/50 rounded-lg border px-3 py-2">
                  <div class="text-muted-foreground text-[11px] font-medium">Крупнейшая победа</div>
                  <div class="mt-0.5 text-sm font-bold tabular-nums">
                    +{{ margin.diff }} очк.
                    <span
                      class="ml-1 text-xs font-semibold"
                      [class.text-red-600]="margin.owner === 'hus'"
                      [class.dark:text-red-400]="margin.owner === 'hus'"
                      [class.text-blue-600]="margin.owner === 'saidhus'"
                      [class.dark:text-blue-400]="margin.owner === 'saidhus'"
                    >
                      {{ formatOwner(margin.owner) }} · GW {{ margin.gameweek }}
                    </span>
                  </div>
                </div>
              }
              @if (currentStreak(); as streak) {
                <div class="bg-muted/50 rounded-lg border px-3 py-2">
                  <div class="text-muted-foreground text-[11px] font-medium">Текущая серия</div>
                  <div class="mt-0.5 text-sm font-bold">
                    <span
                      [class.text-red-600]="streak.owner === 'hus'"
                      [class.dark:text-red-400]="streak.owner === 'hus'"
                      [class.text-blue-600]="streak.owner === 'saidhus'"
                      [class.dark:text-blue-400]="streak.owner === 'saidhus'"
                    >
                      {{ formatOwner(streak.owner) }}
                    </span>
                    <span class="ml-1 tabular-nums">({{ streak.count }} подряд)</span>
                  </div>
                </div>
              }
            </div>

            <!-- Bar Chart -->
            <div class="overflow-x-auto pb-1">
              <div class="flex min-w-max items-end gap-3 pt-4">
                @for (gw of gameweekBreakdown(); track gw.gameweek) {
                  <div
                    class="flex w-11 flex-col items-center gap-1.5"
                    [attr.title]="'GW ' + gw.gameweek + ': Хусайн ' + gw.hus + ' — Сайд-Хусайн ' + gw.saidhus"
                  >
                    <div class="flex h-32 items-end gap-1">
                      <div class="flex h-full flex-col items-center justify-end gap-0.5">
                        <span
                          class="text-[10px] font-semibold tabular-nums"
                          [class.text-red-600]="gw.hus > gw.saidhus"
                          [class.dark:text-red-400]="gw.hus > gw.saidhus"
                          [class.text-muted-foreground]="gw.hus <= gw.saidhus"
                        >
                          {{ gw.hus }}
                        </span>
                        <div
                          class="w-4 rounded-t bg-red-500/85 transition-all"
                          [class.bg-red-500]="gw.hus > gw.saidhus"
                          [class.opacity-55]="gw.hus < gw.saidhus"
                          [style.height.%]="(gw.hus / maxGwScore()) * 82"
                        ></div>
                      </div>
                      <div class="flex h-full flex-col items-center justify-end gap-0.5">
                        <span
                          class="text-[10px] font-semibold tabular-nums"
                          [class.text-blue-600]="gw.saidhus > gw.hus"
                          [class.dark:text-blue-400]="gw.saidhus > gw.hus"
                          [class.text-muted-foreground]="gw.saidhus <= gw.hus"
                        >
                          {{ gw.saidhus }}
                        </span>
                        <div
                          class="w-4 rounded-t bg-blue-500/85 transition-all"
                          [class.bg-blue-500]="gw.saidhus > gw.hus"
                          [class.opacity-55]="gw.saidhus < gw.hus"
                          [style.height.%]="(gw.saidhus / maxGwScore()) * 82"
                        ></div>
                      </div>
                    </div>
                    <span class="text-muted-foreground text-[11px] font-medium tabular-nums">
                      GW{{ gw.gameweek }}
                    </span>
                  </div>
                }
              </div>
            </div>
          </div>
        }

        <!-- Player Statistics Table -->
        <div
          class="bg-card border-border text-card-foreground overflow-hidden rounded-xl border shadow-sm"
        >
          <div
            class="border-border flex flex-col justify-between gap-4 border-b p-4 sm:p-6 lg:flex-row lg:items-center"
          >
            <div>
              <h2 class="text-foreground text-lg font-bold sm:text-xl">Статистика игроков</h2>
              <p class="text-muted-foreground text-sm">
                Нажмите на игрока, чтобы посмотреть историю по турам
              </p>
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
                  type="button"
                  (click)="setOwner('all')"
                  class="cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-all"
                  [class]="
                    selectedOwner() === 'all'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  "
                >
                  Все
                </button>
                <button
                  type="button"
                  (click)="setOwner('hus')"
                  class="cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-all"
                  [class]="
                    selectedOwner() === 'hus'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  "
                >
                  Хусайн
                </button>
                <button
                  type="button"
                  (click)="setOwner('saidhus')"
                  class="cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-all"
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
                    <tr
                      role="button"
                      tabindex="0"
                      (click)="openPlayerHistory(player.name, $event)"
                      (keydown.enter)="openPlayerHistory(player.name, $event)"
                      (keydown.space)="openPlayerHistory(player.name, $event); $event.preventDefault()"
                      class="hover:bg-muted/50 cursor-pointer transition-colors"
                    >
                      <td class="text-muted-foreground px-3 py-3 font-medium tabular-nums sm:px-6 sm:py-4">
                        {{ (currentPage() - 1) * pageSize() + i + 1 }}
                      </td>
                      <td class="px-3 py-3 sm:px-6 sm:py-4">
                        <div class="flex items-center gap-2 sm:gap-3">
                          @if (photoFallback.resolveUrl(player.photo_url); as photoUrl) {
                            <img
                              [src]="photoUrl"
                              [alt]="player.name"
                              loading="lazy"
                              decoding="async"
                              (error)="photoFallback.handleError(player.photo_url)"
                              class="border-border bg-muted h-8 w-8 shrink-0 rounded-full border object-cover object-top sm:h-10 sm:w-10"
                            />
                          } @else {
                            <div
                              class="bg-secondary text-muted-foreground border-border flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold sm:h-10 sm:w-10 sm:text-sm"
                            >
                              {{ getInitials(player.name) }}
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
                      <td class="text-foreground px-3 py-3 text-right font-medium tabular-nums sm:px-6 sm:py-4">
                        {{ player.total_picks }}
                      </td>
                      <td class="text-foreground px-3 py-3 text-right font-bold tabular-nums sm:px-6 sm:py-4">
                        {{ player.total_points }}
                      </td>
                      <td
                        class="text-muted-foreground px-3 py-3 text-right font-medium tabular-nums sm:px-6 sm:py-4"
                      >
                        {{ player.avg_points | number: '1.1-1' }}
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>

          <!-- Pagination Controls -->
          @if (totalPages() > 1) {
            <div
              class="border-border flex flex-col items-center justify-between gap-3 border-t px-4 py-4 sm:flex-row sm:px-6"
            >
              <div class="text-muted-foreground text-xs sm:text-sm">
                Показано с
                <span class="text-foreground font-medium">{{
                  (currentPage() - 1) * pageSize() + 1
                }}</span>
                по
                <span class="text-foreground font-medium">{{
                  Math.min(currentPage() * pageSize(), totalCount())
                }}</span>
                из <span class="text-foreground font-medium">{{ totalCount() }}</span>
              </div>
              <div class="flex gap-2">
                <button
                  type="button"
                  (click)="prevPage()"
                  [disabled]="currentPage() === 1"
                  class="border-border bg-card text-foreground hover:bg-muted cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                >
                  Назад
                </button>
                <button
                  type="button"
                  (click)="nextPage()"
                  [disabled]="currentPage() === totalPages()"
                  class="border-border bg-card text-foreground hover:bg-muted cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                >
                  Вперед
                </button>
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export default class StatsPage {
  private readonly http = inject(HttpClient);
  private readonly overlay = inject(Overlay);
  private readonly destroyRef = inject(DestroyRef);
  private overlayRef: OverlayRef | null = null;

  loading = signal(true);

  protected readonly photoFallback = createPhotoFallbackState();
  protected readonly getInitials = getPlayerInitials;
  protected readonly formatOwner = getOwnerDisplayName;

  totalPointsStats = signal<TotalPointsStat[]>([]);
  gameweekWinsStats = signal<{ owner: string; wins: number }[]>([]);
  drawCount = signal(0);
  gameweekBreakdown = signal<GameweekBreakdown[]>([]);

  maxTotalPoints = computed(() => Math.max(...this.totalPointsStats().map((s) => s.points), 1));

  totalGameweeks = computed(() => {
    const wins = this.gameweekWinsStats().reduce((sum, s) => sum + s.wins, 0);
    return wins + this.drawCount();
  });

  maxGwScore = computed(() => {
    const gws = this.gameweekBreakdown();
    if (gws.length === 0) return 1;
    return Math.max(1, ...gws.flatMap((g) => [g.hus, g.saidhus]));
  });

  avgHusPerGw = computed(() => {
    const gws = this.gameweekBreakdown();
    if (gws.length === 0) return '0.0';
    return (gws.reduce((sum, g) => sum + g.hus, 0) / gws.length).toFixed(1);
  });

  avgSaidhusPerGw = computed(() => {
    const gws = this.gameweekBreakdown();
    if (gws.length === 0) return '0.0';
    return (gws.reduce((sum, g) => sum + g.saidhus, 0) / gws.length).toFixed(1);
  });

  bestGameweek = computed(() => {
    const gws = this.gameweekBreakdown();
    let best: { gameweek: number; owner: 'hus' | 'saidhus'; points: number } | null = null;
    for (const gw of gws) {
      if (!best || gw.hus > best.points) {
        best = { gameweek: gw.gameweek, owner: 'hus', points: gw.hus };
      }
      if (!best || gw.saidhus > best.points) {
        best = { gameweek: gw.gameweek, owner: 'saidhus', points: gw.saidhus };
      }
    }
    return best;
  });

  biggestWin = computed(() => {
    const gws = this.gameweekBreakdown();
    let best: { gameweek: number; owner: 'hus' | 'saidhus'; diff: number } | null = null;
    for (const gw of gws) {
      const diff = Math.abs(gw.hus - gw.saidhus);
      if (diff === 0) continue;
      if (!best || diff > best.diff) {
        best = {
          gameweek: gw.gameweek,
          owner: gw.hus > gw.saidhus ? 'hus' : 'saidhus',
          diff,
        };
      }
    }
    return best;
  });

  currentStreak = computed(() => {
    const gws = this.gameweekBreakdown();
    if (gws.length === 0) return null;

    let streakOwner: 'hus' | 'saidhus' | null = null;
    let count = 0;

    for (let i = gws.length - 1; i >= 0; i--) {
      const gw = gws[i];
      if (gw.hus === gw.saidhus) break;
      const winner: 'hus' | 'saidhus' = gw.hus > gw.saidhus ? 'hus' : 'saidhus';
      if (!streakOwner) {
        streakOwner = winner;
        count = 1;
      } else if (streakOwner === winner) {
        count++;
      } else {
        break;
      }
    }

    return streakOwner && count >= 1 ? { owner: streakOwner, count } : null;
  });

  selectedOwner = signal<'all' | 'hus' | 'saidhus'>('all');
  sortColumn = signal<'total_picks' | 'total_points' | 'avg_points'>('total_points');
  sortDirection = signal<'asc' | 'desc'>('desc');
  searchQuery = signal('');
  debouncedSearchQuery = toSignal(
    toObservable(this.searchQuery).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );

  playerStats = computed(() => this.playersResource.value()?.players ?? []);

  pageSize = signal(20);
  currentPage = signal(1);
  protected Math = Math;

  paginatedPlayerStats = computed(() => this.playerStats());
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

  constructor() {
    void this.fetchStats();

    this.destroyRef.onDestroy(() => {
      this.overlayRef?.dispose();
      this.overlayRef = null;
    });
  }

  isHus(owner: string): boolean {
    return owner.toLowerCase() === 'hus';
  }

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
    this.currentPage.set(1);
  }

  updateSearch(event: Event) {
    const input = event.target as HTMLInputElement;
    this.searchQuery.set(input.value);
    this.currentPage.set(1);
  }

  openPlayerHistory(playerName: string, event: Event) {
    if (this.overlayRef) {
      this.overlayRef.dispose();
      this.overlayRef = null;
    }

    const target = event.currentTarget as HTMLElement;
    const positionStrategy = this.overlay
      .position()
      .flexibleConnectedTo(target)
      .withPositions([
        {
          originX: 'start',
          originY: 'bottom',
          overlayX: 'start',
          overlayY: 'top',
          offsetY: 8,
        },
        {
          originX: 'start',
          originY: 'top',
          overlayX: 'start',
          overlayY: 'bottom',
          offsetY: -8,
        },
        {
          originX: 'center',
          originY: 'bottom',
          overlayX: 'center',
          overlayY: 'top',
          offsetY: 8,
        },
      ]);

    this.overlayRef = this.overlay.create({
      positionStrategy,
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
      hasBackdrop: true,
      backdropClass: 'cdk-overlay-transparent-backdrop',
    });

    this.overlayRef.backdropClick().subscribe(() => {
      this.overlayRef?.dispose();
      this.overlayRef = null;
    });

    const injector = Injector.create({
      providers: [{ provide: OverlayRef, useValue: this.overlayRef }],
    });

    const portal = new ComponentPortal(PlayerStatsPopoverComponent, null, injector);
    const componentRef = this.overlayRef.attach(portal);
    componentRef.setInput('playerName', playerName);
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
      this.gameweekBreakdown.set(wins.gameweeks ?? []);
    } catch (e) {
      console.error('Error fetching stats:', e);
    } finally {
      this.loading.set(false);
    }
  }
}
