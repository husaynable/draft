import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBell,
  lucideBellOff,
  lucideBellRing,
  lucideVolume2,
  lucideVolumeX,
} from '@ng-icons/lucide';
import { NotificationService } from '../core/notification.service';

@Component({
  selector: 'app-notification-toggle',
  imports: [NgIcon],
  providers: [
    provideIcons({
      lucideBell,
      lucideBellOff,
      lucideBellRing,
      lucideVolume2,
      lucideVolumeX,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'close()',
  },
  template: `
    <div class="relative">
      <button
        type="button"
        (click)="toggleMenu()"
        [attr.aria-expanded]="menuOpen()"
        aria-label="Настройки уведомлений"
        title="Уведомления о пиках"
        class="ring-offset-background focus-visible:ring-ring hover:bg-accent hover:text-accent-foreground relative inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        @if (notificationService.permission() === 'denied') {
          <ng-icon name="lucideBellOff" class="text-muted-foreground h-[1.2rem] w-[1.2rem]" />
        } @else if (notificationService.isActive()) {
          <ng-icon name="lucideBellRing" class="text-primary h-[1.2rem] w-[1.2rem]" />
          <span
            class="absolute top-2 right-2 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-background"
          ></span>
        } @else {
          <ng-icon name="lucideBell" class="h-[1.2rem] w-[1.2rem]" />
        }
        <span class="sr-only">Уведомления о пиках</span>
      </button>

      @if (menuOpen()) {
        <div
          class="bg-card text-card-foreground absolute right-0 mt-2 w-72 rounded-xl border p-4 shadow-lg z-50 space-y-3"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="space-y-0.5">
              <p class="text-sm font-semibold">Уведомления о пиках</p>
              <p class="text-muted-foreground text-xs">
                @if (notificationService.permission() === 'unsupported') {
                  Браузер не поддерживает уведомления
                } @else if (notificationService.permission() === 'denied') {
                  Заблокированы в настройках браузера
                } @else if (notificationService.isActive() && notificationService.isPushSubscribed()) {
                  Push активен (приходят даже при закрытой вкладке)
                } @else if (notificationService.isActive()) {
                  Активны в браузере, когда вкладка открыта
                } @else {
                  Получайте сигнал, когда соперник выберет игрока
                }
              </p>
            </div>
          </div>

          @if (notificationService.permission() !== 'unsupported') {
            @if (notificationService.isActive()) {
              <button
                type="button"
                (click)="notificationService.disableNotifications()"
                [disabled]="notificationService.busy()"
                class="border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-md border px-3 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-50"
              >
                Отключить уведомления
              </button>
            } @else {
              <button
                type="button"
                (click)="notificationService.enableNotifications()"
                [disabled]="
                  notificationService.busy() || notificationService.permission() === 'denied'
                "
                class="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-md px-3 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-50"
              >
                @if (notificationService.busy()) {
                  Подключение...
                } @else {
                  Включить уведомления
                }
              </button>
            }
          }

          @if (notificationService.error()) {
            <p class="text-destructive text-xs">{{ notificationService.error() }}</p>
          }

          <div class="border-t pt-3 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-xs font-medium">
              <ng-icon
                [name]="notificationService.soundEnabled() ? 'lucideVolume2' : 'lucideVolumeX'"
                class="h-4 w-4 text-muted-foreground"
              />
              <span>Звук при пике соперника</span>
            </div>
            <button
              type="button"
              (click)="notificationService.toggleSound()"
              class="border-input bg-background hover:bg-accent inline-flex h-7 cursor-pointer items-center rounded-md border px-2.5 text-xs font-medium transition-colors"
            >
              {{ notificationService.soundEnabled() ? 'Вкл' : 'Выкл' }}
            </button>
          </div>
        </div>
      }
    </div>
  `,
})
export class NotificationToggleComponent {
  protected readonly notificationService = inject(NotificationService);
  private readonly elementRef = inject(ElementRef<HTMLElement>);

  protected readonly menuOpen = signal(false);

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  close(): void {
    this.menuOpen.set(false);
  }

  onDocumentClick(event: MouseEvent): void {
    if (!this.menuOpen()) return;
    if (!this.elementRef.nativeElement.contains(event.target as Node)) {
      this.menuOpen.set(false);
    }
  }
}
