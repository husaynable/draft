import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { Database } from '../../shared/database';

export type GameWeekPick = Database['public']['Tables']['results']['Row'] & {
  players: Pick<Database['public']['Tables']['players']['Row'], 'photo_url' | 'club'> | null;
};

@Component({
  selector: 'app-picks-list',
  standalone: true,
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
        <div class="flex items-center justify-between pt-2">
          <span class="text-muted-foreground text-sm">Total Points</span>
          <span class="text-2xl font-bold">{{ totalPoints() }}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-muted-foreground text-sm">Team Value</span>
          <span class="text-sm font-medium text-green-600 dark:text-green-400"
            >£{{ totalPrice() }}m</span
          >
        </div>
      </div>
      <div class="p-6 pt-2">
        <div class="space-y-4">
          @for (pick of picks(); track pick.id) {
            <div
              class="border-border flex items-center justify-between border-b pb-4 last:border-0 last:pb-0"
            >
              <div class="flex items-center gap-4">
                @if (pick.players?.photo_url) {
                  <div class="border-border relative h-10 w-10 overflow-hidden rounded-full border">
                    <img
                      [ngSrc]="pick.players!.photo_url!"
                      width="40"
                      height="40"
                      class="h-full w-full object-cover"
                      alt="{{ pick.player }}"
                    />
                  </div>
                }
                <div class="space-y-1">
                  <p class="text-sm leading-none font-medium">
                    {{ pick.player }}
                    @if (pick.is_captain) {
                      <span class="ml-1 text-xs font-bold text-yellow-600 dark:text-yellow-400"
                        >©</span
                      >
                    }
                  </p>
                  <div class="text-muted-foreground flex items-center gap-2 text-xs">
                    <span class="font-semibold">{{ pick.position }}</span>
                    <span>•</span>
                    <span>{{ pick.players?.club }}</span>
                    @if (pick.pick_order) {
                      <span>•</span>
                      <span>Pick {{ pick.pick_order }}</span>
                    }
                    @if (pick.price) {
                      <span>•</span>
                      <span class="text-green-600 dark:text-green-500">£{{ pick.price }}m</span>
                    }
                  </div>
                </div>
              </div>
              <div class="text-lg font-bold tabular-nums">{{ pick.points }}</div>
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
  totalPoints = input.required<number>();
  totalPrice = input.required<number>();
  picks = input.required<GameWeekPick[]>();
}
