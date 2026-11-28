import {
  Component,
  computed,
  DestroyRef,
  inject,
  PLATFORM_ID,
  signal,
  effect,
  ChangeDetectionStrategy,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RealtimeChannel } from '@supabase/supabase-js';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight } from '@ng-icons/lucide';

import { HlmSelectImports } from '@spartan-ng/helm/select';
import { PicksListComponent } from '../components/picks-list.component';
import { PicksFieldComponent } from '../components/picks-field.component';
import {
  PicksViewMode,
  ViewModeToggleComponent,
  readStoredViewMode,
  saveStoredViewMode,
} from '../components/view-mode-toggle.component';
import { PicksModel } from 'src/server/routes/api/v1/picks';

import { authGuard } from '../core/auth.guard';
import { PicksService } from '../core/picks.service';
import { SupabaseService } from '../core/supabase.service';
import { getPositionOrder } from '../core/positions';

export const routeMeta = {
  canActivate: [authGuard],
};

@Component({
  selector: 'app-home',
  imports: [
    FormsModule,
    HlmSelectImports,
    NgIcon,
    PicksListComponent,
    PicksFieldComponent,
    ViewModeToggleComponent,
  ],
  providers: [provideIcons({ lucideChevronLeft, lucideChevronRight })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <div class="flex flex-col gap-2">
        <h1 class="text-3xl font-bold tracking-tight">Результаты игровых недель</h1>
        <p class="text-muted-foreground">
          Просматривайте подробную разбивку очков и выборов по каждой игровой неделе.
        </p>
      </div>

      @if (error()) {
        <div
          class="border-destructive/50 bg-destructive/10 text-destructive rounded-lg border p-4"
          role="alert"
        >
          <div class="flex items-center gap-2 font-semibold">
            <span>Ошибка</span>
          </div>
          <div class="text-sm opacity-90">{{ error() }}</div>
        </div>
      }

      <div class="bg-card flex flex-wrap items-end gap-4 rounded-xl border p-4 shadow-sm">
        <div class="flex flex-col space-y-1.5">
          <label
            for="gw-select"
            class="text-sm leading-none font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >Игровая неделя</label
          >
          @if (gameweeks().length === 0 && !loading() && !error()) {
            <div class="text-muted-foreground text-sm italic">Нет данных по игровым неделям.</div>
          } @else {
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                (click)="stepGameweek(1)"
                [disabled]="!canGoOlderGw()"
                aria-label="Предыдущая игровая неделя"
                title="Предыдущая неделя"
                class="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors disabled:pointer-events-none disabled:opacity-40"
              >
                <ng-icon name="lucideChevronLeft" class="h-4 w-4" />
              </button>

              <hlm-select
                id="gw-select"
                class="inline-block"
                [ngModel]="selectedGameweek()"
                (ngModelChange)="selectedGameweek.set($event)"
              >
                <hlm-select-trigger class="w-full min-w-44">
                  <hlm-select-value />
                </hlm-select-trigger>
                <hlm-select-content *hlmSelectPortal>
                  <hlm-select-group>
                    @for (gw of gameweeks(); track gw) {
                      <hlm-select-item [value]="gw">Игровая неделя {{ gw }}</hlm-select-item>
                    }
                  </hlm-select-group>
                </hlm-select-content>
              </hlm-select>

              <button
                type="button"
                (click)="stepGameweek(-1)"
                [disabled]="!canGoNewerGw()"
                aria-label="Следующая игровая неделя"
                title="Следующая неделя"
                class="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors disabled:pointer-events-none disabled:opacity-40"
              >
                <ng-icon name="lucideChevronRight" class="h-4 w-4" />
              </button>
            </div>
          }
        </div>

        @if (gameweeks().length > 0 && viewMode() === 'list') {
          <div class="flex flex-col space-y-1.5">
            <label
              for="sort-select"
              class="text-sm leading-none font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
              >Сортировать по</label
            >
            <hlm-select
              id="sort-select"
              class="inline-block"
              [ngModel]="sortOption()"
              (ngModelChange)="sortOption.set($event)"
            >
              <hlm-select-trigger class="w-full min-w-45">
                <hlm-select-value />
              </hlm-select-trigger>
              <hlm-select-content *hlmSelectPortal>
                <hlm-select-group>
                  <hlm-select-item value="position">Позиция</hlm-select-item>
                  <hlm-select-item value="points">Очки</hlm-select-item>
                  <hlm-select-item value="pick_order">Порядок выбора</hlm-select-item>
                  <hlm-select-item value="price">Цена</hlm-select-item>
                </hlm-select-group>
              </hlm-select-content>
            </hlm-select>
          </div>
        }

        <div class="ml-auto flex flex-wrap items-center gap-3 self-end">
          @if (isLiveGameweek()) {
            <div class="flex items-center gap-2">
              <span
                class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
              >
                <span class="relative flex h-2 w-2">
                  <span
                    class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"
                  ></span>
                  <span class="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
                </span>
                LIVE
              </span>
              @if (liveUpdatedLabel()) {
                <span class="text-muted-foreground text-xs">
                  Обновлено {{ liveUpdatedLabel() }}
                </span>
              }
            </div>
          }

          <app-view-mode-toggle [(mode)]="viewMode" />
        </div>
      </div>

      @if (loading()) {
        <div class="flex items-center justify-center py-8">
          <div
            class="border-primary h-8 w-8 animate-spin rounded-full border-4 border-t-transparent"
          ></div>
        </div>
      } @else {
        @if (picks().length > 0) {
          <!-- Head-to-Head Matchday Scoreboard -->
          <div class="bg-card text-card-foreground rounded-xl border p-4 shadow-sm sm:p-5">
            <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
              <div class="min-w-0">
                <div class="text-xs font-semibold text-red-600 sm:text-sm dark:text-red-400">
                  Хусайн
                </div>
                <div class="mt-0.5 flex items-baseline gap-2">
                  <span class="text-3xl font-extrabold tracking-tight tabular-nums sm:text-4xl">
                    {{ hasAnyPoints() ? myTotalPoints() : '—' }}
                  </span>
                  <span class="text-muted-foreground hidden text-xs tabular-nums sm:inline">
                    £{{ myTotalPrice() }}m
                  </span>
                </div>
              </div>

              <div class="flex flex-col items-center gap-1 text-center">
                <span class="text-muted-foreground text-[11px] font-semibold uppercase tracking-wide">
                  GW {{ selectedGameweek() }}
                </span>
                @if (!hasAnyPoints()) {
                  <span
                    class="bg-muted text-muted-foreground rounded-full px-2.5 py-0.5 text-xs font-medium"
                  >
                    Нет очков
                  </span>
                } @else if (pointsDiff() > 0) {
                  <span
                    class="rounded-full bg-red-500/12 px-2.5 py-0.5 text-xs font-semibold text-red-700 tabular-nums dark:text-red-300"
                  >
                    Хусайн +{{ pointsDiff() }}
                  </span>
                } @else if (pointsDiff() < 0) {
                  <span
                    class="rounded-full bg-blue-500/12 px-2.5 py-0.5 text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-300"
                  >
                    Сайд-Хусайн +{{ -pointsDiff() }}
                  </span>
                } @else {
                  <span
                    class="bg-muted text-muted-foreground rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  >
                    Ничья
                  </span>
                }
              </div>

              <div class="min-w-0 text-right">
                <div class="text-xs font-semibold text-blue-600 sm:text-sm dark:text-blue-400">
                  Сайд-Хусайн
                </div>
                <div class="mt-0.5 flex items-baseline justify-end gap-2">
                  <span class="text-muted-foreground hidden text-xs tabular-nums sm:inline">
                    £{{ brotherTotalPrice() }}m
                  </span>
                  <span class="text-3xl font-extrabold tracking-tight tabular-nums sm:text-4xl">
                    {{ hasAnyPoints() ? brotherTotalPoints() : '—' }}
                  </span>
                </div>
              </div>
            </div>

            @if (hasAnyPoints()) {
              <div class="bg-muted mt-3 flex h-1.5 w-full overflow-hidden rounded-full">
                <div
                  class="bg-red-500 transition-all duration-300"
                  [style.width.%]="husScoreShare()"
                ></div>
                <div
                  class="bg-blue-500 transition-all duration-300"
                  [style.width.%]="100 - husScoreShare()"
                ></div>
              </div>
            }
          </div>
        }

        <div class="grid gap-6 md:grid-cols-2">
          <!-- Husain Team -->
          @if (viewMode() === 'list') {
            <app-picks-list
              title="Команда Хусайна"
              variant="red"
              [totalPoints]="myTotalPoints()"
              [totalPrice]="myTotalPrice()"
              [picks]="myTeam()"
            />
          } @else {
            <app-picks-field
              title="Команда Хусайна"
              variant="red"
              [totalPoints]="myTotalPoints()"
              [totalPrice]="myTotalPrice()"
              [picks]="myTeam()"
            />
          }

          <!-- Said-Husain Team -->
          @if (viewMode() === 'list') {
            <app-picks-list
              title="Команда Сайда-Хусайна"
              variant="blue"
              [totalPoints]="brotherTotalPoints()"
              [totalPrice]="brotherTotalPrice()"
              [picks]="brotherTeam()"
            />
          } @else {
            <app-picks-field
              title="Команда Сайда-Хусайна"
              variant="blue"
              [totalPoints]="brotherTotalPoints()"
              [totalPrice]="brotherTotalPrice()"
              [picks]="brotherTeam()"
            />
          }
        </div>
      }
    </div>
  `,
})
export default class IndexPage {
  private readonly picksService = inject(PicksService);
  private readonly supabaseService = inject(SupabaseService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private liveChannel: RealtimeChannel | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  gameweeks = signal<number[]>([]);
  selectedGameweek = signal<number | null>(null);
  picks = signal<PicksModel[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);
  sortOption = signal<'position' | 'points' | 'pick_order' | 'price'>('position');
  viewMode = signal<PicksViewMode>(readStoredViewMode(this.isBrowser));

  selectedGwIndex = computed(() => {
    const gw = this.selectedGameweek();
    return gw === null ? -1 : this.gameweeks().indexOf(gw);
  });

  canGoOlderGw = computed(() => {
    const idx = this.selectedGwIndex();
    return idx >= 0 && idx < this.gameweeks().length - 1;
  });

  canGoNewerGw = computed(() => this.selectedGwIndex() > 0);

  isLiveGameweek = computed(() => this.picks().some((p) => p.is_live === true));

  hasAnyPoints = computed(() =>
    this.picks().some((p) => p.points !== null && p.points !== undefined),
  );

  liveUpdatedLabel = computed(() => {
    let latestIso: string | null = null;
    for (const pick of this.picks()) {
      if (pick.live_updated_at && (!latestIso || pick.live_updated_at > latestIso)) {
        latestIso = pick.live_updated_at;
      }
    }
    if (!latestIso) return null;
    try {
      return new Intl.DateTimeFormat('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(latestIso));
    } catch {
      return null;
    }
  });

  myTeam = computed(() =>
    this.sortPicks(this.picks().filter((p) => p.owner?.toLowerCase() === 'hus')),
  );

  brotherTeam = computed(() =>
    this.sortPicks(this.picks().filter((p) => p.owner?.toLowerCase() === 'saidhus')),
  );

  myTotalPoints = computed(() => this.myTeam().reduce((sum, p) => sum + (p.points ?? 0), 0));
  brotherTotalPoints = computed(() =>
    this.brotherTeam().reduce((sum, p) => sum + (p.points ?? 0), 0),
  );
  pointsDiff = computed(() => this.myTotalPoints() - this.brotherTotalPoints());

  husScoreShare = computed(() => {
    const hus = Math.max(0, this.myTotalPoints());
    const said = Math.max(0, this.brotherTotalPoints());
    const sum = hus + said;
    if (sum === 0) return 50;
    return Number(((hus / sum) * 100).toFixed(1));
  });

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

  constructor() {
    this.fetchGameweeks();

    effect(() => {
      saveStoredViewMode(this.isBrowser, this.viewMode());
    });

    effect(() => {
      const gw = this.selectedGameweek();
      this.teardownLiveSubscription();
      if (gw) {
        void this.fetchPicks(gw);
        this.subscribeToLivePoints(gw);
      }
    });

    this.destroyRef.onDestroy(() => {
      this.teardownLiveSubscription();
    });
  }

  stepGameweek(deltaIndex: number) {
    const idx = this.selectedGwIndex();
    const list = this.gameweeks();
    const nextIdx = idx + deltaIndex;
    if (idx >= 0 && nextIdx >= 0 && nextIdx < list.length) {
      this.selectedGameweek.set(list[nextIdx]);
    }
  }

  async fetchGameweeks() {
    try {
      const uniqueGws = await this.picksService.getGameweeks();
      this.gameweeks.set(uniqueGws);
      if (uniqueGws.length > 0 && !this.selectedGameweek()) {
        this.selectedGameweek.set(uniqueGws[0]);
      }
    } catch (e) {
      console.error('Error fetching gameweeks:', e);
      this.error.set((e instanceof Error && e.message) || 'Failed to fetch gameweeks');
    }
  }

  async fetchPicks(gw: number, options?: { silent?: boolean }) {
    const silent = options?.silent ?? false;
    if (!silent) {
      this.loading.set(true);
    }
    this.error.set(null);
    try {
      const data = await this.picksService.getPicks(gw);
      if (this.selectedGameweek() === gw) {
        this.picks.set(data);
      }
    } catch (e) {
      console.error('Error fetching picks:', e);
      if (!silent) {
        this.error.set(e instanceof Error ? e.message : 'Failed to fetch picks');
      }
    } finally {
      if (!silent) {
        this.loading.set(false);
      }
    }
  }

  private subscribeToLivePoints(gw: number) {
    if (!this.isBrowser) return;

    this.liveChannel = this.supabaseService.supabase
      .channel(`live-points-gw-${gw}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'live_pick_points',
          filter: `gameweek=eq.${gw}`,
        },
        () => {
          if (this.refreshTimer) {
            clearTimeout(this.refreshTimer);
          }
          // Debounce batch upserts from a single poll cycle into one API refresh
          this.refreshTimer = setTimeout(() => {
            void this.fetchPicks(gw, { silent: true });
          }, 300);
        },
      )
      .subscribe();
  }

  private teardownLiveSubscription() {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.liveChannel) {
      void this.supabaseService.supabase.removeChannel(this.liveChannel);
      this.liveChannel = null;
    }
  }

  private sortPicks(picks: PicksModel[]) {
    const sorted = [...picks];
    const option = this.sortOption();
    return sorted.sort((a, b) => {
      if (option === 'points') {
        const pointDiff = (b.points ?? 0) - (a.points ?? 0);
        if (pointDiff !== 0) return pointDiff;
        return getPositionOrder(a.position) - getPositionOrder(b.position);
      } else if (option === 'pick_order') {
        return (a.pick_order || 999) - (b.pick_order || 999);
      } else if (option === 'price') {
        return (b.price || 0) - (a.price || 0);
      } else {
        const posDiff = getPositionOrder(a.position) - getPositionOrder(b.position);
        if (posDiff !== 0) return posDiff;
        return (b.points ?? 0) - (a.points ?? 0);
      }
    });
  }
}
