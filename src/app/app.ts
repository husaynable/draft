import { Component } from '@angular/core';
import { RouterOutlet, RouterLink } from '@angular/router';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink],
  template: `
    <nav class="p-4 bg-gray-800 text-white flex gap-4">
      <a routerLink="/" class="hover:text-gray-300">Gameweeks</a>
      <a routerLink="/stats" class="hover:text-gray-300">Statistics</a>
    </nav>
    <main class="p-4">
      <router-outlet />
    </main>
  `,
})
export class App {}
