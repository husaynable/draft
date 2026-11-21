import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideLocationMocks } from '@angular/common/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DraftPage, { PlayerSearchResult } from './draft.page';
import { DraftService } from '../core/draft.service';
import { PicksService } from '../core/picks.service';
import { AuthService } from '../core/auth.service';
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

describe('DraftPage club limit', () => {
  let mockDraftService: {
    state: ReturnType<typeof signal<DraftState>>;
    loading: ReturnType<typeof signal<boolean>>;
    picksVersion: ReturnType<typeof signal<number>>;
    fetchState: ReturnType<typeof vi.fn>;
    listenForPicks: ReturnType<typeof vi.fn>;
    unsubscribeFromPicks: ReturnType<typeof vi.fn>;
    pickPlayer: ReturnType<typeof vi.fn>;
    searchPlayers: ReturnType<typeof vi.fn>;
    setCaptain: ReturnType<typeof vi.fn>;
  };
  let mockPicksService: { getPicks: ReturnType<typeof vi.fn> };
  let mockAuthService: { currentUser: ReturnType<typeof signal<'hus' | 'saidhus' | null>> };

  beforeEach(async () => {
    mockDraftService = {
      state: signal<DraftState>({
        isActive: true,
        gameweek: 5,
        currentTurn: 'hus',
        husBudget: 300,
        saidhusBudget: 300,
        picksCount: 3,
      }),
      loading: signal(false),
      picksVersion: signal(0),
      fetchState: vi.fn(),
      listenForPicks: vi.fn(),
      unsubscribeFromPicks: vi.fn(),
      pickPlayer: vi.fn().mockResolvedValue(undefined),
      searchPlayers: vi.fn().mockResolvedValue([]),
      setCaptain: vi.fn().mockResolvedValue(undefined),
    };

    mockPicksService = {
      getPicks: vi.fn().mockResolvedValue([]),
    };

    mockAuthService = {
      currentUser: signal<'hus' | 'saidhus' | null>('hus'),
    };

    await TestBed.configureTestingModule({
      imports: [DraftPage],
      providers: [
        provideRouter([]),
        provideLocationMocks(),
        { provide: DraftService, useValue: mockDraftService },
        { provide: PicksService, useValue: mockPicksService },
        { provide: AuthService, useValue: mockAuthService },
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

  it('prevents calling pickPlayer when the current user already has 3 players from that club', async () => {
    const fixture = TestBed.createComponent(DraftPage);
    const component = fixture.componentInstance;
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => undefined);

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
    expect(alertSpy).toHaveBeenCalledWith('Нельзя выбрать больше 3 игроков из одного клуба (ARS)');
    alertSpy.mockRestore();
  });

  it('disables the pick button and renders the club limit badge in search results', () => {
    const fixture = TestBed.createComponent(DraftPage);
    const component = fixture.componentInstance;

    component.picks.set([
      createPick({ owner: 'hus', name: 'Saka', club: 'ARS', pick_order: 1 }),
      createPick({ owner: 'hus', name: 'Odegaard', club: 'ARS', pick_order: 2 }),
      createPick({ owner: 'hus', name: 'Saliba', club: 'ARS', pick_order: 3 }),
    ]);
    component.searchResults.set([
      {
        name: 'Declan Rice',
        club: 'ARS',
        photo_url: '',
        selectedPos: 'CM',
        selectedPrice: 110,
      },
      {
        name: 'Erling Haaland',
        club: 'MCI',
        photo_url: '',
        selectedPos: 'ST',
        selectedPrice: 180,
      },
    ]);

    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Лимит клуба (3/3)');

    const pickButtons = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).filter((btn) => btn.textContent?.trim() === 'Забрать');

    expect(pickButtons).toHaveLength(2);
    expect(pickButtons[0].disabled).toBe(true);
    expect(pickButtons[1].disabled).toBe(false);
  });
});
