import { Component, ChangeDetectionStrategy, inject, signal, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { OverlayRef } from '@angular/cdk/overlay';
import { Router } from '@angular/router';
import { DraftService } from '../core/draft.service';

@Component({
  selector: 'app-start-gameweek-modal',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="bg-card text-card-foreground w-[400px] max-w-[90vw] rounded-xl border p-6 shadow-lg"
    >
      <div class="flex flex-col space-y-1.5 pb-4">
        <h3 class="text-2xl leading-none font-semibold tracking-tight">
          Начать новую игровую неделю
        </h3>
        <p class="text-muted-foreground text-sm">Введите данные для начала нового драфта</p>
      </div>

      <form [formGroup]="form" (ngSubmit)="onSubmit()" class="space-y-4">
        <div class="space-y-2">
          <label
            for="gameweekInput"
            class="text-sm leading-none font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
          >
            Игровая неделя
          </label>
          <input
            id="gameweekInput"
            type="number"
            formControlName="gameweek"
            class="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>

        <div class="space-y-2">
          <label
            for="husBudgetInput"
            class="text-sm leading-none font-medium text-red-600 peer-disabled:cursor-not-allowed peer-disabled:opacity-70 dark:text-red-400"
          >
            Бюджет Хусайна (£m)
          </label>
          <input
            id="husBudgetInput"
            type="number"
            step="0.1"
            formControlName="husBudget"
            class="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>

        <div class="space-y-2">
          <label
            for="saidhusBudgetInput"
            class="text-sm leading-none font-medium text-blue-600 peer-disabled:cursor-not-allowed peer-disabled:opacity-70 dark:text-blue-400"
          >
            Бюджет Сайда-Хусайна (£m)
          </label>
          <input
            id="saidhusBudgetInput"
            type="number"
            step="0.1"
            formControlName="saidhusBudget"
            class="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>

        @if (error()) {
          <div class="text-destructive mt-2 text-sm">{{ error() }}</div>
        }

        <div class="flex justify-end gap-2 pt-4">
          <button
            type="button"
            (click)="close()"
            class="ring-offset-background focus-visible:ring-ring border-input bg-background hover:bg-accent hover:text-accent-foreground inline-flex h-10 items-center justify-center rounded-md border px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
          >
            Отмена
          </button>
          <button
            type="submit"
            [disabled]="form.invalid || submitting()"
            class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
          >
            @if (submitting()) {
              Загрузка...
            } @else {
              Начать драфт
            }
          </button>
        </div>
      </form>
    </div>
  `,
})
export class StartGameweekModalComponent {
  private fb = inject(FormBuilder);
  private overlayRef = inject(OverlayRef);
  private draftService = inject(DraftService);
  private router = inject(Router);

  form = this.fb.group({
    gameweek: [1, [Validators.required, Validators.min(1)]],
    husBudget: [300.0, [Validators.required, Validators.min(0)]],
    saidhusBudget: [300.0, [Validators.required, Validators.min(0)]],
  });

  submitting = signal(false);
  error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const state = this.draftService.state();
      if (!state.isActive) {
        const nextGw = state.gameweek ? state.gameweek + 1 : 1;
        const husBudget = state.gameweek ? state.husBudgetLeft + 300 : 300;
        const saidhusBudget = state.gameweek ? state.saidhusBudgetLeft + 300 : 300;
        this.form.patchValue({
          gameweek: nextGw,
          husBudget,
          saidhusBudget,
        });
      }
    });
  }

  close() {
    this.overlayRef.dispose();
  }

  async onSubmit() {
    if (this.form.invalid) return;

    this.submitting.set(true);
    this.error.set(null);

    const { gameweek, husBudget, saidhusBudget } = this.form.value;

    try {
      await this.draftService.startDraft(gameweek!, husBudget!, saidhusBudget!);
      this.close();
      this.router.navigate(['/draft']);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Error starting gameweek');
    } finally {
      this.submitting.set(false);
    }
  }
}
