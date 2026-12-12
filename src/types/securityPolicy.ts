import type { ProvinceId } from './geography';
import type { RoleCode } from './jurisdiction';
import type { MovementType, SyncMetadata } from './domain';
import type { BranchType } from './territorialUnit';

export const SECURITY_LEVELS = [1, 2, 3, 4] as const;
export type SecurityLevel = (typeof SECURITY_LEVELS)[number];

export type PolicyScopeType = 'PROVINCE' | 'UNIT';

export interface SecurityLevelDescriptor {
  level: SecurityLevel;
  code: string;
  label: string;
  badgeText: string;
  summary: string;
  allowOfflineMovements: boolean;
  allowCrossUnitTransfers: boolean;
  allowCsvExport: boolean;
  allowPiiView: boolean;
  requireDualCheckAbate: boolean;
  maxAssignableRole: RoleCode;
}

export const SECURITY_LEVEL_META: Record<SecurityLevel, SecurityLevelDescriptor> = {
  1: {
    level: 1,
    code: 'RESTRITO',
    label: 'Nível 1 — Restrito (Contenção)',
    badgeText: 'Contenção',
    summary:
      'Consulta autorizada, registo limitado de ocorrências e devoluções. Sem novas entradas, atribuições, transferências, offline ou exportação.',
    allowOfflineMovements: false,
    allowCrossUnitTransfers: false,
    allowCsvExport: false,
    allowPiiView: false,
    requireDualCheckAbate: true,
    maxAssignableRole: 'OPERADOR',
  },
  2: {
    level: 2,
    code: 'OPERACIONAL',
    label: 'Nível 2 — Operacional (Normal)',
    badgeText: 'Normal',
    summary:
      'Entradas, atribuições, devoluções e operações normais permitidas pelo perfil, sem transferências externas nem abate.',
    allowOfflineMovements: true,
    allowCrossUnitTransfers: false,
    allowCsvExport: false,
    allowPiiView: true,
    requireDualCheckAbate: true,
    maxAssignableRole: 'ADMIN_MUNICIPAL',
  },
  3: {
    level: 3,
    code: 'COMANDO_ALARGADO',
    label: 'Nível 3 — Comando Alargado',
    badgeText: 'Expandido',
    summary:
      'Transferências autorizadas dentro da jurisdição, gestão operacional alargada e exportações auditadas.',
    allowOfflineMovements: true,
    allowCrossUnitTransfers: true,
    allowCsvExport: true,
    allowPiiView: true,
    requireDualCheckAbate: true,
    maxAssignableRole: 'ADMIN_PROVINCIAL',
  },
  4: {
    level: 4,
    code: 'COMANDO_CRITICO',
    label: 'Nível 4 — Comando Crítico',
    badgeText: 'Crítico',
    summary:
      'Operações sensíveis (incluindo abates) sujeitas a autorizações adicionais, dupla validação documental e auditoria reforçada.',
    allowOfflineMovements: true,
    allowCrossUnitTransfers: true,
    allowCsvExport: true,
    allowPiiView: true,
    requireDualCheckAbate: true,
    maxAssignableRole: 'ADMIN_PROVINCIAL',
  },
};

export interface SecurityPolicy {
  id: string; // 'prov_<provinceId>' ou 'unit_<unitId>'
  targetType: PolicyScopeType;
  targetId: string;
  targetName: string;
  provinceId: ProvinceId;
  level: SecurityLevel;
  lockdown: boolean;
  lockdownReason: string;
  allowOfflineMovements: boolean;
  allowCrossUnitTransfers: boolean;
  allowCsvExport: boolean;
  allowPiiView: boolean;
  requireDualCheckAbate: boolean;
  maxAssignableRole: RoleCode;
  updatedByUid: string;
  updatedByNome: string;
  lastAuditLogId?: string;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
  invalidPolicy?: boolean;
  invalidReason?: string;
}

export interface UpsertSecurityPolicyInput {
  targetType: PolicyScopeType;
  targetId: string;
  targetName: string;
  provinceId: ProvinceId;
  level: SecurityLevel;
  lockdown: boolean;
  lockdownReason: string;
  allowOfflineMovements: boolean;
  allowCrossUnitTransfers: boolean;
  allowCsvExport: boolean;
  allowPiiView: boolean;
  requireDualCheckAbate: boolean;
  maxAssignableRole: RoleCode;
}

