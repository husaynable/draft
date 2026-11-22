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
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RealtimeChannel } from '@supabase/supabase-js';

import { HlmSelectImports } from '@spartan-ng/helm/select';
import { PicksListComponent } from '../components/picks-list.component';
import { PicksFieldComponent } from '../components/picks-field.component';
import { PicksModel } from 'src/server/routes/api/v1/picks';

import { authGuard } from '../core/auth.guard';
import { PicksService } from '../core/picks.service';
import { SupabaseService } from '../core/supabase.service';

export const routeMeta = {
  canActivate: [authGuard],
};

@Component({
  selector: 'app-home',
  imports: [CommonModule, FormsModule, HlmSelectImports, PicksListComponent, PicksFieldComponent],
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
            <span>Error</span>
          </div>
          <div class="text-sm opacity-90">{{ error() }}</div>
        </div>
      }

      <div class="bg-card flex flex-wrap items-end gap-4 rounded-lg border p-4 shadow-sm">
        <div class="flex flex-col space-y-1.5">
          <label
            for="gw-select"
            class="text-sm leading-none font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >Игровая неделя</label
          >
          @if (gameweeks().length === 0 && !loading() && !error()) {
            <div class="text-muted-foreground text-sm italic">Нет данных по игровым неделям.</div>
          } @else {
            <hlm-select
              id="gw-select"
              class="inline-block"
              [ngModel]="selectedGameweek()"
              (ngModelChange)="selectedGameweek.set($event)"
            >
              <hlm-select-trigger class="w-full min-w-50">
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
          }
        </div>

        @if (gameweeks().length > 0) {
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

        @if (isLiveGameweek()) {
          <div class="ml-auto flex items-center gap-2 self-center pt-4 sm:pt-0">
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
      </div>

      @if (loading()) {
        <div class="flex items-center justify-center py-8">
          <div
            class="border-primary h-8 w-8 animate-spin rounded-full border-4 border-t-transparent"
          ></div>
        </div>
      } @else {
        <div class="mb-4 flex justify-end">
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

  isLiveGameweek = computed(() => this.picks().some((p) => p.is_live === true));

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

  viewMode = signal<'list' | 'field'>('list');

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
        return this.positionOrder(a.position || '') - this.positionOrder(b.position || '');
      } else if (option === 'pick_order') {
        return (a.pick_order || 999) - (b.pick_order || 999);
      } else if (option === 'price') {
        return (b.price || 0) - (a.price || 0);
      } else {
        const posDiff = this.positionOrder(a.position || '') - this.positionOrder(b.position || '');
        if (posDiff !== 0) return posDiff;
        return (b.points ?? 0) - (a.points ?? 0);
      }
    });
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
