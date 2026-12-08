import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { PicksModel } from 'src/server/routes/api/v1/picks';
import { buildFieldLayout, formatPitchPlayerName } from './picks-field-layout';
import { PicksFieldComponent } from './picks-field.component';

function makePick(overrides: Partial<PicksModel> & { position: string; name: string }): PicksModel {
  return {
    gameweek: 1,
    owner: 'hus',
    points: 6,
    club: 'ARS',
    photo_url: '',
    price: 50,
    pick_order: 1,
    is_captain: false,
    ...overrides,
  };
}

describe('buildFieldLayout', () => {
  it('anchors LB, LM, LW to the left flank even when alone or asymmetric', () => {
    const soloLb = buildFieldLayout([makePick({ name: 'Andrew Robertson', position: 'LB' })]);
    expect(soloLb.slots[0].lane).toBe('left');
    expect(soloLb.slots[0].x).toBeLessThan(20);

    const asymmetricDef = buildFieldLayout([
      makePick({ name: 'Andrew Robertson', position: 'LB', pick_order: 1 }),
      makePick({ name: 'Virgil van Dijk', position: 'CB', pick_order: 2 }),
      makePick({ name: 'William Saliba', position: 'CB', pick_order: 3 }),
    ]);
    const lb = asymmetricDef.slots.find((s) => s.positionLabel === 'LB')!;
    const cbs = asymmetricDef.slots.filter((s) => s.positionLabel === 'CB');
    expect(lb.x).toBeLessThan(20);
    expect(cbs[0].x).toBeGreaterThan(lb.x);
    expect(cbs[1].x).toBeGreaterThan(cbs[0].x);
    expect(cbs[1].x).toBeLessThan(70); // CB is NOT pushed out to RB flank

    const soloLm = buildFieldLayout([makePick({ name: 'Kaoru Mitoma', position: 'LM' })]);
    expect(soloLm.slots[0].x).toBeLessThan(20);

    const soloLw = buildFieldLayout([makePick({ name: 'Luis Diaz', position: 'LW' })]);
    expect(soloLw.slots[0].x).toBeLessThan(20);
  });

  it('anchors RB, RM, RW to the right flank even when alone or asymmetric', () => {
    const soloRb = buildFieldLayout([makePick({ name: 'Trent Alexander-Arnold', position: 'RB' })]);
    expect(soloRb.slots[0].lane).toBe('right');
    expect(soloRb.slots[0].x).toBeGreaterThan(80);

    const asymmetricDef = buildFieldLayout([
      makePick({ name: 'William Saliba', position: 'CB', pick_order: 1 }),
      makePick({ name: 'Gabriel', position: 'CB', pick_order: 2 }),
      makePick({ name: 'Pedro Porro', position: 'RB', pick_order: 3 }),
    ]);
    const rb = asymmetricDef.slots.find((s) => s.positionLabel === 'RB')!;
    const cbs = asymmetricDef.slots.filter((s) => s.positionLabel === 'CB');
    expect(rb.x).toBeGreaterThan(80);
    expect(cbs[0].x).toBeGreaterThan(30); // CB is NOT pushed out to LB flank
    expect(cbs[1].x).toBeLessThan(rb.x);

    const soloRm = buildFieldLayout([makePick({ name: 'Jarrod Bowen', position: 'RM' })]);
    expect(soloRm.slots[0].x).toBeGreaterThan(80);

    const soloRw = buildFieldLayout([makePick({ name: 'Bukayo Saka', position: 'RW' })]);
    expect(soloRw.slots[0].x).toBeGreaterThan(80);
  });

  it('keeps LW on the left, CF in the center, and RW on the right (fixes old RW/CF ordering bug)', () => {
    const layout = buildFieldLayout([
      makePick({ name: 'Anthony Gordon', position: 'LW', pick_order: 1 }),
      makePick({ name: 'Kai Havertz', position: 'CF', pick_order: 2 }),
      makePick({ name: 'Mohamed Salah', position: 'RW', pick_order: 3 }),
    ]);

    const lw = layout.slots.find((s) => s.positionLabel === 'LW')!;
    const cf = layout.slots.find((s) => s.positionLabel === 'CF')!;
    const rw = layout.slots.find((s) => s.positionLabel === 'RW')!;

    expect(lw.x).toBeLessThan(20);
    expect(cf.x).toBe(50);
    expect(rw.x).toBeGreaterThan(80);
    expect(lw.x).toBeLessThan(cf.x);
    expect(cf.x).toBeLessThan(rw.x);
  });

  it('positions a full 4-3-3 symmetrically with high wingers and detects 4-3-3 formation', () => {
    const picks: PicksModel[] = [
      makePick({ name: 'David Raya', position: 'GK', pick_order: 1 }),
      makePick({ name: 'Josko Gvardiol', position: 'LB', pick_order: 2 }),
      makePick({ name: 'William Saliba', position: 'CB', pick_order: 3 }),
      makePick({ name: 'Virgil van Dijk', position: 'CB', pick_order: 4 }),
      makePick({ name: 'Trent Alexander-Arnold', position: 'RB', pick_order: 5 }),
      makePick({ name: 'Declan Rice', position: 'CM', pick_order: 6 }),
      makePick({ name: 'Rodri', position: 'CM', pick_order: 7 }),
      makePick({ name: 'Martin Odegaard', position: 'CM', pick_order: 8 }),
      makePick({ name: 'Luis Diaz', position: 'LW', pick_order: 9 }),
      makePick({ name: 'Bukayo Saka', position: 'RW', pick_order: 10 }),
      makePick({ name: 'Erling Haaland', position: 'ST', pick_order: 11 }),
    ];

    const layout = buildFieldLayout(picks);
    expect(layout.formation).toBe('4-3-3');
    expect(layout.slots).toHaveLength(11);

    const byPos = (pos: string) => layout.slots.filter((s) => s.positionLabel === pos);
    const lb = byPos('LB')[0];
    const rb = byPos('RB')[0];
    const lw = byPos('LW')[0];
    const rw = byPos('RW')[0];
    const st = byPos('ST')[0];
    const gk = byPos('GK')[0];

    expect(lb.x + rb.x).toBe(100);
    expect(lw.x + rw.x).toBe(100);
    expect(st.x).toBe(50);
    expect(gk.x).toBe(50);
    expect(st.y).toBeLessThan(lw.y);
    expect(lw.y).toBeLessThan(byPos('CM')[0].y);
    expect(byPos('CM')[0].y).toBeLessThan(lb.y);
    expect(lb.y).toBeLessThan(gk.y);
  });

  it('positions a 4-2-3-1 cleanly across 5 bands without overlap and detects 4-2-3-1', () => {
    const picks: PicksModel[] = [
      makePick({ name: 'Alisson', position: 'GK', pick_order: 1 }),
      makePick({ name: 'Antonee Robinson', position: 'LB', pick_order: 2 }),
      makePick({ name: 'Gabriel', position: 'CB', pick_order: 3 }),
      makePick({ name: 'Ibrahima Konate', position: 'CB', pick_order: 4 }),
      makePick({ name: 'Ben White', position: 'RB', pick_order: 5 }),
      makePick({ name: 'Declan Rice', position: 'CM', pick_order: 6 }),
      makePick({ name: 'Moises Caicedo', position: 'CM', pick_order: 7 }),
      makePick({ name: 'Son Heung-Min', position: 'LW', pick_order: 8 }),
      makePick({ name: 'Cole Palmer', position: 'AM', pick_order: 9 }),
      makePick({ name: 'Mohamed Salah', position: 'RW', pick_order: 10 }),
      makePick({ name: 'Alexander Isak', position: 'ST', pick_order: 11 }),
    ];

    const layout = buildFieldLayout(picks);
    expect(layout.formation).toBe('4-2-3-1');

    const st = layout.slots.find((s) => s.positionLabel === 'ST')!;
    const am = layout.slots.find((s) => s.positionLabel === 'AM')!;
    const cm = layout.slots.find((s) => s.positionLabel === 'CM')!;
    const cb = layout.slots.find((s) => s.positionLabel === 'CB')!;
    const gk = layout.slots.find((s) => s.positionLabel === 'GK')!;

    expect(am.y - st.y).toBeGreaterThanOrEqual(18);
    expect(cm.y - am.y).toBeGreaterThanOrEqual(18);
    expect(cb.y - cm.y).toBeGreaterThanOrEqual(18);
    expect(gk.y - cb.y).toBeGreaterThanOrEqual(16);
  });

  it('positions a 5-back (LB + 3 CB + RB) evenly without clipping edges', () => {
    const layout = buildFieldLayout([
      makePick({ name: 'LB Player', position: 'LB', pick_order: 1 }),
      makePick({ name: 'CB 1', position: 'CB', pick_order: 2 }),
      makePick({ name: 'CB 2', position: 'CB', pick_order: 3 }),
      makePick({ name: 'CB 3', position: 'CB', pick_order: 4 }),
      makePick({ name: 'RB Player', position: 'RB', pick_order: 5 }),
    ]);

    const xs = layout.slots.map((s) => s.x);
    expect(xs).toEqual([11, 30.5, 50, 69.5, 89]);
  });

  it('formats pitch display names cleanly while preserving surname particles', () => {
    expect(formatPitchPlayerName('Cole Palmer')).toBe('Cole Palmer');
    expect(formatPitchPlayerName('Erling Haaland')).toBe('Haaland');
    expect(formatPitchPlayerName('Virgil van Dijk')).toBe('van Dijk');
    expect(formatPitchPlayerName('Kevin De Bruyne')).toBe('De Bruyne');
    expect(formatPitchPlayerName('Micky van de Ven')).toBe('van de Ven');
  });
});

