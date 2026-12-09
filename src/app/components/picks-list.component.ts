import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  inject,
  input,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { PlayerStatsPopoverComponent } from './player-stats-popover.component';
import { PicksModel } from 'src/server/routes/api/v1/picks';
import { createPhotoFallbackState, getPlayerInitials } from '../core/player-photo';
import { getLiveBadges } from '../core/live-badges';

@Component({
  selector: 'app-picks-list',
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-card text-card-foreground flex h-full flex-col rounded-2xl border shadow-xs">
      <div class="flex flex-col gap-1.5 p-4 pb-2.5 sm:p-6 sm:pb-3">
        <div class="flex items-center justify-between gap-2">
          <h3
            class="truncate text-lg leading-none font-bold tracking-tight sm:text-xl"
            [class.text-red-600]="variant() === 'red'"
            [class.dark:text-red-400]="variant() === 'red'"
            [class.text-blue-600]="variant() === 'blue'"
            [class.dark:text-blue-400]="variant() === 'blue'"
          >
            {{ title() }}
          </h3>
          <span
            class="bg-muted text-muted-foreground shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums"
          >
            {{ picks().length }}/11
          </span>
        </div>
        @if (totalPoints() !== null) {
          <div class="flex items-center justify-between pt-1.5">
            <span class="text-muted-foreground text-sm">Очки</span>
            <span class="text-2xl font-bold tabular-nums">{{ totalPoints() }}</span>
          </div>
        }
        <div class="flex items-center justify-between">
          <span class="text-muted-foreground text-xs sm:text-sm">Стоимость</span>
          <span class="text-sm font-semibold text-emerald-600 tabular-nums dark:text-emerald-400"
            >£{{ totalPrice() }}m</span
          >
        </div>
      </div>
      <div class="p-3 pt-1 sm:p-5 sm:pt-1">
        @if (picks().length === 0) {
          <div
            class="text-muted-foreground flex items-center justify-center rounded-xl border border-dashed py-8 text-xs font-medium sm:text-sm"
          >
            Состав пока пуст
          </div>
        } @else {
          <div class="divide-border divide-y">
            @for (pick of picks(); track pick.name) {
              <div
                role="button"
                tabindex="0"
                class="hover:bg-muted/50 flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors sm:py-3"
                (click)="openStats(pick, $event)"
                (keydown.enter)="openStats(pick, $event)"
                (keydown.space)="openStats(pick, $event); $event.preventDefault()"
              >
                <div class="flex min-w-0 flex-1 items-center gap-3">
                  @if (photoFallback.resolveUrl(pick.photo_url); as photoUrl) {
                    <div
                      class="border-border bg-muted relative size-9 shrink-0 overflow-hidden rounded-full border sm:size-10"
                    >
                      <img
                        [src]="photoUrl"
                        loading="lazy"
                        decoding="async"
                        (error)="photoFallback.handleError(pick.photo_url)"
                        class="size-full object-cover object-top"
                        [alt]="pick.name"
                      />
                    </div>
                  } @else {
                    <div
                      class="border-border bg-secondary text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold sm:size-10"
                    >
                      {{ getInitials(pick.name) }}
                    </div>
                  }
                  <div class="min-w-0 flex-1 space-y-0.5">
                    <div class="flex items-center gap-1.5">
                      <p class="truncate text-sm leading-snug font-semibold">
                        {{ pick.name }}
                      </p>
                      @if (pick.is_captain) {
                        <span
                          class="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-amber-400 text-[10px] font-extrabold text-amber-950"
                          title="Капитан"
                        >
                          C
                        </span>
                      }
                    </div>
                    <div class="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                      <span
                        class="bg-muted text-foreground/80 rounded px-1 py-0.2 text-[10px] font-bold"
                      >
                        {{ pick.position }}
                      </span>
                      <span>{{ pick.club }}</span>
                      @if (pick.pick_order) {
                        <span class="tabular-nums">#{{ pick.pick_order }}</span>
                      }
                      @if (totalPoints() !== null && pick.price) {
                        <span class="font-medium text-emerald-600 tabular-nums dark:text-emerald-400"
                          >£{{ pick.price }}m</span
                        >
                      }
                    </div>
                    @if (getLiveBadges(pick).length > 0) {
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
                @if (totalPoints() !== null) {
                  <div
                    class="shrink-0 text-lg font-bold tabular-nums"
                    [class.text-emerald-600]="pick.is_live"
                    [class.dark:text-emerald-400]="pick.is_live"
                  >
                    {{ pick.points ?? '—' }}
                  </div>
                } @else {
                  <div
                    class="shrink-0 text-sm font-bold text-emerald-600 tabular-nums dark:text-emerald-400"
                  >
                    £{{ pick.price }}m
                  </div>
                }
              </div>
            }
          </div>
        }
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

  private readonly overlay = inject(Overlay);
  private readonly destroyRef = inject(DestroyRef);
  private overlayRef: OverlayRef | null = null;

  protected readonly photoFallback = createPhotoFallbackState();
  protected readonly getInitials = getPlayerInitials;
  protected readonly getLiveBadges = getLiveBadges;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.overlayRef?.dispose();
      this.overlayRef = null;
    });
  }

  openStats(pick: PicksModel, event: Event) {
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
    componentRef.setInput('playerName', pick.name);
    componentRef.setInput('livePick', pick.is_live || getLiveBadges(pick).length > 0 ? pick : null);

    event.stopPropagation();
  }
}
