import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  computed,
  inject,
  input,
} from '@angular/core';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { PlayerStatsPopoverComponent } from './player-stats-popover.component';
import { PicksModel } from 'src/server/routes/api/v1/picks';
import { createPhotoFallbackState } from '../core/player-photo';
import { getCompactLiveEvents, getLiveBadges } from '../core/live-badges';
import { buildFieldLayout } from './picks-field-layout';

@Component({
  selector: 'app-picks-field',
  imports: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .pitch-frame {
        position: relative;
        width: 100%;
        aspect-ratio: 2 / 3;
        container-type: inline-size;
        border-radius: 0.75rem;
        overflow: hidden;
        background:
          radial-gradient(
            ellipse 78% 58% at 50% 48%,
            rgba(255, 255, 255, 0.08) 0%,
            rgba(0, 0, 0, 0.22) 100%
          ),
          repeating-linear-gradient(180deg, #2d7d47 0%, #2d7d47 10%, #27713f 10%, #27713f 20%);
        box-shadow:
          inset 0 0 0 1px rgba(255, 255, 255, 0.18),
          inset 0 14px 28px rgba(0, 0, 0, 0.14),
          inset 0 -14px 28px rgba(0, 0, 0, 0.18);
      }

      .pitch-markings {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
      }

      .pitch-empty {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: none;
      }

      .pitch-empty-pill {
        background: rgba(15, 23, 42, 0.6);
        color: rgba(255, 255, 255, 0.85);
        border: 1px solid rgba(255, 255, 255, 0.16);
        backdrop-filter: blur(6px);
        padding: 0.4rem 0.85rem;
        border-radius: 9999px;
        font-size: 0.8rem;
        font-weight: 500;
      }

      .player-node {
        position: absolute;
        transform: translate(-50%, -50%);
        z-index: 10;
        display: flex;
        flex-direction: column;
        align-items: center;
        width: clamp(52px, 18.2cqw, 92px);
        padding: 0;
        border: 0;
        background: transparent;
        cursor: pointer;
        user-select: none;
        transition: transform 0.15s ease;
      }

      .player-node:hover {
        z-index: 25;
        transform: translate(-50%, -53%);
      }

      .player-node:active {
        transform: translate(-50%, -50%) scale(0.96);
      }

      .player-node:focus-visible {
        z-index: 30;
        outline: 2px solid #facc15;
        outline-offset: 3px;
        border-radius: 0.5rem;
      }

      .avatar-shell {
        position: relative;
        width: clamp(32px, 10.5cqw, 48px);
        height: clamp(32px, 10.5cqw, 48px);
        border-radius: 9999px;
        border: 2px solid rgba(255, 255, 255, 0.92);
        box-shadow: 0 4px 10px rgba(0, 0, 0, 0.35);
        background: rgba(15, 23, 42, 0.75);
        flex-shrink: 0;
      }

      .avatar-shell.ring-red {
        border-color: rgba(254, 202, 202, 0.95);
        box-shadow:
          0 0 0 1.5px rgba(220, 38, 38, 0.75),
          0 4px 10px rgba(0, 0, 0, 0.38);
      }

      .avatar-shell.ring-blue {
        border-color: rgba(191, 219, 254, 0.95);
        box-shadow:
          0 0 0 1.5px rgba(37, 99, 235, 0.75),
          0 4px 10px rgba(0, 0, 0, 0.38);
      }

      .avatar-shell.is-captain {
        border-color: #facc15;
        box-shadow:
          0 0 0 2px rgba(250, 204, 21, 0.45),
          0 4px 12px rgba(0, 0, 0, 0.42);
      }

      .avatar-fallback {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
        border-radius: 9999px;
        color: #ffffff;
        font-size: clamp(9px, 2.6cqw, 12px);
        font-weight: 700;
        letter-spacing: 0.02em;
      }

      .captain-badge {
        position: absolute;
        bottom: -2px;
        right: -3px;
        width: clamp(14px, 3.8cqw, 17px);
        height: clamp(14px, 3.8cqw, 17px);
        border-radius: 9999px;
        background: #facc15;
        color: #422006;
        border: 1.5px solid #ffffff;
        font-size: clamp(8px, 2.2cqw, 10px);
        font-weight: 800;
        line-height: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
      }

      .player-plate {
        position: relative;
        z-index: 2;
        margin-top: -5px;
        width: 100%;
        border-radius: 6px;
        overflow: hidden;
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 3px 8px rgba(0, 0, 0, 0.32);
      }

      .plate-name {
        background: rgba(15, 23, 42, 0.92);
        color: #f8fafc;
        padding: 2px 4px 1px;
        font-size: clamp(9px, 2.6cqw, 11px);
        font-weight: 600;
        line-height: 1.2;
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .plate-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 2px;
        background: rgba(15, 23, 42, 0.76);
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        padding: 1px 4px 2px;
        line-height: 1.15;
      }

      .plate-pos {
        color: rgba(203, 213, 225, 0.92);
        font-size: clamp(8px, 2.1cqw, 9.5px);
        font-weight: 700;
        letter-spacing: 0.02em;
      }

      .plate-stat {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        color: #ffffff;
        font-size: clamp(9px, 2.4cqw, 11px);
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .plate-stat.is-live {
        color: #6ee7b7;
      }

      .plate-stat.is-price {
        color: #86efac;
        font-size: clamp(8.5px, 2.2cqw, 10px);
        font-weight: 600;
      }

      .plate-stat.is-empty {
        color: rgba(148, 163, 184, 0.85);
      }

      .live-dot {
        width: 5px;
        height: 5px;
        border-radius: 9999px;
        background: #34d399;
        box-shadow: 0 0 6px rgba(52, 211, 153, 0.9);
        flex-shrink: 0;
      }

      .live-events-strip {
        position: absolute;
        top: -7px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 4;
        display: inline-flex;
        align-items: center;
        gap: 2px;
        padding: 1px 4px;
        border-radius: 9999px;
        background: rgba(15, 23, 42, 0.9);
        border: 1px solid rgba(52, 211, 153, 0.45);
        color: #f8fafc;
        font-size: clamp(7.5px, 2cqw, 9.5px);
        line-height: 1.1;
        white-space: nowrap;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
      }

      @media (prefers-reduced-motion: reduce) {
        .player-node {
          transition: none;
        }
      }
    `,
  ],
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
          @if (headerBadge(); as badge) {
            <span
              class="bg-muted text-muted-foreground shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums"
              [attr.title]="layout().formation ? 'Схема состава' : 'Выбрано игроков'"
            >
              {{ badge }}
            </span>
          }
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

      <div class="flex-grow p-3 pt-2 sm:p-4 sm:pt-3">
        <div class="pitch-frame">
          <svg
            class="pitch-markings"
            viewBox="0 0 200 300"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <!-- Outer boundary -->
            <rect
              x="6"
              y="6"
              width="188"
              height="288"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />
            <!-- Halfway line & center circle -->
            <line
              x1="6"
              y1="150"
              x2="194"
              y2="150"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />
            <circle cx="100" cy="150" r="26" stroke="rgba(255,255,255,0.34)" stroke-width="1.3" />
            <circle cx="100" cy="150" r="1.8" fill="rgba(255,255,255,0.45)" />

            <!-- Top penalty box, 6-yard box, spot, D-arc -->
            <rect
              x="42"
              y="6"
              width="116"
              height="44"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />
            <rect
              x="72"
              y="6"
              width="56"
              height="16"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />
            <circle cx="100" cy="36" r="1.5" fill="rgba(255,255,255,0.45)" />
            <path
              d="M 83.03 50 A 22 22 0 0 0 116.97 50"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />

            <!-- Bottom penalty box, 6-yard box, spot, D-arc -->
            <rect
              x="42"
              y="250"
              width="116"
              height="44"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />
            <rect
              x="72"
              y="278"
              width="56"
              height="16"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />
            <circle cx="100" cy="264" r="1.5" fill="rgba(255,255,255,0.45)" />
            <path
              d="M 83.03 250 A 22 22 0 0 1 116.97 250"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />

            <!-- Corner arcs -->
            <path d="M 6 12 A 6 6 0 0 0 12 6" stroke="rgba(255,255,255,0.34)" stroke-width="1.3" />
            <path
              d="M 188 6 A 6 6 0 0 0 194 12"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />
            <path
              d="M 12 294 A 6 6 0 0 0 6 288"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />
            <path
              d="M 194 288 A 6 6 0 0 0 188 294"
              stroke="rgba(255,255,255,0.34)"
              stroke-width="1.3"
            />
          </svg>

          @if (layout().slots.length === 0) {
            <div class="pitch-empty">
              <span class="pitch-empty-pill">Состав пока пуст</span>
            </div>
          } @else {
            @for (slot of layout().slots; track slot.key) {
              <button
                type="button"
                class="player-node"
                [style.left.%]="slot.x"
                [style.top.%]="slot.y"
                [attr.data-position]="slot.positionLabel"
                [attr.data-lane]="slot.lane"
                [attr.data-band]="slot.band"
                [attr.title]="
                  slot.pick.name + ' (' + slot.positionLabel + ', ' + slot.pick.club + ')'
                "
                [attr.aria-label]="slot.pick.name + ', ' + slot.positionLabel"
                (click)="openStats(slot.pick, $event)"
              >
                @if (getLiveEvents(slot.pick).length > 0) {
                  <span class="live-events-strip" aria-hidden="true">
                    {{ getLiveEvents(slot.pick).slice(0, 3).join('') }}
                  </span>
                }
                <div
                  class="avatar-shell"
                  [class.ring-red]="variant() === 'red' && !slot.pick.is_captain"
                  [class.ring-blue]="variant() === 'blue' && !slot.pick.is_captain"
                  [class.is-captain]="slot.pick.is_captain"
                >
                  @if (photoFallback.resolveUrl(slot.pick.photo_url); as photoUrl) {
                    <img
                      [src]="photoUrl"
                      loading="lazy"
                      decoding="async"
                      (error)="photoFallback.handleError(slot.pick.photo_url)"
                      class="h-full w-full rounded-full object-cover object-top"
                      [alt]="slot.pick.name"
                    />
                  } @else {
                    <div
                      class="avatar-fallback"
                      [class.bg-red-600]="variant() === 'red'"
                      [class.bg-blue-600]="variant() === 'blue'"
                    >
                      {{ slot.positionLabel }}
                    </div>
                  }
                  @if (slot.pick.is_captain) {
                    <span class="captain-badge" aria-label="Капитан">C</span>
                  }
                </div>

                <div class="player-plate">
                  <div class="plate-name">{{ slot.shortName }}</div>
                  <div class="plate-meta">
                    <span class="plate-pos">{{ slot.positionLabel }}</span>
                    @if (totalPoints() !== null) {
                      <span
                        class="plate-stat"
                        [class.is-live]="slot.pick.is_live"
                        [class.is-empty]="
                          slot.pick.points === null || slot.pick.points === undefined
                        "
                      >
                        @if (slot.pick.is_live && (slot.pick.live_minutes ?? 0) > 0) {
                          <span class="live-dot"></span>
                        }
                        {{ slot.pick.points ?? '—' }}
                      </span>
                    } @else {
                      <span class="plate-stat is-price">£{{ slot.pick.price }}m</span>
                    }
                  </div>
                </div>
              </button>
            }
          }
        </div>
      </div>
    </div>
  `,
})
export class PicksFieldComponent {
  title = input.required<string>();
  variant = input.required<'red' | 'blue'>();
  totalPoints = input<number | null>(null);
  totalPrice = input.required<number>();
  picks = input.required<PicksModel[]>();

  private readonly overlay = inject(Overlay);
  private readonly destroyRef = inject(DestroyRef);
  private overlayRef: OverlayRef | null = null;

  protected readonly photoFallback = createPhotoFallbackState();
  protected readonly getLiveEvents = getCompactLiveEvents;

  readonly layout = computed(() => buildFieldLayout(this.picks()));

  readonly headerBadge = computed(() => {
    const formation = this.layout().formation;
    if (formation) return formation;
    const count = this.picks().length;
    return count > 0 ? `${count}/11` : null;
  });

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
          originX: 'center',
          originY: 'bottom',
          overlayX: 'center',
          overlayY: 'top',
          offsetY: 8,
        },
        {
          originX: 'center',
          originY: 'top',
          overlayX: 'center',
          overlayY: 'bottom',
          offsetY: -8,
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
  }
}
