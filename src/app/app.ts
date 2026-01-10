import { Component } from '@angular/core';
import { RouterOutlet, RouterLink, RouterModule } from '@angular/router';
import { ThemeToggleComponent } from './components/theme-toggle.component';
import { LucideAngularModule, Moon, Sun } from 'lucide-angular';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterModule, ThemeToggleComponent, LucideAngularModule],
  template: `
    <header class="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60">
      <div class="container flex h-14 items-center justify-between">
        <div class="mr-4 flex">
          <a routerLink="/" class="mr-6 flex items-center space-x-2">
            <span class="font-bold sm:inline-block">EPL Fantasy Draft</span>
          </a>
          <nav class="flex items-center space-x-6 text-sm font-medium">
            <a routerLink="/" class="transition-colors hover:text-foreground/80 text-foreground/60" routerLinkActive="text-foreground/80" [routerLinkActiveOptions]="{exact: true}">Gameweeks</a>
            <a routerLink="/stats" class="transition-colors hover:text-foreground/80 text-foreground/60" routerLinkActive="text-foreground/80">Statistics</a>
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
export class App {}
