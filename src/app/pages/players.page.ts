import {
  Component,
  inject,
  signal,
  computed,
  OnInit,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { forkJoin } from 'rxjs';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideSearch,
  lucideCopy,
  lucideCheck,
  lucideX,
  lucideUser,
  lucideSparkles,
  lucideArrowUpDown,
  lucideTrendingUp,
} from '@ng-icons/lucide';
import { authGuard } from '../core/auth.guard';
import {
  PL_MISSING_PHOTO_URL,
  getFallbackPlayerPhotoUrl,
  getFplPlayerPhotoUrl,
} from '../core/player-photo';
import { HlmSelectImports } from '@spartan-ng/helm/select';

export const routeMeta = {
  canActivate: [authGuard],
};

interface FplElement {
  id: number;
  first_name: string;
  second_name: string;
  web_name: string;
  team: number;
  element_type: number;
  now_cost: number;
  photo: string;
  status: string;
}

interface FplTeam {
  id: number;
  name: string;
  short_name: string;
}

interface FplElementType {
  id: number;
  singular_name: string;
  singular_name_short: string;
}

interface FplBootstrapData {
  elements: FplElement[];
  teams: FplTeam[];
  element_types: FplElementType[];
}

interface TmMarketValue {
  market_value_eur: number;
  market_value_m: number;
  formatted: string;
  tm_name: string;
}

type SortOption = 'tm_desc' | 'tm_asc' | 'name_asc' | 'fpl_desc';

