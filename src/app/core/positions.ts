export const ALL_POSITIONS = [
  'GK',
  'LB',
  'CB',
  'RB',
  'LM',
  'CM',
  'RM',
  'LW',
  'AM',
  'RW',
  'CF',
  'ST',
] as const;

export const POSITION_ORDER: Record<string, number> = {
  GK: 1,
  LB: 2,
  LWB: 2.5,
  CB: 3,
  RB: 4,
  RWB: 4.5,
  LM: 5,
  DM: 5.5,
  CDM: 5.5,
  CM: 6,
  RM: 7,
  LW: 8,
  AM: 9,
  CAM: 9,
  RW: 10,
  CF: 11,
  SS: 11.5,
  ST: 12,
};

export function getPositionOrder(pos: string | null | undefined): number {
  const normalized = (pos || '').trim().toUpperCase();
  return POSITION_ORDER[normalized] ?? 99;
}

export type PositionGroup = 'GK' | 'DEF' | 'MID' | 'ATT';

export function getPositionGroup(pos: string | null | undefined): PositionGroup {
  const normalized = (pos || '').trim().toUpperCase();
  if (normalized === 'GK') return 'GK';
  if (['LB', 'LWB', 'CB', 'RB', 'RWB'].includes(normalized)) return 'DEF';
  if (['LM', 'DM', 'CDM', 'CM', 'RM', 'AM', 'CAM'].includes(normalized)) return 'MID';
  return 'ATT';
}

export function getOwnerDisplayName(owner: string | null | undefined): string {
  const normalized = (owner || '').trim().toLowerCase();
  if (normalized === 'hus') return 'Хусайн';
  if (normalized === 'saidhus') return 'Сайд-Хусайн';
  return owner || '—';
}
