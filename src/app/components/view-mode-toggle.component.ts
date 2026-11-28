import { ChangeDetectionStrategy, Component, model } from '@angular/core';

export type PicksViewMode = 'list' | 'field';

const VIEW_MODE_STORAGE_KEY = 'draft_picks_view_mode';

export function readStoredViewMode(isBrowser: boolean): PicksViewMode {
  if (!isBrowser) return 'list';
  try {
    const saved = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return saved === 'field' ? 'field' : 'list';
  } catch {
    return 'list';
  }
}

export function saveStoredViewMode(isBrowser: boolean, mode: PicksViewMode): void {
  if (!isBrowser) return;
  try {
    localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota/privacy errors
  }
}

@Component({
  selector: 'app-view-mode-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="bg-muted border-border/60 inline-flex rounded-lg border p-1"
      role="group"
      aria-label="Режим отображения составов"
    >
      <button
        type="button"
        (click)="mode.set('list')"
        [attr.aria-pressed]="mode() === 'list'"
        [class.bg-card]="mode() === 'list'"
        [class.text-foreground]="mode() === 'list'"
        [class.shadow-xs]="mode() === 'list'"
        [class.text-muted-foreground]="mode() !== 'list'"
        class="hover:text-foreground cursor-pointer rounded-md px-3.5 py-1.5 text-sm font-medium transition-all"
      >
        Список
      </button>
      <button
        type="button"
        (click)="mode.set('field')"
        [attr.aria-pressed]="mode() === 'field'"
        [class.bg-card]="mode() === 'field'"
        [class.text-foreground]="mode() === 'field'"
        [class.shadow-xs]="mode() === 'field'"
        [class.text-muted-foreground]="mode() !== 'field'"
        class="hover:text-foreground cursor-pointer rounded-md px-3.5 py-1.5 text-sm font-medium transition-all"
      >
        Поле
      </button>
    </div>
  `,
})
export class ViewModeToggleComponent {
  mode = model<PicksViewMode>('list');
}