function normalizeSearchText(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ø/gi, 'o')
    .replace(/æ/gi, 'ae')
    .replace(/œ/gi, 'oe')
    .replace(/ß/g, 'ss')
    .replace(/đ/gi, 'd')
    .replace(/ł/gi, 'l')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-players',
  imports: [CommonModule, FormsModule, NgIcon, HlmSelectImports],
  providers: [
    provideIcons({
      lucideSearch,
      lucideCopy,
      lucideCheck,
      lucideX,
      lucideUser,
      lucideSparkles,
      lucideArrowUpDown,
      lucideTrendingUp,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6 pb-20">
      <!-- Header -->
      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-3xl font-bold tracking-tight">Поиск игроков с ценами Transfermarkt</h1>
          <span class="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            Сезон 2026/27 • Transfermarkt
          </span>
        </div>
        <p class="text-muted-foreground text-sm sm:text-base">
          Быстрый поиск футболистов с рыночной стоимостью из <strong>Transfermarkt</strong> для драфта. Нажмите на имя игрока или карточку, чтобы скопировать <code class="rounded bg-muted px-1.5 py-0.5 text-xs font-mono font-semibold">fantasy_id</code> в буфер обмена.
        </p>
      </div>

      <!-- Search & Filters Card -->
      <div class="bg-card text-card-foreground rounded-xl border p-4 sm:p-6 shadow-sm space-y-4">
        <!-- Row 1: Search input -->
        <div class="relative w-full">
          <div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
            <ng-icon name="lucideSearch" class="text-muted-foreground h-4 w-4" />
          </div>
          <input
            type="text"
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
            placeholder="Поиск по имени, фамилии или ID игрока (например, Haaland, Palmer, Saka, Wirtz)..."
            class="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-11 w-full rounded-lg border pl-10 pr-10 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          />
          @if (searchQuery()) {
            <button
              type="button"
              (click)="searchQuery.set('')"
              class="text-muted-foreground hover:text-foreground absolute inset-y-0 right-0 flex items-center pr-3"
              title="Очистить поиск"
            >
              <ng-icon name="lucideX" class="h-4 w-4" />
            </button>
          }
        </div>

        <!-- Row 2: Filters and Sorting -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <!-- Position Filter Pills -->
          <div class="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <button
              type="button"
              (click)="selectedPosition.set(null)"
              class="inline-flex h-9 items-center justify-center rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap"
              [class.bg-primary]="selectedPosition() === null"
              [class.text-primary-foreground]="selectedPosition() === null"
              [class.bg-muted]="selectedPosition() !== null"
              [class.text-muted-foreground]="selectedPosition() !== null"
              [class.hover:bg-accent]="selectedPosition() !== null"
            >
              Все амплуа
            </button>
            @for (pos of elementTypes(); track pos.id) {
              <button
                type="button"
                (click)="togglePosition(pos.id)"
                class="inline-flex h-9 items-center justify-center rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap"
                [class.bg-primary]="selectedPosition() === pos.id"
                [class.text-primary-foreground]="selectedPosition() === pos.id"
                [class.bg-muted]="selectedPosition() !== pos.id"
                [class.text-muted-foreground]="selectedPosition() !== pos.id"
                [class.hover:bg-accent]="selectedPosition() !== pos.id"
              >
                {{ pos.singular_name_short }}
              </button>
            }
          </div>

          <!-- Team and Sort Dropdowns -->
          <div class="flex flex-wrap items-center gap-2">
            <!-- Team select -->
            <hlm-select
              class="inline-block"
              [ngModel]="selectedTeam() ?? 0"
              (ngModelChange)="selectedTeam.set($event === 0 ? null : $event)"
            >
              <hlm-select-trigger class="h-9 w-40 text-xs font-medium">
                <hlm-select-value />
              </hlm-select-trigger>
              <hlm-select-content *hlmSelectPortal class="max-h-72 min-w-44">
                <hlm-select-group>
                  <hlm-select-item [value]="0" class="text-xs">Все клубы</hlm-select-item>
                  @for (team of teamsList(); track team.id) {
                    <hlm-select-item [value]="team.id" class="text-xs">
                      {{ team.name }} ({{ team.short_name }})
                    </hlm-select-item>
                  }
                </hlm-select-group>
              </hlm-select-content>
            </hlm-select>

            <!-- Sort select -->
            <hlm-select
              class="inline-block"
              [ngModel]="sortBy()"
              (ngModelChange)="sortBy.set($event)"
            >
              <hlm-select-trigger class="h-9 w-52 text-xs font-medium">
                <hlm-select-value />
              </hlm-select-trigger>
              <hlm-select-content *hlmSelectPortal class="max-h-60 min-w-52">
                <hlm-select-group>
                  <hlm-select-item value="tm_desc" class="text-xs">💰 Transfermarkt (убыв.)</hlm-select-item>
                  <hlm-select-item value="tm_asc" class="text-xs">💰 Transfermarkt (возр.)</hlm-select-item>
                  <hlm-select-item value="name_asc" class="text-xs">🔤 По имени (А-Я)</hlm-select-item>
                  <hlm-select-item value="fpl_desc" class="text-xs">📈 По цене FPL</hlm-select-item>
                </hlm-select-group>
              </hlm-select-content>
            </hlm-select>
          </div>
        </div>

        <!-- Info Bar -->
        <div class="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border">
          <div>
            @if (loading()) {
              <span>Загрузка данных игроков и цен Transfermarkt...</span>
            } @else {
              <span>
                Найдено игроков: <strong class="text-foreground">{{ filteredPlayers().length }}</strong> из {{ allElements().length }}
              </span>
            }
          </div>
          <div class="hidden sm:flex items-center gap-1 text-muted-foreground">
            <ng-icon name="lucideSparkles" class="h-3.5 w-3.5 text-amber-500" />
            <span>Кликните по игроку для копирования fantasy_id</span>
          </div>
        </div>
      </div>

      <!-- Content Area -->
      @if (loading()) {
        <div class="flex flex-col items-center justify-center py-20 space-y-4">
          <div class="border-primary h-10 w-10 animate-spin rounded-full border-4 border-t-transparent"></div>
          <p class="text-muted-foreground text-sm">Загрузка данных игроков Premier League и цен Transfermarkt...</p>
        </div>
      } @else if (error()) {
        <div class="border-destructive/50 bg-destructive/10 text-destructive rounded-lg border p-4">
          <p class="font-semibold">Ошибка загрузки</p>
          <p class="text-sm opacity-90">{{ error() }}</p>
        </div>
      } @else if (filteredPlayers().length === 0) {
        <div class="bg-card rounded-xl border p-12 text-center shadow-sm space-y-3">
          <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <ng-icon name="lucideUser" class="h-6 w-6" />
          </div>
          <h3 class="text-lg font-semibold">Игроки не найдены</h3>
          <p class="text-muted-foreground text-sm max-w-md mx-auto">
            По запросу «<span class="text-foreground font-medium">{{ searchQuery() }}</span>» ничего не найдено. Попробуйте изменить запрос или сбросить фильтры.
          </p>
          <button
            type="button"
            (click)="resetFilters()"
            class="mt-2 inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
          >
            Сбросить фильтры
          </button>
        </div>
      } @else {
        <!-- Players Grid -->
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          @for (player of paginatedPlayers(); track player.id) {
            @let team = getTeam(player.team);
            @let pos = getPosition(player.element_type);
            @let tmPrice = getTmPrice(player.id);
            @let isCopied = copiedPlayerId() === player.id;

            <div
              role="button"
              tabindex="0"
              (click)="copyPlayerId(player)"
              (keydown.enter)="copyPlayerId(player)"
              (keydown.space)="copyPlayerId(player)"
              class="group bg-card text-card-foreground hover:border-primary/60 focus-visible:ring-ring relative flex flex-col justify-between rounded-xl border p-4 shadow-sm transition-all duration-150 cursor-pointer hover:shadow-md active:scale-[0.99] focus-visible:ring-2 focus-visible:outline-none"
              [class.ring-2]="isCopied"
              [class.ring-green-500]="isCopied"
              [class.border-green-500]="isCopied"
            >
              <div class="flex items-start gap-3">
                <!-- Player Photo -->
                <div class="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-muted border border-border">
                  <img
                    [src]="getPlayerPhotoUrl(player.photo)"
                    [alt]="player.web_name"
                    loading="lazy"
                    (error)="onPhotoError($event)"
                    class="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-105"
                  />
                </div>

                <!-- Player Details -->
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-1">
                    <span
                      class="text-base font-bold tracking-tight text-foreground group-hover:text-primary transition-colors truncate"
                      title="Кликните, чтобы скопировать ID"
                    >
                      {{ player.web_name }}
                    </span>

                    <!-- Transfermarkt Badge -->
                    @if (tmPrice) {
                      <span
                        class="shrink-0 inline-flex items-center rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-extrabold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                        title="Рыночная стоимость Transfermarkt"
                      >
                        {{ tmPrice.formatted }}
                      </span>
                    } @else {
                      <span class="shrink-0 text-[11px] text-muted-foreground italic">
                        TM: —
                      </span>
                    }
                  </div>

                  <p class="text-muted-foreground text-xs truncate">
                    {{ player.first_name }} {{ player.second_name }}
                  </p>

                  <div class="mt-2 flex flex-wrap items-center gap-1.5">
                    <!-- Team Badge -->
                    <span class="inline-flex items-center rounded bg-secondary px-1.5 py-0.5 text-[11px] font-semibold text-secondary-foreground">
                      {{ team?.short_name || 'N/A' }}
                    </span>
                    <!-- Position Badge -->
                    <span
                      class="inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold"
                      [class.bg-yellow-500/10]="player.element_type === 1"
                      [class.text-yellow-600]="player.element_type === 1"
                      [class.dark:text-yellow-400]="player.element_type === 1"
                      [class.bg-blue-500/10]="player.element_type === 2"
                      [class.text-blue-600]="player.element_type === 2"
                      [class.dark:text-blue-400]="player.element_type === 2"
                      [class.bg-emerald-500/10]="player.element_type === 3"
                      [class.text-emerald-600]="player.element_type === 3"
                      [class.dark:text-emerald-400]="player.element_type === 3"
                      [class.bg-red-500/10]="player.element_type === 4"
                      [class.text-red-600]="player.element_type === 4"
                      [class.dark:text-red-400]="player.element_type === 4"
                    >
                      {{ pos?.singular_name_short || 'N/A' }}
                    </span>
                    <!-- FPL Price (secondary) -->
                    <span class="text-[11px] font-medium text-muted-foreground" title="Цена в официальном фэнтези АПЛ">
                      FPL: £{{ (player.now_cost / 10).toFixed(1) }}m
                    </span>
                  </div>
                </div>
              </div>

              <!-- Card Footer / Copy Action -->
              <div class="mt-3 pt-3 border-t border-border flex items-center justify-between">
                <div class="flex items-center gap-1.5 text-xs">
                  <span class="text-muted-foreground">ID:</span>
                  <span class="font-mono font-bold text-foreground text-sm bg-muted/70 px-1.5 py-0.5 rounded border border-border/50">
                    {{ player.id }}
                  </span>
                </div>

                <div
                  class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors"
                  [class.bg-green-500/15]="isCopied"
                  [class.text-green-600]="isCopied"
                  [class.dark:text-green-400]="isCopied"
                  [class.text-muted-foreground]="!isCopied"
                  [class.group-hover:text-primary]="!isCopied"
                >
                  @if (isCopied) {
                    <ng-icon name="lucideCheck" class="h-3.5 w-3.5" />
                    <span>Скопирован!</span>
                  } @else {
                    <ng-icon name="lucideCopy" class="h-3.5 w-3.5" />
                    <span>Копировать ID</span>
                  }
                </div>
              </div>
            </div>
          }
        </div>

        <!-- Pagination / Load more -->
        @if (filteredPlayers().length > displayedLimit()) {
          <div class="flex justify-center pt-4">
            <button
              type="button"
              (click)="loadMore()"
              class="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-10 items-center justify-center rounded-md border px-6 text-sm font-medium transition-colors"
            >
              Показать еще (показано {{ displayedLimit() }} из {{ filteredPlayers().length }})
            </button>
          </div>
        }
      }

      <!-- Fixed Toast Notification on Copy -->
      @if (copiedToast()) {
        <div class="fixed bottom-6 right-6 z-50 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div class="bg-foreground text-background flex items-center gap-2 rounded-xl px-4 py-3 shadow-xl text-sm font-medium">
            <ng-icon name="lucideCheck" class="h-4 w-4 text-green-400" />
            <span>{{ copiedToast() }}</span>
          </div>
        </div>
      }
    </div>
  `,
})
export default class PlayersPage implements OnInit {
  private http = inject(HttpClient);

  readonly searchQuery = signal('');
  readonly selectedPosition = signal<number | null>(null);
  readonly selectedTeam = signal<number | null>(null);
  readonly sortBy = signal<SortOption>('tm_desc');
  readonly displayedLimit = signal(36);

  readonly allElements = signal<FplElement[]>([]);
  readonly teams = signal<Map<number, FplTeam>>(new Map());
  readonly teamsList = signal<FplTeam[]>([]);
  readonly elementTypes = signal<FplElementType[]>([]);
  readonly tmPrices = signal<Map<number, TmMarketValue>>(new Map());

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly copiedPlayerId = signal<number | null>(null);
  readonly copiedToast = signal<string | null>(null);

  ngOnInit() {
    forkJoin({
      fpl: this.http.get<FplBootstrapData>('/fpl-bootstrap-static.json'),
      tm: this.http.get<Record<string, TmMarketValue>>('/tm-market-values.json'),
    }).subscribe({
      next: ({ fpl, tm }) => {
        if (fpl.elements) {
          this.allElements.set(fpl.elements);
        }
        if (fpl.teams) {
          this.teamsList.set(fpl.teams);
          const tMap = new Map<number, FplTeam>();
          for (const team of fpl.teams) {
            tMap.set(team.id, team);
          }
          this.teams.set(tMap);
        }
        if (fpl.element_types) {
          this.elementTypes.set(fpl.element_types);
        }
        if (tm) {
          const tmMap = new Map<number, TmMarketValue>();
          for (const [idStr, val] of Object.entries(tm)) {
            tmMap.set(Number(idStr), val);
          }
          this.tmPrices.set(tmMap);
        }
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Error loading players data or TM prices', err);
        this.error.set('Не удалось загрузить данные игроков или стоимости Transfermarkt.');
        this.loading.set(false);
      },
    });
  }

  readonly filteredPlayers = computed(() => {
    const rawQuery = this.searchQuery().trim();
    const query = normalizeSearchText(rawQuery);
    const pos = this.selectedPosition();
    const team = this.selectedTeam();
    const sort = this.sortBy();
    const elements = this.allElements();
    const tm = this.tmPrices();

    // 1. Filter
    const filtered = elements.filter((p) => {
      if (pos !== null && p.element_type !== pos) {
        return false;
      }
      if (team !== null && p.team !== team) {
        return false;
      }
      if (!query) {
        return true;
      }

      const idStr = String(p.id);
      if (idStr === rawQuery) {
        return true;
      }

      const webName = normalizeSearchText(p.web_name);
      const firstName = normalizeSearchText(p.first_name);
      const secondName = normalizeSearchText(p.second_name);
      const fullName = `${firstName} ${secondName}`;

      const tmItem = tm.get(p.id);
      const tmName = tmItem ? normalizeSearchText(tmItem.tm_name) : '';

      return (
        webName.includes(query) ||
        secondName.includes(query) ||
        fullName.includes(query) ||
        firstName.includes(query) ||
        tmName.includes(query)
      );
    });

    // 2. Sort
    return filtered.sort((a, b) => {
      if (sort === 'tm_desc') {
        const valA = tm.get(a.id)?.market_value_eur ?? 0;
        const valB = tm.get(b.id)?.market_value_eur ?? 0;
        if (valB !== valA) return valB - valA;
        return a.web_name.localeCompare(b.web_name);
      }
      if (sort === 'tm_asc') {
        const valA = tm.get(a.id)?.market_value_eur ?? 999999999;
        const valB = tm.get(b.id)?.market_value_eur ?? 999999999;
        if (valA !== valB) return valA - valB;
        return a.web_name.localeCompare(b.web_name);
      }
      if (sort === 'fpl_desc') {
        if (b.now_cost !== a.now_cost) return b.now_cost - a.now_cost;
        return a.web_name.localeCompare(b.web_name);
      }
      return a.web_name.localeCompare(b.web_name);
    });
  });

  readonly paginatedPlayers = computed(() => {
    const limit = this.displayedLimit();
    return this.filteredPlayers().slice(0, limit);
  });

  togglePosition(posId: number) {
    if (this.selectedPosition() === posId) {
      this.selectedPosition.set(null);
    } else {
      this.selectedPosition.set(posId);
    }
  }

  loadMore() {
    this.displayedLimit.update((current) => current + 36);
  }

  resetFilters() {
    this.searchQuery.set('');
    this.selectedPosition.set(null);
    this.selectedTeam.set(null);
    this.sortBy.set('tm_desc');
  }

  getTeam(teamId: number): FplTeam | undefined {
    return this.teams().get(teamId);
  }

  getPosition(typeId: number): FplElementType | undefined {
    return this.elementTypes().find((t) => t.id === typeId);
  }

  getTmPrice(playerId: number): TmMarketValue | undefined {
    return this.tmPrices().get(playerId);
  }

  getPlayerPhotoUrl(photo: string): string {
    return getFplPlayerPhotoUrl(photo);
  }

  onPhotoError(event: Event) {
    const img = event.target as HTMLImageElement;
    if (img.dataset['fallbackTried']) {
      img.src = PL_MISSING_PHOTO_URL;
      return;
    }

    const fallbackUrl = getFallbackPlayerPhotoUrl(img.src);
    if (fallbackUrl) {
      img.dataset['fallbackTried'] = '1';
      img.src = fallbackUrl;
    } else {
      img.src = PL_MISSING_PHOTO_URL;
    }
  }

  async copyPlayerId(player: FplElement) {
    try {
      await navigator.clipboard.writeText(String(player.id));
      this.copiedPlayerId.set(player.id);
      const tm = this.getTmPrice(player.id);
      const priceText = tm ? ` — ${tm.formatted}` : '';
      this.copiedToast.set(`fantasy_id ${player.id} скопирован (${player.web_name}${priceText})`);

      setTimeout(() => {
        if (this.copiedPlayerId() === player.id) {
          this.copiedPlayerId.set(null);
        }
      }, 2000);

      setTimeout(() => {
        this.copiedToast.set(null);
      }, 3000);
    } catch (e) {
      console.error('Failed to copy to clipboard', e);
      prompt('Скопируйте fantasy_id вручную:', String(player.id));
    }
  }
}
