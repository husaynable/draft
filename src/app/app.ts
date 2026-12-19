import {
  Component,
  DestroyRef,
  inject,
  Injector,
  signal,
  computed,
  effect,
  ChangeDetectionStrategy,
} from '@angular/core';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMenu, lucideMic, lucideX } from '@ng-icons/lucide';
import { ThemeToggleComponent } from './components/theme-toggle.component';
import { NotificationToggleComponent } from './components/notification-toggle.component';
import { PickToastContainerComponent } from './components/pick-toast-container.component';
import { VoiceChatBarComponent } from './components/voice-chat-bar.component';
import { AuthService } from './core/auth.service';
import { DraftService } from './core/draft.service';
import { NotificationService } from './core/notification.service';
import { VoiceChatService } from './core/voice-chat.service';
import { StartGameweekModalComponent } from './components/start-gameweek-modal.component';
@Component({
  selector: 'app-root',
  imports: [
    RouterModule,
    ThemeToggleComponent,
    NotificationToggleComponent,
    PickToastContainerComponent,
    VoiceChatBarComponent,
    NgIcon,
  ],
  providers: [provideIcons({ lucideMenu, lucideMic, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeMobileMenu()' },
  template: `
    @if (mobileMenuOpen()) {
      <!-- Прозрачный фон: закрытие меню по клику вне шапки -->
      <div class="fixed inset-0 z-40 md:hidden" (click)="closeMobileMenu()" aria-hidden="true"></div>
    }
    <header
      class="bg-background/95 supports-backdrop-filter:bg-background/60 sticky top-0 z-50 w-full border-b backdrop-blur"
    >
      <div class="container flex h-14 items-center justify-between">
        <div class="flex min-w-0 items-center">
          <!-- Кнопка мобильного меню (бургер) -->
          <button
            type="button"
            (click)="toggleMobileMenu()"
            class="hover:bg-accent hover:text-accent-foreground -ml-2 mr-1 inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors md:hidden"
            [attr.aria-expanded]="mobileMenuOpen()"
            aria-controls="mobile-nav"
          >
            <ng-icon [name]="mobileMenuOpen() ? 'lucideX' : 'lucideMenu'" class="h-5 w-5" />
            <span class="sr-only">Меню</span>
          </button>

          <a
            routerLink="/"
            class="mr-2 flex min-w-0 items-center space-x-2 whitespace-nowrap sm:mr-6 md:mr-6"
            (click)="closeMobileMenu()"
          >
            <span class="font-bold">EPL Fantasy Draft</span>
          </a>

          <nav class="hidden items-center space-x-6 text-sm font-medium md:flex">
            <a
              routerLink="/"
              class="hover:text-foreground/80 text-foreground/60 transition-colors"
              routerLinkActive="text-foreground/80"
              [routerLinkActiveOptions]="{ exact: true }"
              >Игровые недели</a
            >
            <a
              routerLink="/stats"
              class="hover:text-foreground/80 text-foreground/60 transition-colors"
              routerLinkActive="text-foreground/80"
              >Статистика</a
            >
            <a
              routerLink="/players"
              class="hover:text-foreground/80 text-foreground/60 transition-colors"
              routerLinkActive="text-foreground/80"
              >Игроки FPL</a
            >
          </nav>
        </div>

        <div class="flex shrink-0 items-center justify-end space-x-2 sm:space-x-4">
          @if (authService.currentUser()) {
            <!-- Кнопка драфта: всегда на виду, на мобилке — кроме самой страницы драфта -->
            @if (showDraftButton()) {
              <a
                routerLink="/draft"
                (click)="closeMobileMenu()"
                class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none md:hidden"
              >
                <span class="sm:hidden">Драфт</span>
                <span class="hidden sm:inline">Перейти к драфту</span>
              </a>
            }

            <!-- Действия драфта и профиль: на десктопе; на мобилке профиль живёт в бургер-меню -->
            <div class="hidden items-center space-x-4 md:flex">
              @if (draftService.state().isActive) {
                <a
                  routerLink="/draft"
                  class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
                >
                  Перейти к драфту
                </a>
              } @else {
                <button
                  (click)="openStartDraftModal()"
                  class="ring-offset-background focus-visible:ring-ring border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-9 items-center justify-center rounded-md border px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
                >
                  Начать новый драфт
                </button>
              }
              <div class="flex items-center space-x-2">
                <span class="text-sm font-medium"
                  >👤 {{ authService.currentUser() === 'hus' ? 'Husain' : 'Said-Husain' }}</span
                >
                <button
                  class="text-muted-foreground hover:text-foreground cursor-pointer text-xs font-medium underline-offset-4 transition-colors hover:underline"
                  (click)="logout()"
                >
                  Выйти
                </button>
              </div>
            </div>
            <button
              type="button"
              (click)="toggleGlobalVoice()"
              [attr.aria-pressed]="voiceService.isJoined()"
              [attr.aria-label]="
                voiceService.isJoined() ? 'Выйти из голосового чата' : 'Войти в голосовой чат'
              "
              [title]="
                voiceService.isJoined()
                  ? 'Выйти из голосового чата'
                  : voiceService.opponentInVoice()
                    ? 'Соперник ждёт в голосовом чате — нажмите, чтобы войти'
                    : 'Голосовой чат'
              "
              class="relative inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-semibold transition-colors sm:px-2.5"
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
              [class.border-transparent]="
                !voiceService.isJoined() && !voiceService.opponentInVoice()
              "
              [class.hover:bg-accent]="!voiceService.isJoined() && !voiceService.opponentInVoice()"
              [class.hover:text-accent-foreground]="
                !voiceService.isJoined() && !voiceService.opponentInVoice()
              "
            >
              <ng-icon name="lucideMic" class="size-4" />
              <span class="hidden lg:inline">
                {{ voiceService.isJoined() ? 'В голосе' : 'Голос' }}
              </span>
              @if (!voiceService.isJoined() && voiceService.opponentInVoice()) {
                <span class="relative flex size-2">
                  <span
                    class="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75"
                  ></span>
                  <span class="relative inline-flex size-2 rounded-full bg-emerald-500"></span>
                </span>
              }
            </button>
            <app-notification-toggle />
          }
          <app-theme-toggle />
        </div>
      </div>

      <!-- Глобальная панель голосового чата: активна на всех страницах -->
      @if (authService.currentUser(); as currentUser) {
        <app-voice-chat-bar [currentUser]="currentUser" />
      }

      <!-- Мобильное меню -->
      @if (mobileMenuOpen()) {
        <div
          id="mobile-nav"
          class="absolute inset-x-0 top-full z-50 border-b bg-background/95 shadow-lg backdrop-blur md:hidden"
        >
          <nav class="container flex flex-col gap-1 py-4">
            @if (authService.currentUser() && !draftService.state().isActive) {
              <button
                (click)="closeMobileMenu(); openStartDraftModal()"
                class="ring-offset-background focus-visible:ring-ring border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-10 w-full items-center justify-center rounded-md border px-3 text-sm font-medium transition-colors"
              >
                Начать новый драфт
              </button>
              <div class="my-3 border-t"></div>
            }

            <a
              routerLink="/"
              (click)="closeMobileMenu()"
              routerLinkActive="bg-accent text-foreground font-semibold"
              [routerLinkActiveOptions]="{ exact: true }"
              class="hover:bg-accent hover:text-foreground rounded-md px-2 py-2.5 text-sm font-medium text-foreground/60 transition-colors"
            >
              Игровые недели
            </a>
            <a
              routerLink="/stats"
              (click)="closeMobileMenu()"
              routerLinkActive="bg-accent text-foreground font-semibold"
              class="hover:bg-accent hover:text-foreground rounded-md px-2 py-2.5 text-sm font-medium text-foreground/60 transition-colors"
            >
              Статистика
            </a>
            <a
              routerLink="/players"
              (click)="closeMobileMenu()"
              routerLinkActive="bg-accent text-foreground font-semibold"
              class="hover:bg-accent hover:text-foreground rounded-md px-2 py-2.5 text-sm font-medium text-foreground/60 transition-colors"
            >
              Игроки FPL
            </a>

            @if (authService.currentUser()) {
              <div class="my-3 border-t"></div>
              <div class="flex items-center justify-between px-2">
                <span class="text-sm font-medium"
                  >👤 {{ authService.currentUser() === 'hus' ? 'Husain' : 'Said-Husain' }}</span
                >
                <button
                  class="text-muted-foreground hover:text-foreground cursor-pointer text-xs font-medium underline-offset-4 transition-colors hover:underline"
                  (click)="closeMobileMenu(); logout()"
                >
                  Выйти
                </button>
              </div>
            }
          </nav>
        </div>
      }
    </header>
    <main class="container py-6">
      <router-outlet />
    </main>
    <app-pick-toast-container />
  `,
})
export class App {
  protected readonly authService = inject(AuthService);
  protected readonly draftService = inject(DraftService);
  protected readonly voiceService = inject(VoiceChatService);
  private readonly notificationService = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly overlay = inject(Overlay);
  private readonly destroyRef = inject(DestroyRef);
  private overlayRef: OverlayRef | null = null;

  protected readonly mobileMenuOpen = signal(false);

  /** Реактивный текущий URL (роутер не является сигналом, поэтому мостимся через toSignal) */
  private currentUrl = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** Кнопка «Перейти к драфту» видна, когда драфт активен и мы не на его странице */
  protected readonly showDraftButton = computed(
    () => this.draftService.state().isActive && !this.currentUrl().startsWith('/draft'),
  );

  constructor() {
    effect(() => {
      const user = this.authService.currentUser();
      if (user) {
        this.draftService.fetchState();
        this.draftService.listenForPicks();
        void this.notificationService.syncForUser(user);
        this.voiceService.watchRoom(user);
      } else {
        this.draftService.unsubscribeFromPicks();
        void this.notificationService.syncForUser(null);
        this.voiceService.leaveAndUnwatch();
      }
    });
    this.destroyRef.onDestroy(() => {
      this.overlayRef?.dispose();
      this.overlayRef = null;
      this.voiceService.leaveAndUnwatch();
    });
  }

  toggleGlobalVoice() {
    const user = this.authService.currentUser();
    if (!user) return;
    if (this.voiceService.isJoined()) {
      this.voiceService.leave();
    } else {
      void this.voiceService.join(user);
    }
  }

  logout() {
    this.voiceService.leaveAndUnwatch();
    void this.notificationService.unsubscribeOnLogout();
    this.authService.logout();
  }

  toggleMobileMenu() {
    this.mobileMenuOpen.update((open) => !open);
  }

  closeMobileMenu() {
    this.mobileMenuOpen.set(false);
  }

  openStartDraftModal() {
    if (this.overlayRef) {
      this.overlayRef.dispose();
    }
    this.overlayRef = this.overlay.create({
      hasBackdrop: true,
      backdropClass: 'cdk-overlay-dark-backdrop',
      positionStrategy: this.overlay.position().global().centerHorizontally().centerVertically(),
    });

    this.overlayRef.backdropClick().subscribe(() => {
      this.overlayRef?.dispose();
      this.overlayRef = null;
    });

    const injector = Injector.create({
      providers: [{ provide: OverlayRef, useValue: this.overlayRef }],
    });

    this.overlayRef.attach(new ComponentPortal(StartGameweekModalComponent, undefined, injector));
  }
}
