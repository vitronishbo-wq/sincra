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

export type AngolaProvince = (typeof ANGOLA_PROVINCES)[number];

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

export const USER_ROLES = ['Administrador', 'Operador', 'Auditor'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['Ativo', 'Bloqueado'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface Unit {
  id: string;
  nome: string;
  codigo: string;
  provincia: AngolaProvince;
  unidadeSuperiorId: string | null;
  estado: UnitStatus;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface CreateUnitInput {
  nome: string;
  codigo: string;
  provincia: AngolaProvince;
  unidadeSuperiorId: string | null;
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

export interface AppUser {
  uid: string;
  nome: string;
  email: string;
  role: UserRole;
  unidadeId: string;
  estado: UserStatus;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface ProvisionUserInput {
  nome: string;
  email: string;
  password: string;
  role: UserRole;
  unidadeId: string;
  estado: UserStatus;
}

export interface UpdateUserInput {
  uid: string;
  nome: string;
  role: UserRole;
  unidadeId: string;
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
  responsavelAtualId: string | null;
  responsavelAtualNome: string;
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
  responsavelRecebedorId: string | null;
  responsavelRecebedorNome: string;
  responsavelRecebedorCargo: string;
  registadoPorUid: string;
  registadoPorNome: string;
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
  | 'PERSONNEL_CREATE'
  | 'PERSONNEL_UPDATE'
  | 'USER_PROVISION'
  | 'USER_UPDATE'
  | 'ASSET_CREATE'
  | 'ASSET_UPDATE'
  | 'MOVEMENT_REGISTER';

export interface AuditLog {
  id: string;
  acao: AuditAction;
  entidade: 'units' | 'personnel' | 'users' | 'inventory' | 'movements' | 'system';
  entidadeId: string;
  unidadeId: string;
  actorUid: string;
  actorNome: string;
  actorRole: UserRole;
  resumo: string;
  dataHora: string;
  createdAt: string;
  syncMeta: SyncMetadata;
}

export interface ActorContext {
  uid: string;
  nome: string;
  email: string;
  role: UserRole;
  unidadeId: string;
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
