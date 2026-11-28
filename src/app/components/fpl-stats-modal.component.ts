import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  OnInit,
  InjectionToken,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { OverlayRef } from '@angular/cdk/overlay';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideX,
  lucideCalendar,
  lucideActivity,
} from '@ng-icons/lucide';
import {
  FplElementSummaryResponse,
  FplHistoryItem,
} from '../../server/routes/api/v1/players/summary';
import { createPhotoFallbackState, getPlayerInitials } from '../core/player-photo';

export interface FplStatsModalData {
  playerName: string;
  playerClub?: string;
  playerPhotoUrl?: string;
  fantasyId: number;
  positions?: string[];
  tmPrice?: string | null;
}

export const FPL_STATS_MODAL_DATA = new InjectionToken<FplStatsModalData>('FPL_STATS_MODAL_DATA');

const TEAM_NAMES: Record<number, string> = {
  1: 'ARS',
  2: 'AVL',
  3: 'BOU',
  4: 'BRE',
  5: 'BHA',
  6: 'CHE',
  7: 'COV',
  8: 'CRY',
  9: 'EVE',
  10: 'FUL',
  11: 'HUL',
  12: 'IPS',
  13: 'LEE',
  14: 'LIV',
  15: 'MCI',
  16: 'MUN',
  17: 'NEW',
  18: 'NFO',
  19: 'TOT',
  20: 'SUN',
};

