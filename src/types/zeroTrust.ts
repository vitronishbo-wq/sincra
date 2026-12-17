import type { SyncMetadata } from './domain';
import type { ProvinceId } from './geography';
import type { RoleCode, ScopeMode, ScopeType } from './jurisdiction';

export interface ActivationCodeDoc {
  tokenHash: string;
  unidadeId: string;
  unitCode?: string;
  centralIdentityRef?: string | null;
  role: RoleCode;
  scopeType: ScopeType;
  scopeMode: ScopeMode;
  scopeUnitId: string | null;
  provinceIds: ProvinceId[];
  expiraEm: string;
  revoked: boolean;
  used: boolean;
  usedByUid: string | null;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivationCodeRegistryItem {
  id: string;
  tokenFingerprint: string;
  targetLabel: string;
  unidadeId: string;
  unitCode?: string;
  centralIdentityRef?: string | null;
  role: RoleCode;
  scopeType: ScopeType;
  scopeMode: ScopeMode;
  scopeUnitId: string | null;
  provinceIds: ProvinceId[];
  expiraEm: string;
  revoked: boolean;
  used: boolean;
  usedByUid: string | null;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface CreateActivationCodeInput {
  targetLabel: string;
  unidadeId: string;
  unitCode?: string;
  role: RoleCode;
  scopeType: ScopeType;
  scopeMode: ScopeMode;
  scopeUnitId: string | null;
  provinceIds: ProvinceId[];
  expiresInHours: number;
  nomeCivil?: string;
  numeroNip?: string;
  sessionAlias?: string;
  motivo?: string;
}

export interface IssuedActivationCodeResult {
  rawToken: string;
  tokenHash: string;
  registryItem: ActivationCodeRegistryItem;
}

export interface ActivateAccountWithTokenInput {
  rawToken: string;
  nome: string;
  email: string;
  password: string;
  nomeCivil?: string;
  numeroNip?: string;
}

export interface ActivationCodePreview {
  tokenHash: string;
  unidadeId: string;
  unitCode?: string;
  centralIdentityRef?: string | null;
  role: RoleCode;
  scopeType: ScopeType;
  scopeMode: ScopeMode;
  scopeUnitId: string | null;
  provinceIds: ProvinceId[];
  expiraEm: string;
}

export interface CentralIdentityDirectoryEntry {
  uid: string;
  nomeCivil: string;
  numeroNip: string;
  unidadeId: string;
  role: RoleCode;
  sessionAlias: string;
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertCentralIdentityInput {
  uid: string;
  nomeCivil: string;
  numeroNip: string;
  unidadeId: string;
  role: RoleCode;
  sessionAlias: string;
  motivo: string;
}

export interface CentralIdentityLookupResult {
  entry: CentralIdentityDirectoryEntry | null;
  auditLogId: string;
  checkedAt: string;
}

export type CarryCredentialPurpose =
  | 'PORTE_SERVICO'
  | 'MISSAO_ESPECIAL'
  | 'TRANSPORTE_ARMAMENTO';

export const CARRY_CREDENTIAL_PURPOSES: readonly CarryCredentialPurpose[] = [
  'PORTE_SERVICO',
  'MISSAO_ESPECIAL',
  'TRANSPORTE_ARMAMENTO',
] as const;

export const CARRY_CREDENTIAL_PURPOSE_LABELS: Record<CarryCredentialPurpose, string> = {
  PORTE_SERVICO: 'Porte Institucional em Serviço',
  MISSAO_ESPECIAL: 'Comissão / Missão Especial',
  TRANSPORTE_ARMAMENTO: 'Guia de Transporte Patrimonial',
};

export interface CarryCredentialPayload {
  credentialId: string;
  weaponRef: string;
  holderRef: string;
  unitId: string;
  issuedAt: string;
  expiresAt: string;
  keyVersion: string;
  purpose: CarryCredentialPurpose;
}

export interface SignedCarryCredential {
  payload: CarryCredentialPayload;
  signature: string;
  compactToken: string;
}

export interface CredentialPublicKeyRecord {
  keyVersion: string;
  algorithm: 'ECDSA_P256_SHA256';
  jwk: JsonWebKey;
  active: boolean;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface RevocationListEntry {
  credentialId: string;
  revoked: boolean;
  reason: string;
  unitId: string;
  revokedByUid: string;
  revokedAt: string;
  syncMeta: SyncMetadata;
}

export interface RevocationConfig {
  id: 'global';
  standardMaxAgeHours: number;
  remoteMaxAgeHours: number;
  updatedByUid: string;
  updatedAt: string;
  syncMeta?: SyncMetadata;
}

export type CredentialVerificationStatus =
  | 'VALID_SYNCED'
  | 'VALID_STALE_REVOCATIONS'
  | 'EXPIRED'
  | 'REVOKED'
  | 'INVALID_SIGNATURE';

export interface CredentialVerificationResult {
  status: CredentialVerificationStatus;
  payload: CarryCredentialPayload | null;
  reason: string;
  revocationAgeHours: number | null;
  thresholdHours: number;
  isRemoteUnitProfile: boolean;
}

export type TrustedDeviceStatus = 'ACTIVE' | 'REVOKED';

export interface TrustedDevice {
  deviceId: string;
  uid: string;
  label: string;
  publicKeyFingerprint: string;
  publicKeyJwk: JsonWebKey;
  status: TrustedDeviceStatus;
  revokedReason: string | null;
  lastSeen: string;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface RegisterTrustedDeviceInput {
  deviceId: string;
  uid: string;
  label: string;
  publicKeyFingerprint: string;
  publicKeyJwk: JsonWebKey;
  maxActiveDevices?: number;
}
