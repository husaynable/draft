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
  lucideLayoutGrid,
  lucideList,
  lucideRefreshCw,
  lucideSearch,
  lucideUsers,
  lucideX,
} from '@ng-icons/lucide';
import type {
  CurrentGameweekFixture,
  FixturePlayerStat,
  FixtureTeamInfo,
  FixtureTeamLineup,
  FplPositionCode,
  GameweekHistoryResponse,
  GameweekScheduleResponse,
  PreviousGameweekFixture,
} from '../../server/utils/fpl-fixtures';
import {
  mergeFormationIntoLineup,
  type MatchFormationResponse,
} from '../../server/utils/espn-formation';
import type { PicksModel } from '../../server/routes/api/v1/picks';
import { buildFieldLayout, type PositionedPick } from './picks-field-layout';
import { createPhotoFallbackState, getPlayerInitials } from '../core/player-photo';

export interface GameweekScheduleModalData {
  gameweek: number;
  initialData?: GameweekScheduleResponse | null;
  onSelectPlayer?: (playerName: string) => void;
}

export const GAMEWEEK_SCHEDULE_MODAL_DATA = new InjectionToken<GameweekScheduleModalData>(
  'GAMEWEEK_SCHEDULE_MODAL_DATA',
);

export type ScheduleModalTab = 'current' | 'previous';
export type LineupDisplayMode = 'pitch' | 'list';

interface FixtureDayGroup {
  key: string;
  label: string;
  fixtures: CurrentGameweekFixture[];
}

interface PitchStarterSlot {
  positioned: PositionedPick;
  player: FixturePlayerStat;
}

interface BuiltPitchSchema {
  formation: string | null;
  slots: PitchStarterSlot[];
}

