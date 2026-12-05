export const UNIT_TYPES = [
  'COMANDO_NACIONAL',
  'COMANDO_PROVINCIAL',
  'COMANDO_MUNICIPAL',
  'ESQUADRA',
  'POSTO_POLICIAL',
  'OUTRA_UNIDADE',
] as const;

export type UnitType = (typeof UNIT_TYPES)[number];

export const UNIT_TYPE_LABELS: Record<UnitType, string> = {
  COMANDO_NACIONAL: 'Comando Nacional',
  COMANDO_PROVINCIAL: 'Comando Provincial',
  COMANDO_MUNICIPAL: 'Comando Municipal',
  ESQUADRA: 'Esquadra Policial',
  POSTO_POLICIAL: 'Posto Policial',
  OUTRA_UNIDADE: 'Outra Unidade Policial',
};

export type CoordinateVerification = 'VERIFIED' | 'PROVISIONAL';

export interface UnitCoordinates {
  latitude: number;
  longitude: number;
  verification: CoordinateVerification;
}
