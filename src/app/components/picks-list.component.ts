import { ChangeDetectionStrategy, Component, input, inject, Injector } from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { PlayerStatsPopoverComponent } from './player-stats-popover.component';
import { PicksModel } from 'src/server/routes/api/v1/picks';

@Component({
  selector: 'app-picks-list',
  imports: [CommonModule, NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-card text-card-foreground rounded-xl border shadow-sm">
      <div class="flex flex-col space-y-1.5 p-6 pb-2">
        <h3
          class="text-2xl leading-none font-semibold tracking-tight"
          [class.text-red-600]="variant() === 'red'"
          [class.dark:text-red-400]="variant() === 'red'"
          [class.text-blue-600]="variant() === 'blue'"
          [class.dark:text-blue-400]="variant() === 'blue'"
        >
          {{ title() }}
        </h3>
        @if (totalPoints() !== null) {
          <div class="flex items-center justify-between pt-2">
            <span class="text-muted-foreground text-sm">Очки</span>
            <span class="text-2xl font-bold">{{ totalPoints() }}</span>
          </div>
        }
        <div class="flex items-center justify-between">
          <span class="text-muted-foreground text-sm">Стоимость</span>
          <span class="text-sm font-medium text-green-600 dark:text-green-400"
            >£{{ totalPrice() }}m</span
          >
        </div>
      </div>
      <div class="p-6 pt-2">
        <div class="space-y-4">
          @for (pick of picks(); track pick.name) {
            <div
              role="button"
              tabindex="0"
              class="border-border hover:bg-muted/50 flex cursor-pointer items-center justify-between rounded-md border-b p-2 pb-4 transition-colors last:border-0 last:pb-0"
              (click)="openStats(pick.name, $event)"
              (keydown.enter)="openStats(pick.name, $event)"
              (keydown.space)="openStats(pick.name, $event); $event.preventDefault()"
            >
              <div class="flex items-center gap-4">
                @if (pick.photo_url) {
                  <div class="border-border relative h-10 w-10 overflow-hidden rounded-full border">
                    <img
                      [ngSrc]="pick.photo_url"
                      width="40"
                      height="40"
                      class="h-full w-full object-cover"
                      alt="{{ pick.name }}"
                    />
                  </div>
                }
                <div class="space-y-1">
                  <p class="text-sm leading-none font-medium">
                    {{ pick.name }}
                    @if (pick.is_captain) {
                      <span class="ml-1 text-xs font-bold text-yellow-600 dark:text-yellow-400"
                        >©</span
                      >
                    }
                  </p>
                  <div class="text-muted-foreground flex items-center gap-2 text-xs">
                    <span class="font-semibold">{{ pick.position }}</span>
                    <span>•</span>
                    <span>{{ pick.club }}</span>
                    @if (pick.pick_order) {
                      <span>•</span>
                      <span>Выбор {{ pick.pick_order }}</span>
                    }
                    @if (pick.price) {
                      <span>•</span>
                      <span class="text-green-600 dark:text-green-500">£{{ pick.price }}m</span>
                    }
                  </div>
                  @if (pick.is_live && getLiveBadges(pick).length > 0) {
                    <div class="flex flex-wrap items-center gap-1 pt-0.5 text-[11px]">
                      @for (badge of getLiveBadges(pick); track badge) {
                        <span class="bg-muted text-muted-foreground rounded px-1.5 py-0.5 font-medium">
                          {{ badge }}
                        </span>
                      }
                    </div>
                  }
                </div>
              </div>
              <div
                class="text-lg font-bold tabular-nums"
                [class.text-emerald-600]="pick.is_live"
                [class.dark:text-emerald-400]="pick.is_live"
              >
                {{ pick.points ?? '—' }}
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class PicksListComponent {
  title = input.required<string>();
  variant = input.required<'red' | 'blue'>();
  totalPoints = input<number | null>(null);
  totalPrice = input<number>();
  picks = input.required<PicksModel[]>();

  private overlay = inject(Overlay);
  private overlayRef: OverlayRef | null = null;

  getLiveBadges(pick: PicksModel): string[] {
    const badges: string[] = [];
    if (pick.live_minutes && pick.live_minutes > 0) {
      badges.push(`${pick.live_minutes}'`);
    }
    const stats = pick.live_stats;
    if (!stats) return badges;

    const goals = stats['goals_scored']?.value ?? 0;
    if (goals > 0) badges.push(goals > 1 ? `⚽${goals}` : '⚽');

    const assists = stats['assists']?.value ?? 0;
    if (assists > 0) badges.push(assists > 1 ? `🎯${assists}` : '🎯');

    const cs = stats['clean_sheets']?.points ?? 0;
    if (cs > 0) badges.push('🧤');

    const def = stats['defensive_contribution']?.points ?? 0;
    if (def > 0) badges.push('🛡️');

    const bonus = stats['bonus']?.points ?? 0;
    if (bonus > 0) badges.push(`⭐${bonus}`);

    const yellow = stats['yellow_cards']?.value ?? 0;
    if (yellow > 0) badges.push('🟨');

    const red = stats['red_cards']?.value ?? 0;
    if (red > 0) badges.push('🟥');

    return badges;
  }

  openStats(playerName: string, event: Event) {
    if (this.overlayRef) {
      this.overlayRef.dispose();
      this.overlayRef = null;
    }

    const target = event.currentTarget as HTMLElement;
    const positionStrategy = this.overlay
      .position()
      .flexibleConnectedTo(target)
      .withPositions([
        {
          originX: 'start',
          originY: 'bottom',
          overlayX: 'start',
          overlayY: 'top',
          offsetY: 8,
        },
        {
          originX: 'start',
          originY: 'top',
          overlayX: 'start',
          overlayY: 'bottom',
          offsetY: -8,
        },
        {
          originX: 'center',
          originY: 'bottom',
          overlayX: 'center',
          overlayY: 'top',
          offsetY: 8,
        },
      ]);

    this.overlayRef = this.overlay.create({
      positionStrategy,
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
      hasBackdrop: true,
      backdropClass: 'cdk-overlay-transparent-backdrop',
    });

    this.overlayRef.backdropClick().subscribe(() => {
      this.overlayRef?.dispose();
      this.overlayRef = null;
    });

    const injector = Injector.create({
      providers: [{ provide: OverlayRef, useValue: this.overlayRef }],
    });

    const portal = new ComponentPortal(PlayerStatsPopoverComponent, null, injector);
    const componentRef = this.overlayRef.attach(portal);
    componentRef.setInput('playerName', playerName);

    event.stopPropagation();
  }
}
