import { Component, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ThemeToggleComponent } from './components/theme-toggle.component';
import { AuthService } from './core/auth.service';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterModule, ThemeToggleComponent],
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
          </nav>
        </div>
        <div class="flex items-center justify-end space-x-4">
          @if (authService.currentUser()) {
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
export class App {
  protected readonly authService = inject(AuthService);
}
