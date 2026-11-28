import {
  Component,
  DestroyRef,
  inject,
  Injector,
  OnInit,
  PLATFORM_ID,
  signal,
  effect,
  computed,
  untracked,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBarChart2, lucideUndo2, lucideX } from '@ng-icons/lucide';
import { DraftService } from '../core/draft.service';
import { PicksService } from '../core/picks.service';
import { AuthService } from '../core/auth.service';
import { authGuard } from '../core/auth.guard';
import { createPhotoFallbackState, getPlayerInitials } from '../core/player-photo';
import {
  ALL_POSITIONS,
  PositionGroup,
  getOwnerDisplayName,
  getPositionGroup,
} from '../core/positions';
import { Router, RouterLink } from '@angular/router';
import { PicksListComponent } from '../components/picks-list.component';
import { PicksFieldComponent } from '../components/picks-field.component';
import {
  PicksViewMode,
  ViewModeToggleComponent,
  readStoredViewMode,
  saveStoredViewMode,
} from '../components/view-mode-toggle.component';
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
  imports: [
    CommonModule,
    FormsModule,
    NgIcon,
    RouterLink,
    PicksListComponent,
    PicksFieldComponent,
    ViewModeToggleComponent,
    HlmSelectImports,
  ],
  providers: [provideIcons({ lucideBarChart2, lucideUndo2, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let state = draftService.state();
    @if (!state.gameweek) {
      <div
        class="bg-card mx-auto mt-8 flex max-w-md flex-col items-center justify-center space-y-4 rounded-2xl border p-12 text-center shadow-sm"
      >
        <h3 class="text-xl font-bold">Нет активного драфта</h3>
        <p class="text-muted-foreground text-sm">
          Начните новую игровую неделю через кнопку «Начать новый драфт» в верхнем меню.
        </p>
      </div>
    } @else {
      <div class="space-y-6 pb-20">
        <div
          class="flex flex-col items-start justify-between gap-4 border-b pb-4 sm:flex-row sm:items-center"
        >
          <div>
            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">
                {{ !state.isActive && state.picksCount >= 22 ? 'Драфт завершен' : 'Драфт' }}
              </h1>
              @if (!state.isActive && state.picksCount >= 22) {
                <span
                  class="inline-flex items-center rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                >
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
              class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 cursor-pointer items-center justify-center rounded-md px-5 py-2 text-sm font-medium shadow-xs transition-colors"
            >
              Перейти к результатам
            </a>
          } @else if (state.picksCount >= 22) {
            <button
              type="button"
              (click)="finishDraft()"
              class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 cursor-pointer items-center justify-center rounded-md px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
            >
              Завершить драфт
            </button>
          }
        </div>

        @if (actionError(); as errorMsg) {
          <div
            role="alert"
            class="border-destructive/40 bg-destructive/10 text-destructive flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          >
            <span class="font-medium">{{ errorMsg }}</span>
            <button
              type="button"
              (click)="actionError.set(null)"
              aria-label="Закрыть уведомление"
              class="hover:bg-destructive/15 -mr-1 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded transition-colors"
            >
              <ng-icon name="lucideX" class="h-4 w-4" />
            </button>
          </div>
        }

        @if (state.isActive) {
          <!-- Turn & Budgets Info во время драфта -->
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <div
              class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-4 shadow-sm sm:p-6"
              [class.ring-2]="isMyTurn(state.currentTurn)"
              [class.ring-primary]="isMyTurn(state.currentTurn)"
            >
              <h3 class="mb-1 text-base font-semibold sm:mb-2 sm:text-lg">Очередь</h3>
              <p
                class="text-xl font-bold sm:text-2xl"
                [class.text-primary]="isMyTurn(state.currentTurn)"
              >
                {{ getTurnDisplayName(state.currentTurn) }}
              </p>
            </div>

            <div
              class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-4 shadow-sm sm:p-6"
            >
              <h3
                class="mb-1 text-base font-semibold text-red-600 sm:mb-2 sm:text-lg dark:text-red-400"
              >
                Бюджет Хусайна
              </h3>
              <p class="text-2xl font-bold tabular-nums sm:text-3xl">£{{ state.husBudget }}m</p>
            </div>

            <div
              class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-4 shadow-sm sm:p-6"
            >
              <h3
                class="mb-1 text-base font-semibold text-blue-600 sm:mb-2 sm:text-lg dark:text-blue-400"
              >
                Бюджет Сайда-Хусайна
              </h3>
              <p class="text-2xl font-bold tabular-nums sm:text-3xl">
                £{{ state.saidhusBudget }}m
              </p>
            </div>
          </div>

          <!-- Draft Progress & Squad Tracker -->
          <div class="bg-card text-card-foreground space-y-3 rounded-xl border p-4 shadow-sm">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              <div class="flex items-center gap-2 font-semibold">
                <span class="tabular-nums">Пик {{ state.picksCount }} / 22</span>
                <span class="text-muted-foreground font-normal">•</span>
                <span class="text-muted-foreground font-medium">
                  Раунд {{ currentRound() }} из 11
                </span>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 text-xs">
                @for (group of positionSummary(); track group.label) {
                  <span
                    class="bg-muted text-muted-foreground rounded px-2 py-0.5 font-semibold tabular-nums"
                  >
                    {{ group.label }} {{ group.count }}
                  </span>
                }
              </div>
            </div>

            <div class="bg-muted h-1.5 w-full overflow-hidden rounded-full">
              <div
                class="bg-primary h-full rounded-full transition-all duration-300"
                [style.width.%]="(state.picksCount / 22) * 100"
              ></div>
            </div>

            @if (clubSummaryChips().length > 0) {
              <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span class="text-muted-foreground font-medium">Клубы:</span>
                @for (club of clubSummaryChips(); track club.club) {
                  <span
                    class="rounded border px-1.5 py-0.5 font-semibold tabular-nums"
                    [class.border-amber-500/30]="club.count >= maxPlayersPerClub"
                    [class.bg-amber-500/10]="club.count >= maxPlayersPerClub"
                    [class.text-amber-700]="club.count >= maxPlayersPerClub"
                    [class.dark:text-amber-400]="club.count >= maxPlayersPerClub"
                    [class.border-border]="club.count < maxPlayersPerClub"
                    [class.bg-muted/50]="club.count < maxPlayersPerClub"
                    [class.text-muted-foreground]="club.count < maxPlayersPerClub"
                  >
                    {{ club.club }} {{ club.count }}/{{ maxPlayersPerClub }}
                  </span>
                }
              </div>
            }
          </div>
        } @else {
          <!-- Информационный баннер о завершении драфта -->
          <div
            class="flex flex-col items-start justify-between gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 sm:flex-row sm:items-center sm:p-5"
          >
            <div>
              <h3 class="font-bold text-emerald-900 dark:text-emerald-300">Драфт завершен!</h3>
              <p class="mt-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                Все 22 футболиста выбраны (по 11 игроков в каждой команде). Ниже представлены составы
                менеджеров.
              </p>
            </div>
            <span
              class="rounded-md bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
            >
              11 / 11 игроков
            </span>
          </div>

          <!-- Итоговые бюджеты после завершения -->
          <div class="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
            <div
              class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-4 shadow-sm sm:p-6"
            >
              <h3
                class="mb-1 text-center text-sm font-semibold text-red-600 sm:text-base dark:text-red-400"
              >
                Команда Хусайна ({{ myTeam().length }}/11 игроков)
              </h3>
              <p class="mt-1 text-xl font-bold tabular-nums sm:text-2xl">
                Потрачено: £{{ myTotalPrice() }}m
              </p>
              <p class="text-muted-foreground mt-1 text-xs tabular-nums">
                Остаток бюджета: £{{ state.husBudgetLeft }}m
              </p>
            </div>

            <div
              class="bg-card text-card-foreground flex flex-col items-center justify-center rounded-xl border p-4 shadow-sm sm:p-6"
            >
              <h3
                class="mb-1 text-center text-sm font-semibold text-blue-600 sm:text-base dark:text-blue-400"
              >
                Команда Сайда-Хусайна ({{ brotherTeam().length }}/11 игроков)
              </h3>
              <p class="mt-1 text-xl font-bold tabular-nums sm:text-2xl">
                Потрачено: £{{ brotherTotalPrice() }}m
              </p>
              <p class="text-muted-foreground mt-1 text-xs tabular-nums">
                Остаток бюджета: £{{ state.saidhusBudgetLeft }}m
              </p>
            </div>
          </div>
        }

        <!-- Search Area (Only visible on current user's turn) -->
        @if (isMyTurn(state.currentTurn) && state.picksCount < 22) {
          <div class="bg-card mt-4 rounded-xl border p-4 shadow-sm sm:mt-6 sm:p-6">
            <div class="mb-3 flex items-center justify-between gap-2 sm:mb-4">
              <h3 class="text-base font-semibold sm:text-lg">Поиск игрока</h3>
              @if (currentUserBudgetLeft() !== null) {
                <span class="text-muted-foreground text-xs font-medium tabular-nums">
                  Доступно: £{{ currentUserBudgetLeft() }}m
                </span>
              }
            </div>
            <div class="mb-4 flex gap-2">
              <input
                type="text"
                [ngModel]="searchQuery"
                (ngModelChange)="onSearchQueryChange($event)"
                (keyup.enter)="search()"
                placeholder="Начните вводить имя игрока..."
                class="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              />
              <button
                type="button"
                (click)="search()"
                [disabled]="searching()"
                class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 cursor-pointer items-center justify-center rounded-md px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
              >
                {{ searching() ? '...' : 'Искать' }}
              </button>
            </div>

            @if (searchResults().length > 0) {
              <div class="max-h-[420px] space-y-4 overflow-y-auto">
                @for (player of searchResults(); track player.name) {
                  @let draftedOwner = getDraftedOwner(player.name);
                  @let clubBlocked = isClubLimitReached(player.club);
                  @let budgetBlocked = isOverBudget(player.selectedPrice);
                  @let pickDisabled =
                    draftService.loading() || !!draftedOwner || clubBlocked || budgetBlocked;

                  <div
                    class="flex flex-col gap-3 border-b pb-4 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    [class.opacity-60]="!!draftedOwner"
                  >
                    <div class="flex min-w-0 items-center gap-3 sm:gap-4">
                      @if (photoFallback.resolveUrl(player.photo_url); as photoUrl) {
                        <div
                          class="bg-muted relative h-10 w-10 shrink-0 overflow-hidden rounded-full border"
                        >
                          <img
                            [src]="photoUrl"
                            loading="lazy"
                            decoding="async"
                            (error)="photoFallback.handleError(player.photo_url)"
                            class="h-full w-full object-cover object-top"
                            [alt]="player.name"
                          />
                        </div>
                      } @else {
                        <div
                          class="bg-secondary text-muted-foreground border-border flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
                        >
                          {{ getInitials(player.name) }}
                        </div>
                      }
                      <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <p class="text-sm font-medium break-all">{{ player.name }}</p>
                          @if (player.tm_formatted) {
                            <span
                              class="inline-flex items-center rounded border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.2 text-[11px] font-bold text-emerald-600 dark:text-emerald-400"
                              title="Рыночная стоимость Transfermarkt"
                            >
                              TM: {{ player.tm_formatted }}
                            </span>
                          }
                        </div>
                        <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span class="text-muted-foreground text-xs">{{ player.club }}</span>
                          @if (draftedOwner) {
                            <span
                              class="bg-muted text-muted-foreground border-border inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                            >
                              Выбран ({{ formatOwner(draftedOwner) }})
                            </span>
                          }
                          @if (clubBlocked && !draftedOwner) {
                            <span
                              class="inline-flex items-center rounded border border-amber-500/20 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400"
                              title="В вашей команде уже выбрано максимум 3 игрока из этого клуба"
                            >
                              Лимит клуба ({{ getClubPickCount(player.club) }}/{{
                                maxPlayersPerClub
                              }})
                            </span>
                          }
                          @if (budgetBlocked && !draftedOwner) {
                            <span
                              class="border-destructive/30 bg-destructive/10 text-destructive inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                            >
                              Не хватает бюджета
                            </span>
                          }
                          @if (player.positions && player.positions.length > 0) {
                            <div class="flex flex-wrap gap-1">
                              @for (pos of player.positions; track pos) {
                                <span
                                  class="bg-primary/10 text-primary rounded px-1 text-[10px] font-semibold"
                                >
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
                          class="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap shadow-xs transition-colors sm:flex-none"
                          title="Статистика игрока в Fantasy Premier League"
                        >
                          <ng-icon name="lucideBarChart2" class="text-primary h-3.5 w-3.5" />
                          <span>Статистика FPL</span>
                        </button>
                      }

                      <hlm-select
                        [(ngModel)]="player.selectedPos"
                        class="min-w-24 flex-1 sm:flex-none"
                      >
                        <hlm-select-trigger class="h-9 w-full text-xs font-semibold sm:w-24">
                          <hlm-select-value />
                        </hlm-select-trigger>
                        <hlm-select-content *hlmSelectPortal class="max-h-60 min-w-36">
                          @if (player.positions && player.positions.length > 0) {
                            <hlm-select-label
                              class="text-muted-foreground px-2 py-1 text-[10px] font-semibold tracking-wider uppercase"
                            >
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
                            <hlm-select-label
                              class="text-muted-foreground px-2 py-1 text-[10px] font-semibold tracking-wider uppercase"
                            >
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
                        type="button"
                        (click)="pick(player)"
                        [disabled]="pickDisabled"
                        [title]="
                          draftedOwner
                            ? 'Игрок уже выбран'
                            : clubBlocked
                              ? 'Максимум ' + maxPlayersPerClub + ' игрока из одного клуба'
                              : budgetBlocked
                                ? 'Недостаточно бюджета'
                                : ''
                        "
                        class="ring-offset-background focus-visible:ring-ring inline-flex h-9 flex-1 cursor-pointer items-center justify-center rounded-md bg-green-600 px-3 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-green-700 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 sm:flex-none"
                      >
                        Забрать
                      </button>
                    </div>
                  </div>
                }
              </div>
            } @else if (hasSearched() && !searching()) {
              <p class="text-muted-foreground text-center text-sm">Игроки не найдены</p>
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
                Очередь перешла к сопернику. Вы можете отменить свой последний пик и вернуть ход,
                пока соперник не сделал выбор.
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
            <app-view-mode-toggle [(mode)]="viewMode" />
          </div>

          @if (currentUserTeam().length > 0) {
            <div
              class="bg-card mb-5 flex flex-col gap-3 rounded-xl border p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              [class.border-amber-500/50]="needsCaptainReminder()"
              [class.bg-amber-500/5]="needsCaptainReminder()"
            >
              <div class="space-y-0.5">
                <div class="flex items-center gap-2">
                  <span class="text-sm font-semibold">Капитан вашей команды (x2 очки)</span>
                  @if (needsCaptainReminder()) {
                    <span
                      class="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400"
                    >
                      Не назначен
                    </span>
                  }
                </div>
                <p class="text-muted-foreground text-xs">
                  @if (currentCaptain()) {
                    Текущий капитан: <span class="text-foreground font-medium">{{ currentCaptain() }}</span>
                  } @else {
                    Выберите игрока из вашего состава, чтобы удвоить его очки в этом туре.
                  }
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
                  type="button"
                  (click)="saveCaptain()"
                  [disabled]="
                    !captainSelection() ||
                    captainSelection() === currentCaptain() ||
                    draftService.loading()
                  "
                  class="ring-offset-background focus-visible:ring-ring inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-md bg-yellow-500 px-4 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-yellow-600 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 sm:w-auto"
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
export default class DraftPage implements OnInit {
  protected readonly draftService = inject(DraftService);
  protected readonly picksService = inject(PicksService);
  protected readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly overlay = inject(Overlay);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private statsOverlayRef: OverlayRef | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchSeq = 0;

  protected readonly maxPlayersPerClub = 3;
  protected readonly photoFallback = createPhotoFallbackState();
  protected readonly getInitials = getPlayerInitials;
  protected readonly formatOwner = getOwnerDisplayName;
  protected readonly allPositions = [...ALL_POSITIONS];

  searchQuery = '';
  searchResults = signal<PlayerSearchResult[]>([]);
  searching = signal(false);
  hasSearched = signal(false);
  actionError = signal<string | null>(null);

  // Picks State
  picks = signal<PicksModel[]>([]);
  viewMode = signal<PicksViewMode>(readStoredViewMode(this.isBrowser));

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

  draftedOwnerByPlayer = computed(() => {
    const map = new Map<string, string>();
    for (const pick of this.picks()) {
      const key = pick.name?.trim().toLowerCase();
      if (key) {
        map.set(key, pick.owner);
      }
    }
    return map;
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

  clubSummaryChips = computed(() => {
    const displayMap = new Map<string, { club: string; count: number }>();
    for (const pick of this.currentUserTeam()) {
      const raw = pick.club?.trim();
      const key = raw?.toLowerCase();
      if (!raw || !key) continue;
      const existing = displayMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        displayMap.set(key, { club: raw.toUpperCase(), count: 1 });
      }
    }
    return Array.from(displayMap.values()).sort(
      (a, b) => b.count - a.count || a.club.localeCompare(b.club),
    );
  });

  positionSummary = computed(() => {
    const counts: Record<PositionGroup, number> = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
    for (const pick of this.currentUserTeam()) {
      counts[getPositionGroup(pick.position)] += 1;
    }
    return (['GK', 'DEF', 'MID', 'ATT'] as const).map((label) => ({
      label,
      count: counts[label],
    }));
  });

  currentRound = computed(() =>
    Math.min(11, Math.floor(this.draftService.state().picksCount / 2) + 1),
  );

  currentUserBudgetLeft = computed(() => {
    const state = this.draftService.state();
    const user = this.authService.currentUser()?.toLowerCase();
    if (!user) return null;
    if (state.isActive) {
      return user === 'hus' ? state.husBudget : state.saidhusBudget;
    }
    return user === 'hus' ? state.husBudgetLeft : state.saidhusBudgetLeft;
  });

  /** Команда авторизованного пользователя показывается первой (слева на десктопе, сверху на мобилке) */
  isCurrentUserHusain = computed(() => this.authService.currentUser()?.toLowerCase() === 'hus');

  currentCaptain = computed(() => this.currentUserTeam().find((p) => p.is_captain)?.name ?? null);

  needsCaptainReminder = computed(
    () => this.currentUserTeam().length === 11 && !this.currentCaptain(),
  );

  captainSelection = signal<string | null>(null);
  undoing = signal(false);

  lastPick = computed(() => this.draftService.state().lastPick ?? null);

  canUndoLastPick = computed(() => {
    const state = this.draftService.state();
    const user = this.authService.currentUser()?.toLowerCase();
    const recentPick = state.lastPick;
    if (
      !state.isActive ||
      state.picksCount <= 0 ||
      state.picksCount >= 22 ||
      !user ||
      !recentPick
    ) {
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
      saveStoredViewMode(this.isBrowser, this.viewMode());
    });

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

    this.destroyRef.onDestroy(() => {
      if (this.searchTimer) {
        clearTimeout(this.searchTimer);
        this.searchTimer = null;
      }
      if (this.statsOverlayRef) {
        this.statsOverlayRef.dispose();
        this.statsOverlayRef = null;
      }
    });
  }

  ngOnInit() {
    this.draftService.fetchState();
    this.draftService.listenForPicks();
  }

  openFplStats(player: PlayerSearchResult) {
    if (!player.fantasy_id) {
      this.actionError.set('У данного игрока отсутствует fantasy_id');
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

  onSearchQueryChange(value: string) {
    this.searchQuery = value;
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }

    const trimmed = value.trim();
    if (trimmed.length < 2) {
      this.searchResults.set([]);
      this.hasSearched.set(false);
      return;
    }

    this.searchTimer = setTimeout(() => {
      void this.search();
    }, 300);
  }

  async search() {
    const trimmed = this.searchQuery.trim();
    if (trimmed.length < 2) return;

    const seq = ++this.searchSeq;
    this.searching.set(true);
    try {
      const results = (await this.draftService.searchPlayers(trimmed)) as PlayerSearchResult[];
      if (seq !== this.searchSeq) return;

      for (const p of results) {
        p.selectedPos = p.positions && p.positions.length > 0 ? p.positions[0] : 'CM';
        p.selectedPrice =
          p.market_value !== null && p.market_value !== undefined && p.market_value > 0
            ? p.market_value
            : 5.0;
      }
      this.searchResults.set(results);
      this.hasSearched.set(true);
    } catch (e) {
      if (seq !== this.searchSeq) return;
      console.error(e);
      this.actionError.set('Не удалось выполнить поиск игроков');
    } finally {
      if (seq === this.searchSeq) {
        this.searching.set(false);
      }
    }
  }

  getDraftedOwner(playerName: string | null | undefined): string | null {
    const key = playerName?.trim().toLowerCase();
    return key ? (this.draftedOwnerByPlayer().get(key) ?? null) : null;
  }

  getClubPickCount(club: string | null | undefined): number {
    const key = club?.trim().toLowerCase();
    return key ? (this.currentUserClubCounts().get(key) ?? 0) : 0;
  }

  isClubLimitReached(club: string | null | undefined): boolean {
    return this.getClubPickCount(club) >= this.maxPlayersPerClub;
  }

  isOverBudget(price: number | null | undefined): boolean {
    const left = this.currentUserBudgetLeft();
    if (left === null || price === null || price === undefined) return false;
    const numericPrice = Number(price);
    return !Number.isNaN(numericPrice) && numericPrice > left;
  }

  async pick(player: PlayerSearchResult) {
    this.actionError.set(null);

    if (!player.selectedPos || !player.selectedPrice) {
      this.actionError.set('Укажите позицию и цену');
      return;
    }

    const alreadyPickedBy = this.getDraftedOwner(player.name);
    if (alreadyPickedBy) {
      this.actionError.set(
        `Игрок ${player.name} уже выбран (${this.formatOwner(alreadyPickedBy)})`,
      );
      return;
    }

    if (this.isClubLimitReached(player.club)) {
      this.actionError.set(
        `Нельзя выбрать больше ${this.maxPlayersPerClub} игроков из одного клуба (${player.club})`,
      );
      return;
    }

    if (this.isOverBudget(player.selectedPrice)) {
      this.actionError.set(
        `Недостаточно бюджета: осталось £${this.currentUserBudgetLeft()}m, цена игрока £${player.selectedPrice}m`,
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
      this.hasSearched.set(false);
    } catch (e) {
      console.error(e);
      const errorMessage =
        e instanceof HttpErrorResponse
          ? e.error?.statusMessage || e.error?.message || e.statusText || e.message
          : e instanceof Error
            ? e.message
            : 'Неизвестная ошибка';
      this.actionError.set('Ошибка при выборе: ' + errorMessage);
    }
  }

  async undoLastPick() {
    const state = this.draftService.state();
    const owner = this.authService.currentUser();
    const recentPick = this.lastPick();

    if (!this.canUndoLastPick() || !state.gameweek || !owner || !recentPick || this.undoing()) {
      return;
    }

    this.actionError.set(null);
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
      this.actionError.set('Не удалось отменить последний пик: ' + errorMessage);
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

    this.actionError.set(null);
    try {
      await this.draftService.setCaptain(gameweek, owner, player);
      await this.fetchPicks(gameweek);
    } catch (e) {
      console.error(e);
      this.actionError.set('Ошибка при смене капитана: ' + (e as Error).message);
    }
  }

  finishDraft() {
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
}
