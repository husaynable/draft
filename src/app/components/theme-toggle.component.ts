import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ThemeService } from '../core/theme.service';
import { NgIcon } from '@ng-icons/core';

@Component({
  selector: 'app-theme-toggle',
  standalone: true,
  imports: [CommonModule, NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      (click)="themeService.toggleTheme()"
      class="ring-offset-background focus-visible:ring-ring hover:bg-accent hover:text-accent-foreground inline-flex h-10 w-10 items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
    >
      @if (themeService.theme() === 'dark') {
        <ng-icon name="lucideSun" class="h-[1.2rem] w-[1.2rem]"></ng-icon>
      } @else {
        <ng-icon name="lucideMoon" class="h-[1.2rem] w-[1.2rem]"></ng-icon>
      }
      <span class="sr-only">Toggle theme</span>
    </button>
  `,
})
export class ThemeToggleComponent {
  themeService = inject(ThemeService);

  constructor() {
    // Icons are provided via imports in this updated version if I use pick there.
    // However, for standalone components, we often do:
    // imports: [LucideAngularModule.pick({ Moon, Sun })]
  }
}