@Component({
  selector: 'app-fpl-stats-modal',
  imports: [CommonModule, NgIcon],
  providers: [
    provideIcons({
      lucideX,
      lucideCalendar,
      lucideActivity,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="bg-card text-card-foreground flex flex-col max-h-[90vh] w-[750px] max-w-[95vw] rounded-2xl border shadow-2xl overflow-hidden animate-in fade-in-0 zoom-in-95 duration-150"
    >
      <!-- Header -->
      <div class="border-b border-border p-4 sm:p-5 flex items-center justify-between bg-muted/30">
        <div class="flex items-center gap-3.5 min-w-0">
          @if (photoFallback.resolveUrl(data.playerPhotoUrl); as photoUrl) {
            <div class="border-border relative h-13 w-13 shrink-0 overflow-hidden rounded-full border bg-muted/60 shadow-xs">
              <img
                [src]="photoUrl"
                loading="lazy"
                decoding="async"
                (error)="photoFallback.handleError(data.playerPhotoUrl)"
                class="h-full w-full object-cover object-top"
                [alt]="data.playerName"
              />
            </div>
          } @else {
            <div class="border-border bg-secondary text-muted-foreground flex h-13 w-13 shrink-0 items-center justify-center rounded-full border text-sm font-bold shadow-xs">
              {{ getInitials(data.playerName) }}
            </div>
          }
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-xl font-bold tracking-tight truncate">{{ data.playerName }}</h2>
              @if (data.tmPrice) {
                <span class="inline-flex items-center rounded bg-emerald-500/10 px-1.5 py-0.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  TM: {{ data.tmPrice }}
                </span>
              }
            </div>
            <div class="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
              @if (data.playerClub) {
                <span class="font-semibold text-foreground">{{ data.playerClub }}</span>
                <span>•</span>
              }
              @if (data.positions && data.positions.length > 0) {
                <div class="flex gap-1">
                  @for (pos of data.positions; track pos) {
                    <span class="bg-primary/10 text-primary px-1 rounded font-semibold text-[10px]">{{ pos }}</span>
                  }
                </div>
                <span>•</span>
              }
              <span>FPL ID: <strong class="font-mono text-foreground">{{ data.fantasyId }}</strong></span>
            </div>
          </div>
        </div>

        <button
          type="button"
          (click)="close()"
          class="text-muted-foreground hover:text-foreground hover:bg-muted p-2 rounded-lg transition-colors cursor-pointer"
          title="Закрыть"
        >
          <ng-icon name="lucideX" class="h-5 w-5" />
        </button>
      </div>

      <!-- Overview Stats Summary (If loaded) -->
      @if (summary()) {
        <div class="grid grid-cols-3 gap-2.5 p-4 border-b border-border bg-background">
          <div class="bg-muted/40 rounded-xl p-3 text-center border border-border/60">
            <p class="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Всего очков</p>
            <p class="text-2xl font-black text-foreground mt-0.5">{{ totalSeasonPoints() }}</p>
          </div>
          <div class="bg-muted/40 rounded-xl p-3 text-center border border-border/60">
            <p class="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Матчи / Минуты</p>
            <p class="text-2xl font-black text-foreground mt-0.5">
              {{ matchesPlayed() }} <span class="text-xs font-normal text-muted-foreground">({{ totalMinutes() }}')</span>
            </p>
          </div>
          <div class="bg-muted/40 rounded-xl p-3 text-center border border-border/60">
            <p class="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Голы / Ассисты</p>
            <p class="text-2xl font-black text-foreground mt-0.5">
              {{ totalGoals() }} <span class="text-xs text-muted-foreground">/</span> {{ totalAssists() }}
            </p>
          </div>
        </div>
      }

      <!-- Tabs Navigation -->
      <div class="flex border-b border-border px-4 bg-muted/20 gap-2">
        <button
          type="button"
          (click)="activeTab.set('history')"
          class="flex items-center gap-1.5 py-2.5 px-3 text-xs font-medium border-b-2 transition-colors cursor-pointer"
          [class.border-primary]="activeTab() === 'history'"
          [class.text-foreground]="activeTab() === 'history'"
          [class.font-semibold]="activeTab() === 'history'"
          [class.border-transparent]="activeTab() !== 'history'"
          [class.text-muted-foreground]="activeTab() !== 'history'"
          [class.hover:text-foreground]="activeTab() !== 'history'"
        >
          <ng-icon name="lucideActivity" class="h-4 w-4" />
          Матчи сезона ({{ summary()?.history?.length || 0 }})
        </button>

        <button
          type="button"
          (click)="activeTab.set('fixtures')"
          class="flex items-center gap-1.5 py-2.5 px-3 text-xs font-medium border-b-2 transition-colors cursor-pointer"
          [class.border-primary]="activeTab() === 'fixtures'"
          [class.text-foreground]="activeTab() === 'fixtures'"
          [class.font-semibold]="activeTab() === 'fixtures'"
          [class.border-transparent]="activeTab() !== 'fixtures'"
          [class.text-muted-foreground]="activeTab() !== 'fixtures'"
          [class.hover:text-foreground]="activeTab() !== 'fixtures'"
        >
          <ng-icon name="lucideCalendar" class="h-4 w-4" />
          Календарь ({{ summary()?.fixtures?.length || 0 }})
        </button>
      </div>

      <!-- Modal Body (Scrollable) -->
      <div class="p-4 sm:p-5 overflow-y-auto flex-1">
        @if (loading()) {
          <div class="flex flex-col items-center justify-center py-16 space-y-3">
            <div class="border-primary h-8 w-8 animate-spin rounded-full border-3 border-t-transparent"></div>
            <p class="text-sm text-muted-foreground">Загрузка официальной статистики FPL...</p>
          </div>
        } @else if (error()) {
          <div class="border-destructive/40 bg-destructive/10 text-destructive rounded-xl p-4 text-center">
            <p class="font-semibold text-sm">Не удалось загрузить статистику</p>
            <p class="text-xs opacity-90 mt-1">{{ error() }}</p>
          </div>
        } @else if (summary(); as s) {
          <!-- TAB 1: History of current season -->
          @if (activeTab() === 'history') {
            @if (s.history.length === 0) {
              <div class="text-center py-12 text-muted-foreground text-sm">
                Игрок еще не провел матчей в текущем сезоне.
              </div>
            } @else {
              <div class="overflow-x-auto rounded-xl border border-border">
                <table class="w-full text-xs">
                  <thead class="bg-muted/50 text-muted-foreground border-b border-border">
                    <tr>
                      <th class="py-2.5 px-3 text-left font-semibold">GW</th>
                      <th class="py-2.5 px-3 text-left font-semibold">Матч</th>
                      <th class="py-2.5 px-2 text-center font-semibold">Счет</th>
                      <th class="py-2.5 px-2 text-center font-semibold">Мин</th>
                      <th class="py-2.5 px-2 text-center font-semibold text-foreground">Очки</th>
                      <th class="py-2.5 px-2 text-center font-semibold">Г</th>
                      <th class="py-2.5 px-2 text-center font-semibold">А</th>
                      <th class="py-2.5 px-2 text-center font-semibold">СМ</th>
                      <th class="py-2.5 px-2 text-center font-semibold">xG</th>
                      <th class="py-2.5 px-2 text-center font-semibold">xA</th>
                      <th class="py-2.5 px-2 text-center font-semibold">Бонус</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-border">
                    @for (item of s.history; track item.fixture) {
                      <tr class="hover:bg-muted/40 transition-colors">
                        <td class="py-2 px-3 font-semibold text-foreground">GW {{ item.round }}</td>
                        <td class="py-2 px-3 font-medium">
                          {{ formatOpponent(item.opponent_team, item.was_home) }}
                        </td>
                        <td class="py-2 px-2 text-center font-mono text-muted-foreground">
                          {{ item.team_h_score !== null ? item.team_h_score + '-' + item.team_a_score : '-' }}
                        </td>
                        <td class="py-2 px-2 text-center tabular-nums">{{ item.minutes }}'</td>
                        <td class="py-2 px-2 text-center">
                          <span
                            class="inline-block font-bold px-2 py-0.5 rounded text-xs tabular-nums"
                            [class.bg-emerald-500/20]="item.total_points >= 6"
                            [class.text-emerald-600]="item.total_points >= 6"
                            [class.dark:text-emerald-400]="item.total_points >= 6"
                            [class.bg-muted]="item.total_points < 6"
                            [class.text-foreground]="item.total_points < 6"
                          >
                            {{ item.total_points }}
                          </span>
                        </td>
                        <td class="py-2 px-2 text-center tabular-nums" [class.font-bold]="item.goals_scored > 0" [class.text-foreground]="item.goals_scored > 0">
                          {{ item.goals_scored }}
                        </td>
                        <td class="py-2 px-2 text-center tabular-nums" [class.font-bold]="item.assists > 0" [class.text-foreground]="item.assists > 0">
                          {{ item.assists }}
                        </td>
                        <td class="py-2 px-2 text-center tabular-nums">{{ item.clean_sheets }}</td>
                        <td class="py-2 px-2 text-center tabular-nums text-muted-foreground">{{ item.expected_goals }}</td>
                        <td class="py-2 px-2 text-center tabular-nums text-muted-foreground">{{ item.expected_assists }}</td>
                        <td class="py-2 px-2 text-center tabular-nums font-semibold" [class.text-amber-600]="item.bonus > 0" [class.dark:text-amber-400]="item.bonus > 0">
                          {{ item.bonus }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          }

          <!-- TAB 2: Upcoming Fixtures -->
          @if (activeTab() === 'fixtures') {
            @if (s.fixtures.length === 0) {
              <div class="text-center py-12 text-muted-foreground text-sm">
                Нет данных о предстоящих матчах.
              </div>
            } @else {
              <div class="space-y-2">
                @for (fix of s.fixtures.slice(0, 10); track fix.id) {
                  <div class="flex items-center justify-between p-3 rounded-xl border border-border bg-muted/20 hover:bg-muted/40 transition-colors">
                    <div class="flex items-center gap-3">
                      <span class="text-xs font-bold text-foreground w-16">{{ fix.event_name || 'GW ' + fix.event }}</span>
                      <span class="text-sm font-semibold">
                        {{ formatFixtureOpponent(fix) }}
                      </span>
                    </div>

                    <div class="flex items-center gap-3">
                      <span class="text-xs text-muted-foreground hidden sm:inline">
                        {{ formatKickoff(fix.kickoff_time) }}
                      </span>
                      <!-- FDR Badge -->
                      <span
                        class="px-2 py-0.5 rounded text-[11px] font-bold"
                        [class.bg-emerald-500/15]="fix.difficulty <= 2"
                        [class.text-emerald-600]="fix.difficulty <= 2"
                        [class.dark:text-emerald-400]="fix.difficulty <= 2"
                        [class.bg-amber-500/15]="fix.difficulty === 3"
                        [class.text-amber-600]="fix.difficulty === 3"
                        [class.dark:text-amber-400]="fix.difficulty === 3"
                        [class.bg-rose-500/15]="fix.difficulty >= 4"
                        [class.text-rose-600]="fix.difficulty >= 4"
                        [class.dark:text-rose-400]="fix.difficulty >= 4"
                        title="Сложность матча (FDR)"
                      >
                        FDR {{ fix.difficulty }}
                      </span>
                    </div>
                  </div>
                }
              </div>
            }
          }
        }
      </div>
    </div>
  `,
})
export class FplStatsModalComponent implements OnInit {
  protected readonly data = inject<FplStatsModalData>(FPL_STATS_MODAL_DATA);
  protected readonly photoFallback = createPhotoFallbackState();
  protected readonly getInitials = getPlayerInitials;
  private readonly overlayRef = inject(OverlayRef);
  private readonly http = inject(HttpClient);

  readonly activeTab = signal<'history' | 'fixtures'>('history');
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly summary = signal<FplElementSummaryResponse | null>(null);

  // Computeds
  readonly totalSeasonPoints = computed(() => {
    const s = this.summary();
    if (!s || !s.history) return 0;
    return s.history.reduce((sum: number, h: FplHistoryItem) => sum + (h.total_points || 0), 0);
  });

  readonly matchesPlayed = computed(() => {
    const s = this.summary();
    return s?.history?.length || 0;
  });

  readonly totalMinutes = computed(() => {
    const s = this.summary();
    if (!s || !s.history) return 0;
    return s.history.reduce((sum: number, h: FplHistoryItem) => sum + (h.minutes || 0), 0);
  });

  readonly totalGoals = computed(() => {
    const s = this.summary();
    if (!s || !s.history) return 0;
    return s.history.reduce((sum: number, h: FplHistoryItem) => sum + (h.goals_scored || 0), 0);
  });

  readonly totalAssists = computed(() => {
    const s = this.summary();
    if (!s || !s.history) return 0;
    return s.history.reduce((sum: number, h: FplHistoryItem) => sum + (h.assists || 0), 0);
  });

  ngOnInit() {
    this.fetchSummary();
  }

  fetchSummary() {
    this.loading.set(true);
    this.error.set(null);

    this.http
      .get<FplElementSummaryResponse>(`/api/v1/players/summary?fantasy_id=${this.data.fantasyId}`)
      .subscribe({
        next: (res) => {
          this.summary.set(res);
          this.loading.set(false);
        },
        error: (err) => {
          console.error('Error fetching FPL summary:', err);
          this.error.set('Не удалось получить данные из Fantasy Premier League');
          this.loading.set(false);
        },
      });
  }

  formatOpponent(opponentTeamId: number, wasHome: boolean): string {
    const name = TEAM_NAMES[opponentTeamId] || `Команда ${opponentTeamId}`;
    return wasHome ? `vs ${name} (H)` : `@ ${name} (A)`;
  }

  formatFixtureOpponent(fix: { team_h: number; team_a: number; is_home: boolean }): string {
    if (fix.is_home) {
      const opp = TEAM_NAMES[fix.team_a] || `Команда ${fix.team_a}`;
      return `vs ${opp} (H)`;
    } else {
      const opp = TEAM_NAMES[fix.team_h] || `Команда ${fix.team_h}`;
      return `@ ${opp} (A)`;
    }
  }

  formatKickoff(timeStr: string): string {
    if (!timeStr) return '';
    try {
      const d = new Date(timeStr);
      return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    } catch {
      return '';
    }
  }

  close() {
    this.overlayRef.dispose();
  }
}
