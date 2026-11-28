import { PicksModel } from 'src/server/routes/api/v1/picks';

export type FieldBand = 'gk' | 'def' | 'mid' | 'am' | 'fwd';
export type FieldLane = 'left' | 'center' | 'right';

export interface PositionedPick {
  key: string;
  pick: PicksModel;
  shortName: string;
  positionLabel: string;
  band: FieldBand;
  lane: FieldLane;
  /** Horizontal percentage coordinate on the pitch (0 = left touchline, 100 = right touchline). */
  x: number;
  /** Vertical percentage coordinate on the pitch (0 = attacking goal, 100 = own goal). */
  y: number;
}

export interface FieldLayout {
  slots: PositionedPick[];
  formation: string | null;
}

interface BandBuckets {
  left: PicksModel[];
  center: PicksModel[];
  right: PicksModel[];
}

const SURNAME_PARTICLES = new Set([
  'al',
  'ben',
  'da',
  'das',
  'de',
  'del',
  'della',
  'der',
  'di',
  'dos',
  'du',
  'el',
  'ibn',
  'la',
  'le',
  'mac',
  'mc',
  'san',
  'st',
  'van',
  'von',
]);

const POSITION_SORT_PRIORITY: Record<string, number> = {
  GK: 1,
  LB: 2,
  LWB: 3,
  CB: 4,
  RB: 5,
  RWB: 6,
  LM: 7,
  DM: 8,
  CDM: 9,
  CM: 10,
  RM: 11,
  LW: 12,
  AM: 13,
  CAM: 14,
  CF: 15,
  RW: 16,
  SS: 17,
  ST: 18,
};

function normalizePosition(position: string | null | undefined): string {
  return (position || '').trim().toUpperCase();
}

function compareStablePicks(a: PicksModel, b: PicksModel): number {
  const posDiff =
    (POSITION_SORT_PRIORITY[normalizePosition(a.position)] ?? 99) -
    (POSITION_SORT_PRIORITY[normalizePosition(b.position)] ?? 99);
  if (posDiff !== 0) return posDiff;

  const orderDiff = (a.pick_order || 999) - (b.pick_order || 999);
  if (orderDiff !== 0) return orderDiff;

  return (a.name || '').localeCompare(b.name || '');
}

/**
 * Formats a player's display name for compact pitch plates while keeping
 * compound surnames (e.g. "van Dijk", "De Bruyne", "van de Ven") intact.
 */
export function formatPitchPlayerName(fullName: string): string {
  const cleaned = (fullName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (cleaned.length <= 12) return cleaned;

  const parts = cleaned.split(' ');
  if (parts.length === 1) return cleaned;

  let startIdx = parts.length - 1;
  while (startIdx > 1 && SURNAME_PARTICLES.has(parts[startIdx - 1].toLowerCase())) {
    startIdx -= 1;
  }

  return parts.slice(startIdx).join(' ');
}

function evenlySpaced(count: number, min: number, max: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [(min + max) / 2];
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, idx) => Number((min + idx * step).toFixed(2)));
}

function computeLeftXs(leftCount: number, centerCount: number): number[] {
  if (leftCount === 0) return [];
  if (leftCount === 1) {
    if (centerCount >= 4) return [10];
    if (centerCount === 3) return [11];
    return [14];
  }
  if (leftCount === 2) return [11.5, 25.5];
  return evenlySpaced(leftCount, 10, 34);
}

function computeRightXs(rightCount: number, centerCount: number): number[] {
  if (rightCount === 0) return [];
  if (rightCount === 1) {
    if (centerCount >= 4) return [90];
    if (centerCount === 3) return [89];
    return [86];
  }
  if (rightCount === 2) return [74.5, 88.5];
  return evenlySpaced(rightCount, 66, 90);
}

function computeCenterXs(leftCount: number, centerCount: number, rightCount: number): number[] {
  if (centerCount === 0) return [];

  const hasSingleFlankMax = leftCount <= 1 && rightCount <= 1;
  const hasAnyFlank = leftCount > 0 || rightCount > 0;

  if (hasSingleFlankMax) {
    if (centerCount === 1) return [50];
    if (centerCount === 2) return hasAnyFlank ? [37.5, 62.5] : [34, 66];
    if (centerCount === 3) return hasAnyFlank ? [30.5, 50, 69.5] : [25, 50, 75];
    if (centerCount === 4) return hasAnyFlank ? [26, 42, 58, 74] : [18, 39.33, 60.67, 82];
    return hasAnyFlank ? evenlySpaced(centerCount, 24, 76) : evenlySpaced(centerCount, 18, 82);
  }

  // Edge case: 2+ players stacked on one or both flanks — keep center safely between them.
  const leftBound = leftCount >= 2 ? 40 : leftCount === 1 ? 28 : 20;
  const rightBound = rightCount >= 2 ? 60 : rightCount === 1 ? 72 : 80;
  if (centerCount === 1) {
    return leftCount >= 2 && rightCount === 0
      ? [54]
      : rightCount >= 2 && leftCount === 0
        ? [46]
        : [50];
  }
  return evenlySpaced(centerCount, leftBound, rightBound);
}

