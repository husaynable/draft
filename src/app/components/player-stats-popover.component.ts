import {
  ChangeDetectionStrategy,
  Component,
  INJECTOR,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { OverlayRef } from '@angular/cdk/overlay';
import { PlayerHistoryModel } from 'src/server/routes/api/v1/stats/player-history';
import { PicksModel } from 'src/server/routes/api/v1/picks';
import { getOwnerDisplayName } from '../core/positions';
import { getLiveBadges, getStatBreakdownItems } from '../core/live-badges';

@Component({
  selector: 'app-player-stats-popover',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-card text-card-foreground w-80 max-w-[92vw] rounded-xl border p-4 shadow-xl">
      <div class="flex items-start justify-between gap-2">
        <div class="flex flex-col gap-1">
          <h3 class="leading-none font-semibold tracking-tight">{{ playerName() }}</h3>
          <p class="text-muted-foreground text-xs">История выступлений в сезоне</p>
        </div>
        @if (livePick()?.is_live) {
          <span
            class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400"
          >
            <span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
            LIVE
          </span>
        }
      </div>

      @if (livePick(); as pick) {
        @if (statBreakdown().length > 0 || liveBadges().length > 0) {
          <div
            class="mt-3 rounded-lg border p-2.5"
            [class.border-emerald-500/20]="pick.is_live"
            [class.bg-emerald-500/5]="pick.is_live"
            [class.border-border]="!pick.is_live"
            [class.bg-muted/40]="!pick.is_live"
          >
            <div class="mb-1.5 flex items-center justify-between text-xs">
              <span
                class="font-medium"
                [class.text-emerald-700]="pick.is_live"
                [class.dark:text-emerald-400]="pick.is_live"
                [class.text-muted-foreground]="!pick.is_live"
              >
                {{ pick.is_live ? 'Текущий тур' : 'Действия' }} (GW {{ pick.gameweek }})
                @if (pick.is_captain) {
                  <span class="ml-1 font-bold text-yellow-600 dark:text-yellow-400">© ×2</span>
                }
              </span>
              <span
                class="font-bold tabular-nums"
                [class.text-emerald-700]="pick.is_live"
                [class.dark:text-emerald-300]="pick.is_live"
              >
                {{ pick.points ?? 0 }} очк.
              </span>
            </div>
            @if (statBreakdown().length > 0) {
              <div class="space-y-1 text-xs">
                @for (item of statBreakdown(); track item.identifier) {
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-foreground">{{ item.label }}</span>
                    <span
                      class="font-semibold tabular-nums"
                      [class.text-emerald-600]="item.effectivePoints > 0"
                      [class.dark:text-emerald-400]="item.effectivePoints > 0"
                      [class.text-red-600]="item.effectivePoints < 0"
                      [class.dark:text-red-400]="item.effectivePoints < 0"
                      [class.text-muted-foreground]="item.effectivePoints === 0"
                    >
                      {{ item.effectivePoints > 0 ? '+' + item.effectivePoints : item.effectivePoints }}
                    </span>
                  </div>
                }
              </div>
            } @else {
              <div class="flex flex-wrap gap-1 text-xs">
                @for (badge of liveBadges(); track badge) {
                  <span class="bg-card text-foreground rounded border px-1.5 py-0.5 font-medium">
                    {{ badge }}
                  </span>
                }
              </div>
            }
          </div>
        }
      }

      <div class="mt-3">
        @if (loading()) {
          <div class="flex justify-center py-4">
            <div
              class="border-primary h-6 w-6 animate-spin rounded-full border-2 border-t-transparent"
            ></div>
          </div>
        } @else if (error()) {
          <div class="text-destructive text-sm">{{ error() }}</div>
        } @else if (history().length === 0) {
          <div class="text-muted-foreground py-3 text-center text-sm">
            Нет записей за этот сезон
          </div>
        } @else {
          <div class="max-h-56 overflow-y-auto rounded-md border">
            <table class="w-full text-sm">
              <thead class="bg-muted/70 sticky top-0">
                <tr class="border-b">
                  <th
                    class="text-muted-foreground h-9 px-3 text-left align-middle text-xs font-medium"
                  >
                    Тур
                  </th>
                  <th
                    class="text-muted-foreground h-9 px-3 text-left align-middle text-xs font-medium"
                  >
                    Менеджер
                  </th>
                  <th
                    class="text-muted-foreground h-9 px-3 text-right align-middle text-xs font-medium"
                  >
                    Очки
                  </th>
                  <th
                    class="text-muted-foreground h-9 px-3 text-right align-middle text-xs font-medium"
                  >
                    £
                  </th>
                </tr>
              </thead>
              <tbody>
                @for (stat of history(); track stat.gameweek + '-' + stat.owner) {
                  <tr
                    class="hover:bg-muted/50 text-foreground border-b transition-colors last:border-0"
                  >
                    <td class="px-3 py-2 align-middle tabular-nums">
                      GW {{ stat.gameweek }}
                      @if (stat.is_captain) {
                        <span class="ml-0.5 text-xs font-bold text-yellow-600 dark:text-yellow-400">
                          ©
                        </span>
                      }
                    </td>
                    <td
                      class="px-3 py-2 align-middle text-xs font-medium"
                      [class.text-red-600]="stat.owner.toLowerCase() === 'hus'"
                      [class.dark:text-red-400]="stat.owner.toLowerCase() === 'hus'"
                      [class.text-blue-600]="stat.owner.toLowerCase() === 'saidhus'"
                      [class.dark:text-blue-400]="stat.owner.toLowerCase() === 'saidhus'"
                    >
                      {{ formatOwner(stat.owner) }}
                    </td>
                    <td class="px-3 py-2 text-right align-middle font-bold tabular-nums">
                      {{ stat.points ?? '—' }}
                    </td>
                    <td
                      class="text-muted-foreground px-3 py-2 text-right align-middle tabular-nums"
                    >
                      {{ stat.price }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <div class="mt-3 space-y-1 border-t pt-2.5 text-sm">
            <div class="flex justify-between font-medium">
              <span>Всего очков:</span>
              <span class="tabular-nums">{{ totalPoints() }}</span>
            </div>
            <div class="text-muted-foreground flex justify-between font-medium">
              <span>В среднем (сыграно {{ scoredCount() }}):</span>
              <span class="tabular-nums">{{ avgPoints() }}</span>
            </div>
          </div>
        }
      </div>
    </div>
  `,
})
export class PlayerStatsPopoverComponent {
  private readonly http = inject(HttpClient);
  private readonly overlayRef = inject(OverlayRef);
  private readonly injector = inject(INJECTOR);
  private requestSeq = 0;

  playerName = input.required<string>();
  livePick = input<PicksModel | null>(null);

  history = signal<PlayerHistoryModel[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);

  liveBadges = computed(() => {
    const live = this.livePick();
    return live ? getLiveBadges(live) : [];
  });

  statBreakdown = computed(() => {
    const pick = this.livePick();
    return pick ? getStatBreakdownItems(pick) : [];
  });

  scoredEntries = computed(() =>
    this.history().filter((item) => item.points !== null && item.points !== undefined),
  );

  scoredCount = computed(() => this.scoredEntries().length);

  totalPoints = computed(() =>
    this.scoredEntries().reduce((sum, item) => sum + Number(item.points), 0),
  );

  avgPoints = computed(() => {
    const count = this.scoredCount();
    return count > 0 ? (this.totalPoints() / count).toFixed(1) : '—';
  });

  protected readonly formatOwner = getOwnerDisplayName;

  constructor() {
    effect(() => {
      const name = this.playerName();
      if (name) {
        void this.fetchHistory(name);
      }
    });
  }

  async fetchHistory(name: string) {
    const seq = ++this.requestSeq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const data = await firstValueFrom(
        this.http.get<PlayerHistoryModel[]>('/api/v1/stats/player-history', { params: { name } }),
      );
      if (seq !== this.requestSeq) return;
      this.history.set(data);
    } catch (e) {
      if (seq !== this.requestSeq) return;
      console.error('Error fetching player history:', e);
      this.error.set('Не удалось загрузить историю');
    } finally {
      if (seq === this.requestSeq) {
        this.loading.set(false);
        afterNextRender(
          () => {
            this.overlayRef?.updatePosition();
          },
          { injector: this.injector },
        );
      }
    }
  }
}
