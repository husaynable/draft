import {
  Component,
  inject,
  Injector,
  OnInit,
  OnDestroy,
  signal,
  effect,
  computed,
  untracked,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBarChart2, lucideUndo2 } from '@ng-icons/lucide';
import { DraftService } from '../core/draft.service';
import { PicksService } from '../core/picks.service';
import { AuthService } from '../core/auth.service';
import { authGuard } from '../core/auth.guard';
import { Router, RouterLink } from '@angular/router';
import { PicksListComponent } from '../components/picks-list.component';
import { PicksFieldComponent } from '../components/picks-field.component';
import {
  FplStatsModalComponent,
  FPL_STATS_MODAL_DATA,
} from '../components/fpl-stats-modal.component';
import { PicksModel } from 'src/server/routes/api/v1/picks';
import { HlmSelectImports } from '@spartan-ng/helm/select';

export const routeMeta = {
  canActivate: [authGuard],
};

export interface PlayerSearchResult {
  name: string;
  club: string;
  photo_url: string;
  fantasy_id?: number;
  positions?: string[];
  market_value?: number | null;
  tm_formatted?: string | null;
  selectedPos?: string;
  selectedPrice?: number;
}

@Component({
  selector: 'app-draft',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    NgOptimizedImage,
    NgIcon,
    RouterLink,
    PicksListComponent,
    PicksFieldComponent,
    HlmSelectImports,
  ],
  providers: [provideIcons({ lucideBarChart2, lucideUndo2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let state = draftService.state();
    @if (!state.gameweek) {
      <div class="bg-card mt-8 flex flex-col items-center justify-center rounded-2xl border p-12 text-center shadow-sm max-w-md mx-auto space-y-4">
        <h3 class="text-xl font-bold">Нет активного драфта</h3>
        <p class="text-sm text-muted-foreground">
          Начните новую игровую неделю через кнопку «Начать неделю» в верхнем меню.
        </p>
      </div>
    } @else {
      <div class="space-y-6 pb-20">
        <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-4">
          <div>
            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">
                {{ !state.isActive && state.picksCount >= 22 ? 'Драфт завершен' : 'Драфт' }}
              </h1>
              @if (!state.isActive && state.picksCount >= 22) {
                <span class="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  Все 22 пика совершены
                </span>
              }
            </div>
            <p class="text-muted-foreground mt-0.5">
              Игровая неделя {{ state.gameweek }}
              @if (!state.isActive && state.picksCount >= 22) {
                • Составы команд полностью сформированы
              }
            </p>
          </div>

          @if (!state.isActive && state.picksCount >= 22) {
            <a
              routerLink="/"
              class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 items-center justify-center rounded-md px-5 py-2 text-sm font-medium transition-colors shadow-xs cursor-pointer"
            >
              Перейти к результатам
            </a>
          } @else if (state.picksCount >= 22) {
            <button
              (click)="finishDraft()"
              class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 cursor-pointer"
            >
              Завершить драфт
            </button>
          }
        </div>

        @if (state.isActive) {
          <!-- Turn & Budgets Info во время драфта -->
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <div
              class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-4 shadow-sm sm:p-6"
              [class.ring-2]="isMyTurn(state.currentTurn)"
              [class.ring-primary]="isMyTurn(state.currentTurn)"
            >
              <h3 class="mb-1 text-base font-semibold sm:mb-2 sm:text-lg">Очередь</h3>
              <p class="text-xl font-bold sm:text-2xl" [class.text-primary]="isMyTurn(state.currentTurn)">
                {{ getTurnDisplayName(state.currentTurn) }}
              </p>
            </div>

            <div
              class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-4 shadow-sm sm:p-6"
            >
              <h3 class="mb-1 text-base font-semibold text-red-600 dark:text-red-400 sm:mb-2 sm:text-lg">
                Бюджет Хусайна
              </h3>
              <p class="text-2xl font-bold sm:text-3xl">£{{ state.husBudget }}m</p>
            </div>

            <div
              class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-4 shadow-sm sm:p-6"
            >
              <h3 class="mb-1 text-base font-semibold text-blue-600 dark:text-blue-400 sm:mb-2 sm:text-lg">
                Бюджет Сайда-Хусайна
              </h3>
              <p class="text-2xl font-bold sm:text-3xl">£{{ state.saidhusBudget }}m</p>
            </div>
          </div>
        } @else {
          <!-- Информационный баннер о завершении драфта -->
          <div class="border border-emerald-500/20 bg-emerald-500/10 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 class="font-bold text-emerald-900 dark:text-emerald-300">Драфт завершен!</h3>
              <p class="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                Все 22 футболиста выбраны (по 11 игроков в каждой команде). Ниже представлены составы менеджеров.
              </p>
            </div>
            <span class="text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-500/20 px-2.5 py-1 rounded-md">
              11 / 11 игроков
            </span>
          </div>

          <!-- Итоговые бюджеты после завершения -->
          <div class="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
            <div class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-4 shadow-sm sm:p-6">
              <h3 class="mb-1 text-center text-sm font-semibold text-red-600 dark:text-red-400 sm:text-base">
                Команда Хусайна ({{ myTeam().length }}/11 игроков)
              </h3>
              <p class="text-xl font-bold mt-1 sm:text-2xl">Потрачено: £{{ myTotalPrice() }}m</p>
              <p class="text-xs text-muted-foreground mt-1">
                Остаток бюджета: £{{ state.husBudgetLeft }}m
              </p>
            </div>

            <div class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-4 shadow-sm sm:p-6">
              <h3 class="mb-1 text-center text-sm font-semibold text-blue-600 dark:text-blue-400 sm:text-base">
                Команда Сайда-Хусайна ({{ brotherTeam().length }}/11 игроков)
              </h3>
              <p class="text-xl font-bold mt-1 sm:text-2xl">Потрачено: £{{ brotherTotalPrice() }}m</p>
              <p class="text-xs text-muted-foreground mt-1">
                Остаток бюджета: £{{ state.saidhusBudgetLeft }}m
              </p>
            </div>
          </div>
        }

        <!-- Search Area (Only visible on current user's turn) -->
        @if (isMyTurn(state.currentTurn) && state.picksCount < 22) {
          <div class="bg-card mt-4 rounded-xl border p-4 shadow-sm sm:mt-6 sm:p-6">
            <h3 class="mb-3 text-base font-semibold sm:mb-4 sm:text-lg">Поиск игрока</h3>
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
                    class="flex flex-col gap-3 border-b pb-4 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div class="flex min-w-0 items-center gap-3 sm:gap-4">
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
                      <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <p class="text-sm font-medium break-all">{{ player.name }}</p>
                          @if (player.tm_formatted) {
                            <span class="inline-flex items-center rounded bg-emerald-500/10 px-1.5 py-0.2 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20" title="Рыночная стоимость Transfermarkt">
                              TM: {{ player.tm_formatted }}
                            </span>
                          }
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span class="text-muted-foreground text-xs">{{ player.club }}</span>
                          @if (isClubLimitReached(player.club)) {
                            <span
                              class="inline-flex items-center rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400 border border-amber-500/20"
                              title="В вашей команде уже выбрано максимум 3 игрока из этого клуба"
                            >
                              Лимит клуба ({{ getClubPickCount(player.club) }}/{{ maxPlayersPerClub }})
                            </span>
                          }
                          @if (player.positions && player.positions.length > 0) {
                            <div class="flex flex-wrap gap-1">
                              @for (pos of player.positions; track pos) {
                                <span class="bg-primary/10 text-primary text-[10px] font-semibold px-1 rounded">
                                  {{ pos }}
                                </span>
                              }
                            </div>
                          }
                        </div>
                      </div>
                    </div>

                    <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                      @if (player.fantasy_id) {
                        <button
                          type="button"
                          (click)="openFplStats(player)"
                          class="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors shadow-xs cursor-pointer whitespace-nowrap sm:flex-none"
                          title="Статистика игрока в Fantasy Premier League"
                        >
                          <ng-icon name="lucideBarChart2" class="h-3.5 w-3.5 text-primary" />
                          <span>Статистика FPL</span>
                        </button>
                      }

                      <hlm-select [(ngModel)]="player.selectedPos" class="min-w-24 flex-1 sm:flex-none">
                        <hlm-select-trigger class="h-9 w-full text-xs font-semibold sm:w-24">
                          <hlm-select-value />
                        </hlm-select-trigger>
                        <hlm-select-content *hlmSelectPortal class="min-w-36 max-h-60">
                          @if (player.positions && player.positions.length > 0) {
                            <hlm-select-label class="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold px-2 py-1">
                              Профильные (TM)
                            </hlm-select-label>
                            <hlm-select-group>
                              @for (pos of player.positions; track pos) {
                                <hlm-select-item [value]="pos" class="text-xs font-semibold">
                                  {{ pos }}
                                </hlm-select-item>
                              }
                            </hlm-select-group>
                            <hlm-select-separator />
                            <hlm-select-label class="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold px-2 py-1">
                              Все позиции
                            </hlm-select-label>
                            <hlm-select-group>
                              @for (pos of allPositions; track pos) {
                                @if (!player.positions.includes(pos)) {
                                  <hlm-select-item [value]="pos" class="text-xs">
                                    {{ pos }}
                                  </hlm-select-item>
                                }
                              }
                            </hlm-select-group>
                          } @else {
                            <hlm-select-group>
                              @for (pos of allPositions; track pos) {
                                <hlm-select-item [value]="pos" class="text-xs">
                                  {{ pos }}
                                </hlm-select-item>
                              }
                            </hlm-select-group>
                          }
                        </hlm-select-content>
                      </hlm-select>

                      <input
                        type="number"
                        step="0.1"
                        class="border-input bg-background h-9 min-w-20 flex-1 rounded-md border px-3 py-1 text-sm shadow-sm sm:w-20 sm:flex-none"
                        [(ngModel)]="player.selectedPrice"
                        placeholder="Цена"
                      />

                      <button
                        (click)="pick(player)"
                        [disabled]="draftService.loading() || isClubLimitReached(player.club)"
                        [title]="
                          isClubLimitReached(player.club)
                            ? 'Максимум ' + maxPlayersPerClub + ' игрока из одного клуба'
                            : ''
                        "
                        class="ring-offset-background focus-visible:ring-ring inline-flex h-9 flex-1 items-center justify-center rounded-md bg-green-600 px-3 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-green-700 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 sm:flex-none"
                      >
                        Забрать
                      </button>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        } @else if (canUndoLastPick() && lastPick(); as recentPick) {
          <div
            class="bg-card mt-4 flex flex-col gap-3 rounded-xl border border-amber-500/30 p-4 shadow-sm sm:mt-6 sm:flex-row sm:items-center sm:justify-between sm:p-5"
          >
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-sm font-semibold sm:text-base">
                  Последний выбор: {{ recentPick.player }}
                </h3>
                <span
                  class="bg-muted text-muted-foreground inline-flex items-center rounded px-2 py-0.5 text-xs font-medium"
                >
                  {{ recentPick.club }} • {{ recentPick.position }} • £{{ recentPick.price }}m
                </span>
              </div>
              <p class="text-muted-foreground text-xs sm:text-sm">
                Очередь перешла к сопернику. Вы можете отменить свой последний пик и вернуть ход, пока соперник не сделал выбор.
              </p>
            </div>

            <button
              type="button"
              (click)="undoLastPick()"
              [disabled]="draftService.loading() || undoing()"
              class="ring-offset-background focus-visible:ring-ring bg-destructive text-destructive-foreground hover:bg-destructive/90 inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md px-4 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
            >
              <ng-icon name="lucideUndo2" class="h-4 w-4" />
              <span>{{ undoing() ? 'Отмена...' : 'Отменить последний пик' }}</span>
            </button>
          </div>
        }

        <!-- Picks Section -->
        <div class="mt-6 border-t pt-6 sm:mt-8 sm:pt-8">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-xl font-bold tracking-tight sm:text-2xl">Выбранные игроки</h2>
            <div class="inline-flex rounded-md shadow-sm" role="group">
              <button
                type="button"
                (click)="viewMode.set('list')"
                [class.bg-primary]="viewMode() === 'list'"
                [class.text-primary-foreground]="viewMode() === 'list'"
                [class.bg-card]="viewMode() !== 'list'"
                class="rounded-s-lg border border-gray-200 px-4 py-2 text-sm font-medium hover:bg-gray-100 hover:text-blue-700 focus:z-10 focus:text-blue-700 focus:ring-2 focus:ring-blue-700 dark:border-gray-700 dark:bg-gray-800 dark:text-white dark:hover:bg-gray-700 dark:hover:text-white dark:focus:text-white dark:focus:ring-blue-500"
              >
                Список
              </button>
              <button
                type="button"
                (click)="viewMode.set('field')"
                [class.bg-primary]="viewMode() === 'field'"
                [class.text-primary-foreground]="viewMode() === 'field'"
                [class.bg-card]="viewMode() !== 'field'"
                class="rounded-e-lg border border-gray-200 px-4 py-2 text-sm font-medium hover:bg-gray-100 hover:text-blue-700 focus:z-10 focus:text-blue-700 focus:ring-2 focus:ring-blue-700 dark:border-gray-700 dark:bg-gray-800 dark:text-white dark:hover:bg-gray-700 dark:hover:text-white dark:focus:text-white dark:focus:ring-blue-500"
              >
                Поле
              </button>
            </div>
          </div>

          @if (currentUserTeam().length > 0) {
            <div class="bg-card mb-6 flex flex-col gap-4 rounded-xl border p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 class="text-base font-semibold">Капитан вашей команды</h3>
                <p class="text-muted-foreground mt-0.5 text-xs">
                  Капитан приносит двойные очки за игровую неделю
                </p>
              </div>

              <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
                <hlm-select
                  [ngModel]="captainSelection()"
                  (ngModelChange)="captainSelection.set($event)"
                  class="w-full sm:w-56"
                >
                  <hlm-select-trigger class="h-9 w-full text-xs font-semibold sm:w-56">
                    <hlm-select-value placeholder="Выберите капитана" />
                  </hlm-select-trigger>
                  <hlm-select-content *hlmSelectPortal class="max-h-60 min-w-56">
                    <hlm-select-group>
                      @for (pick of currentUserTeam(); track pick.name) {
                        <hlm-select-item [value]="pick.name" class="text-xs font-semibold">
                          {{ pick.name }}
                        </hlm-select-item>
                      }
                    </hlm-select-group>
                  </hlm-select-content>
                </hlm-select>

                <button
                  (click)="saveCaptain()"
                  [disabled]="
                    !captainSelection() ||
                    captainSelection() === currentCaptain() ||
                    draftService.loading()
                  "
                  class="ring-offset-background focus-visible:ring-ring inline-flex h-9 w-full items-center justify-center rounded-md bg-yellow-500 px-4 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-yellow-600 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 sm:w-auto"
                >
                  Назначить
                </button>
              </div>
            </div>
          }

          <div class="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
            <!-- Husain Team -->
            @if (viewMode() === 'list') {
              <app-picks-list
                title="Команда Хусайна"
                variant="red"
                [totalPrice]="myTotalPrice()"
                [picks]="myTeam()"
                [class.order-1]="isCurrentUserHusain()"
                [class.order-2]="!isCurrentUserHusain()"
              />
            } @else {
              <app-picks-field
                title="Команда Хусайна"
                variant="red"
                [totalPrice]="myTotalPrice()"
                [picks]="myTeam()"
                [class.order-1]="isCurrentUserHusain()"
                [class.order-2]="!isCurrentUserHusain()"
              />
            }

            <!-- Said-Husain Team -->
            @if (viewMode() === 'list') {
              <app-picks-list
                title="Команда Сайда-Хусайна"
                variant="blue"
                [totalPrice]="brotherTotalPrice()"
                [picks]="brotherTeam()"
                [class.order-1]="!isCurrentUserHusain()"
                [class.order-2]="isCurrentUserHusain()"
              />
            } @else {
              <app-picks-field
                title="Команда Сайда-Хусайна"
                variant="blue"
                [totalPrice]="brotherTotalPrice()"
                [picks]="brotherTeam()"
                [class.order-1]="!isCurrentUserHusain()"
                [class.order-2]="isCurrentUserHusain()"
              />
            }
          </div>
        </div>
      </div>
    }
  `,
})
export default class DraftPage implements OnInit, OnDestroy {
  protected readonly draftService = inject(DraftService);
  protected readonly picksService = inject(PicksService);
  protected readonly authService = inject(AuthService);
  private router = inject(Router);
  private overlay = inject(Overlay);
  private injector = inject(Injector);
  private statsOverlayRef: OverlayRef | null = null;

  protected readonly maxPlayersPerClub = 3;

  protected readonly allPositions = [
    'GK',
    'LB',
    'CB',
    'RB',
    'LM',
    'CM',
    'RM',
    'LW',
    'AM',
    'RW',
    'CF',
    'ST',
  ];

  searchQuery = '';
  searchResults = signal<PlayerSearchResult[]>([]);

  // Picks State
  picks = signal<PicksModel[]>([]);
  viewMode = signal<'list' | 'field'>('list');

  myTeam = computed(() =>
    this.sortPicks(this.picks().filter((p) => p.owner?.toLowerCase() === 'hus')),
  );
  brotherTeam = computed(() =>
    this.sortPicks(this.picks().filter((p) => p.owner?.toLowerCase() === 'saidhus')),
  );

  myTotalPrice = computed(() =>
    parseFloat(
      this.myTeam()
        .reduce((sum, p) => sum + (p.price || 0), 0)
        .toFixed(1),
    ),
  );
  brotherTotalPrice = computed(() =>
    parseFloat(
      this.brotherTeam()
        .reduce((sum, p) => sum + (p.price || 0), 0)
        .toFixed(1),
    ),
  );

  currentUserTeam = computed(() => {
    const owner = this.authService.currentUser()?.toLowerCase();
    return this.sortPicks(this.picks().filter((p) => p.owner?.toLowerCase() === owner));
  });

  currentUserClubCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const pick of this.currentUserTeam()) {
      const key = pick.club?.trim().toLowerCase();
      if (key) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return counts;
  });

  /** Команда авторизованного пользователя показывается первой (слева на десктопе, сверху на мобилке) */
  isCurrentUserHusain = computed(() => this.authService.currentUser()?.toLowerCase() === 'hus');

  currentCaptain = computed(() => this.currentUserTeam().find((p) => p.is_captain)?.name ?? null);

  captainSelection = signal<string | null>(null);
  undoing = signal(false);

  lastPick = computed(() => this.draftService.state().lastPick ?? null);

  canUndoLastPick = computed(() => {
    const state = this.draftService.state();
    const user = this.authService.currentUser()?.toLowerCase();
    const recentPick = state.lastPick;
    if (!state.isActive || state.picksCount <= 0 || state.picksCount >= 22 || !user || !recentPick) {
      return false;
    }

    return (
      recentPick.owner.toLowerCase() === user &&
      state.currentTurn !== null &&
      state.currentTurn.toLowerCase() !== user
    );
  });

  constructor() {
    effect(() => {
      const state = this.draftService.state();
      if (state.gameweek) {
        void state.picksCount; // Read signal to trigger effect on change
        void this.draftService.picksVersion();
        this.fetchPicks(state.gameweek);
      }
    });

    effect(() => {
      const captain = this.currentCaptain();
      const team = this.currentUserTeam();
      if (captain) {
        this.captainSelection.set(captain);
        return;
      }

      const selected = untracked(() => this.captainSelection());
      if (selected && !team.some((p) => p.name === selected)) {
        this.captainSelection.set(null);
      }
    });
  }

  ngOnInit() {
    this.draftService.fetchState();
    this.draftService.listenForPicks();
  }

  ngOnDestroy() {
    if (this.statsOverlayRef) {
      this.statsOverlayRef.dispose();
      this.statsOverlayRef = null;
    }
  }

  openFplStats(player: PlayerSearchResult) {
    if (!player.fantasy_id) {
      alert('У данного игрока отсутствует fantasy_id');
      return;
    }

    if (this.statsOverlayRef) {
      this.statsOverlayRef.dispose();
      this.statsOverlayRef = null;
    }

    this.statsOverlayRef = this.overlay.create({
      hasBackdrop: true,
      backdropClass: 'cdk-overlay-dark-backdrop',
      positionStrategy: this.overlay.position().global().centerHorizontally().centerVertically(),
    });

    this.statsOverlayRef.backdropClick().subscribe(() => {
      this.statsOverlayRef?.dispose();
      this.statsOverlayRef = null;
    });

    const customInjector = Injector.create({
      parent: this.injector,
      providers: [
        { provide: OverlayRef, useValue: this.statsOverlayRef },
        {
          provide: FPL_STATS_MODAL_DATA,
          useValue: {
            playerName: player.name,
            playerClub: player.club,
            playerPhotoUrl: player.photo_url,
            fantasyId: player.fantasy_id,
            positions: player.positions,
            tmPrice: player.tm_formatted,
          },
        },
      ],
    });

    this.statsOverlayRef.attach(
      new ComponentPortal(FplStatsModalComponent, undefined, customInjector),
    );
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
      // set primary position from TM positions if available
      for (const p of results) {
        p.selectedPos = p.positions && p.positions.length > 0 ? p.positions[0] : 'CM';
        p.selectedPrice =
          p.market_value !== null && p.market_value !== undefined && p.market_value > 0
            ? p.market_value
            : 5.0;
      }
      this.searchResults.set(results);
    } catch (e) {
      console.error(e);
    }
  }

  getClubPickCount(club: string | null | undefined): number {
    const key = club?.trim().toLowerCase();
    return key ? (this.currentUserClubCounts().get(key) ?? 0) : 0;
  }

  isClubLimitReached(club: string | null | undefined): boolean {
    return this.getClubPickCount(club) >= this.maxPlayersPerClub;
  }

  async pick(player: PlayerSearchResult) {
    if (!player.selectedPos || !player.selectedPrice) {
      alert('Укажите позицию и цену');
      return;
    }

    if (this.isClubLimitReached(player.club)) {
      alert(
        `Нельзя выбрать больше ${this.maxPlayersPerClub} игроков из одного клуба (${player.club})`,
      );
      return;
    }

    try {
      await this.draftService.pickPlayer({
        gameweek: this.draftService.state().gameweek!,
        owner: this.authService.currentUser()!,
        player: player.name,
        club: player.club,
        position: player.selectedPos,
        price: Number(player.selectedPrice),
        is_captain: false,
      });
      this.searchQuery = '';
      this.searchResults.set([]);
    } catch (e) {
      console.error(e);
      const errorMessage =
        e instanceof HttpErrorResponse
          ? e.error?.statusMessage || e.error?.message || e.statusText || e.message
          : e instanceof Error
            ? e.message
            : 'Неизвестная ошибка';
      alert('Ошибка при выборе: ' + errorMessage);
    }
  }

  async undoLastPick() {
    const state = this.draftService.state();
    const owner = this.authService.currentUser();
    const recentPick = this.lastPick();

    if (!this.canUndoLastPick() || !state.gameweek || !owner || !recentPick || this.undoing()) {
      return;
    }

    this.undoing.set(true);
    try {
      await this.draftService.undoLastPick(state.gameweek, owner, recentPick.id);
    } catch (e) {
      console.error(e);
      await this.draftService.fetchState({ silent: true });
      const errorMessage =
        e instanceof HttpErrorResponse
          ? e.error?.statusMessage || e.error?.message || e.statusText || e.message
          : e instanceof Error
            ? e.message
            : 'Неизвестная ошибка';
      alert('Не удалось отменить последний пик: ' + errorMessage);
    } finally {
      this.undoing.set(false);
    }
  }

  async saveCaptain() {
    const owner = this.authService.currentUser();
    const player = this.captainSelection();
    const gameweek = this.draftService.state().gameweek;
    if (!owner || !player || !gameweek || player === this.currentCaptain()) {
      return;
    }

    try {
      await this.draftService.setCaptain(gameweek, owner, player);
      await this.fetchPicks(gameweek);
    } catch (e) {
      console.error(e);
      alert('Ошибка при смене капитана: ' + (e as Error).message);
    }
  }

  finishDraft() {
    // If the draft is completely finished, nav to index.
    // State is automatically deactivated when 22 picks are reached, so we just navigate.
    this.router.navigate(['/']);
  }

  async fetchPicks(gw: number) {
    try {
      const data = await this.picksService.getPicks(gw);
      this.picks.set(data);
    } catch (e) {
      console.error('Error fetching picks:', e);
    }
  }

  private sortPicks(picks: PicksModel[]) {
    const sorted = [...picks];
    return sorted.sort((a, b) => (a.pick_order || 0) - (b.pick_order || 0));
  }

  private positionOrder(pos: string): number {
    const order: Record<string, number> = {
      GK: 1,
      LB: 2,
      CB: 3,
      RB: 4,
      LM: 5,
      CM: 6,
      RM: 7,
      LW: 8,
      AM: 9,
      RW: 10,
      CF: 11,
      ST: 12,
    };
    return order[pos] || 99;
  }
}