function createEmptyBuckets(): BandBuckets {
  return { left: [], center: [], right: [] };
}

function classifyPosition(
  position: string,
  hasStrikers: boolean,
  hasAttackingMids: boolean,
  hasWingers: boolean,
): { band: FieldBand; lane: FieldLane } {
  switch (position) {
    case 'GK':
      return { band: 'gk', lane: 'center' };
    case 'LB':
    case 'LWB':
      return { band: 'def', lane: 'left' };
    case 'CB':
      return { band: 'def', lane: 'center' };
    case 'RB':
    case 'RWB':
      return { band: 'def', lane: 'right' };
    case 'LM':
      return { band: 'mid', lane: 'left' };
    case 'CM':
    case 'DM':
    case 'CDM':
      return { band: 'mid', lane: 'center' };
    case 'RM':
      return { band: 'mid', lane: 'right' };
    case 'LW':
      return { band: 'am', lane: 'left' };
    case 'AM':
    case 'CAM':
      return { band: 'am', lane: 'center' };
    case 'RW':
      return { band: 'am', lane: 'right' };
    case 'ST':
    case 'SS':
      return { band: 'fwd', lane: 'center' };
    case 'CF':
      // When paired with a striker + wingers and no dedicated AM, CF plays as the #10/second striker.
      if (hasStrikers && !hasAttackingMids && hasWingers) {
        return { band: 'am', lane: 'center' };
      }
      return { band: 'fwd', lane: 'center' };
    default:
      return { band: 'mid', lane: 'center' };
  }
}

function computeBandBaseY(bands: Record<FieldBand, BandBuckets>): Record<FieldBand, number> {
  const hasFwd = bands.fwd.left.length + bands.fwd.center.length + bands.fwd.right.length > 0;
  const hasAmCenter = bands.am.center.length > 0;
  const hasAmFlanks = bands.am.left.length + bands.am.right.length > 0;
  const hasAm = hasAmCenter || hasAmFlanks;
  const hasMid = bands.mid.left.length + bands.mid.center.length + bands.mid.right.length > 0;

  // Goalkeeper and defense stay anchored in their true defensive pitch zones.
  const gk = 89.5;
  const def = 72.5;

  // Full 5-line tactical shape (e.g. 4-2-3-1, 4-3-1-2)
  if (hasAm && hasAmCenter && hasMid && hasFwd) {
    return { fwd: 11.5, am: 32, mid: 52.5, def, gk };
  }

  // Classic front-3 wingers + striker shape without AM (e.g. 4-3-3, 3-4-3)
  if (hasAm && !hasAmCenter && hasFwd) {
    return { fwd: 13, am: 23, mid: 48.5, def, gk };
  }

  // 4-line shape with no attacking-mid / wingers band (e.g. 4-4-2, 3-5-2, 5-3-2)
  if (!hasAm && hasMid && hasFwd) {
    return { fwd: 17, am: 32, mid: 46, def, gk };
  }

  // Strikerless attacking-mid/winger front (e.g. LW - AM - RW)
  if (hasAm && !hasFwd) {
    return { fwd: 13.5, am: 24, mid: 49, def, gk };
  }

  // No central midfield band (e.g. partial draft or attacking-heavy lineup)
  if (hasAm && !hasMid) {
    return { fwd: 13, am: 35, mid: 50, def, gk };
  }

  return { fwd: 13.5, am: 31.5, mid: 50, def, gk };
}

function getIndividualYOffset(
  band: FieldBand,
  lane: FieldLane,
  position: string,
  buckets: BandBuckets,
  indexInLane: number,
  laneCount: number,
): number {
  let offset = 0;

  if (band === 'def' && lane !== 'center') {
    if (position === 'LWB' || position === 'RWB') {
      offset -= 5;
    } else if (buckets.center.length > 0) {
      // Natural fullback overlap slightly ahead of center-backs
      offset -= 3;
    } else {
      offset -= 1.5;
    }
  } else if (band === 'mid') {
    if (lane !== 'center' && buckets.center.length > 0) {
      offset -= 2;
    } else if ((position === 'DM' || position === 'CDM') && buckets.center.length > 1) {
      offset += 3;
    }
  } else if (band === 'am' && lane !== 'center' && buckets.center.length > 0) {
    // Wingers sit slightly higher than the central #10
    offset -= 2.5;
  }

  // Subtle vertical stagger if 2+ players share the exact same flank
  if (lane !== 'center' && laneCount >= 2) {
    offset += indexInLane % 2 === 0 ? -3 : 3;
  }

  return offset;
}