describe('PicksFieldComponent', () => {
  it('renders positioned buttons with data-lane/data-position, captain badge, and draft price fallback', async () => {
    await TestBed.configureTestingModule({
      imports: [PicksFieldComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(PicksFieldComponent);
    fixture.componentRef.setInput('title', 'Команда Хусайна');
    fixture.componentRef.setInput('variant', 'red');
    fixture.componentRef.setInput('totalPrice', 120);
    fixture.componentRef.setInput('picks', [
      makePick({ name: 'Andrew Robertson', position: 'LB', price: 45, pick_order: 1 }),
      makePick({
        name: 'Bukayo Saka',
        position: 'RW',
        price: 75,
        pick_order: 2,
        is_captain: true,
        points: null,
      }),
    ]);
    fixture.detectChanges();

    const nodes = Array.from(
      fixture.nativeElement.querySelectorAll('.player-node') as NodeListOf<HTMLButtonElement>,
    );
    expect(nodes).toHaveLength(2);

    const lbNode = nodes.find((n) => n.dataset['position'] === 'LB')!;
    const rwNode = nodes.find((n) => n.dataset['position'] === 'RW')!;

    expect(lbNode.dataset['lane']).toBe('left');
    expect(parseFloat(lbNode.style.left)).toBeLessThan(20);
    expect(rwNode.dataset['lane']).toBe('right');
    expect(parseFloat(rwNode.style.left)).toBeGreaterThan(80);

    // Draft mode (totalPoints is null) displays price on the plate and count badge in header
    expect(lbNode.textContent).toContain('£45m');
    expect(rwNode.textContent).toContain('£75m');
    expect(rwNode.querySelector('.captain-badge')?.textContent?.trim()).toBe('C');
    expect(fixture.nativeElement.textContent).toContain('2/11');

    // Switch to results mode (totalPoints provided) with live stats
    fixture.componentRef.setInput('totalPoints', 14);
    fixture.componentRef.setInput('picks', [
      makePick({
        name: 'Andrew Robertson',
        position: 'LB',
        points: 6,
        is_live: true,
        live_minutes: 62,
        live_stats: {
          clean_sheets: { value: 1, points: 4 },
          assists: { value: 1, points: 3 },
        },
      }),
      makePick({ name: 'Bukayo Saka', position: 'RW', points: 8, is_captain: true }),
    ]);
    fixture.detectChanges();

    const updatedLb = fixture.nativeElement.querySelector(
      '.player-node[data-position="LB"]',
    ) as HTMLElement;
    expect(updatedLb.textContent).toContain('6');
    expect(updatedLb.querySelector('.live-dot')).toBeTruthy();
    expect(updatedLb.querySelector('.live-events-strip')?.textContent).toContain('🎯');
    expect(updatedLb.querySelector('.live-events-strip')?.textContent).toContain('🧤');

    // Finalized pick with stored stats renders event strip without live dot
    fixture.componentRef.setInput('picks', [
      makePick({
        name: 'Andrew Robertson',
        position: 'LB',
        points: 10,
        is_live: false,
        live_minutes: 90,
        live_stats: {
          clean_sheets: { value: 1, points: 4 },
          bonus: { value: 3, points: 3 },
        },
      }),
    ]);
    fixture.detectChanges();

    const finalizedLb = fixture.nativeElement.querySelector(
      '.player-node[data-position="LB"]',
    ) as HTMLElement;
    expect(finalizedLb.querySelector('.live-dot')).toBeFalsy();
    expect(finalizedLb.querySelector('.live-events-strip')?.textContent).toContain('🧤');
    expect(finalizedLb.querySelector('.live-events-strip')?.textContent).toContain('⭐3');
  });
});
