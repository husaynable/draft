import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-login-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-[calc(100vh-8rem)] items-center justify-center">
      <div class="bg-card w-full max-w-md space-y-8 rounded-xl border p-8 shadow-sm">
        <div class="space-y-2 text-center">
          <h1 class="text-3xl font-bold tracking-tight">Кто вы?</h1>
          <p class="text-muted-foreground text-sm">Выберите свой профиль для продолжения</p>
        </div>

        <div class="grid grid-cols-2 gap-4 pt-4">
          <button
            class="border-muted hover:border-primary hover:bg-muted/50 flex cursor-pointer flex-col items-center justify-center space-y-3 rounded-xl border-2 bg-transparent p-6 transition-all"
            (click)="login('hus')"
          >
            <div
              class="bg-primary/10 text-primary flex h-12 w-12 items-center justify-center rounded-full"
            >
              <span class="text-xl">👤</span>
            </div>
            <span class="font-medium">Husain</span>
          </button>

          <button
            class="border-muted hover:border-primary hover:bg-muted/50 flex cursor-pointer flex-col items-center justify-center space-y-3 rounded-xl border-2 bg-transparent p-6 transition-all"
            (click)="login('saidhus')"
          >
            <div
              class="bg-primary/10 text-primary flex h-12 w-12 items-center justify-center rounded-full"
            >
              <span class="text-xl">👤</span>
            </div>
            <span class="font-medium">Said-Husain</span>
          </button>
        </div>
      </div>
    </div>
  `,
})
export default class LoginPage {
  private readonly authService = inject(AuthService);

  login(user: 'hus' | 'saidhus') {
    this.authService.login(user);
  }
}