export type IncidentSeverity = 'BAIXA' | 'MEDIA' | 'ALTA' | 'CRITICA';
export type IncidentStatus = 'ABERTO' | 'EM_CONTENCAO' | 'RESOLVIDO';
export type IncidentCategory =
  | 'EXTRAVIO'
  | 'ROUBO'
  | 'VIOLACAO_ACESSO'
  | 'DIVERGENCIA_INVENTARIO'
  | 'BLOQUEIO_EMERGENCIA'
  | 'OUTRO';

export type TechnicalKnowledgeStatus = 'NAO_APLICAVEL' | 'ENCAMINHADO' | 'PENDENTE_DIRECCAO';

export const INCIDENT_SEVERITIES: readonly IncidentSeverity[] = [
  'BAIXA',
  'MEDIA',
  'ALTA',
  'CRITICA',
] as const;

export const INCIDENT_STATUSES: readonly IncidentStatus[] = [
  'ABERTO',
  'EM_CONTENCAO',
  'RESOLVIDO',
] as const;

export const INCIDENT_CATEGORIES: readonly IncidentCategory[] = [
  'EXTRAVIO',
  'ROUBO',
  'VIOLACAO_ACESSO',
  'DIVERGENCIA_INVENTARIO',
  'BLOQUEIO_EMERGENCIA',
  'OUTRO',
] as const;

export const INCIDENT_CATEGORY_LABELS: Record<IncidentCategory, string> = {
  EXTRAVIO: 'Extravio / Desaparecimento',
  ROUBO: 'Furto / Roubo de Bem Patrimonial',
  VIOLACAO_ACESSO: 'Violação de Acesso / Credenciais',
  DIVERGENCIA_INVENTARIO: 'Divergência de Inventário',
  BLOQUEIO_EMERGENCIA: 'Bloqueio de Emergência (Lockdown)',
  OUTRO: 'Outra Ocorrência Crítica',
};

export interface SecurityIncident {
  id: string;
  titulo: string;
  descricao: string;
  categoria: IncidentCategory;
  severidade: IncidentSeverity;
  estado: IncidentStatus;
  unidadeId: string;
  provinceId: ProvinceId;
  unidadeAncestorIds: string[];
  assetId: string | null;
  triggeredLockdown: boolean;
  primaryDiligenceUnitId?: string | null;
  technicalKnowledgeUnitId?: string | null;
  technicalKnowledgeStatus?: TechnicalKnowledgeStatus;
  unitBranchType?: BranchType | null;
  reportedByUid: string;
  reportedByNome: string;
  resolvedByUid: string | null;
  resolvedByNome: string | null;
  resolucaoNotas: string;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface IncidentRouting {
  id: string; // Determinístico = incidentId
  incidentId: string;
  categoria: IncidentCategory;
  severidade: IncidentSeverity;
  estado: IncidentStatus;
  sourceUnitId: string;
  provinceId: ProvinceId;
  branchType: BranchType;
  primaryDiligenceUnitId: string;
  technicalKnowledgeUnitId: string | null;
  technicalKnowledgeStatus: TechnicalKnowledgeStatus;
  requiresCentralSupervision: boolean;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  syncMeta: SyncMetadata;
}

export interface CreateIncidentInput {
  titulo: string;
  descricao: string;
  categoria: IncidentCategory;
  severidade: IncidentSeverity;
  unidadeId: string;
  assetId?: string | null;
  triggeredLockdown?: boolean;
}

export interface UpdateIncidentInput {
  id: string;
  estado: IncidentStatus;
  severidade: IncidentSeverity;
  triggeredLockdown: boolean;
  resolucaoNotas: string;
}

export interface SectorCapabilities {
  policy: SecurityPolicy | null;
  isDefaultPolicy: boolean;
  effectiveLevel: SecurityLevel;
  isLockdown: boolean;
  lockdownReason: string;
  canCreateAssets: boolean;
  canEditAssets: boolean;
  canManagePersonnel: boolean;
  canManageUnitsInSector: boolean;
  canManageUsersInSector: boolean;
  canUseOffline: boolean;
  canExportCsv: boolean;
  canViewPii: boolean;
  requireDualCheckAbate: boolean;
  maxAssignableRole: RoleCode;
  canRegisterMovementTypes: Record<MovementType, boolean>;
  hasInvalidPolicy?: boolean;
  invalidPolicyWarning?: string;
}
