import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideLocationMocks } from '@angular/common/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DraftPage, { PlayerSearchResult } from './draft.page';
import { DraftService } from '../core/draft.service';
import { PicksService } from '../core/picks.service';
import { AuthService } from '../core/auth.service';
import { VoiceChatService, type VoiceStatus } from '../core/voice-chat.service';
import { DraftState } from 'src/server/routes/api/v1/draft/state';
import { PicksModel } from 'src/server/routes/api/v1/picks';

function createPick(overrides: Partial<PicksModel>): PicksModel {
  return {
    gameweek: 5,
    owner: 'hus',
    points: 0,
    name: 'Player',
    club: 'ARS',
    photo_url: '',
    position: 'CM',
    price: 50,
    pick_order: 1,
    is_captain: false,
    ...overrides,
  };
}

describe('DraftPage safeguards and UX', () => {
  let mockDraftService: {
    state: ReturnType<typeof signal<DraftState>>;
    loading: ReturnType<typeof signal<boolean>>;
    picksVersion: ReturnType<typeof signal<number>>;
    fetchState: ReturnType<typeof vi.fn>;
    listenForPicks: ReturnType<typeof vi.fn>;
    unsubscribeFromPicks: ReturnType<typeof vi.fn>;
    pickPlayer: ReturnType<typeof vi.fn>;
    undoLastPick: ReturnType<typeof vi.fn>;
    searchPlayers: ReturnType<typeof vi.fn>;
    setCaptain: ReturnType<typeof vi.fn>;
  };
  let mockPicksService: { getPicks: ReturnType<typeof vi.fn> };
  let mockAuthService: { currentUser: ReturnType<typeof signal<'hus' | 'saidhus' | null>> };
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
    mockDraftService = {
      state: signal<DraftState>({
        isActive: true,
        gameweek: 5,
        currentTurn: 'hus',
        husBudget: 300,
        saidhusBudget: 300,
        picksCount: 3,
        lastPick: null,
      }),
      loading: signal(false),
      picksVersion: signal(0),
      fetchState: vi.fn(),
      listenForPicks: vi.fn(),
      unsubscribeFromPicks: vi.fn(),
      pickPlayer: vi.fn().mockResolvedValue(undefined),
      undoLastPick: vi.fn().mockResolvedValue(undefined),
      searchPlayers: vi.fn().mockResolvedValue([]),
      setCaptain: vi.fn().mockResolvedValue(undefined),
    };

    mockPicksService = {
      getPicks: vi.fn().mockResolvedValue([]),
    };

    mockAuthService = {
      currentUser: signal<'hus' | 'saidhus' | null>('hus'),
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
      imports: [DraftPage],
      providers: [
        provideRouter([]),
        provideLocationMocks(),
        { provide: DraftService, useValue: mockDraftService },
        { provide: PicksService, useValue: mockPicksService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: VoiceChatService, useValue: mockVoiceService },
      ],
    }).compileComponents();
  });

  it('tracks club counts per current user and flags clubs at the 3-player limit', () => {
    const fixture = TestBed.createComponent(DraftPage);
    const component = fixture.componentInstance;

    component.picks.set([
      createPick({ owner: 'hus', name: 'Saka', club: 'ARS', pick_order: 1 }),
      createPick({ owner: 'hus', name: 'Odegaard', club: 'ARS', pick_order: 2 }),
      createPick({ owner: 'hus', name: 'Saliba', club: 'ars', pick_order: 3 }),
      createPick({ owner: 'saidhus', name: 'Haaland', club: 'MCI', pick_order: 1 }),
      createPick({ owner: 'saidhus', name: 'Foden', club: 'MCI', pick_order: 2 }),
      createPick({ owner: 'saidhus', name: 'Rodri', club: 'MCI', pick_order: 3 }),
    ]);

    expect(component.getClubPickCount('ARS')).toBe(3);
    expect(component.isClubLimitReached('ARS')).toBe(true);
    expect(component.getClubPickCount('MCI')).toBe(0);
    expect(component.isClubLimitReached('MCI')).toBe(false);
  });

  it('prevents picking a 4th club player and sets an inline error banner', async () => {
    const fixture = TestBed.createComponent(DraftPage);
    const component = fixture.componentInstance;

    component.picks.set([
      createPick({ owner: 'hus', name: 'Saka', club: 'ARS', pick_order: 1 }),
      createPick({ owner: 'hus', name: 'Odegaard', club: 'ARS', pick_order: 2 }),
      createPick({ owner: 'hus', name: 'Saliba', club: 'ARS', pick_order: 3 }),
    ]);

    const fourthArsenalPlayer: PlayerSearchResult = {
      name: 'Declan Rice',
      club: 'ARS',
      photo_url: '',
      selectedPos: 'CM',
      selectedPrice: 110,
    };

    await component.pick(fourthArsenalPlayer);

    expect(mockDraftService.pickPlayer).not.toHaveBeenCalled();
    expect(component.actionError()).toBe('Нельзя выбрать больше 3 игроков из одного клуба (ARS)');
  });

  it('disables already-drafted, club-limited, and over-budget players in search results', () => {
    mockDraftService.state.set({
      isActive: true,
      gameweek: 5,
      currentTurn: 'hus',
      husBudget: 100,
      saidhusBudget: 200,
      picksCount: 4,
      lastPick: null,
    });

    const fixture = TestBed.createComponent(DraftPage);
    const component = fixture.componentInstance;

    component.picks.set([
      createPick({ owner: 'hus', name: 'Saka', club: 'ARS', pick_order: 1 }),
      createPick({ owner: 'hus', name: 'Odegaard', club: 'ARS', pick_order: 2 }),
      createPick({ owner: 'hus', name: 'Saliba', club: 'ARS', pick_order: 3 }),
      createPick({ owner: 'saidhus', name: 'Cole Palmer', club: 'CHE', pick_order: 1 }),
    ]);
    component.searchResults.set([
      {
        name: 'Declan Rice',
        club: 'ARS',
        photo_url: '',
        selectedPos: 'CM',
        selectedPrice: 80,
      },
      {
        name: 'Cole Palmer',
        club: 'CHE',
        photo_url: '',
        selectedPos: 'AM',
        selectedPrice: 80,
      },
      {
        name: 'Erling Haaland',
        club: 'MCI',
        photo_url: '',
        selectedPos: 'ST',
        selectedPrice: 180,
      },
      {
        name: 'Jarrod Bowen',
        club: 'WHU',
        photo_url: '',
        selectedPos: 'RW',
        selectedPrice: 45,
      },
    ]);

    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Лимит клуба (3/3)');
    expect(text).toContain('Выбран (Сайд-Хусайн)');
    expect(text).toContain('Не хватает бюджета');

    const pickButtons = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).filter((btn) => btn.textContent?.trim() === 'Забрать');

    expect(pickButtons).toHaveLength(4);
    expect(pickButtons[0].disabled).toBe(true); // club limit
    expect(pickButtons[1].disabled).toBe(true); // already drafted
    expect(pickButtons[2].disabled).toBe(true); // over budget
    expect(pickButtons[3].disabled).toBe(false); // valid pick
  });

  it('shows undo button when current user made the last pick and turn went to opponent', () => {
    mockDraftService.state.set({
      isActive: true,
      gameweek: 5,
      currentTurn: 'saidhus',
      husBudget: 180,
      saidhusBudget: 300,
      picksCount: 1,
      lastPick: {
        id: 88,
        owner: 'hus',
        player: 'Bukayo Saka',
        club: 'ARS',
        position: 'RW',
        price: 120,
        pick_order: 1,
      },
    });

    const fixture = TestBed.createComponent(DraftPage);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Последний выбор: Bukayo Saka');
    expect(text).toContain('Отменить последний пик');

    const undoButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((btn) => btn.textContent?.includes('Отменить последний пик'));

    expect(undoButton).toBeTruthy();
    undoButton?.click();

    expect(mockDraftService.undoLastPick).toHaveBeenCalledWith(5, 'hus', 88);
  });

  it('hides undo button when it is current user turn, opponent made last pick, or draft finished', () => {
    const fixture = TestBed.createComponent(DraftPage);

    mockDraftService.state.set({
      isActive: true,
      gameweek: 5,
      currentTurn: 'hus',
      husBudget: 180,
      saidhusBudget: 120,
      picksCount: 2,
      lastPick: {
        id: 89,
        owner: 'saidhus',
        player: 'Erling Haaland',
        club: 'MCI',
        position: 'ST',
        price: 180,
        pick_order: 1,
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Отменить последний пик');

    mockDraftService.state.set({
      isActive: false,
      gameweek: 5,
      currentTurn: null,
      husBudgetLeft: 10,
      saidhusBudgetLeft: 20,
      picksCount: 22,
      lastPick: null,
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Отменить последний пик');
  });

  it('resyncs state and shows inline error when undoLastPick fails', async () => {
    mockDraftService.state.set({
      isActive: true,
      gameweek: 5,
      currentTurn: 'saidhus',
      husBudget: 180,
      saidhusBudget: 300,
      picksCount: 1,
      lastPick: {
        id: 88,
        owner: 'hus',
        player: 'Bukayo Saka',
        club: 'ARS',
        position: 'RW',
        price: 120,
        pick_order: 1,
      },
    });
    mockDraftService.undoLastPick.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        statusText: 'Conflict',
        error: { statusMessage: 'Cannot undo: it is already your turn' },
      }),
    );

    const fixture = TestBed.createComponent(DraftPage);
    await fixture.componentInstance.undoLastPick();

    expect(mockDraftService.fetchState).toHaveBeenCalledWith({ silent: true });
    expect(fixture.componentInstance.actionError()).toBe(
      'Не удалось отменить последний пик: Cannot undo: it is already your turn',
    );
  });

  it('clears stale captainSelection when the selected captain pick is undone', () => {
    const fixture = TestBed.createComponent(DraftPage);
    const component = fixture.componentInstance;

    component.picks.set([
      createPick({ owner: 'hus', name: 'Saka', is_captain: true, pick_order: 1 }),
    ]);
    fixture.detectChanges();
    expect(component.captainSelection()).toBe('Saka');

    component.picks.set([]);
    fixture.detectChanges();
    expect(component.captainSelection()).toBeNull();
  });

  it('computes per-slot budget averages and 22-slot alternating draft timeline', () => {
    mockDraftService.state.set({
      isActive: true,
      gameweek: 5,
      currentTurn: 'saidhus',
      husBudget: 240,
      saidhusBudget: 300,
      picksCount: 3,
      lastPick: null,
    });

    const fixture = TestBed.createComponent(DraftPage);
    const component = fixture.componentInstance;

    component.picks.set([
      createPick({ owner: 'hus', name: 'Saka', pick_order: 1 }),
      createPick({ owner: 'hus', name: 'Saliba', pick_order: 2 }),
      createPick({ owner: 'saidhus', name: 'Haaland', pick_order: 1 }),
    ]);

    expect(component.husAvgPerSlot()).toBe(26.7);
    expect(component.saidhusAvgPerSlot()).toBe(30);

    const slots = component.draftTimelineSlots();
    expect(slots).toHaveLength(22);
    expect(slots[0].state).toBe('hus');
    expect(slots[1].state).toBe('saidhus');
    expect(slots[2].state).toBe('hus');
    expect(slots[3]).toMatchObject({ state: 'active', activeOwner: 'saidhus' });
    expect(slots[4].state).toBe('empty');
  });

  it('allows toggling scout search during opponent turn with disabled pick button', () => {
    mockDraftService.state.set({
      isActive: true,
      gameweek: 5,
      currentTurn: 'saidhus',
      husBudget: 200,
      saidhusBudget: 200,
      picksCount: 1,
      lastPick: null,
    });

    const fixture = TestBed.createComponent(DraftPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.showSearchConsole()).toBe(false);

    component.toggleScoutMode();
    component.searchResults.set([
      {
        name: 'Jarrod Bowen',
        club: 'WHU',
        photo_url: '',
        selectedPos: 'RW',
        selectedPrice: 45,
      },
    ]);
    fixture.detectChanges();

    expect(component.showSearchConsole()).toBe(true);
    const waitButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((btn) => btn.textContent?.trim() === 'Ждём ход');

    expect(waitButton).toBeTruthy();
    expect(waitButton?.disabled).toBe(true);
  });

  it('switches mobile squad tab between current user team and opponent team', () => {
    const fixture = TestBed.createComponent(DraftPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.mobileSquadTab()).toBe('mine');

    const tabs = Array.from(
      fixture.nativeElement.querySelectorAll('[role="tab"]') as NodeListOf<HTMLButtonElement>,
    );
    expect(tabs).toHaveLength(2);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');

    tabs[1].click();
    fixture.detectChanges();

    expect(component.mobileSquadTab()).toBe('opponent');
    expect(tabs[0].getAttribute('aria-selected')).toBe('false');
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
  });

  it('renders current gameweek fixture badges on search results and supports quick search from schedule', () => {
    const fixture = TestBed.createComponent(DraftPage);
    const component = fixture.componentInstance;

    component.gameweekSchedule.set({
      gameweek: 5,
      currentFixtures: [],
      fixtureByClub: {
        WHU: [
          {
            fixtureId: 101,
            opponentShortName: 'SOU',
            opponentName: 'Southampton',
            isHome: true,
            difficulty: 2,
            kickoffTime: '2026-12-12T15:00:00Z',
          },
        ],
      },
      previousGameweek: 4,
      previousGameweeks: [4, 3, 2, 1],
      previousFixtures: [],
    });

    component.searchResults.set([
      {
        name: 'Jarrod Bowen',
        club: 'WHU',
        photo_url: '',
        selectedPos: 'RW',
        selectedPrice: 45,
      },
    ]);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('vs SOU');
    expect(text).toContain('(H)');

    // Quick-search from schedule opens scout mode during opponent turn and triggers search
    mockDraftService.state.set({
      isActive: true,
      gameweek: 5,
      currentTurn: 'saidhus',
      husBudget: 200,
      saidhusBudget: 200,
      picksCount: 1,
      lastPick: null,
    });

    component.searchPlayerFromSchedule('Saka');
    expect(component.scoutOpen()).toBe(true);
    expect(component.searchQuery).toBe('Saka');
    expect(mockDraftService.searchPlayers).toHaveBeenCalledWith('Saka');
  });

  it('shows voice invite banner when opponent is in voice and active voice controls when joined', () => {
    const fixture = TestBed.createComponent(DraftPage);
    fixture.detectChanges();

    expect(mockVoiceService.watchRoom).toHaveBeenCalledWith(5, 'hus');

    // Opponent enters voice room -> invite strip appears
    mockVoiceService.opponentInVoice.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Сайд-Хусайн в голосовом чате');

    const joinBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((btn) => btn.textContent?.trim() === 'Войти');
    expect(joinBtn).toBeTruthy();
    joinBtn?.click();
    expect(mockVoiceService.join).toHaveBeenCalledWith(5, 'hus');

    // User joins voice -> active controls appear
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

    const leaveBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Выйти из голосового чата"]',
    ) as HTMLButtonElement | null;
    expect(leaveBtn).toBeTruthy();
    leaveBtn?.click();
    expect(mockVoiceService.leave).toHaveBeenCalled();
  });
});
