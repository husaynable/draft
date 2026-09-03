import { Component, inject, Injector, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { RouterModule } from '@angular/router';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { ThemeToggleComponent } from './components/theme-toggle.component';
import { AuthService } from './core/auth.service';
import { DraftService } from './core/draft.service';
import { StartGameweekModalComponent } from './components/start-gameweek-modal.component';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterModule, ThemeToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header
      class="bg-background/95 supports-backdrop-filter:bg-background/60 sticky top-0 z-50 w-full border-b backdrop-blur"
    >
      <div class="container flex h-14 items-center justify-between">
        <div class="mr-4 flex">
          <a routerLink="/" class="mr-6 flex items-center space-x-2">
            <span class="font-bold sm:inline-block">EPL Fantasy Draft</span>
          </a>
          <nav class="flex items-center space-x-6 text-sm font-medium">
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
        <div class="flex items-center justify-end space-x-4">
          @if (authService.currentUser()) {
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
                (click)="authService.logout()"
              >
                Выйти
              </button>
            </div>
          }
          <app-theme-toggle />
        </div>
      </div>
    </header>
    <main class="container py-6">
      <router-outlet />
    </main>
  `,
})
export class App implements OnInit {
  protected readonly authService = inject(AuthService);
  protected readonly draftService = inject(DraftService);
  private overlay = inject(Overlay);
  private overlayRef: OverlayRef | null = null;

  ngOnInit() {
    if (this.authService.currentUser()) {
      this.draftService.fetchState();
    }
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
