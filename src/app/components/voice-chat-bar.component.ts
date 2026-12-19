import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideAlertCircle,
  lucideMic,
  lucideMicOff,
  lucidePhone,
  lucidePhoneOff,
  lucideRefreshCw,
  lucideVolume2,
  lucideVolumeX,
  lucideX,
} from '@ng-icons/lucide';
import { VoiceChatService, type VoiceUser } from '../core/voice-chat.service';

@Component({
  selector: 'app-voice-chat-bar',
  imports: [NgIcon],
  providers: [
    provideIcons({
      lucideAlertCircle,
      lucideMic,
      lucideMicOff,
      lucidePhone,
      lucidePhoneOff,
      lucideRefreshCw,
      lucideVolume2,
      lucideVolumeX,
      lucideX,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (voiceService.error(); as errMsg) {
      <div
        role="alert"
        class="border-destructive/30 bg-destructive/10 text-destructive border-t"
      >
        <div class="container flex items-center justify-between gap-2 py-2 text-xs">
          <div class="flex min-w-0 items-center gap-1.5">
            <ng-icon name="lucideAlertCircle" class="size-3.5 shrink-0" />
            <span class="font-medium">{{ errMsg }}</span>
          </div>
          <button
            type="button"
            (click)="voiceService.dismissError()"
            aria-label="Закрыть ошибку голосового чата"
            class="hover:bg-destructive/15 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded transition-colors"
          >
            <ng-icon name="lucideX" class="size-3.5" />
          </button>
        </div>
      </div>
    }

    @if (!voiceService.isJoined() && voiceService.opponentInVoice()) {
      <!-- Opponent is waiting in voice room -->
      <div class="border-border border-t bg-emerald-500/[0.08]">
        <div class="container flex items-center justify-between gap-2.5 py-2">
          <div class="flex min-w-0 items-center gap-2 text-xs">
            <span class="relative flex size-2 shrink-0">
              <span
                class="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75"
              ></span>
              <span class="relative inline-flex size-2 rounded-full bg-emerald-500"></span>
            </span>
            <span class="truncate font-medium">
              <strong class="font-semibold">{{ opponentName() }}</strong> в голосовом чате
            </span>
          </div>

          <button
            type="button"
            (click)="joinVoice()"
            class="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
          >
            <ng-icon name="lucidePhone" class="size-3.5" />
            <span>Войти</span>
          </button>
        </div>
      </div>
    } @else if (voiceService.isJoined()) {
      <!-- Active Voice Controls Strip -->
      <div class="border-border bg-muted/35 border-t">
        <div class="container flex flex-wrap items-center justify-between gap-2 py-2">
        <!-- Participants & Status -->
        <div class="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
          <!-- Local participant chip -->
          <span
            class="bg-background inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-all"
            [class.border-emerald-500]="voiceService.localSpeaking()"
            [class.ring-2]="voiceService.localSpeaking()"
            [class.ring-emerald-500/35]="voiceService.localSpeaking()"
            [class.border-border]="!voiceService.localSpeaking()"
          >
            <span
              class="size-1.5 rounded-full"
              [class.bg-red-500]="currentUser() === 'hus'"
              [class.bg-blue-500]="currentUser() === 'saidhus'"
            ></span>
            <span>Вы</span>
            @if (voiceService.isMuted()) {
              <ng-icon
                name="lucideMicOff"
                class="text-destructive size-3"
                title="Ваш микрофон выключен"
              />
            }
          </span>

          <!-- Opponent participant chip -->
          <span
            class="bg-background inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-all"
            [class.border-emerald-500]="voiceService.remoteSpeaking()"
            [class.ring-2]="voiceService.remoteSpeaking()"
            [class.ring-emerald-500/35]="voiceService.remoteSpeaking()"
            [class.border-border]="!voiceService.remoteSpeaking()"
            [class.opacity-55]="!voiceService.opponentInVoice()"
          >
            <span
              class="size-1.5 rounded-full"
              [class.bg-blue-500]="currentUser() === 'hus'"
              [class.bg-red-500]="currentUser() === 'saidhus'"
            ></span>
            <span class="max-w-28 truncate">{{ opponentName() }}</span>
            @if (voiceService.opponentMuted()) {
              <ng-icon
                name="lucideMicOff"
                class="text-muted-foreground size-3"
                title="Микрофон соперника выключен"
              />
            }
          </span>

          <!-- Connection status label -->
          <span
            class="text-[11px] font-semibold"
            [class.text-emerald-600]="voiceService.status() === 'connected'"
            [class.dark:text-emerald-400]="voiceService.status() === 'connected'"
            [class.text-amber-600]="voiceService.status() === 'reconnecting'"
            [class.dark:text-amber-400]="voiceService.status() === 'reconnecting'"
            [class.text-muted-foreground]="
              voiceService.status() !== 'connected' && voiceService.status() !== 'reconnecting'
            "
          >
            {{ statusLabel() }}
          </span>
        </div>

        <!-- Tactile Call Controls -->
        <div class="flex shrink-0 items-center gap-1.5">
          @if (voiceService.remoteAudioBlocked()) {
            <button
              type="button"
              (click)="voiceService.resumeRemoteAudio()"
              class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              <ng-icon name="lucideVolume2" class="size-3.5" />
              <span>Включить звук</span>
            </button>
          }

          @if (voiceService.status() === 'reconnecting') {
            <button
              type="button"
              (click)="voiceService.reconnect()"
              aria-label="Переподключить голос"
              title="Переподключить"
              class="border-input bg-background hover:bg-accent text-foreground inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border transition-colors"
            >
              <ng-icon name="lucideRefreshCw" class="size-3.5" />
            </button>
          }

          <button
            type="button"
            (click)="voiceService.toggleMute()"
            [attr.aria-pressed]="voiceService.isMuted()"
            [attr.aria-label]="
              voiceService.isMuted() ? 'Включить микрофон' : 'Выключить микрофон'
            "
            [title]="voiceService.isMuted() ? 'Включить микрофон' : 'Выключить микрофон'"
            class="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border transition-colors"
            [class.border-destructive/40]="voiceService.isMuted()"
            [class.bg-destructive/15]="voiceService.isMuted()"
            [class.text-destructive]="voiceService.isMuted()"
            [class.border-input]="!voiceService.isMuted()"
            [class.bg-background]="!voiceService.isMuted()"
            [class.hover:bg-accent]="!voiceService.isMuted()"
          >
            <ng-icon
              [name]="voiceService.isMuted() ? 'lucideMicOff' : 'lucideMic'"
              class="size-4"
            />
          </button>

          <button
            type="button"
            (click)="voiceService.toggleDeafen()"
            [attr.aria-pressed]="voiceService.isDeafened()"
            [attr.aria-label]="
              voiceService.isDeafened() ? 'Включить звук соперника' : 'Выключить звук соперника'
            "
            [title]="
              voiceService.isDeafened() ? 'Включить звук соперника' : 'Выключить звук соперника'
            "
            class="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border transition-colors"
            [class.border-amber-500/40]="voiceService.isDeafened()"
            [class.bg-amber-500/15]="voiceService.isDeafened()"
            [class.text-amber-700]="voiceService.isDeafened()"
            [class.dark:text-amber-400]="voiceService.isDeafened()"
            [class.border-input]="!voiceService.isDeafened()"
            [class.bg-background]="!voiceService.isDeafened()"
            [class.hover:bg-accent]="!voiceService.isDeafened()"
          >
            <ng-icon
              [name]="voiceService.isDeafened() ? 'lucideVolumeX' : 'lucideVolume2'"
              class="size-4"
            />
          </button>

          <button
            type="button"
            (click)="voiceService.leave()"
            aria-label="Выйти из голосового чата"
            title="Выйти из голосового чата"
            class="bg-destructive text-destructive-foreground hover:bg-destructive/90 inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors"
          >
            <ng-icon name="lucidePhoneOff" class="size-3.5" />
            <span class="hidden sm:inline">Выйти</span>
          </button>
        </div>
        </div>
      </div>
    }
  `,
})
export class VoiceChatBarComponent {
  protected readonly voiceService = inject(VoiceChatService);

  currentUser = input.required<VoiceUser>();

  protected readonly opponentName = computed(() =>
    this.currentUser() === 'hus' ? 'Сайд-Хусайн' : 'Хусайн',
  );

  protected readonly statusLabel = computed(() => {
    switch (this.voiceService.status()) {
      case 'joining':
        return 'Микрофон...';
      case 'waiting':
        return 'Ждём соперника';
      case 'connecting':
        return 'Соединение...';
      case 'connected':
        return 'В эфире';
      case 'reconnecting':
        return 'Переподключение...';
      default:
        return '';
    }
  });

  joinVoice() {
    void this.voiceService.join(this.currentUser());
  }
}
