import type { ProvinceId } from './geography';
import type { AnyUserRole, RoleCode, ScopeMode, ScopeType } from './jurisdiction';
import type { BranchType, UnitCoordinates, UnitType } from './territorialUnit';

export const ANGOLA_PROVINCES = [
  'Bengo',
  'Benguela',
  'Bié',
  'Cabinda',
  'Cuando',
  'Cubango',
  'Cuanza Norte',
  'Cuanza Sul',
  'Cunene',
  'Huambo',
  'Huíla',
  'Icolo e Bengo',
  'Luanda',
  'Lunda Norte',
  'Lunda Sul',
  'Malanje',
  'Moxico',
  'Moxico Leste',
  'Namibe',
  'Uíge',
  'Zaire',
] as const;

export type OfficialAngolaProvince = (typeof ANGOLA_PROVINCES)[number];
export type AngolaProvince = string;

export type SyncStatus = 'Confirmado' | 'Pendente';

export interface SyncMetadata {
  syncStatus: SyncStatus;
  hasPendingWrites: boolean;
  fromCache: boolean;
}

export const ASSET_STATUSES = [
  'Em Arrecadação',
  'Atribuído',
  'Em Manutenção',
  'Abatido',
  'Extraviado',
] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];

export const MOVEMENT_TYPES = [
  'Entrada',
  'Atribuição',
  'Devolução',
  'Transferência',
  'Manutenção',
  'Abate',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const CRITICAL_OFFLINE_BLOCKED_MOVEMENTS: readonly MovementType[] = [
  'Transferência',
  'Abate',
];

export const PERSONNEL_STATUSES = [
  'Ativo',
  'Inativo',
  'Transferido',
  'Licença',
] as const;
export type PersonnelStatus = (typeof PERSONNEL_STATUSES)[number];

export const UNIT_STATUSES = ['Ativa', 'Inativa'] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];

export const USER_ROLES: readonly RoleCode[] = [
  'ADMIN_NACIONAL',
  'ADMIN_PROVINCIAL',
  'ADMIN_MUNICIPAL',
  'OPERADOR',
  'AUDITOR_NACIONAL',
  'AUDITOR_PROVINCIAL',
] as const;
export type UserRole = AnyUserRole;

