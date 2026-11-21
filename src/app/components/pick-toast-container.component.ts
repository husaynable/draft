import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBellRing, lucideX } from '@ng-icons/lucide';
import { NotificationService, PickToast } from '../core/notification.service';

@Component({
  selector: 'app-pick-toast-container',
  imports: [NgIcon],
  providers: [provideIcons({ lucideBellRing, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (notificationService.toasts().length > 0) {
      <div
        class="fixed right-4 bottom-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5"
        aria-live="polite"
      >
        @for (toast of notificationService.toasts(); track toast.id) {
          <div
            role="status"
            class="bg-card text-card-foreground flex items-start gap-3 rounded-xl border border-l-4 p-4 shadow-lg transition-all"
            [class.border-l-red-500]="toast.owner === 'hus'"
            [class.border-l-blue-500]="toast.owner === 'saidhus'"
          >
            <div
              class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
              [class.bg-red-500/10]="toast.owner === 'hus'"
              [class.text-red-600]="toast.owner === 'hus'"
              [class.dark:text-red-400]="toast.owner === 'hus'"
              [class.bg-blue-500/10]="toast.owner === 'saidhus'"
              [class.text-blue-600]="toast.owner === 'saidhus'"
              [class.dark:text-blue-400]="toast.owner === 'saidhus'"
            >
              <ng-icon name="lucideBellRing" class="h-4 w-4" />
            </div>

            <button
              type="button"
              (click)="openDraft(toast)"
              class="min-w-0 flex-1 cursor-pointer text-left"
            >
              <p class="text-sm font-semibold leading-snug">
                @if (toast.isDraftComplete) {
                  {{ toast.ownerDisplayName }} завершил драфт!
                } @else {
                  {{ toast.ownerDisplayName }} сделал пик — ваша очередь!
                }
              </p>
              <p class="text-muted-foreground mt-1 text-xs">
                <span class="text-foreground font-medium">{{ toast.player }}</span>
                ({{ toast.club }}, {{ toast.position }}) • £{{ toast.price }}m
              </p>
            </button>

            <button
              type="button"
              (click)="notificationService.dismissToast(toast.id)"
              aria-label="Закрыть уведомление"
              class="text-muted-foreground hover:text-foreground inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors"
            >
              <ng-icon name="lucideX" class="h-4 w-4" />
            </button>
          </div>
        }
      </div>
    }
  `,
})
export class PickToastContainerComponent {
  protected readonly notificationService = inject(NotificationService);
  private readonly router = inject(Router);

  openDraft(toast: PickToast): void {
    this.notificationService.dismissToast(toast.id);
    void this.router.navigate(['/draft']);
  }
}