function computeFormation(
  bands: Record<FieldBand, BandBuckets>,
  totalCount: number,
): string | null {
  const defCount = bands.def.left.length + bands.def.center.length + bands.def.right.length;
  const midCount = bands.mid.left.length + bands.mid.center.length + bands.mid.right.length;
  const amCenterCount = bands.am.center.length;
  const amFlanksCount = bands.am.left.length + bands.am.right.length;
  const amCount = amCenterCount + amFlanksCount;
  const fwdCount = bands.fwd.left.length + bands.fwd.center.length + bands.fwd.right.length;

  const outfieldCount = defCount + midCount + amCount + fwdCount;
  if (outfieldCount === 0 || totalCount < 11) {
    return null;
  }

  // Combine wingers + striker into a classic front-3/front-4 (e.g. 4-3-3, 3-4-3) when there is no central AM
  const lines =
    amCenterCount === 0 && amFlanksCount > 0 && fwdCount > 0
      ? [defCount, midCount, amFlanksCount + fwdCount]
      : [defCount, midCount, amCount, fwdCount];

  const nonZero = lines.filter((count) => count > 0);
  return nonZero.length >= 2 ? nonZero.join('-') : null;
}

export function buildFieldLayout(picks: PicksModel[]): FieldLayout {
  if (!picks || picks.length === 0) {
    return { slots: [], formation: null };
  }

  const normalizedPicks = [...picks].sort(compareStablePicks);

  const hasStrikers = normalizedPicks.some((p) => {
    const pos = normalizePosition(p.position);
    return pos === 'ST' || pos === 'SS';
  });
  const hasAttackingMids = normalizedPicks.some((p) => {
    const pos = normalizePosition(p.position);
    return pos === 'AM' || pos === 'CAM';
  });
  const hasWingers = normalizedPicks.some((p) => {
    const pos = normalizePosition(p.position);
    return pos === 'LW' || pos === 'RW';
  });

  const bands: Record<FieldBand, BandBuckets> = {
    fwd: createEmptyBuckets(),
    am: createEmptyBuckets(),
    mid: createEmptyBuckets(),
    def: createEmptyBuckets(),
    gk: createEmptyBuckets(),
  };

  for (const pick of normalizedPicks) {
    const pos = normalizePosition(pick.position);
    const { band, lane } = classifyPosition(pos, hasStrikers, hasAttackingMids, hasWingers);
    bands[band][lane].push(pick);
  }

  const baseY = computeBandBaseY(bands);
  const bandOrder: FieldBand[] = ['fwd', 'am', 'mid', 'def', 'gk'];
  const slots: PositionedPick[] = [];
  const seenKeys = new Map<string, number>();

  for (const band of bandOrder) {
    const buckets = bands[band];
    const leftXs = computeLeftXs(buckets.left.length, buckets.center.length);
    const centerXs = computeCenterXs(
      buckets.left.length,
      buckets.center.length,
      buckets.right.length,
    );
    const rightXs = computeRightXs(buckets.right.length, buckets.center.length);

    const laneEntries: { lane: FieldLane; items: PicksModel[]; xs: number[] }[] = [
      { lane: 'left', items: buckets.left, xs: leftXs },
      { lane: 'center', items: buckets.center, xs: centerXs },
      { lane: 'right', items: buckets.right, xs: rightXs },
    ];

    for (const { lane, items, xs } of laneEntries) {
      items.forEach((pick, idx) => {
        const positionLabel = normalizePosition(pick.position) || '—';
        const yOffset = getIndividualYOffset(band, lane, positionLabel, buckets, idx, items.length);
        const y = Math.min(93, Math.max(8, Number((baseY[band] + yOffset).toFixed(2))));
        const baseKey = `${pick.name}-${positionLabel}-${pick.pick_order ?? 0}`;
        const dupCount = seenKeys.get(baseKey) ?? 0;
        seenKeys.set(baseKey, dupCount + 1);

        slots.push({
          key: dupCount === 0 ? baseKey : `${baseKey}-${dupCount}`,
          pick,
          shortName: formatPitchPlayerName(pick.name),
          positionLabel,
          band,
          lane,
          x: xs[idx],
          y,
        });
      });
    }
  }

  return {
    slots,
    formation: computeFormation(bands, normalizedPicks.length),
  };
}
