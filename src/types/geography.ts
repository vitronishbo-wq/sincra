import type { SyncMetadata } from './domain';

export const OFFICIAL_PROVINCE_IDS = [
  'cabinda',
  'zaire',
  'uige',
  'bengo',
  'icolo_e_bengo',
  'luanda',
  'cuanza_norte',
  'cuanza_sul',
  'malanje',
  'lunda_norte',
  'lunda_sul',
  'moxico',
  'moxico_leste',
  'bie',
  'huambo',
  'benguela',
  'namibe',
  'huila',
  'cunene',
  'cubango',
  'cuando',
] as const;

export const PROVINCE_IDS = OFFICIAL_PROVINCE_IDS;
export type OfficialProvinceId = (typeof OFFICIAL_PROVINCE_IDS)[number];
export type ProvinceId = string;

export const OFFICIAL_PROVINCE_CODES = [
  'CAB',
  'ZAI',
  'UIG',
  'BGO',
  'ICB',
  'LDA',
  'CNO',
  'CSU',
  'MAL',
  'LNO',
  'LSU',
  'MOX',
  'MLS',
  'BIE',
  'HUA',
  'BEN',
  'NAM',
  'HUI',
  'CNN',
  'CUB',
  'CND',
] as const;

export const PROVINCE_CODES = OFFICIAL_PROVINCE_CODES;
export type OfficialProvinceCode = (typeof OFFICIAL_PROVINCE_CODES)[number];
export type ProvinceCode = string;

export type CatalogItemStatus = 'Ativo' | 'Inativo';

export interface Province {
  id: ProvinceId;
  code: ProvinceCode;
  name: string;
  legacyName: string;
  capital: string;
  region: string;
  diplomaReferencia?: string;
  origem?: string;
  versao?: string;
  dataImportacao?: string;
  estado?: CatalogItemStatus;
  createdAt?: string;
  updatedAt?: string;
  syncMeta?: SyncMetadata;
}

export interface CreateProvinceInput {
  id?: string;
  code: string;
  name: string;
  legacyName?: string;
  capital: string;
  region: string;
  diplomaReferencia: string;
  origem?: string;
  versao?: string;
  estado: CatalogItemStatus;
}

export interface UpdateProvinceInput extends CreateProvinceInput {
  id: string;
}

export interface Municipality {
  id: string;
  provinceId: ProvinceId;
  name: string;
  isProvincialSeat: boolean;
  diplomaReferencia: string;
  origem?: string;
  versao?: string;
  dataImportacao?: string;
  estado: CatalogItemStatus;
  createdAt?: string;
  updatedAt?: string;
  syncMeta?: SyncMetadata;
}

export interface Commune {
  id: string;
  municipalityId: string;
  provinceId: ProvinceId;
  name: string;
  diplomaReferencia: string;
  origem?: string;
  versao?: string;
  dataImportacao?: string;
  estado: CatalogItemStatus;
  createdAt?: string;
  updatedAt?: string;
  syncMeta?: SyncMetadata;
}

export interface CreateMunicipalityInput {
  provinceId: ProvinceId;
  name: string;
  isProvincialSeat: boolean;
  diplomaReferencia: string;
  origem?: string;
  versao?: string;
  estado: CatalogItemStatus;
}

export interface UpdateMunicipalityInput extends CreateMunicipalityInput {
  id: string;
}

export interface CreateCommuneInput {
  provinceId: ProvinceId;
  municipalityId: string;
  name: string;
  diplomaReferencia: string;
  origem?: string;
  versao?: string;
  estado: CatalogItemStatus;
}

export interface UpdateCommuneInput extends CreateCommuneInput {
  id: string;
}

export type TerritorialCatalogAction =
  | 'CATALOG_SEED'
  | 'PROVINCE_CREATE'
  | 'PROVINCE_UPDATE'
  | 'MUNICIPALITY_CREATE'
  | 'MUNICIPALITY_UPDATE'
  | 'COMMUNE_CREATE'
  | 'COMMUNE_UPDATE';

export interface TerritorialCatalogLog {
  id: string;
  acao: TerritorialCatalogAction;
  entidade: 'provinces' | 'municipalities' | 'communes';
  entidadeId: string;
  provinceId: ProvinceId;
  actorUid: string;
  actorRole: string;
  diplomaReferencia: string;
  origem?: string;
  versao?: string;
  dataImportacao?: string;
  resumo: string;
  dataHora: string;
  createdAt: string;
  syncMeta: SyncMetadata;
}
