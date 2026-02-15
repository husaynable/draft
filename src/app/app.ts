import { Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ThemeToggleComponent } from './components/theme-toggle.component';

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
        <div class="flex items-center justify-end space-x-2">
          <app-theme-toggle />
        </div>
      </div>
    </header>
    <main class="container py-6">
      <router-outlet />
    </main>
  `,
})
export class App { }
