export const UNIT_TYPES = [
  'COMANDO_NACIONAL',
  'COMANDO_PROVINCIAL',
  'DIRECCAO_PROVINCIAL',
  'COMANDO_MUNICIPAL',
  'ESQUADRA',
  'POSTO_POLICIAL',
  'PROTECCAO_CIVIL',
  'UNIDADE_EXECUTIVA',
  'OUTRA_UNIDADE',
] as const;

export type UnitType = (typeof UNIT_TYPES)[number];

export const UNIT_TYPE_LABELS: Record<UnitType, string> = {
  COMANDO_NACIONAL: 'Comando / Órgão Nacional',
  COMANDO_PROVINCIAL: 'Delegação / Comando Provincial (MININT)',
  DIRECCAO_PROVINCIAL: 'Direcção Provincial (Especialidade)',
  COMANDO_MUNICIPAL: 'Delegação / Comando Municipal (MININT)',
  ESQUADRA: 'Esquadra Policial',
  POSTO_POLICIAL: 'Posto Policial',
  PROTECCAO_CIVIL: 'Protecção Civil e Bombeiros (SPCB)',
  UNIDADE_EXECUTIVA: 'Unidade Executiva / Órgão Técnico (SIC/SME/SP/SPV)',
  OUTRA_UNIDADE: 'Outra Unidade Operacional',
};

export const BRANCH_TYPES = [
  'DELEGACAO_MININT',
  'PNA',
  'SIC',
  'SME',
  'SERVICO_PENITENCIARIO',
  'SPCB',
  'SEGURANCA_PRIVADA',
  'OUTRO',
] as const;

export type BranchType = (typeof BRANCH_TYPES)[number];

export const BRANCH_TYPE_LABELS: Record<BranchType, string> = {
  DELEGACAO_MININT: 'Delegação / Comando Geral MININT',
  PNA: 'Polícia Nacional de Angola (PNA)',
  SIC: 'Serviço de Investigação Criminal (SIC)',
  SME: 'Serviço de Migração e Estrangeiros (SME)',
  SERVICO_PENITENCIARIO: 'Serviço Penitenciário',
  SPCB: 'Serviço de Protecção Civil e Bombeiros (SPCB)',
  SEGURANCA_PRIVADA: 'Fiscalização de Segurança Privada',
  OUTRO: 'Outro Órgão / Ramo Técnico',
};

export type CoordinateVerification = 'VERIFIED' | 'PROVISIONAL';

export interface UnitCoordinates {
  latitude: number;
  longitude: number;
  verification: CoordinateVerification;
}