@Component({
  selector: 'app-gameweek-schedule-modal',
  imports: [CommonModule, FormsModule, NgIcon],
  providers: [
    provideIcons({
      lucideCalendar,
      lucideChevronDown,
      lucideChevronUp,
      lucideLayoutGrid,
      lucideList,
      lucideRefreshCw,
      lucideSearch,
      lucideUsers,
      lucideX,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'close()',
  },
  styles: [
    `
      .lineup-pitch {
        position: relative;
        width: 100%;
        max-width: 380px;
        margin-inline: auto;
        aspect-ratio: 4 / 5;
        container-type: inline-size;
        border-radius: 0.75rem;
        overflow: hidden;
        background:
          radial-gradient(
            ellipse 78% 58% at 50% 48%,
            rgba(255, 255, 255, 0.08) 0%,
            rgba(0, 0, 0, 0.24) 100%
          ),
          repeating-linear-gradient(180deg, #2d7d47 0%, #2d7d47 10%, #27713f 10%, #27713f 20%);
        box-shadow:
          inset 0 0 0 1px rgba(255, 255, 255, 0.18),
          inset 0 12px 24px rgba(0, 0, 0, 0.14),
          inset 0 -12px 24px rgba(0, 0, 0, 0.18);
      }

      .lineup-pitch-svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
      }

      .formation-pill {
        position: absolute;
        top: 8px;
        left: 8px;
        z-index: 20;
        background: rgba(15, 23, 42, 0.82);
        color: #f8fafc;
        border: 1px solid rgba(255, 255, 255, 0.18);
        backdrop-filter: blur(4px);
        padding: 2px 8px;
        border-radius: 9999px;
        font-size: 11px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .pitch-node {
        position: absolute;
        transform: translate(-50%, -50%);
        z-index: 10;
        display: flex;
        flex-direction: column;
        align-items: center;
        width: clamp(54px, 19cqw, 88px);
        padding: 0;
        border: 0;
        background: transparent;
        user-select: none;
        transition: transform 0.15s ease;
      }

      .pitch-node.is-clickable {
        cursor: pointer;
      }

      .pitch-node.is-clickable:hover {
        z-index: 25;
        transform: translate(-50%, -54%);
      }

      .pitch-avatar {
        position: relative;
        width: clamp(30px, 10.2cqw, 44px);
        height: clamp(30px, 10.2cqw, 44px);
        border-radius: 9999px;
        border: 2px solid rgba(255, 255, 255, 0.9);
        background: rgba(15, 23, 42, 0.85);
        box-shadow: 0 3px 8px rgba(0, 0, 0, 0.36);
        overflow: hidden;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #f8fafc;
        font-size: clamp(9px, 2.5cqw, 11px);
        font-weight: 700;
      }

      .pitch-events {
        position: absolute;
        top: -7px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 4;
        display: inline-flex;
        align-items: center;
        gap: 2px;
        padding: 1px 5px;
        border-radius: 9999px;
        background: rgba(15, 23, 42, 0.92);
        border: 1px solid rgba(255, 255, 255, 0.22);
        color: #f8fafc;
        font-size: clamp(7.5px, 2cqw, 9.5px);
        font-weight: 700;
        line-height: 1.1;
        white-space: nowrap;
      }

      .pitch-plate {
        position: relative;
        z-index: 2;
        margin-top: -5px;
        width: 100%;
        border-radius: 6px;
        overflow: hidden;
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 3px 8px rgba(0, 0, 0, 0.34);
      }

      .pitch-plate-name {
        background: rgba(15, 23, 42, 0.92);
        color: #f8fafc;
        padding: 2px 4px 1px;
        font-size: clamp(8.5px, 2.5cqw, 10.5px);
        font-weight: 600;
        line-height: 1.2;
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .pitch-plate-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 2px;
        background: rgba(15, 23, 42, 0.78);
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        padding: 1px 4px 2px;
        line-height: 1.15;
      }

      .pitch-plate-pos {
        color: rgba(203, 213, 225, 0.95);
        font-size: clamp(7.5px, 2cqw, 9px);
        font-weight: 700;
      }

      .pitch-plate-pts {
        font-size: clamp(8.5px, 2.3cqw, 10.5px);
        font-weight: 800;
        font-variant-numeric: tabular-nums;
      }

      .pitch-plate-pts.high {
        color: #6ee7b7;
      }

      .pitch-plate-pts.mid {
        color: #fcd34d;
      }

      .pitch-plate-pts.low {
        color: #cbd5e1;
      }
    `,
  ],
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
              <h2
                id="schedule-modal-title"
                class="truncate text-base font-bold tracking-tight sm:text-lg"
              >
                Матчи АПЛ
              </h2>
              <span
                class="bg-secondary text-secondary-foreground shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums"
              >
                GW {{ activeTab() === 'current' ? data.gameweek : selectedHistoryGw() ?? data.gameweek }}
              </span>
            </div>
            <p class="text-muted-foreground text-[11px] sm:text-xs">
              Расписание тура, сложность (FDR) и схемы прошлых туров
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
          aria-label="Выбор раздела"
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

          @if (previousGameweeks().length > 0) {
            <button
              type="button"
              role="tab"
              (click)="openPreviousTab()"
              [attr.aria-selected]="activeTab() === 'previous'"
              class="focus-visible:ring-ring cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all focus-visible:ring-2 focus-visible:outline-none"
              [class.bg-card]="activeTab() === 'previous'"
              [class.text-foreground]="activeTab() === 'previous'"
              [class.shadow-xs]="activeTab() === 'previous'"
              [class.text-muted-foreground]="activeTab() !== 'previous'"
            >
              Прошлые туры ({{ previousGameweeks().length }})
            </button>
          }
        </div>

        <div class="relative w-full sm:w-52">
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

      <!-- Previous Gameweeks Selector Strip (up to 5 previous GWs) -->
      @if (activeTab() === 'previous' && previousGameweeks().length > 0) {
        <div
          class="border-border bg-muted/20 flex items-center justify-between gap-2 border-b px-4 py-2 sm:px-5"
        >
          <div class="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Выбор прошлого тура">
            @for (gw of previousGameweeks(); track gw) {
              <button
                type="button"
                role="tab"
                (click)="selectHistoryGameweek(gw)"
                [attr.aria-selected]="selectedHistoryGw() === gw"
                class="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors"
                [class.border-primary]="selectedHistoryGw() === gw"
                [class.bg-primary]="selectedHistoryGw() === gw"
                [class.text-primary-foreground]="selectedHistoryGw() === gw"
                [class.border-border]="selectedHistoryGw() !== gw"
                [class.bg-background]="selectedHistoryGw() !== gw"
                [class.text-muted-foreground]="selectedHistoryGw() !== gw"
                [class.hover:text-foreground]="selectedHistoryGw() !== gw"
              >
                GW {{ gw }}
              </button>
            }
          </div>

          <div
            class="bg-muted/70 border-border/60 inline-flex shrink-0 rounded-lg border p-0.5"
            role="group"
            aria-label="Режим отображения состава"
          >
            <button
              type="button"
              (click)="lineupMode.set('pitch')"
              [attr.aria-pressed]="lineupMode() === 'pitch'"
              class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-all"
              [class.bg-card]="lineupMode() === 'pitch'"
              [class.text-foreground]="lineupMode() === 'pitch'"
              [class.shadow-xs]="lineupMode() === 'pitch'"
              [class.text-muted-foreground]="lineupMode() !== 'pitch'"
            >
              <ng-icon name="lucideLayoutGrid" class="size-3" />
              <span>Схема</span>
            </button>
            <button
              type="button"
              (click)="lineupMode.set('list')"
              [attr.aria-pressed]="lineupMode() === 'list'"
              class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-all"
              [class.bg-card]="lineupMode() === 'list'"
              [class.text-foreground]="lineupMode() === 'list'"
              [class.shadow-xs]="lineupMode() === 'list'"
              [class.text-muted-foreground]="lineupMode() !== 'list'"
            >
              <ng-icon name="lucideList" class="size-3" />
              <span>Список</span>
            </button>
          </div>
        </div>
      }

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

                        <!-- Quick Jump to Previous GW Schemas -->
                        @if (previousGameweeks().length > 0) {
                          <div
                            class="border-border/60 mt-2 flex flex-wrap items-center gap-2 border-t pt-2 text-[11px]"
                          >
                            <span class="text-muted-foreground">Схемы прошлых туров:</span>
                            <div class="flex items-center gap-1.5">
                              <button
                                type="button"
                                (click)="jumpToTeamPreviousLineup(fix.homeTeam)"
                                class="bg-muted/70 hover:bg-accent text-foreground cursor-pointer rounded-md px-2 py-0.5 font-semibold transition-colors"
                              >
                                {{ fix.homeTeam.shortName }}
                              </button>
                              <button
                                type="button"
                                (click)="jumpToTeamPreviousLineup(fix.awayTeam)"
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
          <!-- TAB 2: Previous 5 Gameweeks Results, Exact Schemas & Player Stats -->
          @if (loadingHistoryGw() === selectedHistoryGw()) {
            <div class="flex flex-col items-center justify-center gap-3 py-14">
              <div
                class="border-primary size-7 animate-spin rounded-full border-3 border-t-transparent"
              ></div>
              <p class="text-muted-foreground text-xs">
                Загружаем матчи и составы GW {{ selectedHistoryGw() }}...
              </p>
            </div>
          } @else if (filteredPreviousFixtures().length === 0) {
            <div class="text-muted-foreground py-12 text-center text-sm">
              {{
                clubFilter()
                  ? 'Матчи по этому фильтру в GW ' + selectedHistoryGw() + ' не найдены.'
                  : 'Нет данных по туру GW ' + selectedHistoryGw() + '.'
              }}
            </div>
          } @else {
            <div class="space-y-2.5">
              @for (fix of filteredPreviousFixtures(); track fix.id) {
                @let isExpanded = expandedFixtureId() === fix.id;
                @let activeSide = getSelectedLineupSide(fix.id);
                @let homeEnriched = getEnrichedLineup(fix, 'home');
                @let awayEnriched = getEnrichedLineup(fix, 'away');
                @let activeLineup = activeSide === 'home' ? homeEnriched : awayEnriched;

                <div class="bg-background/70 border-border overflow-hidden rounded-xl border">
                  <!-- Match Accordion Header -->
                  <button
                    type="button"
                    (click)="togglePreviousFixture(fix)"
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

                  <!-- Expanded Lineups & Tactical Schema -->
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
                          @if (getFormationLabel(homeEnriched); as fmt) {
                            <span
                              class="bg-muted text-muted-foreground shrink-0 rounded px-1 py-0.2 text-[10px] font-bold tabular-nums"
                            >
                              {{ fmt }}
                            </span>
                          }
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
                          @if (getFormationLabel(awayEnriched); as fmt) {
                            <span
                              class="bg-muted text-muted-foreground shrink-0 rounded px-1 py-0.2 text-[10px] font-bold tabular-nums"
                            >
                              {{ fmt }}
                            </span>
                          }
                        </button>
                      </div>

                      @if (activeLineup.starters.length === 0 && activeLineup.subs.length === 0) {
                        <p class="text-muted-foreground py-6 text-center text-xs">
                          Данные по составу этого матча пока недоступны.
                        </p>
                      } @else if (lineupMode() === 'pitch') {
                        <!-- TACTICAL PITCH SCHEMA VIEW -->
                        @let schema = buildPitchSchema(activeLineup);

                        <div class="space-y-3">
                          <div class="lineup-pitch">
                            @if (schema.formation; as fmt) {
                              <span class="formation-pill">{{ fmt }}</span>
                            }

                            <svg
                              class="lineup-pitch-svg"
                              viewBox="0 0 200 267"
                              fill="none"
                              xmlns="http://www.w3.org/2000/svg"
                              aria-hidden="true"
                            >
                              <rect
                                x="6"
                                y="6"
                                width="188"
                                height="255"
                                stroke="rgba(255,255,255,0.34)"
                                stroke-width="1.3"
                              />
                              <line
                                x1="6"
                                y1="133.5"
                                x2="194"
                                y2="133.5"
                                stroke="rgba(255,255,255,0.34)"
                                stroke-width="1.3"
                              />
                              <circle
                                cx="100"
                                cy="133.5"
                                r="24"
                                stroke="rgba(255,255,255,0.34)"
                                stroke-width="1.3"
                              />
                              <circle cx="100" cy="133.5" r="1.8" fill="rgba(255,255,255,0.45)" />
                              <rect
                                x="44"
                                y="6"
                                width="112"
                                height="40"
                                stroke="rgba(255,255,255,0.34)"
                                stroke-width="1.3"
                              />
                              <rect
                                x="74"
                                y="6"
                                width="52"
                                height="14"
                                stroke="rgba(255,255,255,0.34)"
                                stroke-width="1.3"
                              />
                              <rect
                                x="44"
                                y="221"
                                width="112"
                                height="40"
                                stroke="rgba(255,255,255,0.34)"
                                stroke-width="1.3"
                              />
                              <rect
                                x="74"
                                y="247"
                                width="52"
                                height="14"
                                stroke="rgba(255,255,255,0.34)"
                                stroke-width="1.3"
                              />
                            </svg>

                            @for (slot of schema.slots; track slot.positioned.key) {
                              @let p = slot.player;
                              @let eventSummary = formatCompactEvents(p);
                              <button
                                type="button"
                                class="pitch-node"
                                [class.is-clickable]="!!data.onSelectPlayer"
                                [style.left.%]="slot.positioned.x"
                                [style.top.%]="slot.positioned.y"
                                [attr.title]="formatPlayerTooltip(p)"
                                (click)="data.onSelectPlayer && selectPlayerForDraft(p)"
                              >
                                @if (eventSummary) {
                                  <span class="pitch-events">{{ eventSummary }}</span>
                                }

                                <div class="pitch-avatar">
                                  @if (photoFallback.resolveUrl(p.photoUrl); as photoUrl) {
                                    <img
                                      [src]="photoUrl"
                                      loading="lazy"
                                      decoding="async"
                                      (error)="photoFallback.handleError(p.photoUrl)"
                                      class="size-full object-cover object-top"
                                      [alt]="p.name"
                                    />
                                  } @else {
                                    <span>{{ getInitials(p.name) }}</span>
                                  }
                                </div>

                                <div class="pitch-plate">
                                  <div class="pitch-plate-name">{{ slot.positioned.shortName }}</div>
                                  <div class="pitch-plate-meta">
                                    <span class="pitch-plate-pos">{{ p.position }}</span>
                                    <span
                                      class="pitch-plate-pts"
                                      [class.high]="p.points >= 6"
                                      [class.mid]="p.points >= 3 && p.points < 6"
                                      [class.low]="p.points < 3"
                                    >
                                      {{ p.points }}
                                    </span>
                                  </div>
                                </div>
                              </button>
                            }
                          </div>

                          @if (data.onSelectPlayer) {
                            <p class="text-muted-foreground text-center text-[11px]">
                              Нажмите на игрока на поле, чтобы найти его в драфте
                            </p>
                          }

                          <!-- Substitutes strip below pitch -->
                          @if (activeLineup.subs.length > 0) {
                            <div class="space-y-1.5">
                              <div class="text-muted-foreground px-1 text-[11px] font-semibold">
                                Вышли на замену ({{ activeLineup.subs.length }})
                              </div>
                              <div class="flex flex-wrap gap-1.5">
                                @for (sub of activeLineup.subs; track sub.fantasyId) {
                                  <button
                                    type="button"
                                    (click)="data.onSelectPlayer && selectPlayerForDraft(sub)"
                                    [disabled]="!data.onSelectPlayer"
                                    class="border-border bg-muted/40 hover:bg-muted inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors disabled:cursor-default"
                                    [title]="formatPlayerTooltip(sub)"
                                  >
                                    <span
                                      class="rounded px-1 py-0.2 text-[10px] font-bold"
                                      [class]="getPositionBadgeClass(sub.positionGroup)"
                                    >
                                      {{ sub.position }}
                                    </span>
                                    <span class="font-medium">{{ sub.name }}</span>
                                    <span class="text-muted-foreground text-[11px] tabular-nums">
                                      {{ sub.minutes }}'
                                    </span>
                                    <span
                                      class="rounded px-1 py-0.2 text-[11px] font-bold tabular-nums"
                                      [class]="getPointsBadgeClass(sub.points)"
                                    >
                                      {{ sub.points }}
                                    </span>
                                  </button>
                                }
                              </div>
                            </div>
                          }
                        </div>
                      } @else {
                        <!-- DETAILED STATS LIST VIEW -->
                        <div
                          class="text-muted-foreground mb-1.5 flex items-center justify-between px-2 text-[10px] font-semibold"
                        >
                          <span>Игрок</span>
                          <div class="flex items-center gap-2.5 sm:gap-3.5">
                            <span class="hidden w-16 text-right sm:inline">xG / xA</span>
                            <span class="w-8 text-right">Мин</span>
                            <span
                              class="w-8 text-right"
                              title="FPL Bonus Points System — рейтинг матча"
                            >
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
                                      class="inline-flex w-9 shrink-0 items-center justify-center rounded px-1 py-0.5 text-[10px] font-bold"
                                      [class]="getPositionBadgeClass(player.positionGroup)"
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
                                        @if (
                                          player.cleanSheets > 0 &&
                                          (player.positionGroup === 'GK' ||
                                            player.positionGroup === 'DEF')
                                        ) {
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
                            <div class="text-muted-foreground px-2 pb-0.5 text-[11px] font-semibold">
                              Вышли на замену ({{ activeLineup.subs.length }})
                            </div>

                            <div class="divide-border/60 border-border divide-y rounded-lg border">
                              @for (player of activeLineup.subs; track player.fantasyId) {
                                <div
                                  class="hover:bg-muted/35 flex items-center justify-between gap-2 px-2 py-2 text-xs transition-colors"
                                >
                                  <div class="flex min-w-0 flex-1 items-center gap-2">
                                    <span
                                      class="inline-flex w-9 shrink-0 items-center justify-center rounded px-1 py-0.5 text-[10px] font-bold opacity-80"
                                      [class]="getPositionBadgeClass(player.positionGroup)"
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

  protected readonly photoFallback = createPhotoFallbackState();
  protected readonly getInitials = getPlayerInitials;

  readonly activeTab = signal<ScheduleModalTab>('current');
  readonly lineupMode = signal<LineupDisplayMode>('pitch');
  readonly clubFilter = signal('');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly schedule = signal<GameweekScheduleResponse | null>(null);

  readonly selectedHistoryGw = signal<number | null>(null);
  readonly loadingHistoryGw = signal<number | null>(null);
  readonly historyByGw = signal<ReadonlyMap<number, PreviousGameweekFixture[]>>(new Map());
  readonly formationsByFixtureId = signal<ReadonlyMap<number, MatchFormationResponse>>(new Map());
  private readonly requestedFormationIds = new Set<number>();

  readonly expandedFixtureId = signal<number | null>(null);
  readonly lineupSideByFixture = signal<ReadonlyMap<number, 'home' | 'away'>>(new Map());
  private readonly failedBadges = signal<ReadonlySet<string>>(new Set());
  private preferredTeamId: number | null = null;

  readonly previousGameweeks = computed(() => {
    const loaded = this.schedule();
    if (loaded?.previousGameweeks) return loaded.previousGameweeks;
    const fallback: number[] = [];
    for (let i = 1; i <= 5; i++) {
      if (this.data.gameweek - i >= 1) fallback.push(this.data.gameweek - i);
    }
    return fallback;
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

  readonly activeHistoryFixtures = computed(() => {
    const gw = this.selectedHistoryGw();
    if (!gw) return [];
    return this.historyByGw().get(gw) ?? [];
  });

  readonly filteredPreviousFixtures = computed(() => {
    const list = this.activeHistoryFixtures();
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
      this.hydrateSchedule(this.data.initialData);
      return;
    }
    this.fetchSchedule();
  }

  private hydrateSchedule(res: GameweekScheduleResponse) {
    this.schedule.set(res);
    if (res.previousGameweek) {
      this.historyByGw.update((prev) => {
        const next = new Map(prev);
        next.set(res.previousGameweek!, res.previousFixtures);
        return next;
      });
      if (this.selectedHistoryGw() === null) {
        this.selectedHistoryGw.set(res.previousGameweek);
      }
      if (res.previousFixtures.length > 0 && this.expandedFixtureId() === null) {
        this.expandAndLoadFormation(res.previousFixtures[0]);
      }
    }
  }

  fetchSchedule() {
    this.loading.set(true);
    this.error.set(null);

    this.http
      .get<GameweekScheduleResponse>(`/api/v1/fixtures?gameweek=${this.data.gameweek}`)
      .subscribe({
        next: (res) => {
          this.hydrateSchedule(res);
          this.loading.set(false);
        },
        error: (err) => {
          console.error('Error fetching EPL gameweek schedule:', err);
          this.error.set('Не удалось получить данные от Fantasy Premier League');
          this.loading.set(false);
        },
      });
  }

  openPreviousTab() {
    this.activeTab.set('previous');
    const currentGw = this.selectedHistoryGw() ?? this.previousGameweeks()[0] ?? null;
    if (currentGw) {
      this.selectHistoryGameweek(currentGw);
    }
  }

  selectHistoryGameweek(gw: number) {
    this.selectedHistoryGw.set(gw);
    const cached = this.historyByGw().get(gw);
    if (cached) {
      this.autoExpandFixtureForGw(cached);
      return;
    }

    this.loadingHistoryGw.set(gw);
    this.http.get<GameweekHistoryResponse>(`/api/v1/fixtures/history?gameweek=${gw}`).subscribe({
      next: (res) => {
        const fixtures = res.fixtures ?? [];
        this.historyByGw.update((prev) => {
          const next = new Map(prev);
          next.set(gw, fixtures);
          return next;
        });
        if (this.selectedHistoryGw() === gw) {
          this.autoExpandFixtureForGw(fixtures);
        }
        if (this.loadingHistoryGw() === gw) {
          this.loadingHistoryGw.set(null);
        }
      },
      error: (err) => {
        console.error(`Error fetching history for GW ${gw}:`, err);
        if (this.loadingHistoryGw() === gw) {
          this.loadingHistoryGw.set(null);
        }
      },
    });
  }

  private autoExpandFixtureForGw(fixtures: PreviousGameweekFixture[]) {
    if (fixtures.length === 0) {
      this.expandedFixtureId.set(null);
      return;
    }

    if (this.preferredTeamId !== null) {
      const preferredMatch = fixtures.find(
        (f) => f.homeTeam.id === this.preferredTeamId || f.awayTeam.id === this.preferredTeamId,
      );
      if (preferredMatch) {
        this.setSelectedLineupSide(
          preferredMatch.id,
          preferredMatch.homeTeam.id === this.preferredTeamId ? 'home' : 'away',
        );
        this.expandAndLoadFormation(preferredMatch);
        return;
      }
    }

    const q = this.clubFilter().trim().toLowerCase();
    const filtered = q
      ? fixtures.filter(
          (f) =>
            f.homeTeam.name.toLowerCase().includes(q) ||
            f.homeTeam.shortName.toLowerCase().includes(q) ||
            f.awayTeam.name.toLowerCase().includes(q) ||
            f.awayTeam.shortName.toLowerCase().includes(q),
        )
      : fixtures;

    if (filtered.length > 0) {
      this.expandAndLoadFormation(filtered[0]);
    } else {
      this.expandedFixtureId.set(null);
    }
  }

  togglePreviousFixture(fix: PreviousGameweekFixture) {
    if (this.expandedFixtureId() === fix.id) {
      this.expandedFixtureId.set(null);
      return;
    }
    this.expandAndLoadFormation(fix);
  }

  private expandAndLoadFormation(fix: PreviousGameweekFixture) {
    this.expandedFixtureId.set(fix.id);
    this.fetchMatchFormation(fix);
  }

  private fetchMatchFormation(fix: PreviousGameweekFixture) {
    if (!fix.kickoffTime || this.requestedFormationIds.has(fix.id)) {
      return;
    }
    this.requestedFormationIds.add(fix.id);

    this.http
      .get<MatchFormationResponse>('/api/v1/fixtures/formation', {
        params: {
          home: fix.homeTeam.shortName,
          away: fix.awayTeam.shortName,
          homeName: fix.homeTeam.name,
          awayName: fix.awayTeam.name,
          kickoff: fix.kickoffTime,
        },
      })
      .subscribe({
        next: (res) => {
          if (res && (res.home || res.away)) {
            this.formationsByFixtureId.update((prev) => {
              const next = new Map(prev);
              next.set(fix.id, res);
              return next;
            });
          }
        },
        error: () => {
          // Formation enrichment is optional; DB positions + auto-layout remain intact
        },
      });
  }

  getEnrichedLineup(fix: PreviousGameweekFixture, side: 'home' | 'away'): FixtureTeamLineup {
    const base = side === 'home' ? fix.homeLineup : fix.awayLineup;
    const matchFormation = this.formationsByFixtureId().get(fix.id);
    if (!matchFormation) return base;
    return mergeFormationIntoLineup(base, side === 'home' ? matchFormation.home : matchFormation.away);
  }

  getFormationLabel(lineup: FixtureTeamLineup): string | null {
    if (lineup.formation) return lineup.formation;
    const layout = this.buildPitchSchema(lineup);
    return layout.formation;
  }

  buildPitchSchema(lineup: FixtureTeamLineup): BuiltPitchSchema {
    const picks: PicksModel[] = lineup.starters.map((player, index) => ({
      gameweek: this.selectedHistoryGw() ?? this.data.gameweek,
      owner: 'fpl',
      points: player.points,
      name: player.name,
      club: '',
      photo_url: player.photoUrl,
      position: player.position,
      price: 0,
      pick_order: index + 1,
      is_captain: false,
    }));

    const playerByKey = new Map<string, FixturePlayerStat>();
    lineup.starters.forEach((player, index) => {
      playerByKey.set(`${player.name}-${player.position.toUpperCase()}-${index + 1}`, player);
    });

    const layout = buildFieldLayout(picks);
    const slots: PitchStarterSlot[] = [];

    for (const positioned of layout.slots) {
      const exactKey = `${positioned.pick.name}-${positioned.positionLabel}-${positioned.pick.pick_order}`;
      const matched =
        playerByKey.get(exactKey) ??
        lineup.starters.find((p) => p.name === positioned.pick.name);
      if (matched) {
        slots.push({ positioned, player: matched });
      }
    }

    return {
      formation: lineup.formation || layout.formation,
      slots,
    };
  }

  formatPlayerTooltip(player: FixturePlayerStat): string {
    return `${player.fullName} (${player.position}) · ${player.minutes}' · Очки: ${player.points} · BPS: ${player.bps}`;
  }

  formatCompactEvents(player: FixturePlayerStat): string {
    const parts: string[] = [];
    if (player.goals > 0) parts.push(`⚽${player.goals > 1 ? player.goals : ''}`);
    if (player.assists > 0) parts.push(`🅰️${player.assists > 1 ? player.assists : ''}`);
    if (player.redCards > 0) parts.push('🟥');
    else if (player.yellowCards > 0) parts.push('🟨');
    if (player.bonus > 0) parts.push(`+${player.bonus}`);
    return parts.join(' ');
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

  jumpToTeamPreviousLineup(team: FixtureTeamInfo) {
    this.preferredTeamId = team.id;
    this.clubFilter.set(team.shortName);
    this.activeTab.set('previous');
    const latestPrevGw = this.previousGameweeks()[0];
    if (latestPrevGw) {
      this.selectHistoryGameweek(latestPrevGw);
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

  getPositionBadgeClass(group: FplPositionCode): string {
    switch (group) {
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
