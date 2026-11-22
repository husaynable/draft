import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  inject,
  Injector,
} from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { PlayerStatsPopoverComponent } from './player-stats-popover.component';
import { PicksModel } from 'src/server/routes/api/v1/picks';

@Component({
  selector: 'app-picks-field',
  imports: [CommonModule, NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .field-container {
        background-color: #4ca056;
        position: relative;
        width: 100%;
        aspect-ratio: 2/3; /* Vertical field aspect ratio */
        border-radius: 8px;
        border: 2px solid rgba(255, 255, 255, 0.5);
        overflow: hidden;

        display: flex;
        flex-direction: column;
        justify-content: space-around;
      }

      .field-lines {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        pointer-events: none;
      }

      .center-circle {
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        width: 20%;
        padding-top: 20%; /* Makes it a circle based on width */
        border: 2px solid rgba(255, 255, 255, 0.4);
        border-radius: 50%;
      }

      .half-line {
        position: absolute;
        top: 50%;
        width: 100%;
        height: 2px;
        background: rgba(255, 255, 255, 0.4);
      }

      .penalty-area-top {
        position: absolute;
        top: 0;
        left: 20%;
        width: 60%;
        height: 16%;
        border: 2px solid rgba(255, 255, 255, 0.4);
        border-top: none;
      }

      .penalty-area-bottom {
        position: absolute;
        bottom: 0;
        left: 20%;
        width: 60%;
        height: 16%;
        border: 2px solid rgba(255, 255, 255, 0.4);
        border-bottom: none;
      }

      .player-row {
        display: flex;
        justify-content: space-around;
        align-items: center;
        width: 100%;
        position: relative;
        z-index: 10;
      }

      .player-card {
        display: flex;
        flex-direction: column;
        align-items: center;
        width: 70px;
        text-align: center;
        cursor: pointer;
        transition: transform 0.1s;
      }
      .player-card:active {
        transform: scale(0.95);
      }

      .player-image {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        border: 2px solid white;
        margin-bottom: 4px;
        position: relative;
      }

      .captain-badge {
        position: absolute;
        bottom: -2px;
        right: -2px;
        background: rgb(234 179 8);
        color: black;
        font-size: 10px;
        font-weight: bold;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 1px solid white;
      }

      .player-info {
        background: rgba(0, 0, 0, 0.7);
        color: white;
        border-radius: 4px;
        padding: 2px 4px;
        font-size: 10px;
        line-height: 1.2;
        width: 100%;
      }

      .player-name {
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .player-meta {
        display: flex;
        justify-content: center;
        gap: 4px;
        font-size: 11px;
        opacity: 0.9;
      }
    `,
  ],
  template: `
    <div class="bg-card text-card-foreground flex h-full flex-col rounded-xl border shadow-sm">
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

      <div class="flex-grow p-4">
        <div class="field-container">
          <div class="field-lines">
            <div class="half-line"></div>
            <div class="center-circle"></div>
            <div class="penalty-area-top"></div>
            <div class="penalty-area-bottom"></div>
          </div>

          <!-- Forwards Row -->
          <div class="player-row">
            @for (pick of forwards(); track pick.name) {
              <ng-container
                *ngTemplateOutlet="playerTpl; context: { $implicit: pick }"
              ></ng-container>
            }
          </div>

          <div class="player-row">
            @for (pick of attackMidfilders(); track pick.name) {
              <ng-container
                *ngTemplateOutlet="playerTpl; context: { $implicit: pick }"
              ></ng-container>
            }
          </div>

          <!-- Midfielders Row -->
          <div class="player-row">
            @for (pick of midfielders(); track pick.name) {
              <ng-container
                *ngTemplateOutlet="playerTpl; context: { $implicit: pick }"
              ></ng-container>
            }
          </div>

          <!-- Defenders Row -->
          <div class="player-row">
            @for (pick of defenders(); track pick.name) {
              <ng-container
                *ngTemplateOutlet="playerTpl; context: { $implicit: pick }"
              ></ng-container>
            }
          </div>

          <!-- Goalkeeper Row -->
          <div class="player-row">
            @for (pick of goalkeepers(); track pick.name) {
              <ng-container
                *ngTemplateOutlet="playerTpl; context: { $implicit: pick }"
              ></ng-container>
            }
          </div>
        </div>
      </div>
    </div>

    <ng-template #playerTpl let-pick>
      <div
        class="player-card"
        (click)="openStats(pick.name, $event)"
        (keydown.enter)="openStats(pick.name, $event)"
        tabindex="0"
        role="button"
      >
        @if (pick.photo_url) {
          <div class="player-image">
            <img
              [ngSrc]="pick.photo_url"
              width="40"
              height="40"
              class="h-full w-full rounded-full object-cover"
              [alt]="pick.name"
            />
            @if (pick.is_captain) {
              <div class="captain-badge">C</div>
            }
          </div>
        } @else {
          <div
            class="player-image flex items-center justify-center text-xs font-bold text-white"
            [class.bg-red-600]="variant() === 'red'"
            [class.bg-blue-600]="variant() === 'blue'"
          >
            {{ pick.position }}
            @if (pick.is_captain) {
              <div class="captain-badge">C</div>
            }
          </div>
        }
        <div class="player-info">
          <div class="player-name">{{ pick.name }}</div>
          <div class="player-meta items-center">
            @if (pick.is_live && (pick.live_minutes ?? 0) > 0) {
              <span class="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
            }
            <span>{{ pick.points ?? '—' }}</span>
          </div>
        </div>
      </div>
    </ng-template>
  `,
})
export class PicksFieldComponent {
  title = input.required<string>();
  variant = input.required<'red' | 'blue'>();
  totalPoints = input<number | null>(null);
  totalPrice = input.required<number>();
  picks = input.required<PicksModel[]>();

  private overlay = inject(Overlay);
  private overlayRef: OverlayRef | null = null;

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
    componentRef.setInput('playerName', playerName);
  }

  private positionOrderMap: Record<string, number> = {
    GK: 1,
    LB: 2,
    CB: 3,
    RB: 4,
    LM: 5,
    CM: 6,
    RM: 7,
    LW: 8,
    AM: 9,
    RW: 10,
    CF: 11,
    ST: 12,
  };

  private getPositionOrder(pos: string): number {
    return this.positionOrderMap[pos] || 99;
  }

  sortedPicks = computed(() => {
    return [...this.picks()].sort(
      (a, b) => this.getPositionOrder(a.position) - this.getPositionOrder(b.position),
    );
  });

  goalkeepers = computed(() => this.sortedPicks().filter((p) => p.position === 'GK'));

  defenders = computed(() =>
    this.sortedPicks().filter((p) => ['LB', 'CB', 'RB'].includes(p.position)),
  );

  midfielders = computed(() =>
    this.sortedPicks().filter((p) => ['CM', 'LM', 'RM'].includes(p.position)),
  );

  attackMidfilders = computed(() =>
    this.sortedPicks().filter((p) => ['LW', 'RW', 'AM', 'CF'].includes(p.position)),
  );

  forwards = computed(() => this.sortedPicks().filter((p) => ['ST'].includes(p.position)));
}
