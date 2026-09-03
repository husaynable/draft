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
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideSearch,
  lucideCopy,
  lucideCheck,
  lucideX,
  lucideUser,
  lucideSparkles,
} from '@ng-icons/lucide';
import { authGuard } from '../core/auth.guard';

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

@Component({
  selector: 'app-players',
  imports: [CommonModule, FormsModule, NgIcon],
  providers: [
    provideIcons({
      lucideSearch,
      lucideCopy,
      lucideCheck,
      lucideX,
      lucideUser,
      lucideSparkles,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6 pb-20">
      <!-- Header -->
      <div class="flex flex-col gap-2">
        <div class="flex items-center gap-2">
          <h1 class="text-3xl font-bold tracking-tight">Поиск игроков FPL</h1>
          <span class="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
            Сезон 2026/27
          </span>
        </div>
        <p class="text-muted-foreground text-sm sm:text-base">
          Быстрый поиск по базе Fantasy Premier League. Кликните по имени игрока или его ID, чтобы скопировать <code class="rounded bg-muted px-1.5 py-0.5 text-xs font-mono font-semibold">fantasy_id</code> в буфер обмена.
        </p>
      </div>

      <!-- Search & Filters Card -->
      <div class="bg-card text-card-foreground rounded-xl border p-4 sm:p-6 shadow-sm space-y-4">
        <div class="flex flex-col sm:flex-row gap-3">
          <!-- Search input -->
          <div class="relative flex-1">
            <div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
              <ng-icon name="lucideSearch" class="text-muted-foreground h-4 w-4" />
            </div>
            <input
              type="text"
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
              placeholder="Поиск по имени, фамилии или ID игрока (например, Haaland, Saka, Wirtz)..."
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

          <!-- Position Filter Pills -->
          <div class="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <button
              type="button"
              (click)="selectedPosition.set(null)"
              class="inline-flex h-11 items-center justify-center rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap"
              [class.bg-primary]="selectedPosition() === null"
              [class.text-primary-foreground]="selectedPosition() === null"
              [class.bg-muted]="selectedPosition() !== null"
              [class.text-muted-foreground]="selectedPosition() !== null"
              [class.hover:bg-accent]="selectedPosition() !== null"
            >
              Все
            </button>
            @for (pos of elementTypes(); track pos.id) {
              <button
                type="button"
                (click)="togglePosition(pos.id)"
                class="inline-flex h-11 items-center justify-center rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap"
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
        </div>

        <!-- Info Bar -->
        <div class="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border">
          <div>
            @if (loading()) {
              <span>Загрузка базы данных FPL...</span>
            } @else {
              <span>Найдено игроков: <strong class="text-foreground">{{ filteredPlayers().length }}</strong> из {{ allElements().length }}</span>
            }
          </div>
          <div class="hidden sm:flex items-center gap-1 text-muted-foreground">
            <ng-icon name="lucideSparkles" class="h-3.5 w-3.5 text-amber-500" />
            <span>Нажмите на карточку для копирования fantasy_id</span>
          </div>
        </div>
      </div>

      <!-- Content Area -->
      @if (loading()) {
        <div class="flex flex-col items-center justify-center py-20 space-y-4">
          <div class="border-primary h-10 w-10 animate-spin rounded-full border-4 border-t-transparent"></div>
          <p class="text-muted-foreground text-sm">Загрузка данных игроков Premier League...</p>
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
            По запросу «<span class="text-foreground font-medium">{{ searchQuery() }}</span>» ничего не найдено. Попробуйте изменить поисковый запрос или сбросить фильтры.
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
                  <div class="flex items-center gap-1.5">
                    <span
                      class="text-base font-bold tracking-tight text-foreground group-hover:text-primary transition-colors truncate"
                      title="Кликните, чтобы скопировать ID"
                    >
                      {{ player.web_name }}
                    </span>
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
                    <!-- Price -->
                    <span class="text-[11px] font-medium text-muted-foreground">
                      £{{ (player.now_cost / 10).toFixed(1) }}m
                    </span>
                  </div>
                </div>
              </div>

              <!-- Card Footer / Copy Action -->
              <div class="mt-3 pt-3 border-t border-border flex items-center justify-between">
                <div class="flex items-center gap-1 text-xs">
                  <span class="text-muted-foreground">fantasy_id:</span>
                  <span class="font-mono font-bold text-foreground text-sm bg-muted/60 px-1.5 py-0.5 rounded">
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
                    <span>Копировать</span>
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
  readonly displayedLimit = signal(36);

  readonly allElements = signal<FplElement[]>([]);
  readonly teams = signal<Map<number, FplTeam>>(new Map());
  readonly elementTypes = signal<FplElementType[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly copiedPlayerId = signal<number | null>(null);
  readonly copiedToast = signal<string | null>(null);

  ngOnInit() {
    this.http.get<FplBootstrapData>('/fpl-bootstrap-static.json').subscribe({
      next: (data) => {
        if (data.elements) {
          this.allElements.set(data.elements);
        }
        if (data.teams) {
          const tMap = new Map<number, FplTeam>();
          for (const team of data.teams) {
            tMap.set(team.id, team);
          }
          this.teams.set(tMap);
        }
        if (data.element_types) {
          this.elementTypes.set(data.element_types);
        }
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Error loading bootstrap-static JSON', err);
        this.error.set('Не удалось загрузить файл fpl-bootstrap-static.json.');
        this.loading.set(false);
      },
    });
  }

  readonly filteredPlayers = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const pos = this.selectedPosition();
    const elements = this.allElements();

    if (!query && pos === null) {
      return elements;
    }

    return elements.filter((p) => {
      if (pos !== null && p.element_type !== pos) {
        return false;
      }
      if (!query) {
        return true;
      }

      const idStr = String(p.id);
      if (idStr === query) {
        return true;
      }

      const webName = p.web_name.toLowerCase();
      const firstName = p.first_name.toLowerCase();
      const secondName = p.second_name.toLowerCase();
      const fullName = `${firstName} ${secondName}`;

      return (
        webName.includes(query) ||
        secondName.includes(query) ||
        fullName.includes(query) ||
        firstName.includes(query)
      );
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
  }

  getTeam(teamId: number): FplTeam | undefined {
    return this.teams().get(teamId);
  }

  getPosition(typeId: number): FplElementType | undefined {
    return this.elementTypes().find((t) => t.id === typeId);
  }

  getPlayerPhotoUrl(photo: string): string {
    const photoId = photo.replace('.jpg', '');
    return `https://resources.premierleague.com/premierleague/photos/players/110x140/p${photoId}.png`;
  }

  onPhotoError(event: Event) {
    const img = event.target as HTMLImageElement;
    // Fallback to placeholder avatar if premierleague photo fails to load
    img.src = 'https://resources.premierleague.com/premierleague/photos/players/110x140/Photo-Missing.png';
  }

  async copyPlayerId(player: FplElement) {
    try {
      await navigator.clipboard.writeText(String(player.id));
      this.copiedPlayerId.set(player.id);
      this.copiedToast.set(`fantasy_id ${player.id} (${player.web_name}) скопирован!`);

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
      // Fallback
      prompt('Скопируйте fantasy_id вручную:', String(player.id));
    }
  }
}
