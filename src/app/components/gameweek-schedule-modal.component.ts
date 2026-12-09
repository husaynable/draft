import {
  ChangeDetectionStrategy,
  Component,
  InjectionToken,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { OverlayRef } from '@angular/cdk/overlay';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCalendar,
  lucideChevronDown,
  lucideChevronUp,
  lucideRefreshCw,
  lucideSearch,
  lucideShield,
  lucideUsers,
  lucideX,
} from '@ng-icons/lucide';
import type {
  CurrentGameweekFixture,
  FixturePlayerStat,
  FixtureTeamInfo,
  FplPositionCode,
  GameweekScheduleResponse,
} from '../../server/utils/fpl-fixtures';

export interface GameweekScheduleModalData {
  gameweek: number;
  initialData?: GameweekScheduleResponse | null;
  onSelectPlayer?: (playerName: string) => void;
}

export const GAMEWEEK_SCHEDULE_MODAL_DATA = new InjectionToken<GameweekScheduleModalData>(
  'GAMEWEEK_SCHEDULE_MODAL_DATA',
);

export type ScheduleModalTab = 'current' | 'previous';

interface FixtureDayGroup {
  key: string;
  label: string;
  fixtures: CurrentGameweekFixture[];
}

@Component({
  selector: 'app-gameweek-schedule-modal',
  imports: [CommonModule, FormsModule, NgIcon],
  providers: [
    provideIcons({
      lucideCalendar,
      lucideChevronDown,
      lucideChevronUp,
      lucideRefreshCw,
      lucideSearch,
      lucideShield,
      lucideUsers,
      lucideX,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'close()',
  },
  template: `
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
      class="bg-card text-card-foreground flex max-h-[90dvh] w-[96vw] max-w-[96vw] flex-col overflow-hidden rounded-2xl border shadow-2xl sm:max-h-[88vh] sm:w-[820px] sm:max-w-[95vw]"
    >
      <!-- Header -->
      <div
        class="bg-muted/30 border-border flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5 sm:py-3.5"
      >
        <div class="flex min-w-0 items-center gap-2.5">
          <div
            class="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg"
          >
            <ng-icon name="lucideCalendar" class="size-4" />
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h2 id="schedule-modal-title" class="truncate text-base font-bold tracking-tight sm:text-lg">
                Матчи АПЛ
              </h2>
              <span
                class="bg-secondary text-secondary-foreground shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums"
              >
                GW {{ activeTab() === 'current' ? data.gameweek : previousGameweek() }}
              </span>
            </div>
            <p class="text-muted-foreground text-[11px] sm:text-xs">
              Расписание тура, сложность (FDR) и составы прошлого тура
            </p>
          </div>
        </div>

        <button
          type="button"
          (click)="close()"
          aria-label="Закрыть расписание"
          class="text-muted-foreground hover:text-foreground hover:bg-muted inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors"
        >
          <ng-icon name="lucideX" class="size-5" />
        </button>
      </div>

      <!-- Tabs + Club Filter Toolbar -->
      <div
        class="border-border bg-background/60 flex flex-col gap-2.5 border-b px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
      >
        <div
          class="bg-muted/70 border-border/60 grid grid-cols-2 gap-1 rounded-xl border p-1 sm:inline-flex"
          role="tablist"
          aria-label="Выбор тура"
        >
          <button
            type="button"
            role="tab"
            (click)="activeTab.set('current')"
            [attr.aria-selected]="activeTab() === 'current'"
            class="focus-visible:ring-ring cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all focus-visible:ring-2 focus-visible:outline-none"
            [class.bg-card]="activeTab() === 'current'"
            [class.text-foreground]="activeTab() === 'current'"
            [class.shadow-xs]="activeTab() === 'current'"
            [class.text-muted-foreground]="activeTab() !== 'current'"
          >
            Тур {{ data.gameweek }} (Матчи)
          </button>

          @if (previousGameweek(); as prevGw) {
            <button
              type="button"
              role="tab"
              (click)="activeTab.set('previous')"
              [attr.aria-selected]="activeTab() === 'previous'"
              class="focus-visible:ring-ring cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all focus-visible:ring-2 focus-visible:outline-none"
              [class.bg-card]="activeTab() === 'previous'"
              [class.text-foreground]="activeTab() === 'previous'"
              [class.shadow-xs]="activeTab() === 'previous'"
              [class.text-muted-foreground]="activeTab() !== 'previous'"
            >
              Тур {{ prevGw }} (Составы)
            </button>
          }
        </div>

        <div class="relative w-full sm:w-56">
          <ng-icon
            name="lucideSearch"
            class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
          />
          <input
            type="text"
            inputmode="search"
            [ngModel]="clubFilter()"
            (ngModelChange)="clubFilter.set($event)"
            placeholder="Фильтр по клубу..."
            class="border-input bg-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-8 w-full rounded-lg border pr-7 pl-8 text-xs focus-visible:ring-2 focus-visible:outline-none"
          />
          @if (clubFilter()) {
            <button
              type="button"
              (click)="clubFilter.set('')"
              aria-label="Очистить фильтр"
              class="text-muted-foreground hover:text-foreground absolute top-1/2 right-1.5 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded"
            >
              <ng-icon name="lucideX" class="size-3" />
            </button>
          }
        </div>
      </div>

      <!-- Scrollable Body -->
      <div class="flex-1 overflow-y-auto p-3.5 sm:p-5">
        @if (loading()) {
          <div class="flex flex-col items-center justify-center gap-3 py-16">
            <div
              class="border-primary size-8 animate-spin rounded-full border-3 border-t-transparent"
            ></div>
            <p class="text-muted-foreground text-sm">Загружаем матчи и составы из FPL...</p>
          </div>
        } @else if (error(); as errMsg) {
          <div
            class="border-destructive/40 bg-destructive/10 text-destructive flex flex-col items-center gap-3 rounded-xl border p-6 text-center"
          >
            <div>
              <p class="text-sm font-semibold">Не удалось загрузить расписание АПЛ</p>
              <p class="mt-1 text-xs opacity-90">{{ errMsg }}</p>
            </div>
            <button
              type="button"
              (click)="fetchSchedule()"
              class="border-destructive/40 bg-background text-foreground hover:bg-muted inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors"
            >
              <ng-icon name="lucideRefreshCw" class="size-3.5" />
              <span>Повторить</span>
            </button>
          </div>
        } @else if (activeTab() === 'current') {
          <!-- TAB 1: Current GW Schedule -->
          @if (groupedCurrentFixtures().length === 0) {
            <div class="text-muted-foreground py-12 text-center text-sm">
              {{ clubFilter() ? 'Матчи по этому фильтру не найдены.' : 'Нет матчей для этого тура.' }}
            </div>
          } @else {
            <div class="space-y-4">
              @for (group of groupedCurrentFixtures(); track group.key) {
                <div class="space-y-2">
                  <h3 class="text-muted-foreground px-1 text-xs font-semibold">
                    {{ group.label }}
                  </h3>

                  <div class="space-y-2">
                    @for (fix of group.fixtures; track fix.id) {
                      <div
                        class="bg-background/70 border-border rounded-xl border p-3 transition-colors sm:px-4"
                      >
                        <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
                          <!-- Home Team -->
                          <div class="flex min-w-0 items-center justify-end gap-1.5 sm:gap-2">
                            <span
                              class="rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                              [class]="getFdrBadgeClass(fix.homeDifficulty)"
                              [title]="'Сложность матча для ' + fix.homeTeam.name + ': FDR ' + fix.homeDifficulty"
                            >
                              {{ fix.homeDifficulty }}
                            </span>
                            <span class="truncate text-right text-xs font-semibold sm:text-sm">
                              <span class="sm:hidden">{{ fix.homeTeam.shortName }}</span>
                              <span class="hidden sm:inline">{{ fix.homeTeam.name }}</span>
                            </span>
                            @if (resolveBadgeUrl(fix.homeTeam); as badgeUrl) {
                              <img
                                [src]="badgeUrl"
                                [alt]="fix.homeTeam.shortName"
                                (error)="markBadgeFailed(fix.homeTeam.badgeUrl)"
                                loading="lazy"
                                class="size-5 shrink-0 object-contain sm:size-6"
                              />
                            }
                          </div>

                          <!-- Kickoff / Score -->
                          <div class="flex flex-col items-center px-1 text-center">
                            @if (fix.started || fix.finished) {
                              <span
                                class="bg-muted text-foreground rounded-md px-2 py-0.5 text-xs font-extrabold tabular-nums sm:text-sm"
                              >
                                {{ fix.homeScore ?? 0 }} – {{ fix.awayScore ?? 0 }}
                              </span>
                            } @else {
                              <span
                                class="bg-muted/80 text-foreground rounded-md px-2 py-0.5 text-xs font-bold tabular-nums"
                              >
                                {{ formatKickoffTime(fix.kickoffTime) }}
                              </span>
                            }
                          </div>

                          <!-- Away Team -->
                          <div class="flex min-w-0 items-center justify-start gap-1.5 sm:gap-2">
                            @if (resolveBadgeUrl(fix.awayTeam); as badgeUrl) {
                              <img
                                [src]="badgeUrl"
                                [alt]="fix.awayTeam.shortName"
                                (error)="markBadgeFailed(fix.awayTeam.badgeUrl)"
                                loading="lazy"
                                class="size-5 shrink-0 object-contain sm:size-6"
                              />
                            }
                            <span class="truncate text-left text-xs font-semibold sm:text-sm">
                              <span class="sm:hidden">{{ fix.awayTeam.shortName }}</span>
                              <span class="hidden sm:inline">{{ fix.awayTeam.name }}</span>
                            </span>
                            <span
                              class="rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                              [class]="getFdrBadgeClass(fix.awayDifficulty)"
                              [title]="'Сложность матча для ' + fix.awayTeam.name + ': FDR ' + fix.awayDifficulty"
                            >
                              {{ fix.awayDifficulty }}
                            </span>
                          </div>
                        </div>

                        <!-- Quick Jump to Previous GW Lineups -->
                        @if (previousGameweek(); as prevGw) {
                          <div
                            class="border-border/60 mt-2 flex items-center justify-between gap-2 border-t pt-2 text-[11px]"
                          >
                            <span class="text-muted-foreground">Составы GW {{ prevGw }}:</span>
                            <div class="flex items-center gap-1.5">
                              <button
                                type="button"
                                (click)="jumpToTeamPreviousLineup(fix.homeTeam.id)"
                                class="bg-muted/70 hover:bg-accent text-foreground cursor-pointer rounded-md px-2 py-0.5 font-semibold transition-colors"
                              >
                                {{ fix.homeTeam.shortName }}
                              </button>
                              <button
                                type="button"
                                (click)="jumpToTeamPreviousLineup(fix.awayTeam.id)"
                                class="bg-muted/70 hover:bg-accent text-foreground cursor-pointer rounded-md px-2 py-0.5 font-semibold transition-colors"
                              >
                                {{ fix.awayTeam.shortName }}
                              </button>
                            </div>
                          </div>
                        }
                      </div>
                    }
                  </div>
                </div>
              }

              <!-- FDR Legend -->
              <div
                class="text-muted-foreground flex flex-wrap items-center justify-center gap-2 pt-1 text-[11px]"
              >
                <span>Сложность (FDR):</span>
                <span class="rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  1–2 легче
                </span>
                <span class="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-700 dark:text-amber-400">
                  3 средняя
                </span>
                <span class="rounded bg-rose-500/15 px-1.5 py-0.5 font-semibold text-rose-700 dark:text-rose-400">
                  4–5 сложнее
                </span>
              </div>
            </div>
          }
        } @else {
          <!-- TAB 2: Previous GW Results, Lineups & Player Stats -->
          @if (filteredPreviousFixtures().length === 0) {
            <div class="text-muted-foreground py-12 text-center text-sm">
              {{
                clubFilter()
                  ? 'Матчи прошлого тура по этому фильтру не найдены.'
                  : 'Нет данных по прошлому туру.'
              }}
            </div>
          } @else {
            <div class="space-y-2.5">
              @for (fix of filteredPreviousFixtures(); track fix.id) {
                @let isExpanded = expandedFixtureId() === fix.id;
                @let activeSide = getSelectedLineupSide(fix.id);
                @let activeLineup = activeSide === 'home' ? fix.homeLineup : fix.awayLineup;

                <div class="bg-background/70 border-border overflow-hidden rounded-xl border">
                  <!-- Match Accordion Header -->
                  <button
                    type="button"
                    (click)="togglePreviousFixture(fix.id)"
                    [attr.aria-expanded]="isExpanded"
                    class="hover:bg-muted/40 flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-3 text-left transition-colors sm:px-4"
                  >
                    <div class="grid flex-1 grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
                      <div class="flex min-w-0 items-center justify-end gap-1.5 sm:gap-2">
                        <span class="truncate text-right text-xs font-semibold sm:text-sm">
                          <span class="sm:hidden">{{ fix.homeTeam.shortName }}</span>
                          <span class="hidden sm:inline">{{ fix.homeTeam.name }}</span>
                        </span>
                        @if (resolveBadgeUrl(fix.homeTeam); as badgeUrl) {
                          <img
                            [src]="badgeUrl"
                            [alt]="fix.homeTeam.shortName"
                            (error)="markBadgeFailed(fix.homeTeam.badgeUrl)"
                            loading="lazy"
                            class="size-5 shrink-0 object-contain sm:size-6"
                          />
                        }
                      </div>

                      <span
                        class="bg-muted text-foreground rounded-md px-2.5 py-0.5 text-xs font-extrabold tabular-nums sm:text-sm"
                      >
                        {{ fix.homeScore !== null ? fix.homeScore : '–' }} :
                        {{ fix.awayScore !== null ? fix.awayScore : '–' }}
                      </span>

                      <div class="flex min-w-0 items-center justify-start gap-1.5 sm:gap-2">
                        @if (resolveBadgeUrl(fix.awayTeam); as badgeUrl) {
                          <img
                            [src]="badgeUrl"
                            [alt]="fix.awayTeam.shortName"
                            (error)="markBadgeFailed(fix.awayTeam.badgeUrl)"
                            loading="lazy"
                            class="size-5 shrink-0 object-contain sm:size-6"
                          />
                        }
                        <span class="truncate text-left text-xs font-semibold sm:text-sm">
                          <span class="sm:hidden">{{ fix.awayTeam.shortName }}</span>
                          <span class="hidden sm:inline">{{ fix.awayTeam.name }}</span>
                        </span>
                      </div>
                    </div>

                    <ng-icon
                      [name]="isExpanded ? 'lucideChevronUp' : 'lucideChevronDown'"
                      class="text-muted-foreground size-4 shrink-0"
                    />
                  </button>

                  <!-- Expanded Lineups & Player Stats -->
                  @if (isExpanded) {
                    <div class="border-border bg-card border-t p-3 sm:p-4">
                      <!-- Team Lineup Switcher -->
                      <div
                        class="bg-muted/60 border-border/60 mb-3 grid grid-cols-2 gap-1 rounded-lg border p-1"
                        role="tablist"
                        aria-label="Выбор состава команды"
                      >
                        <button
                          type="button"
                          role="tab"
                          (click)="setSelectedLineupSide(fix.id, 'home')"
                          [attr.aria-selected]="activeSide === 'home'"
                          class="flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all"
                          [class.bg-card]="activeSide === 'home'"
                          [class.text-foreground]="activeSide === 'home'"
                          [class.shadow-xs]="activeSide === 'home'"
                          [class.text-muted-foreground]="activeSide !== 'home'"
                        >
                          <span class="truncate">{{ fix.homeTeam.name }}</span>
                          <span class="text-muted-foreground text-[10px] tabular-nums">
                            ({{ fix.homeLineup.starters.length }})
                          </span>
                        </button>

                        <button
                          type="button"
                          role="tab"
                          (click)="setSelectedLineupSide(fix.id, 'away')"
                          [attr.aria-selected]="activeSide === 'away'"
                          class="flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all"
                          [class.bg-card]="activeSide === 'away'"
                          [class.text-foreground]="activeSide === 'away'"
                          [class.shadow-xs]="activeSide === 'away'"
                          [class.text-muted-foreground]="activeSide !== 'away'"
                        >
                          <span class="truncate">{{ fix.awayTeam.name }}</span>
                          <span class="text-muted-foreground text-[10px] tabular-nums">
                            ({{ fix.awayLineup.starters.length }})
                          </span>
                        </button>
                      </div>

                      @if (activeLineup.starters.length === 0 && activeLineup.subs.length === 0) {
                        <p class="text-muted-foreground py-6 text-center text-xs">
                          Данные по составу этого матча пока недоступны.
                        </p>
                      } @else {
                        <!-- Column Legend -->
                        <div
                          class="text-muted-foreground mb-1.5 flex items-center justify-between px-2 text-[10px] font-semibold"
                        >
                          <span>Игрок</span>
                          <div class="flex items-center gap-2.5 sm:gap-3.5">
                            <span class="hidden w-16 text-right sm:inline">xG / xA</span>
                            <span class="w-8 text-right">Мин</span>
                            <span class="w-8 text-right" title="FPL Bonus Points System — рейтинг матча">
                              BPS
                            </span>
                            <span class="w-8 text-center">Очки</span>
                            @if (data.onSelectPlayer) {
                              <span class="w-7"></span>
                            }
                          </div>
                        </div>

                        <!-- Starters -->
                        @if (activeLineup.starters.length > 0) {
                          <div class="mb-3 space-y-1">
                            <div
                              class="text-muted-foreground flex items-center gap-1.5 px-2 pb-0.5 text-[11px] font-semibold"
                            >
                              <ng-icon name="lucideUsers" class="size-3.5" />
                              <span>Стартовый состав ({{ activeLineup.starters.length }})</span>
                            </div>

                            <div class="divide-border/60 border-border divide-y rounded-lg border">
                              @for (player of activeLineup.starters; track player.fantasyId) {
                                <div
                                  class="hover:bg-muted/35 flex items-center justify-between gap-2 px-2 py-2 text-xs transition-colors"
                                >
                                  <div class="flex min-w-0 flex-1 items-center gap-2">
                                    <span
                                      class="inline-flex w-8 shrink-0 items-center justify-center rounded px-1 py-0.5 text-[10px] font-bold"
                                      [class]="getPositionBadgeClass(player.position)"
                                    >
                                      {{ player.position }}
                                    </span>
                                    <div class="min-w-0 flex-1">
                                      <div class="flex flex-wrap items-center gap-1.5">
                                        <span class="truncate font-semibold">{{ player.name }}</span>
                                        @if (player.goals > 0) {
                                          <span
                                            class="rounded bg-emerald-500/15 px-1 py-0.2 text-[10px] font-bold text-emerald-700 dark:text-emerald-400"
                                            title="Голы"
                                          >
                                            Г×{{ player.goals }}
                                          </span>
                                        }
                                        @if (player.assists > 0) {
                                          <span
                                            class="rounded bg-sky-500/15 px-1 py-0.2 text-[10px] font-bold text-sky-700 dark:text-sky-400"
                                            title="Ассисты"
                                          >
                                            А×{{ player.assists }}
                                          </span>
                                        }
                                        @if (player.cleanSheets > 0 && (player.position === 'GK' || player.position === 'DEF')) {
                                          <span
                                            class="rounded bg-emerald-500/10 px-1 py-0.2 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400"
                                            title="Сухой матч"
                                          >
                                            CS
                                          </span>
                                        }
                                        @if (player.yellowCards > 0) {
                                          <span
                                            class="inline-block size-2.5 rounded-[2px] bg-amber-400"
                                            title="Жёлтая карточка"
                                          ></span>
                                        }
                                        @if (player.redCards > 0) {
                                          <span
                                            class="inline-block size-2.5 rounded-[2px] bg-red-500"
                                            title="Красная карточка"
                                          ></span>
                                        }
                                        @if (player.bonus > 0) {
                                          <span
                                            class="text-[10px] font-bold text-amber-600 dark:text-amber-400"
                                            title="Бонусные очки FPL"
                                          >
                                            +{{ player.bonus }}B
                                          </span>
                                        }
                                      </div>
                                    </div>
                                  </div>

                                  <div class="flex shrink-0 items-center gap-2.5 sm:gap-3.5">
                                    <span
                                      class="text-muted-foreground hidden w-16 text-right text-[11px] tabular-nums sm:inline"
                                    >
                                      {{ formatXgXa(player) }}
                                    </span>
                                    <span class="text-muted-foreground w-8 text-right tabular-nums">
                                      {{ player.minutes }}'
                                    </span>
                                    <span
                                      class="w-8 text-right font-semibold tabular-nums"
                                      [class.text-emerald-600]="player.bps >= 30"
                                      [class.dark:text-emerald-400]="player.bps >= 30"
                                      [class.text-muted-foreground]="player.bps < 30"
                                      title="FPL BPS (рейтинг матча)"
                                    >
                                      {{ player.bps }}
                                    </span>
                                    <span
                                      class="inline-flex w-8 items-center justify-center rounded px-1.5 py-0.5 text-xs font-bold tabular-nums"
                                      [class]="getPointsBadgeClass(player.points)"
                                    >
                                      {{ player.points }}
                                    </span>
                                    @if (data.onSelectPlayer) {
                                      <button
                                        type="button"
                                        (click)="selectPlayerForDraft(player)"
                                        [title]="'Найти ' + player.name + ' в драфте'"
                                        [attr.aria-label]="'Найти ' + player.name + ' в драфте'"
                                        class="border-input bg-background hover:bg-accent text-muted-foreground hover:text-foreground inline-flex size-7 cursor-pointer items-center justify-center rounded-md border transition-colors"
                                      >
                                        <ng-icon name="lucideSearch" class="size-3.5" />
                                      </button>
                                    }
                                  </div>
                                </div>
                              }
                            </div>
                          </div>
                        }

                        <!-- Substitutes -->
                        @if (activeLineup.subs.length > 0) {
                          <div class="space-y-1">
                            <div
                              class="text-muted-foreground px-2 pb-0.5 text-[11px] font-semibold"
                            >
                              Вышли на замену ({{ activeLineup.subs.length }})
                            </div>

                            <div class="divide-border/60 border-border divide-y rounded-lg border">
                              @for (player of activeLineup.subs; track player.fantasyId) {
                                <div
                                  class="hover:bg-muted/35 flex items-center justify-between gap-2 px-2 py-2 text-xs transition-colors"
                                >
                                  <div class="flex min-w-0 flex-1 items-center gap-2">
                                    <span
                                      class="inline-flex w-8 shrink-0 items-center justify-center rounded px-1 py-0.5 text-[10px] font-bold opacity-80"
                                      [class]="getPositionBadgeClass(player.position)"
                                    >
                                      {{ player.position }}
                                    </span>
                                    <div class="min-w-0 flex-1">
                                      <div class="flex flex-wrap items-center gap-1.5">
                                        <span class="truncate font-medium">{{ player.name }}</span>
                                        @if (player.goals > 0) {
                                          <span
                                            class="rounded bg-emerald-500/15 px-1 py-0.2 text-[10px] font-bold text-emerald-700 dark:text-emerald-400"
                                          >
                                            Г×{{ player.goals }}
                                          </span>
                                        }
                                        @if (player.assists > 0) {
                                          <span
                                            class="rounded bg-sky-500/15 px-1 py-0.2 text-[10px] font-bold text-sky-700 dark:text-sky-400"
                                          >
                                            А×{{ player.assists }}
                                          </span>
                                        }
                                        @if (player.yellowCards > 0) {
                                          <span
                                            class="inline-block size-2.5 rounded-[2px] bg-amber-400"
                                          ></span>
                                        }
                                        @if (player.redCards > 0) {
                                          <span
                                            class="inline-block size-2.5 rounded-[2px] bg-red-500"
                                          ></span>
                                        }
                                      </div>
                                    </div>
                                  </div>

                                  <div class="flex shrink-0 items-center gap-2.5 sm:gap-3.5">
                                    <span
                                      class="text-muted-foreground hidden w-16 text-right text-[11px] tabular-nums sm:inline"
                                    >
                                      {{ formatXgXa(player) }}
                                    </span>
                                    <span class="text-muted-foreground w-8 text-right tabular-nums">
                                      {{ player.minutes }}'
                                    </span>
                                    <span
                                      class="text-muted-foreground w-8 text-right font-semibold tabular-nums"
                                      title="FPL BPS (рейтинг матча)"
                                    >
                                      {{ player.bps }}
                                    </span>
                                    <span
                                      class="inline-flex w-8 items-center justify-center rounded px-1.5 py-0.5 text-xs font-bold tabular-nums"
                                      [class]="getPointsBadgeClass(player.points)"
                                    >
                                      {{ player.points }}
                                    </span>
                                    @if (data.onSelectPlayer) {
                                      <button
                                        type="button"
                                        (click)="selectPlayerForDraft(player)"
                                        [title]="'Найти ' + player.name + ' в драфте'"
                                        [attr.aria-label]="'Найти ' + player.name + ' в драфте'"
                                        class="border-input bg-background hover:bg-accent text-muted-foreground hover:text-foreground inline-flex size-7 cursor-pointer items-center justify-center rounded-md border transition-colors"
                                      >
                                        <ng-icon name="lucideSearch" class="size-3.5" />
                                      </button>
                                    }
                                  </div>
                                </div>
                              }
                            </div>
                          </div>
                        }
                      }
                    </div>
                  }
                </div>
              }
            </div>
          }
        }
      </div>
    </div>
  `,
})
export class GameweekScheduleModalComponent implements OnInit {
  protected readonly data = inject<GameweekScheduleModalData>(GAMEWEEK_SCHEDULE_MODAL_DATA);
  private readonly overlayRef = inject(OverlayRef);
  private readonly http = inject(HttpClient);

  readonly activeTab = signal<ScheduleModalTab>('current');
  readonly clubFilter = signal('');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly schedule = signal<GameweekScheduleResponse | null>(null);
  readonly expandedFixtureId = signal<number | null>(null);
  readonly lineupSideByFixture = signal<ReadonlyMap<number, 'home' | 'away'>>(new Map());
  private readonly failedBadges = signal<ReadonlySet<string>>(new Set());

  readonly previousGameweek = computed(() => {
    const loaded = this.schedule();
    if (loaded) return loaded.previousGameweek;
    return this.data.gameweek > 1 ? this.data.gameweek - 1 : null;
  });

  readonly filteredCurrentFixtures = computed(() => {
    const list = this.schedule()?.currentFixtures ?? [];
    const q = this.clubFilter().trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (f) =>
        f.homeTeam.name.toLowerCase().includes(q) ||
        f.homeTeam.shortName.toLowerCase().includes(q) ||
        f.awayTeam.name.toLowerCase().includes(q) ||
        f.awayTeam.shortName.toLowerCase().includes(q),
    );
  });

  readonly groupedCurrentFixtures = computed<FixtureDayGroup[]>(() => {
    const groups = new Map<string, FixtureDayGroup>();
    for (const fix of this.filteredCurrentFixtures()) {
      const { key, label } = this.getDayKeyAndLabel(fix.kickoffTime);
      const existing = groups.get(key);
      if (existing) {
        existing.fixtures.push(fix);
      } else {
        groups.set(key, { key, label, fixtures: [fix] });
      }
    }
    return Array.from(groups.values());
  });

  readonly filteredPreviousFixtures = computed(() => {
    const list = this.schedule()?.previousFixtures ?? [];
    const q = this.clubFilter().trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (f) =>
        f.homeTeam.name.toLowerCase().includes(q) ||
        f.homeTeam.shortName.toLowerCase().includes(q) ||
        f.awayTeam.name.toLowerCase().includes(q) ||
        f.awayTeam.shortName.toLowerCase().includes(q),
    );
  });

  ngOnInit() {
    if (this.data.initialData && this.data.initialData.gameweek === this.data.gameweek) {
      this.schedule.set(this.data.initialData);
      if (this.data.initialData.previousFixtures.length > 0) {
        this.expandedFixtureId.set(this.data.initialData.previousFixtures[0].id);
      }
      return;
    }
    this.fetchSchedule();
  }

  fetchSchedule() {
    this.loading.set(true);
    this.error.set(null);

    this.http
      .get<GameweekScheduleResponse>(`/api/v1/fixtures?gameweek=${this.data.gameweek}`)
      .subscribe({
        next: (res) => {
          this.schedule.set(res);
          if (res.previousFixtures.length > 0 && this.expandedFixtureId() === null) {
            this.expandedFixtureId.set(res.previousFixtures[0].id);
          }
          this.loading.set(false);
        },
        error: (err) => {
          console.error('Error fetching EPL gameweek schedule:', err);
          this.error.set('Не удалось получить данные от Fantasy Premier League');
          this.loading.set(false);
        },
      });
  }

  togglePreviousFixture(fixtureId: number) {
    this.expandedFixtureId.update((current) => (current === fixtureId ? null : fixtureId));
  }

  getSelectedLineupSide(fixtureId: number): 'home' | 'away' {
    return this.lineupSideByFixture().get(fixtureId) ?? 'home';
  }

  setSelectedLineupSide(fixtureId: number, side: 'home' | 'away') {
    this.lineupSideByFixture.update((prev) => {
      const next = new Map(prev);
      next.set(fixtureId, side);
      return next;
    });
  }

  jumpToTeamPreviousLineup(teamId: number) {
    const prevFixtures = this.schedule()?.previousFixtures ?? [];
    const match = prevFixtures.find((f) => f.homeTeam.id === teamId || f.awayTeam.id === teamId);
    this.clubFilter.set('');
    this.activeTab.set('previous');
    if (match) {
      this.expandedFixtureId.set(match.id);
      this.setSelectedLineupSide(match.id, match.homeTeam.id === teamId ? 'home' : 'away');
    }
  }

  selectPlayerForDraft(player: FixturePlayerStat) {
    this.data.onSelectPlayer?.(player.name);
    this.close();
  }

  resolveBadgeUrl(team: FixtureTeamInfo): string | null {
    if (!team.badgeUrl || this.failedBadges().has(team.badgeUrl)) {
      return null;
    }
    return team.badgeUrl;
  }

  markBadgeFailed(url: string) {
    if (!url) return;
    this.failedBadges.update((prev) => {
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }

  getFdrBadgeClass(difficulty: number): string {
    if (difficulty <= 2) {
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400';
    }
    if (difficulty === 3) {
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-400';
    }
    return 'bg-rose-500/15 text-rose-700 dark:text-rose-400';
  }

  getPositionBadgeClass(pos: FplPositionCode): string {
    switch (pos) {
      case 'GK':
        return 'bg-amber-500/15 text-amber-700 dark:text-amber-400';
      case 'DEF':
        return 'bg-sky-500/15 text-sky-700 dark:text-sky-400';
      case 'MID':
        return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400';
      case 'FWD':
        return 'bg-rose-500/15 text-rose-700 dark:text-rose-400';
    }
  }

  getPointsBadgeClass(points: number): string {
    if (points >= 6) {
      return 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-400';
    }
    if (points >= 3) {
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-400';
    }
    return 'bg-muted text-muted-foreground';
  }

  formatXgXa(player: FixturePlayerStat): string {
    const xg = Number.parseFloat(player.expectedGoals || '0');
    const xa = Number.parseFloat(player.expectedAssists || '0');
    if (Number.isNaN(xg) && Number.isNaN(xa)) return '—';
    if (xg === 0 && xa === 0) return '—';
    return `${xg.toFixed(2)}/${xa.toFixed(2)}`;
  }

  formatKickoffTime(iso: string | null): string {
    if (!iso) return 'TBD';
    try {
      return new Intl.DateTimeFormat('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return 'TBD';
    }
  }

  private getDayKeyAndLabel(iso: string | null): { key: string; label: string } {
    if (!iso) return { key: 'tbd', label: 'Дата уточняется' };
    try {
      const date = new Date(iso);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const formatted = new Intl.DateTimeFormat('ru-RU', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
      }).format(date);
      return {
        key,
        label: formatted.charAt(0).toUpperCase() + formatted.slice(1),
      };
    } catch {
      return { key: 'tbd', label: 'Дата уточняется' };
    }
  }

  close() {
    this.overlayRef.dispose();
  }
}
