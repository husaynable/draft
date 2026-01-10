import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ThemeService } from '../core/theme.service';
import { LucideAngularModule, Moon, Sun } from 'lucide-angular';

@Component({
  selector: 'app-theme-toggle',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    <button
      (click)="themeService.toggleTheme()"
      class="inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 hover:bg-accent hover:text-accent-foreground h-10 w-10"
    >
      @if (themeService.theme() === 'dark') {
        <lucide-icon name="sun" class="h-[1.2rem] w-[1.2rem]"></lucide-icon>
      } @else {
        <lucide-icon name="moon" class="h-[1.2rem] w-[1.2rem]"></lucide-icon>
      }
      <span class="sr-only">Toggle theme</span>
    </button>
  `
})
export class ThemeToggleComponent {
  themeService = inject(ThemeService);
  
  constructor() {
    // Icons are provided via imports in this updated version if I use pick there.
    // However, for standalone components, we often do:
    // imports: [LucideAngularModule.pick({ Moon, Sun })]
  }
}