export const USER_STATUSES = ['Ativo', 'Bloqueado'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface Unit {
  id: string;
  nome: string;
  codigo: string;
  unitCode?: string;
  provincia: AngolaProvince;
  provinceId: ProvinceId;
  tipoUnidade: UnitType;
  branchType?: BranchType;
  municipalityId: string | null;
  communeId: string | null;
  unidadeSuperiorId: string | null;
  ancestorIds: string[];
  jurisdictionCommandId?: string | null;
  delegacaoMunicipalId?: string | null;
  coordenadas: UnitCoordinates | null;
  estado: UnitStatus;
  needsTerritorialMigration?: boolean;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface CreateUnitInput {
  nome: string;
  codigo: string;
  unitCode?: string;
  provincia?: AngolaProvince;
  provinceId: ProvinceId;
  tipoUnidade: UnitType;
  branchType?: BranchType;
  municipalityId: string | null;
  communeId: string | null;
  unidadeSuperiorId: string | null;
  jurisdictionCommandId?: string | null;
  delegacaoMunicipalId?: string | null;
  coordenadas: UnitCoordinates | null;
  estado: UnitStatus;
}

export interface UpdateUnitInput extends CreateUnitInput {
  id: string;
}

export interface Personnel {
  id: string;
  nomeCompleto: string;
  numeroMatricula: string;
  cargo: string;
  unidadeId: string;
  provinceId?: ProvinceId;
  unidadeAncestorIds?: string[];
  estado: PersonnelStatus;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface CreatePersonnelInput {
  nomeCompleto: string;
  numeroMatricula: string;
  cargo: string;
  unidadeId: string;
  estado: PersonnelStatus;
}

export interface UpdatePersonnelInput extends CreatePersonnelInput {
  id: string;
}

export type UserAuthMethod = 'GOOGLE_EMAIL' | 'EMAIL_PASSWORD' | 'CODENAME_PIN';

export interface AppUser {
  uid: string;
  nome: string;
  email: string;
  authMethod?: UserAuthMethod;
  codename?: string;
  mustChangePin?: boolean;
  role: AnyUserRole;
  unidadeId: string;
  scopeType?: ScopeType;
  scopeMode?: ScopeMode;
  scopeUnitId?: string | null;
  provinceIds?: ProvinceId[];
  status?: UserStatus;
  estado: UserStatus;
  rawEstado?: string | null;
  rawStatus?: string | null;
  revoked?: boolean;
  suspended?: boolean;
  blocked?: boolean;
  disabled?: boolean;
  active?: boolean;
  lastAuditLogId?: string;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface ProvisionUserInput {
  nome: string;
  numeroNip?: string;
  motivo?: string;
  email: string;
  password: string;
  authMethod?: UserAuthMethod;
  codename?: string;
  provisionalPin6?: string;
  mustChangePin?: boolean;
  role: RoleCode;
  unidadeId: string;
  scopeType: ScopeType;
  scopeMode: ScopeMode;
  scopeUnitId: string | null;
  provinceIds: ProvinceId[];
  estado: UserStatus;
}

export interface UpdateUserInput {
  uid: string;
  nome: string;
  role: RoleCode;
  unidadeId: string;
  scopeType: ScopeType;
  scopeMode: ScopeMode;
  scopeUnitId: string | null;
  provinceIds: ProvinceId[];
  estado: UserStatus;
}

export interface Asset {
  id: string;
  numeroSerie: string;
  categoria: string;
  marca: string;
  modelo: string;
  dataAquisicao: string;
  unidadeId: string;
  provinceId?: ProvinceId;
  unidadeAncestorIds?: string[];
  responsavelAtualId: string | null;
  responsavelAtualNome: string;
  piiProtected?: boolean;
  estado: AssetStatus;
  observacoes: string;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface CreateAssetInput {
  numeroSerie: string;
  categoria: string;
  marca: string;
  modelo: string;
  dataAquisicao: string;
  unidadeId: string;
  responsavelAtualId: string | null;
  responsavelAtualNome: string;
  estado: AssetStatus;
  observacoes: string;
}

export interface UpdateAssetInput extends CreateAssetInput {
  id: string;
}

export interface Movement {
  id: string;
  tipo: MovementType;
  dataHora: string;
  bemId: string;
  bemNumeroSerie: string;
  unidadeOrigemId: string;
  unidadeDestinoId: string;
  unitScopeIds?: string[];
  provinceScopeIds?: ProvinceId[];
  ancestorScopeIds?: string[];
  responsavelRecebedorId: string | null;
  responsavelRecebedorNome: string;
  responsavelRecebedorCargo: string;
  registadoPorUid: string;
  registadoPorNome: string;
  piiProtected?: boolean;
  docReferencia: string;
  observacoes: string;
  estadoBemResultante: AssetStatus;
  createdAt: string;
  syncMeta: SyncMetadata;
}

export interface CreateMovementInput {
  tipo: MovementType;
  bemId: string;
  unidadeDestinoId: string;
  responsavelRecebedorId: string | null;
  responsavelRecebedorNome: string;
  responsavelRecebedorCargo: string;
  docReferencia: string;
  observacoes: string;
}

export type AuditAction =
  | 'BOOTSTRAP_ADMIN'
  | 'UNIT_CREATE'
  | 'UNIT_UPDATE'
  | 'UNIT_REPARENT'
  | 'UNIT_MIGRATE'
  | 'PERSONNEL_CREATE'
  | 'PERSONNEL_UPDATE'
  | 'USER_PROVISION'
  | 'USER_UPDATE'
  | 'ASSET_CREATE'
  | 'ASSET_UPDATE'
  | 'MOVEMENT_REGISTER'
  | 'CATALOG_SEED'
  | 'PROVINCE_CREATE'
  | 'PROVINCE_UPDATE'
  | 'MUNICIPALITY_CREATE'
  | 'MUNICIPALITY_UPDATE'
  | 'COMMUNE_CREATE'
  | 'COMMUNE_UPDATE'
  | 'POLICY_UPDATE'
  | 'SECTOR_LOCKDOWN'
  | 'SECTOR_UNLOCK'
  | 'INCIDENT_CREATE'
  | 'INCIDENT_UPDATE'
  | 'TOKEN_ISSUE'
  | 'TOKEN_REVOKE'
  | 'TOKEN_CONSUME'
  | 'DIRECTORY_ACCESS'
  | 'DIRECTORY_UPSERT'
  | 'CREDENTIAL_KEY_PUBLISH'
  | 'CREDENTIAL_REVOKE'
  | 'CREDENTIAL_CONFIG_UPDATE'
  | 'DEVICE_REGISTER'
  | 'DEVICE_REVOKE';

export interface AuditLog {
  id: string;
  acao: AuditAction;
  entidade:
    | 'units'
    | 'personnel'
    | 'users'
    | 'inventory'
    | 'movements'
    | 'system'
    | 'provinces'
    | 'municipalities'
    | 'communes'
    | 'security_policies'
    | 'incidents'
    | 'incident_routings'
    | 'activation_codes'
    | 'central_identity_directory'
    | 'revocation_list'
    | 'credential_keys'
    | 'trusted_devices';
  entidadeId: string;
  unidadeId: string;
  provinceId?: ProvinceId;
  unidadeAncestorIds?: string[];
  actorUid: string;
  actorNome: string;
  actorRole: AnyUserRole;
  piiProtected?: boolean;
  resumo: string;
  dataHora: string;
  createdAt: string;
  syncMeta: SyncMetadata;
}

export interface PiiRecord {
  id: string;
  entityType: 'inventory' | 'movements' | 'audit_logs';
  entityId: string;
  unidadeId: string;
  provinceId: ProvinceId;
  unidadeAncestorIds: string[];
  responsavelNome?: string;
  responsavelCargo?: string;
  registadoPorNome?: string;
  actorNome?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActorContext {
  uid: string;
  nome: string;
  email: string;
  sessionAlias?: string;
  role: RoleCode;
  rawRole: AnyUserRole;
  isLegacyCompat: boolean;
  unidadeId: string;
  scopeType: ScopeType;
  scopeMode: ScopeMode;
  scopeUnitId: string | null;
  provinceIds: ProvinceId[];
}

export interface BootstrapStatus {
  initialized: boolean;
  firstAdminUid?: string;
}

export interface BootstrapAdminInput {
  uid: string;
  nome: string;
  email: string;
  unidadeNome: string;
  unidadeCodigo: string;
  provincia: AngolaProvince;
}

export type NetworkSyncState = 'Online' | 'Offline' | 'Sincronização Pendente';
