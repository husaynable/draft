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
import {
  lucideAlertCircle,
  lucideArrowRight,
  lucideBarChart2,
  lucideCalendar,
  lucideCheckCircle2,
  lucideClock,
  lucideCrown,
  lucideMic,
  lucideSearch,
  lucideUndo2,
  lucideUsers,
  lucideX,
} from '@ng-icons/lucide';
import { DraftService } from '../core/draft.service';
import { PicksService } from '../core/picks.service';
import { AuthService } from '../core/auth.service';
import { VoiceChatService } from '../core/voice-chat.service';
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
import {
  GameweekScheduleModalComponent,
  GAMEWEEK_SCHEDULE_MODAL_DATA,
} from '../components/gameweek-schedule-modal.component';
import { VoiceChatBarComponent } from '../components/voice-chat-bar.component';
import { PicksModel } from 'src/server/routes/api/v1/picks';
import type { ClubFixtureTag, GameweekScheduleResponse } from 'src/server/utils/fpl-fixtures';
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

export type MobileSquadTab = 'mine' | 'opponent';

interface TimelineSlot {
  index: number;
  state: 'hus' | 'saidhus' | 'active' | 'empty';
  activeOwner: 'hus' | 'saidhus' | null;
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
    VoiceChatBarComponent,
    HlmSelectImports,
  ],
  providers: [
    provideIcons({
      lucideAlertCircle,
      lucideArrowRight,
      lucideBarChart2,
      lucideCalendar,
      lucideCheckCircle2,
      lucideClock,
      lucideCrown,
      lucideMic,
      lucideSearch,
      lucideUndo2,
      lucideUsers,
      lucideX,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let state = draftService.state();
    @if (!state.gameweek) {
      <div
        class="bg-card mx-auto mt-6 flex max-w-md flex-col items-center justify-center gap-3 rounded-2xl border p-8 text-center shadow-xs sm:mt-10 sm:p-12"
      >
        <div
          class="bg-muted text-muted-foreground flex size-12 items-center justify-center rounded-full"
        >
          <ng-icon name="lucideUsers" class="size-6" />
        </div>
        <h3 class="text-lg font-bold sm:text-xl">Нет активного драфта</h3>
        <p class="text-muted-foreground text-sm">
          Начните новую игровую неделю через кнопку «Начать новый драфт» в верхнем меню.
        </p>
      </div>
    } @else {
      <div class="space-y-4 pb-16 sm:space-y-6 sm:pb-20">
        @if (actionError(); as errorMsg) {
          <div
            role="alert"
            class="border-destructive/40 bg-destructive/10 text-destructive flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm sm:px-4 sm:py-3"
          >
            <div class="flex items-start gap-2">
              <ng-icon name="lucideAlertCircle" class="mt-0.5 size-4 shrink-0" />
              <span class="font-medium">{{ errorMsg }}</span>
            </div>
            <button
              type="button"
              (click)="actionError.set(null)"
              aria-label="Закрыть уведомление"
              class="hover:bg-destructive/15 -mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded transition-colors"
            >
              <ng-icon name="lucideX" class="size-4" />
            </button>
          </div>
        }

        @if (state.isActive) {
          <!-- Unified Live Draft Matchday Cockpit -->
          <section
            aria-label="Статус драфта и бюджеты"
            class="bg-card text-card-foreground overflow-hidden rounded-2xl border shadow-xs"
          >
            <!-- Top Broadcast Bar -->
            <div
              class="bg-muted/25 flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5 sm:px-5 sm:py-3"
            >
              <div class="flex items-center gap-2">
                <h1 class="text-base font-bold tracking-tight sm:text-lg">Драфт</h1>
                <span
                  class="bg-secondary text-secondary-foreground rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums"
                >
                  GW {{ state.gameweek }}
                </span>
                <span class="text-muted-foreground hidden text-xs font-medium tabular-nums sm:inline">
                  Раунд {{ currentRound() }}/11
                </span>
              </div>

              <div class="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  (click)="openGameweekSchedule()"
                  class="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors sm:h-8"
                  title="Расписание матчей тура и составы прошлого тура"
                >
                  <ng-icon name="lucideCalendar" class="text-primary size-3.5" />
                  <span class="sm:hidden">Матчи</span>
                  <span class="hidden sm:inline">Матчи тура</span>
                </button>

                @if (authService.currentUser(); as currentUser) {
                  <button
                    type="button"
                    (click)="toggleVoiceChat()"
                    [attr.aria-pressed]="voiceService.isJoined()"
                    [attr.aria-label]="
                      voiceService.isJoined()
                        ? 'Выйти из голосового чата'
                        : 'Войти в голосовой чат'
                    "
                    [title]="
                      voiceService.isJoined()
                        ? 'Выйти из голосового чата'
                        : voiceService.opponentInVoice()
                          ? 'Соперник ждёт в голосовом чате — нажмите, чтобы войти'
                          : 'Голосовой чат'
                    "
                    class="relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition-colors sm:h-8 sm:px-2.5"
                    [class.border-emerald-500/40]="
                      voiceService.isJoined() || voiceService.opponentInVoice()
                    "
                    [class.bg-emerald-500/12]="
                      voiceService.isJoined() || voiceService.opponentInVoice()
                    "
                    [class.text-emerald-700]="
                      voiceService.isJoined() || voiceService.opponentInVoice()
                    "
                    [class.dark:text-emerald-300]="
                      voiceService.isJoined() || voiceService.opponentInVoice()
                    "
                    [class.border-input]="
                      !voiceService.isJoined() && !voiceService.opponentInVoice()
                    "
                    [class.bg-background]="
                      !voiceService.isJoined() && !voiceService.opponentInVoice()
                    "
                    [class.hover:bg-accent]="
                      !voiceService.isJoined() && !voiceService.opponentInVoice()
                    "
                  >
                    <ng-icon name="lucideMic" class="size-3.5" />
                    <span class="hidden sm:inline">
                      {{ voiceService.isJoined() ? 'В голосе' : 'Голос' }}
                    </span>
                    @if (!voiceService.isJoined() && voiceService.opponentInVoice()) {
                      <span class="relative flex size-2">
                        <span
                          class="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75"
                        ></span>
                        <span
                          class="relative inline-flex size-2 rounded-full bg-emerald-500"
                        ></span>
                      </span>
                    }
                  </button>
                }

                @if (state.picksCount >= 22) {
                  <button
                    type="button"
                    (click)="finishDraft()"
                    class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none sm:h-9 sm:px-4 sm:text-sm"
                  >
                    <span>Завершить драфт</span>
                    <ng-icon name="lucideArrowRight" class="size-3.5" />
                  </button>
                } @else if (isMyTurn(state.currentTurn)) {
                  <span
                    class="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    <span class="relative flex size-2">
                      <span
                        class="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75"
                      ></span>
                      <span class="relative inline-flex size-2 rounded-full bg-emerald-500"></span>
                    </span>
                    Ваш ход
                  </span>
                } @else {
                  <span
                    class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                    [class.border-red-500/25]="state.currentTurn === 'hus'"
                    [class.bg-red-500/10]="state.currentTurn === 'hus'"
                    [class.text-red-700]="state.currentTurn === 'hus'"
                    [class.dark:text-red-300]="state.currentTurn === 'hus'"
                    [class.border-blue-500/25]="state.currentTurn === 'saidhus'"
                    [class.bg-blue-500/10]="state.currentTurn === 'saidhus'"
                    [class.text-blue-700]="state.currentTurn === 'saidhus'"
                    [class.dark:text-blue-300]="state.currentTurn === 'saidhus'"
                  >
                    <span
                      class="size-1.5 rounded-full"
                      [class.bg-red-500]="state.currentTurn === 'hus'"
                      [class.bg-blue-500]="state.currentTurn === 'saidhus'"
                    ></span>
                    Ход: {{ getTurnDisplayName(state.currentTurn) }}
                  </span>
                }
              </div>
            </div>

            <!-- 22-Pick Alternating Sequence Ticker -->
            <div class="px-3.5 pt-2.5 pb-2 sm:px-5">
              <div class="mb-1.5 flex items-center justify-between text-[11px] font-medium">
                <span class="text-muted-foreground">Пик {{ state.picksCount }} из 22</span>
                <span class="text-muted-foreground tabular-nums">
                  Осталось {{ 22 - state.picksCount }}
                </span>
              </div>
              <div
                class="flex items-center gap-0.5 sm:gap-1"
                role="progressbar"
                [attr.aria-valuenow]="state.picksCount"
                aria-valuemin="0"
                aria-valuemax="22"
                aria-label="Прогресс драфта"
              >
                @for (slot of draftTimelineSlots(); track slot.index) {
                  <span
                    class="h-1.5 flex-1 rounded-full transition-colors"
                    [class.bg-red-500]="slot.state === 'hus'"
                    [class.bg-blue-500]="slot.state === 'saidhus'"
                    [class.bg-red-500/45]="slot.state === 'active' && slot.activeOwner === 'hus'"
                    [class.bg-blue-500/45]="
                      slot.state === 'active' && slot.activeOwner === 'saidhus'
                    "
                    [class.animate-pulse]="slot.state === 'active'"
                    [class.bg-muted]="slot.state === 'empty'"
                  ></span>
                }
              </div>
            </div>

            <!-- Head-to-Head Budgets Split (always 2 columns even on mobile) -->
            <div class="grid grid-cols-2 divide-x border-t">
              <!-- Husain -->
              <div
                class="relative px-3.5 py-2.5 transition-colors sm:px-5 sm:py-3.5"
                [class.bg-red-500/[0.06]]="state.currentTurn === 'hus'"
                [class.dark:bg-red-500/[0.11]]="state.currentTurn === 'hus'"
              >
                @if (state.currentTurn === 'hus') {
                  <span
                    class="absolute inset-x-0 top-0 h-0.5 bg-red-500"
                    aria-hidden="true"
                  ></span>
                }
                <div class="flex items-center justify-between gap-1">
                  <div class="flex min-w-0 items-center gap-1.5">
                    <span
                      class="truncate text-xs font-semibold text-red-600 sm:text-sm dark:text-red-400"
                    >
                      Хусайн
                    </span>
                    @if (isCurrentUserHusain()) {
                      <span
                        class="bg-muted text-muted-foreground rounded px-1 py-0.2 text-[10px] font-semibold"
                      >
                        Вы
                      </span>
                    }
                  </div>
                  <span
                    class="text-muted-foreground shrink-0 text-[11px] font-semibold tabular-nums"
                  >
                    {{ myTeam().length }}/11
                  </span>
                </div>
                <div class="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
                  <span
                    class="text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl"
                    [class.text-red-600]="state.currentTurn === 'hus'"
                    [class.dark:text-red-400]="state.currentTurn === 'hus'"
                  >
                    £{{ state.husBudget }}m
                  </span>
                  @if (husAvgPerSlot(); as avg) {
                    <span class="text-muted-foreground text-[11px] tabular-nums">
                      ~£{{ avg }}m / пик
                    </span>
                  }
                </div>
              </div>

              <!-- Said-Husain -->
              <div
                class="relative px-3.5 py-2.5 transition-colors sm:px-5 sm:py-3.5"
                [class.bg-blue-500/[0.06]]="state.currentTurn === 'saidhus'"
                [class.dark:bg-blue-500/[0.11]]="state.currentTurn === 'saidhus'"
              >
                @if (state.currentTurn === 'saidhus') {
                  <span
                    class="absolute inset-x-0 top-0 h-0.5 bg-blue-500"
                    aria-hidden="true"
                  ></span>
                }
                <div class="flex items-center justify-between gap-1">
                  <div class="flex min-w-0 items-center gap-1.5">
                    <span
                      class="truncate text-xs font-semibold text-blue-600 sm:text-sm dark:text-blue-400"
                    >
                      Сайд-Хусайн
                    </span>
                    @if (!isCurrentUserHusain()) {
                      <span
                        class="bg-muted text-muted-foreground rounded px-1 py-0.2 text-[10px] font-semibold"
                      >
                        Вы
                      </span>
                    }
                  </div>
                  <span
                    class="text-muted-foreground shrink-0 text-[11px] font-semibold tabular-nums"
                  >
                    {{ brotherTeam().length }}/11
                  </span>
                </div>
                <div class="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
                  <span
                    class="text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl"
                    [class.text-blue-600]="state.currentTurn === 'saidhus'"
                    [class.dark:text-blue-400]="state.currentTurn === 'saidhus'"
                  >
                    £{{ state.saidhusBudget }}m
                  </span>
                  @if (saidhusAvgPerSlot(); as avg) {
                    <span class="text-muted-foreground text-[11px] tabular-nums">
                      ~£{{ avg }}m / пик
                    </span>
                  }
                </div>
              </div>
            </div>

            <!-- Current User's Compact Position & Club Telemetry Strip -->
            <div
              class="bg-muted/20 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t px-3.5 py-2 sm:px-5"
            >
              <div class="flex items-center gap-1.5">
                @for (group of positionSummary(); track group.label) {
                  <span
                    class="rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums"
                    [class.bg-primary/10]="group.count > 0"
                    [class.text-foreground]="group.count > 0"
                    [class.bg-muted]="group.count === 0"
                    [class.text-muted-foreground]="group.count === 0"
                  >
                    {{ group.label }} {{ group.count }}
                  </span>
                }
              </div>

              @if (clubSummaryChips().length > 0) {
                <div class="flex flex-wrap items-center gap-1 text-[11px]">
                  <span class="text-muted-foreground mr-0.5 font-medium">Клубы:</span>
                  @for (club of clubSummaryChips(); track club.club) {
                    <span
                      class="rounded border px-1.5 py-0.5 font-semibold tabular-nums"
                      [class.border-amber-500/35]="club.count >= maxPlayersPerClub"
                      [class.bg-amber-500/12]="club.count >= maxPlayersPerClub"
                      [class.text-amber-700]="club.count >= maxPlayersPerClub"
                      [class.dark:text-amber-400]="club.count >= maxPlayersPerClub"
                      [class.border-border]="club.count < maxPlayersPerClub"
                      [class.bg-background/70]="club.count < maxPlayersPerClub"
                      [class.text-muted-foreground]="club.count < maxPlayersPerClub"
                    >
                      {{ club.club }} {{ club.count }}/{{ maxPlayersPerClub }}
                    </span>
                  }
                </div>
              }
            </div>

            @if (authService.currentUser(); as currentUser) {
              <app-voice-chat-bar [gameweek]="state.gameweek" [currentUser]="currentUser" />
            }
          </section>
        } @else {
          <!-- Completed Draft Summary Board -->
          <section
            aria-label="Итоги драфта"
            class="bg-card text-card-foreground overflow-hidden rounded-2xl border shadow-xs"
          >
            <div
              class="flex flex-col gap-3 border-b bg-emerald-500/8 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4"
            >
              <div class="flex items-start gap-2.5">
                <ng-icon
                  name="lucideCheckCircle2"
                  class="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                />
                <div>
                  <div class="flex flex-wrap items-center gap-2">
                    <h1 class="text-lg font-bold tracking-tight sm:text-xl">Драфт завершен</h1>
                    <span
                      class="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-300"
                    >
                      GW {{ state.gameweek }}
                    </span>
                  </div>
                  <p class="text-muted-foreground mt-0.5 text-xs sm:text-sm">
                    Все 22 игрока выбраны. Составы готовы к игровой неделе.
                  </p>
                </div>
              </div>

              <div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                <button
                  type="button"
                  (click)="openGameweekSchedule()"
                  class="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3.5 text-sm font-semibold transition-colors sm:w-auto"
                >
                  <ng-icon name="lucideCalendar" class="text-primary size-4" />
                  <span>Матчи тура</span>
                </button>

                <a
                  routerLink="/"
                  class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold shadow-xs transition-colors sm:w-auto"
                >
                  <span>Перейти к результатам</span>
                  <ng-icon name="lucideArrowRight" class="size-4" />
                </a>
              </div>
            </div>

            <div class="grid grid-cols-2 divide-x">
              <div class="px-3.5 py-3 sm:px-5 sm:py-4">
                <div class="flex items-center justify-between gap-1">
                  <span
                    class="truncate text-xs font-semibold text-red-600 sm:text-sm dark:text-red-400"
                  >
                    Хусайн
                  </span>
                  <span class="text-muted-foreground text-xs font-medium tabular-nums">
                    {{ myTeam().length }}/11
                  </span>
                </div>
                <p class="mt-1 text-xl font-extrabold tracking-tight tabular-nums sm:text-2xl">
                  £{{ myTotalPrice() }}m
                </p>
                <p class="text-muted-foreground mt-0.5 text-xs tabular-nums">
                  Остаток: £{{ state.husBudgetLeft }}m
                </p>
              </div>

              <div class="px-3.5 py-3 sm:px-5 sm:py-4">
                <div class="flex items-center justify-between gap-1">
                  <span
                    class="truncate text-xs font-semibold text-blue-600 sm:text-sm dark:text-blue-400"
                  >
                    Сайд-Хусайн
                  </span>
                  <span class="text-muted-foreground text-xs font-medium tabular-nums">
                    {{ brotherTeam().length }}/11
                  </span>
                </div>
                <p class="mt-1 text-xl font-extrabold tracking-tight tabular-nums sm:text-2xl">
                  £{{ brotherTotalPrice() }}m
                </p>
                <p class="text-muted-foreground mt-0.5 text-xs tabular-nums">
                  Остаток: £{{ state.saidhusBudgetLeft }}m
                </p>
              </div>
            </div>
          </section>
        }

        <!-- Action Stage: Opponent Waiting / Undo / Scout Toggle -->
        @if (state.isActive && !isMyTurn(state.currentTurn) && state.picksCount < 22) {
          <section class="bg-card text-card-foreground rounded-2xl border p-3.5 shadow-xs sm:p-4">
            <div class="flex flex-wrap items-center justify-between gap-2.5">
              <div class="flex min-w-0 items-center gap-2.5">
                <div
                  class="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full"
                >
                  <ng-icon name="lucideClock" class="size-4" />
                </div>
                <div class="min-w-0">
                  <p class="text-sm font-semibold">
                    Ожидаем ход: {{ getTurnDisplayName(state.currentTurn) }}
                  </p>
                  <p class="text-muted-foreground text-xs">
                    Экран обновится автоматически после выбора соперника
                  </p>
                </div>
              </div>

              <button
                type="button"
                (click)="toggleScoutMode()"
                class="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors"
                [attr.aria-expanded]="scoutOpen()"
              >
                <ng-icon name="lucideSearch" class="size-3.5" />
                <span>{{ scoutOpen() ? 'Скрыть поиск' : 'Поиск игроков' }}</span>
              </button>
            </div>

            @if (canUndoLastPick() && lastPick(); as recentPick) {
              <div
                class="mt-3 flex flex-col gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div class="min-w-0 space-y-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-sm font-semibold">
                      Последний выбор: {{ recentPick.player }}
                    </span>
                    <span
                      class="bg-background/80 text-muted-foreground border-border inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium tabular-nums"
                    >
                      {{ recentPick.club }} · {{ recentPick.position }} · £{{ recentPick.price }}m
                    </span>
                  </div>
                  <p class="text-muted-foreground text-xs">
                    Можно вернуть ход, пока соперник не сделал выбор.
                  </p>
                </div>

                <button
                  type="button"
                  (click)="undoLastPick()"
                  [disabled]="draftService.loading() || undoing()"
                  class="ring-offset-background focus-visible:ring-ring bg-destructive text-destructive-foreground hover:bg-destructive/90 inline-flex h-9 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 sm:w-auto sm:text-sm"
                >
                  <ng-icon name="lucideUndo2" class="size-4" />
                  <span>{{ undoing() ? 'Отмена...' : 'Отменить последний пик' }}</span>
                </button>
              </div>
            }
          </section>
        }

        <!-- Player Search & Pick Console (Active turn OR Scout mode while waiting) -->
        @if (showSearchConsole()) {
          @let isTurnNow = isMyTurn(state.currentTurn);
          <section
            aria-label="Поиск игрока"
            class="bg-card text-card-foreground rounded-2xl border p-3.5 shadow-xs sm:p-5"
            [class.border-emerald-500/35]="isTurnNow"
          >
            <div class="mb-3 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <h2 class="text-sm font-bold sm:text-base">
                  {{ isTurnNow ? 'Выберите игрока' : 'Разведка игроков' }}
                </h2>
                @if (!isTurnNow) {
                  <span
                    class="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[11px] font-medium"
                  >
                    Просмотр
                  </span>
                }
              </div>
              @if (currentUserBudgetLeft() !== null) {
                <span class="text-muted-foreground text-xs font-semibold tabular-nums">
                  Доступно: £{{ currentUserBudgetLeft() }}m
                </span>
              }
            </div>

            <!-- Search Input Row -->
            <div class="flex gap-2">
              <div class="relative flex-1">
                <ng-icon
                  name="lucideSearch"
                  class="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                />
                <input
                  type="text"
                  inputmode="search"
                  [ngModel]="searchQuery"
                  (ngModelChange)="onSearchQueryChange($event)"
                  (keyup.enter)="search()"
                  autocomplete="off"
                  autocorrect="off"
                  spellcheck="false"
                  enterkeyhint="search"
                  placeholder="Поиск игрока (Saka, Haaland...)"
                  class="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-10 w-full rounded-lg border pr-9 pl-9 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                />
                @if (searchQuery) {
                  <button
                    type="button"
                    (click)="clearSearch()"
                    aria-label="Очистить поиск"
                    class="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md transition-colors"
                  >
                    <ng-icon name="lucideX" class="size-3.5" />
                  </button>
                }
              </div>

              <button
                type="button"
                (click)="search()"
                [disabled]="searching()"
                class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-lg px-4 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
              >
                {{ searching() ? '...' : 'Искать' }}
              </button>
            </div>

            <!-- Search Results -->
            @if (searchResults().length > 0) {
              <div class="mt-3.5 space-y-2.5 sm:max-h-[440px] sm:overflow-y-auto sm:pr-0.5">
                @for (player of searchResults(); track player.name) {
                  @let draftedOwner = getDraftedOwner(player.name);
                  @let clubBlocked = isClubLimitReached(player.club);
                  @let budgetBlocked = isOverBudget(player.selectedPrice);
                  @let pickDisabled =
                    !isTurnNow ||
                    draftService.loading() ||
                    !!draftedOwner ||
                    clubBlocked ||
                    budgetBlocked;

                  <div
                    class="bg-background/60 flex flex-col gap-3 rounded-xl border p-3 transition-colors sm:flex-row sm:items-center sm:justify-between sm:p-3.5"
                    [class.opacity-60]="!!draftedOwner"
                  >
                    <!-- Player Identity + Meta -->
                    <div class="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                      @if (photoFallback.resolveUrl(player.photo_url); as photoUrl) {
                        <div
                          class="bg-muted relative size-10 shrink-0 overflow-hidden rounded-full border"
                        >
                          <img
                            [src]="photoUrl"
                            loading="lazy"
                            decoding="async"
                            (error)="photoFallback.handleError(player.photo_url)"
                            class="size-full object-cover object-top"
                            [alt]="player.name"
                          />
                        </div>
                      } @else {
                        <div
                          class="bg-secondary text-muted-foreground border-border flex size-10 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
                        >
                          {{ getInitials(player.name) }}
                        </div>
                      }

                      <div class="min-w-0 flex-1">
                        <div class="flex items-center justify-between gap-2 sm:justify-start">
                          <p class="truncate text-sm font-semibold leading-snug">
                            {{ player.name }}
                          </p>

                          @if (player.fantasy_id) {
                            <button
                              type="button"
                              (click)="openFplStats(player)"
                              class="border-input bg-card hover:bg-accent hover:text-accent-foreground inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-semibold whitespace-nowrap transition-colors sm:hidden"
                              title="Статистика игрока в Fantasy Premier League"
                            >
                              <ng-icon name="lucideBarChart2" class="text-primary size-3.5" />
                              <span>FPL</span>
                            </button>
                          }
                        </div>

                        <div class="mt-1 flex flex-wrap items-center gap-1.5">
                          <span class="text-muted-foreground text-xs font-medium">
                            {{ player.club }}
                          </span>
                          @if (player.positions && player.positions.length > 0) {
                            <div class="flex flex-wrap gap-1">
                              @for (pos of player.positions; track pos) {
                                <span
                                  class="bg-primary/10 text-primary rounded px-1.5 py-0.2 text-[10px] font-semibold"
                                >
                                  {{ pos }}
                                </span>
                              }
                            </div>
                          }
                          @if (player.tm_formatted) {
                            <span
                              class="inline-flex shrink-0 items-center rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.2 text-[11px] font-bold text-emerald-700 tabular-nums dark:text-emerald-400"
                              title="Рыночная стоимость Transfermarkt"
                            >
                              TM: {{ player.tm_formatted }}
                            </span>
                          }
                          @for (fix of getClubFixtures(player.club); track fix.fixtureId) {
                            <span
                              class="inline-flex shrink-0 items-center rounded border px-1.5 py-0.2 text-[10px] font-bold"
                              [class]="getFixtureBadgeClass(fix.difficulty)"
                              [title]="
                                'Матч в туре ' +
                                state.gameweek +
                                ': ' +
                                (fix.isHome ? 'дома против ' : 'в гостях у ') +
                                fix.opponentName +
                                ' (FDR ' +
                                fix.difficulty +
                                ')'
                              "
                            >
                              {{ fix.isHome ? 'vs' : '@' }} {{ fix.opponentShortName }}
                              ({{ fix.isHome ? 'H' : 'A' }})
                            </span>
                          }
                        </div>

                        @if (draftedOwner || clubBlocked || budgetBlocked) {
                          <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                            @if (draftedOwner) {
                              <span
                                class="bg-muted text-muted-foreground border-border inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                              >
                                Выбран ({{ formatOwner(draftedOwner) }})
                              </span>
                            }
                            @if (clubBlocked && !draftedOwner) {
                              <span
                                class="inline-flex items-center rounded border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400"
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
                          </div>
                        }
                      </div>
                    </div>

                    <!-- Pick Controls -->
                    <div
                      class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:w-auto sm:shrink-0"
                    >
                      @if (player.fantasy_id) {
                        <button
                          type="button"
                          (click)="openFplStats(player)"
                          class="border-input bg-card hover:bg-accent hover:text-accent-foreground hidden h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shadow-xs transition-colors sm:inline-flex"
                          title="Статистика игрока в Fantasy Premier League"
                        >
                          <ng-icon name="lucideBarChart2" class="text-primary size-3.5" />
                          <span>FPL</span>
                        </button>
                      }

                      <hlm-select [(ngModel)]="player.selectedPos" class="w-full sm:w-24">
                        <hlm-select-trigger class="h-10 w-full text-xs font-semibold sm:h-9 sm:w-24">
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

                      <div class="relative flex items-center">
                        <span
                          class="text-muted-foreground pointer-events-none absolute left-2.5 text-xs font-semibold"
                        >
                          £
                        </span>
                        <input
                          type="number"
                          inputmode="decimal"
                          min="0"
                          step="0.1"
                          aria-label="Цена игрока"
                          class="border-input bg-background h-10 w-full rounded-lg border py-1 pr-6 pl-5.5 text-sm font-medium tabular-nums shadow-xs sm:h-9 sm:w-22"
                          [(ngModel)]="player.selectedPrice"
                          placeholder="0"
                        />
                        <span
                          class="text-muted-foreground pointer-events-none absolute right-2 text-xs font-medium"
                        >
                          m
                        </span>
                      </div>

                      <button
                        type="button"
                        (click)="pick(player)"
                        [disabled]="pickDisabled"
                        [title]="
                          !isTurnNow
                            ? 'Сейчас ход соперника'
                            : draftedOwner
                              ? 'Игрок уже выбран'
                              : clubBlocked
                                ? 'Максимум ' + maxPlayersPerClub + ' игрока из одного клуба'
                                : budgetBlocked
                                  ? 'Недостаточно бюджета'
                                  : ''
                        "
                        class="ring-offset-background focus-visible:ring-ring inline-flex h-10 cursor-pointer items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold whitespace-nowrap text-white shadow-xs transition-colors hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 sm:h-9"
                      >
                        {{ isTurnNow ? 'Забрать' : 'Ждём ход' }}
                      </button>
                    </div>
                  </div>
                }
              </div>
            } @else if (hasSearched() && !searching()) {
              <div class="mt-4 flex flex-col items-center gap-1.5 py-4 text-center">
                <p class="text-muted-foreground text-sm">Игроки не найдены</p>
                <button
                  type="button"
                  (click)="clearSearch()"
                  class="text-primary cursor-pointer text-xs font-semibold hover:underline"
                >
                  Сбросить запрос
                </button>
              </div>
            }
          </section>
        }

        <!-- Captain Selection Bar -->
        @if (currentUserTeam().length > 0) {
          <section
            aria-label="Выбор капитана"
            class="bg-card text-card-foreground flex flex-col gap-2.5 rounded-2xl border px-3.5 py-3 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:px-4"
            [class.border-amber-500/50]="needsCaptainReminder()"
            [class.bg-amber-500/[0.06]]="needsCaptainReminder()"
          >
            <div class="flex items-center gap-2.5">
              <div
                class="flex size-8 shrink-0 items-center justify-center rounded-full"
                [class.bg-amber-500/15]="needsCaptainReminder() || !!currentCaptain()"
                [class.text-amber-600]="needsCaptainReminder() || !!currentCaptain()"
                [class.dark:text-amber-400]="needsCaptainReminder() || !!currentCaptain()"
                [class.bg-muted]="!needsCaptainReminder() && !currentCaptain()"
                [class.text-muted-foreground]="!needsCaptainReminder() && !currentCaptain()"
              >
                <ng-icon name="lucideCrown" class="size-4" />
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="text-sm font-semibold">Капитан (x2)</span>
                  @if (needsCaptainReminder()) {
                    <span
                      class="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400"
                    >
                      Нужно назначить
                    </span>
                  }
                </div>
                <p class="text-muted-foreground truncate text-xs">
                  @if (currentCaptain()) {
                    Сейчас: <span class="text-foreground font-medium">{{ currentCaptain() }}</span>
                  } @else {
                    Удвоит очки выбранного игрока в туре
                  }
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <hlm-select
                [ngModel]="captainSelection()"
                (ngModelChange)="captainSelection.set($event)"
                class="min-w-0 flex-1 sm:w-52 sm:flex-none"
              >
                <hlm-select-trigger class="h-9 w-full text-xs font-semibold sm:w-52">
                  <hlm-select-value placeholder="Выберите капитана" />
                </hlm-select-trigger>
                <hlm-select-content *hlmSelectPortal class="max-h-60 min-w-52">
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
                class="ring-offset-background focus-visible:ring-ring inline-flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-amber-500 px-3.5 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-amber-600 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 sm:text-sm"
              >
                Назначить
              </button>
            </div>
          </section>
        }

        <!-- Squads Section -->
        <section aria-label="Составы команд" class="space-y-3 sm:space-y-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-lg font-bold tracking-tight sm:text-xl">Составы команд</h2>
            <app-view-mode-toggle [(mode)]="viewMode" />
          </div>

          <!-- Mobile Team Switcher (avoids stacking two full 11-player rosters vertically) -->
          <div
            class="bg-muted/70 border-border/60 grid grid-cols-2 gap-1 rounded-xl border p-1 md:hidden"
            role="tablist"
            aria-label="Выбор команды для просмотра"
          >
            <button
              type="button"
              role="tab"
              (click)="mobileSquadTab.set('mine')"
              [attr.aria-selected]="mobileSquadTab() === 'mine'"
              class="focus-visible:ring-ring flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all focus-visible:ring-2 focus-visible:outline-none"
              [class.bg-card]="mobileSquadTab() === 'mine'"
              [class.shadow-xs]="mobileSquadTab() === 'mine'"
              [class.text-red-600]="mobileSquadTab() === 'mine' && isCurrentUserHusain()"
              [class.dark:text-red-400]="mobileSquadTab() === 'mine' && isCurrentUserHusain()"
              [class.text-blue-600]="mobileSquadTab() === 'mine' && !isCurrentUserHusain()"
              [class.dark:text-blue-400]="mobileSquadTab() === 'mine' && !isCurrentUserHusain()"
              [class.text-muted-foreground]="mobileSquadTab() !== 'mine'"
            >
              <span>Моя команда</span>
              <span class="bg-muted rounded px-1.5 py-0.2 text-[11px] tabular-nums">
                {{ currentUserTeam().length }}/11
              </span>
            </button>

            <button
              type="button"
              role="tab"
              (click)="mobileSquadTab.set('opponent')"
              [attr.aria-selected]="mobileSquadTab() === 'opponent'"
              class="focus-visible:ring-ring flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all focus-visible:ring-2 focus-visible:outline-none"
              [class.bg-card]="mobileSquadTab() === 'opponent'"
              [class.shadow-xs]="mobileSquadTab() === 'opponent'"
              [class.text-blue-600]="mobileSquadTab() === 'opponent' && isCurrentUserHusain()"
              [class.dark:text-blue-400]="mobileSquadTab() === 'opponent' && isCurrentUserHusain()"
              [class.text-red-600]="mobileSquadTab() === 'opponent' && !isCurrentUserHusain()"
              [class.dark:text-red-400]="mobileSquadTab() === 'opponent' && !isCurrentUserHusain()"
              [class.text-muted-foreground]="mobileSquadTab() !== 'opponent'"
            >
              <span>{{ opponentDisplayName() }}</span>
              <span class="bg-muted rounded px-1.5 py-0.2 text-[11px] tabular-nums">
                {{ opponentTeam().length }}/11
              </span>
            </button>
          </div>

          <div class="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
            <!-- Husain Team -->
            <div
              class="min-w-0 md:block"
              [class.order-1]="isCurrentUserHusain()"
              [class.order-2]="!isCurrentUserHusain()"
              [class.hidden]="
                (isCurrentUserHusain() && mobileSquadTab() !== 'mine') ||
                (!isCurrentUserHusain() && mobileSquadTab() !== 'opponent')
              "
            >
              @if (viewMode() === 'list') {
                <app-picks-list
                  title="Команда Хусайна"
                  variant="red"
                  [totalPrice]="myTotalPrice()"
                  [picks]="myTeam()"
                />
              } @else {
                <app-picks-field
                  title="Команда Хусайна"
                  variant="red"
                  [totalPrice]="myTotalPrice()"
                  [picks]="myTeam()"
                />
              }
            </div>

            <!-- Said-Husain Team -->
            <div
              class="min-w-0 md:block"
              [class.order-1]="!isCurrentUserHusain()"
              [class.order-2]="isCurrentUserHusain()"
              [class.hidden]="
                (!isCurrentUserHusain() && mobileSquadTab() !== 'mine') ||
                (isCurrentUserHusain() && mobileSquadTab() !== 'opponent')
              "
            >
              @if (viewMode() === 'list') {
                <app-picks-list
                  title="Команда Сайда-Хусайна"
                  variant="blue"
                  [totalPrice]="brotherTotalPrice()"
                  [picks]="brotherTeam()"
                />
              } @else {
                <app-picks-field
                  title="Команда Сайда-Хусайна"
                  variant="blue"
                  [totalPrice]="brotherTotalPrice()"
                  [picks]="brotherTeam()"
                />
              }
            </div>
          </div>
        </section>
      </div>
    }
  `,
})
export default class DraftPage implements OnInit {
  protected readonly draftService = inject(DraftService);
  protected readonly picksService = inject(PicksService);
  protected readonly authService = inject(AuthService);
  protected readonly voiceService = inject(VoiceChatService);
  private readonly router = inject(Router);
  private readonly overlay = inject(Overlay);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private statsOverlayRef: OverlayRef | null = null;
  private scheduleOverlayRef: OverlayRef | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchSeq = 0;
  private loadedScheduleGw: number | null = null;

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
  scoutOpen = signal(false);
  mobileSquadTab = signal<MobileSquadTab>('mine');
  gameweekSchedule = signal<GameweekScheduleResponse | null>(null);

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

  /** Команда авторизованного пользователя показывается первой (слева на десктопе, по умолчанию на мобилке) */
  isCurrentUserHusain = computed(() => this.authService.currentUser()?.toLowerCase() === 'hus');

  currentUserTeam = computed(() => {
    const owner = this.authService.currentUser()?.toLowerCase();
    return this.sortPicks(this.picks().filter((p) => p.owner?.toLowerCase() === owner));
  });

  opponentTeam = computed(() =>
    this.isCurrentUserHusain() ? this.brotherTeam() : this.myTeam(),
  );

  opponentDisplayName = computed(() => (this.isCurrentUserHusain() ? 'Сайд-Хусайн' : 'Хусайн'));

  showSearchConsole = computed(() => {
    const state = this.draftService.state();
    if (!state.isActive || state.picksCount >= 22) return false;
    return this.isMyTurn(state.currentTurn) || this.scoutOpen();
  });

  husAvgPerSlot = computed(() => {
    const state = this.draftService.state();
    if (!state.isActive) return null;
    const remaining = 11 - this.myTeam().length;
    if (remaining <= 0) return null;
    return Number((state.husBudget / remaining).toFixed(1));
  });

  saidhusAvgPerSlot = computed(() => {
    const state = this.draftService.state();
    if (!state.isActive) return null;
    const remaining = 11 - this.brotherTeam().length;
    if (remaining <= 0) return null;
    return Number((state.saidhusBudget / remaining).toFixed(1));
  });

  draftTimelineSlots = computed<TimelineSlot[]>(() => {
    const state = this.draftService.state();
    const count = Math.min(22, Math.max(0, state.picksCount));
    const currentTurn = state.currentTurn;
    const oppositeTurn: 'hus' | 'saidhus' | null =
      currentTurn === 'hus' ? 'saidhus' : currentTurn === 'saidhus' ? 'hus' : null;

    return Array.from({ length: 22 }, (_, index) => {
      if (index < count) {
        if (currentTurn && oppositeTurn) {
          const slotOwner = (count - index) % 2 === 1 ? oppositeTurn : currentTurn;
          return { index, state: slotOwner, activeOwner: null };
        }
        return { index, state: index % 2 === 0 ? 'hus' : 'saidhus', activeOwner: null };
      }
      if (index === count && state.isActive && currentTurn) {
        return { index, state: 'active', activeOwner: currentTurn };
      }
      return { index, state: 'empty', activeOwner: null };
    });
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
        if (this.loadedScheduleGw !== state.gameweek) {
          this.loadedScheduleGw = state.gameweek;
          void this.fetchGameweekSchedule(state.gameweek);
        }
      }
    });

    effect(() => {
      const state = this.draftService.state();
      if (this.isMyTurn(state.currentTurn) || !state.isActive) {
        this.scoutOpen.set(false);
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

    effect(() => {
      const state = this.draftService.state();
      const user = this.authService.currentUser();
      if (state.isActive && state.gameweek && user) {
        this.voiceService.watchRoom(state.gameweek, user);
      } else {
        this.voiceService.leaveAndUnwatch();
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
      if (this.scheduleOverlayRef) {
        this.scheduleOverlayRef.dispose();
        this.scheduleOverlayRef = null;
      }
      this.voiceService.leaveAndUnwatch();
    });
  }

  ngOnInit() {
    this.draftService.fetchState();
    this.draftService.listenForPicks();
  }

  toggleScoutMode() {
    this.scoutOpen.update((open) => !open);
  }

  toggleVoiceChat() {
    const gw = this.draftService.state().gameweek;
    const user = this.authService.currentUser();
    if (!gw || !user) return;
    if (this.voiceService.isJoined()) {
      this.voiceService.leave();
    } else {
      void this.voiceService.join(gw, user);
    }
  }

  clearSearch() {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.searchSeq++;
    this.searchQuery = '';
    this.searchResults.set([]);
    this.hasSearched.set(false);
    this.searching.set(false);
  }

  openGameweekSchedule() {
    const gw = this.draftService.state().gameweek;
    if (!gw) return;

    if (this.scheduleOverlayRef) {
      this.scheduleOverlayRef.dispose();
      this.scheduleOverlayRef = null;
    }

    this.scheduleOverlayRef = this.overlay.create({
      hasBackdrop: true,
      backdropClass: 'cdk-overlay-dark-backdrop',
      positionStrategy: this.overlay.position().global().centerHorizontally().centerVertically(),
    });

    this.scheduleOverlayRef.backdropClick().subscribe(() => {
      this.scheduleOverlayRef?.dispose();
      this.scheduleOverlayRef = null;
    });

    const customInjector = Injector.create({
      parent: this.injector,
      providers: [
        { provide: OverlayRef, useValue: this.scheduleOverlayRef },
        {
          provide: GAMEWEEK_SCHEDULE_MODAL_DATA,
          useValue: {
            gameweek: gw,
            initialData: this.gameweekSchedule(),
            onSelectPlayer: (playerName: string) => this.searchPlayerFromSchedule(playerName),
          },
        },
      ],
    });

    this.scheduleOverlayRef.attach(
      new ComponentPortal(GameweekScheduleModalComponent, undefined, customInjector),
    );
  }

  searchPlayerFromSchedule(playerName: string) {
    const trimmed = playerName.trim();
    if (!trimmed) return;
    const state = this.draftService.state();
    if (state.isActive && !this.isMyTurn(state.currentTurn)) {
      this.scoutOpen.set(true);
    }
    this.searchQuery = trimmed;
    void this.search();
  }

  getClubFixtures(club: string | null | undefined): ClubFixtureTag[] {
    const key = club?.trim().toUpperCase();
    if (!key) return [];
    return this.gameweekSchedule()?.fixtureByClub?.[key] ?? [];
  }

  getFixtureBadgeClass(difficulty: number): string {
    if (difficulty <= 2) {
      return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
    }
    if (difficulty === 3) {
      return 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400';
    }
    return 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-400';
  }

  async fetchGameweekSchedule(gw: number) {
    if (typeof this.draftService.getGameweekSchedule !== 'function') {
      return;
    }
    try {
      const data = await this.draftService.getGameweekSchedule(gw);
      if (this.draftService.state().gameweek === gw) {
        this.gameweekSchedule.set(data);
      }
    } catch (e) {
      console.error('Error prefetching EPL gameweek schedule:', e);
    }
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
    if (turn === 'hus') return 'Хусайн';
    if (turn === 'saidhus') return 'Сайд-Хусайн';
    return '—';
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
      this.clearSearch();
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
