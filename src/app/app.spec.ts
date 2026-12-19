import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideLocationMocks } from '@angular/common/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './app';
import { AuthService } from './core/auth.service';
import { DraftService } from './core/draft.service';
import { NotificationService } from './core/notification.service';
import { VoiceChatService, type VoiceStatus } from './core/voice-chat.service';

describe('App', () => {
  let mockAuthService: {
    currentUser: ReturnType<typeof signal<'hus' | 'saidhus' | null>>;
    logout: ReturnType<typeof vi.fn>;
  };
  let mockDraftService: {
    state: ReturnType<typeof signal<{ isActive: boolean; gameweek: number | null }>>;
    fetchState: ReturnType<typeof vi.fn>;
    listenForPicks: ReturnType<typeof vi.fn>;
    unsubscribeFromPicks: ReturnType<typeof vi.fn>;
  };
  let mockNotificationService: {
    isSupported: ReturnType<typeof signal<boolean>>;
    isSubscribed: ReturnType<typeof signal<boolean>>;
    isActive: ReturnType<typeof signal<boolean>>;
    toasts: ReturnType<typeof signal<never[]>>;
    permission: ReturnType<typeof signal<NotificationPermission>>;
    busy: ReturnType<typeof signal<boolean>>;
    syncForUser: ReturnType<typeof vi.fn>;
    unsubscribeOnLogout: ReturnType<typeof vi.fn>;
    toggleSubscription: ReturnType<typeof vi.fn>;
  };
  let mockVoiceService: {
    status: ReturnType<typeof signal<VoiceStatus>>;
    isJoined: ReturnType<typeof signal<boolean>>;
    isMuted: ReturnType<typeof signal<boolean>>;
    isDeafened: ReturnType<typeof signal<boolean>>;
    opponentInVoice: ReturnType<typeof signal<boolean>>;
    opponentMuted: ReturnType<typeof signal<boolean>>;
    localSpeaking: ReturnType<typeof signal<boolean>>;
    remoteSpeaking: ReturnType<typeof signal<boolean>>;
    remoteAudioBlocked: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    watchRoom: ReturnType<typeof vi.fn>;
    join: ReturnType<typeof vi.fn>;
    leave: ReturnType<typeof vi.fn>;
    leaveAndUnwatch: ReturnType<typeof vi.fn>;
    toggleMute: ReturnType<typeof vi.fn>;
    toggleDeafen: ReturnType<typeof vi.fn>;
    resumeRemoteAudio: ReturnType<typeof vi.fn>;
    reconnect: ReturnType<typeof vi.fn>;
    dismissError: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockAuthService = {
      currentUser: signal<'hus' | 'saidhus' | null>('hus'),
      logout: vi.fn(),
    };
    mockDraftService = {
      state: signal<{ isActive: boolean; gameweek: number | null }>({
        isActive: false,
        gameweek: null,
      }),
      fetchState: vi.fn(),
      listenForPicks: vi.fn(),
      unsubscribeFromPicks: vi.fn(),
    };
    mockNotificationService = {
      isSupported: signal(false),
      isSubscribed: signal(false),
      isActive: signal(false),
      toasts: signal([]),
      permission: signal<NotificationPermission>('default'),
      busy: signal(false),
      syncForUser: vi.fn().mockResolvedValue(undefined),
      unsubscribeOnLogout: vi.fn().mockResolvedValue(undefined),
      toggleSubscription: vi.fn().mockResolvedValue(undefined),
    };
    mockVoiceService = {
      status: signal<VoiceStatus>('idle'),
      isJoined: signal(false),
      isMuted: signal(false),
      isDeafened: signal(false),
      opponentInVoice: signal(false),
      opponentMuted: signal(false),
      localSpeaking: signal(false),
      remoteSpeaking: signal(false),
      remoteAudioBlocked: signal(false),
      error: signal<string | null>(null),
      watchRoom: vi.fn(),
      join: vi.fn().mockResolvedValue(undefined),
      leave: vi.fn(),
      leaveAndUnwatch: vi.fn(),
      toggleMute: vi.fn(),
      toggleDeafen: vi.fn(),
      resumeRemoteAudio: vi.fn().mockResolvedValue(undefined),
      reconnect: vi.fn().mockResolvedValue(undefined),
      dismissError: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideLocationMocks(),
        { provide: AuthService, useValue: mockAuthService },
        { provide: DraftService, useValue: mockDraftService },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: VoiceChatService, useValue: mockVoiceService },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('watches global voice room across all pages and renders global invite and active call controls', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(mockVoiceService.watchRoom).toHaveBeenCalledWith('hus');

    // Opponent enters global voice -> invite strip appears in global header even with no active draft
    mockVoiceService.opponentInVoice.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Сайд-Хусайн в голосовом чате');

    const joinBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((btn) => btn.textContent?.trim() === 'Войти');
    expect(joinBtn).toBeTruthy();
    joinBtn?.click();
    expect(mockVoiceService.join).toHaveBeenCalledWith('hus');

    // User joins global voice -> active controls appear in global header
    mockVoiceService.isJoined.set(true);
    mockVoiceService.status.set('connected');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('В эфире');

    const muteBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Выключить микрофон"]',
    ) as HTMLButtonElement | null;
    expect(muteBtn).toBeTruthy();
    muteBtn?.click();
    expect(mockVoiceService.toggleMute).toHaveBeenCalled();

    // Logout tears down global voice cleanly
    fixture.componentInstance.logout();
    expect(mockVoiceService.leaveAndUnwatch).toHaveBeenCalled();
  });
});
