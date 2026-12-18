import {
  OFFICIAL_COMMUNES_SEED,
  OFFICIAL_MUNICIPALITIES_SEED,
  OFFICIAL_PROVINCES_SEED,
  TERRITORIAL_SEED_ORIGIN,
  TERRITORIAL_SEED_VERSION,
  normalizeProvinceId,
  provinceIdToLegacyName,
  slugifyTerritorialPart,
} from '../data/angolaGeography';
import type {
  ActorContext,
  AppUser,
  Asset,
  AuditAction,
  AuditLog,
  BootstrapAdminInput,
  BootstrapStatus,
  BranchType,
  Commune,
  CreateAssetInput,
  CreateCommuneInput,
  CreateIncidentInput,
  CreateMovementInput,
  CreateMunicipalityInput,
  CreatePersonnelInput,
  CreateProvinceInput,
  CreateUnitInput,
  IncidentRouting,
  Movement,
  Municipality,
  Personnel,
  PiiRecord,
  Province,
  ProvinceId,
  ProvisionUserInput,
  RepositoryScope,
  RoleCode,
  SecurityIncident,
  SecurityPolicy,
  SincraRepositories,
  SnapshotCallbacks,
  SyncMetadata,
  TechnicalKnowledgeStatus,
  TerritorialCatalogLog,
  Unit,
  UpdateAssetInput,
  UpdateCommuneInput,
  UpdateIncidentInput,
  UpdateMunicipalityInput,
  UpdatePersonnelInput,
  UpdateProvinceInput,
  UpdateUnitInput,
  UpdateUserInput,
  UpsertSecurityPolicyInput,
  ActivationCodeDoc,
  ActivationCodeRegistryItem,
  CentralIdentityDirectoryEntry,
  CredentialPublicKeyRecord,
  RevocationConfig,
  RevocationListEntry,
  TrustedDevice,
} from '../types';
import { writeOfflineZeroTrustCache } from '../services/security/localDeviceIdentity';
import {
  generateActivationToken,
  normalizeActivationToken,
  sha256Hex,
} from '../services/security/webCrypto';
import {
  PROTECTED_PII_PLACEHOLDER,
  containsExplicitNipPattern,
  getPersonnelOperationalCodename,
  isAuditorRole,
  isOperationalCodename,
  isSafeNonCivilCustodianLabel,
} from '../utils/masking';
import {
  canAdminModifyUser,
  canManageTerritorialCatalog,
  canManageUnits,
  canManageUsers,
  canRegisterMovement,
  canTransitionAssetStatus,
  evaluateEffectiveCapabilities,
  isUnitWithinScope,
  resolveResultingAssetStatus,
  validateUserScopeAssignment,
} from '../utils/permissions';
import {
  assertValidUnitTopology,
  buildExtendedAncestorIdsForUnit,
  inferDefaultBranchType,
  isDualAnchoredUnitType,
  planSubtreeReparent,
} from '../utils/unitTopology';
import {
  generateOrganicUnitCode,
  isValidUnitCode,
  normalizeUnitCode,
} from '../utils/unitCode';
import { setDevSandboxRepositories } from '../services/repositories';

export const DEV_SANDBOX_ACCESS_CODE = '123654';
const DEV_SANDBOX_STORAGE_KEY = 'sincra_dev_sandbox_session_v1';

export type DevSandboxPanel = 'central' | 'operational';

export interface DevSandboxSessionSnapshot {
  active: boolean;
  panel: DevSandboxPanel;
  role: RoleCode;
  uid: string;
  email: string;
  nome: string;
}

const CONFIRMED_SYNC: SyncMetadata = {
  hasPendingWrites: false,
  fromCache: false,
  syncStatus: 'Confirmado',
};

const ROLE_TO_DEV_UID: Record<RoleCode, string> = {
  ADMIN_NACIONAL: 'dev_admin_nac',
  ADMIN_PROVINCIAL: 'dev_admin_prov_hua',
  ADMIN_MUNICIPAL: 'dev_admin_mun_caala',
  OPERADOR: 'dev_operador_esq1',
  AUDITOR_NACIONAL: 'dev_auditor_nac',
  AUDITOR_PROVINCIAL: 'dev_auditor_prov_hua',
};

export const DEV_SANDBOX_PRESET_ROLES: Array<{
  role: RoleCode;
  label: string;
  hint: string;
}> = [
  { role: 'ADMIN_NACIONAL', label: 'Administrador Nacional', hint: 'Âmbito Nacional · Todas as 21 Províncias' },
  { role: 'ADMIN_PROVINCIAL', label: 'Administrador Provincial', hint: 'Huambo · Subárvore Provincial' },
  { role: 'ADMIN_MUNICIPAL', label: 'Administrador Municipal', hint: 'Caála (Huambo) · Subárvore Municipal' },
  { role: 'OPERADOR', label: 'Operador de Unidade', hint: '1.ª Esquadra da Caála · Unidade Exacta' },
  { role: 'AUDITOR_NACIONAL', label: 'Auditor Nacional', hint: 'Leitura Nacional · PII Mascarada' },
  { role: 'AUDITOR_PROVINCIAL', label: 'Auditor Provincial', hint: 'Huambo · Leitura · PII Mascarada' },
];

interface SandboxStore {
  provinces: Province[];
  municipalities: Municipality[];
  communes: Commune[];
  catalogLogs: TerritorialCatalogLog[];
  units: Unit[];
  unitCodeRegistry: Record<string, { unitCode: string; unitId: string; provinceId: ProvinceId; createdAt: string }>;
  users: AppUser[];
  personnel: Personnel[];
  assets: Asset[];
  movements: Movement[];
  policies: SecurityPolicy[];
  incidents: SecurityIncident[];
  incidentRoutings: IncidentRouting[];
  piiRecords: PiiRecord[];
  auditLogs: AuditLog[];
  activationCodes: ActivationCodeDoc[];
  activationRegistry: ActivationCodeRegistryItem[];
  centralIdentityDirectory: CentralIdentityDirectoryEntry[];
  credentialKeys: CredentialPublicKeyRecord[];
  revocationList: RevocationListEntry[];
  revocationConfig: RevocationConfig;
  trustedDevices: TrustedDevice[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function nextId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function buildInitialSandboxStore(): SandboxStore {
  const ts = nowIso();

  const provinces: Province[] = OFFICIAL_PROVINCES_SEED.map((p) => ({
    ...p,
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    dataImportacao: ts,
    estado: 'Ativo',
    createdAt: ts,
    updatedAt: ts,
    syncMeta: CONFIRMED_SYNC,
  }));

  const municipalities: Municipality[] = OFFICIAL_MUNICIPALITIES_SEED.map((m) => ({
    ...m,
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    dataImportacao: ts,
    createdAt: ts,
    updatedAt: ts,
    syncMeta: CONFIRMED_SYNC,
  }));

  const communes: Commune[] = OFFICIAL_COMMUNES_SEED.map((c) => ({
    ...c,
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    dataImportacao: ts,
    createdAt: ts,
    updatedAt: ts,
    syncMeta: CONFIRMED_SYNC,
  }));

  const units: Unit[] = [
    {
      id: 'unit_cmd_nac',
      nome: 'Comando Nacional do SINCRA',
      codigo: 'CN-MININT-01',
      unitCode: 'LDA-NAC-CMD01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'COMANDO_NACIONAL',
      branchType: 'DELEGACAO_MININT',
      municipalityId: null,
      communeId: null,
      unidadeSuperiorId: null,
      ancestorIds: [],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: { latitude: -8.8383, longitude: 13.2344, verification: 'VERIFIED' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_cmd_prov_lda',
      nome: 'Comando Provincial de Luanda',
      codigo: 'CP-LDA-01',
      unitCode: 'LDA-PRV-CMD01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'COMANDO_PROVINCIAL',
      branchType: 'DELEGACAO_MININT',
      municipalityId: null,
      communeId: null,
      unidadeSuperiorId: 'unit_cmd_nac',
      ancestorIds: ['unit_cmd_nac'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: { latitude: -8.8147, longitude: 13.2302, verification: 'VERIFIED' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_cmd_mun_talatona',
      nome: 'Comando Municipal de Talatona',
      codigo: 'CM-TAL-01',
      unitCode: 'LDA-TAL-CMD01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'COMANDO_MUNICIPAL',
      branchType: 'DELEGACAO_MININT',
      municipalityId: 'luanda__talatona',
      communeId: null,
      unidadeSuperiorId: 'unit_cmd_prov_lda',
      ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_lda'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: { latitude: -8.9167, longitude: 13.1833, verification: 'PROVISIONAL' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_cmd_prov_hua',
      nome: 'Comando Provincial do Huambo',
      codigo: 'CP-HUA-01',
      unitCode: 'HUA-PRV-CMD01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'COMANDO_PROVINCIAL',
      branchType: 'DELEGACAO_MININT',
      municipalityId: null,
      communeId: null,
      unidadeSuperiorId: 'unit_cmd_nac',
      ancestorIds: ['unit_cmd_nac'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: { latitude: -12.7761, longitude: 15.7392, verification: 'VERIFIED' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_dir_spcb_hua',
      nome: 'Direcção Provincial SPCB — Huambo',
      codigo: 'DP-SPCB-HUA',
      unitCode: 'HUA-PRV-DIR01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'DIRECCAO_PROVINCIAL',
      branchType: 'SPCB',
      municipalityId: null,
      communeId: null,
      unidadeSuperiorId: 'unit_cmd_prov_hua',
      ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: { latitude: -12.771, longitude: 15.744, verification: 'VERIFIED' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_dir_sic_hua',
      nome: 'Direcção Provincial SIC — Huambo',
      codigo: 'DP-SIC-HUA',
      unitCode: 'HUA-PRV-DIR02',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'DIRECCAO_PROVINCIAL',
      branchType: 'SIC',
      municipalityId: null,
      communeId: null,
      unidadeSuperiorId: 'unit_cmd_prov_hua',
      ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: { latitude: -12.782, longitude: 15.731, verification: 'VERIFIED' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_cmd_mun_caala',
      nome: 'Comando Municipal da Caála',
      codigo: 'CM-CAA-01',
      unitCode: 'HUA-CAA-CMD01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'COMANDO_MUNICIPAL',
      branchType: 'DELEGACAO_MININT',
      municipalityId: 'huambo__caala',
      communeId: null,
      unidadeSuperiorId: 'unit_cmd_prov_hua',
      ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: { latitude: -12.8525, longitude: 15.5606, verification: 'VERIFIED' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_cmd_mun_huambo',
      nome: 'Comando Municipal do Huambo',
      codigo: 'CM-HUA-02',
      unitCode: 'HUA-HUA-CMD01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'COMANDO_MUNICIPAL',
      branchType: 'DELEGACAO_MININT',
      municipalityId: 'huambo__huambo',
      communeId: null,
      unidadeSuperiorId: 'unit_cmd_prov_hua',
      ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: { latitude: -12.7667, longitude: 15.7333, verification: 'VERIFIED' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_esq_1_caala',
      nome: '1.ª Esquadra Policial da Caála',
      codigo: 'ESQ-CAA-01',
      unitCode: 'HUA-CAA-ESQ01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'ESQUADRA',
      branchType: 'PNA',
      municipalityId: 'huambo__caala',
      communeId: 'huambo__caala__caala',
      unidadeSuperiorId: 'unit_cmd_mun_caala',
      ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala'],
      jurisdictionCommandId: 'unit_cmd_mun_caala',
      delegacaoMunicipalId: 'unit_cmd_mun_caala',
      coordenadas: { latitude: -12.853, longitude: 15.561, verification: 'VERIFIED' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_posto_calenga',
      nome: 'Posto Policial da Calenga',
      codigo: 'PP-CAL-01',
      unitCode: 'HUA-CAA-PST01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'POSTO_POLICIAL',
      branchType: 'PNA',
      municipalityId: 'huambo__caala',
      communeId: 'huambo__caala__calenga',
      unidadeSuperiorId: 'unit_esq_1_caala',
      ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      jurisdictionCommandId: 'unit_cmd_mun_caala',
      delegacaoMunicipalId: 'unit_cmd_mun_caala',
      coordenadas: { latitude: -12.921, longitude: 15.495, verification: 'PROVISIONAL' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_spcb_caala',
      nome: 'Destacamento SPCB / Bombeiros da Caála',
      codigo: 'SPCB-CAA-01',
      unitCode: 'HUA-CAA-PCB01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'PROTECCAO_CIVIL',
      branchType: 'SPCB',
      municipalityId: 'huambo__caala',
      communeId: null,
      unidadeSuperiorId: 'unit_dir_spcb_hua',
      ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_dir_spcb_hua'],
      jurisdictionCommandId: 'unit_cmd_mun_caala',
      delegacaoMunicipalId: 'unit_cmd_mun_caala',
      coordenadas: { latitude: -12.849, longitude: 15.564, verification: 'VERIFIED' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'unit_sic_caala',
      nome: 'Núcleo SIC Municipal da Caála',
      codigo: 'SIC-CAA-01',
      unitCode: 'HUA-CAA-EXE01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'UNIDADE_EXECUTIVA',
      branchType: 'SIC',
      municipalityId: 'huambo__caala',
      communeId: null,
      unidadeSuperiorId: 'unit_dir_sic_hua',
      ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_dir_sic_hua'],
      jurisdictionCommandId: 'unit_cmd_mun_caala',
      delegacaoMunicipalId: 'unit_cmd_mun_caala',
      coordenadas: { latitude: -12.855, longitude: 15.558, verification: 'PROVISIONAL' },
      estado: 'Ativa',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
  ];

  const users: AppUser[] = [
    {
      uid: 'dev_admin_nac',
      nome: 'Cmdt. Silveira Neto',
      email: 'admin.nacional@sincra.dev',
      role: 'ADMIN_NACIONAL',
      unidadeId: 'unit_cmd_nac',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: null,
      provinceIds: [],
      status: 'Ativo',
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      uid: 'dev_admin_prov_hua',
      nome: 'Insp. Chefe Mateus Tchivela',
      email: 'admin.huambo@sincra.dev',
      role: 'ADMIN_PROVINCIAL',
      unidadeId: 'unit_cmd_prov_hua',
      scopeType: 'PROVINCE',
      scopeMode: 'SUBTREE',
      scopeUnitId: 'unit_cmd_prov_hua',
      provinceIds: ['huambo'],
      status: 'Ativo',
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      uid: 'dev_admin_mun_caala',
      nome: 'Subcom. Rosa Ngongo',
      email: 'admin.caala@sincra.dev',
      role: 'ADMIN_MUNICIPAL',
      unidadeId: 'unit_cmd_mun_caala',
      scopeType: 'UNIT',
      scopeMode: 'SUBTREE',
      scopeUnitId: 'unit_cmd_mun_caala',
      provinceIds: ['huambo'],
      status: 'Ativo',
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      uid: 'dev_operador_esq1',
      nome: 'Ag. 1.ª Classe Paulo Kiala',
      email: 'operador.esq1@sincra.dev',
      role: 'OPERADOR',
      unidadeId: 'unit_esq_1_caala',
      scopeType: 'UNIT',
      scopeMode: 'EXACT',
      scopeUnitId: 'unit_esq_1_caala',
      provinceIds: ['huambo'],
      status: 'Ativo',
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      uid: 'dev_auditor_nac',
      nome: 'Dr.ª Helena Muxima',
      email: 'auditor.nacional@sincra.dev',
      role: 'AUDITOR_NACIONAL',
      unidadeId: 'unit_cmd_nac',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: null,
      provinceIds: [],
      status: 'Ativo',
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      uid: 'dev_auditor_prov_hua',
      nome: 'Dr. Agostinho Chindongo',
      email: 'auditor.huambo@sincra.dev',
      role: 'AUDITOR_PROVINCIAL',
      unidadeId: 'unit_cmd_prov_hua',
      scopeType: 'PROVINCE',
      scopeMode: 'SUBTREE',
      scopeUnitId: 'unit_cmd_prov_hua',
      provinceIds: ['huambo'],
      status: 'Ativo',
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
  ];

  const personnel: Personnel[] = [
    {
      id: 'pers_1',
      nomeCompleto: 'Chefe de Esquadra Joaquim Sambambi',
      numeroMatricula: 'PNA-44102',
      cargo: 'Comandante de Esquadra',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'pers_2',
      nomeCompleto: 'Subchefe SPCB Domingos Cassinda',
      numeroMatricula: 'SPCB-11890',
      cargo: 'Chefe de Destacamento',
      unidadeId: 'unit_spcb_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_dir_spcb_hua', 'unit_spcb_caala', 'unit_cmd_mun_caala'],
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'pers_3',
      nomeCompleto: 'Inspector SIC Carla Baptista',
      numeroMatricula: 'SIC-77319',
      cargo: 'Investigadora Patrimonial',
      unidadeId: 'unit_sic_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_dir_sic_hua', 'unit_sic_caala', 'unit_cmd_mun_caala'],
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'pers_4',
      nomeCompleto: 'Agente Principal Bernardo Muconda',
      numeroMatricula: 'PNA-55210',
      cargo: 'Chefe de Turno Operacional',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'pers_5',
      nomeCompleto: 'Subinspector Mário Kangamba',
      numeroMatricula: 'PNA-61904',
      cargo: 'Oficial de Armamento',
      unidadeId: 'unit_cmd_mun_talatona',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_lda', 'unit_cmd_mun_talatona'],
      estado: 'Ativo',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
  ];

  const assets: Asset[] = [
    {
      id: 'bem_1',
      numeroSerie: 'MOT-HUA-00841',
      categoria: 'Rádio Táctico VHF',
      marca: 'Motorola',
      modelo: 'DP4800e',
      dataAquisicao: '2025-03-14',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelAtualId: 'pers_1',
      responsavelAtualNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      estado: 'Atribuído',
      observacoes: 'Em serviço na patrulha urbana da Caála.',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'bem_2',
      numeroSerie: 'SPCB-PUMP-2204',
      categoria: 'Motobomba de Combate',
      marca: 'Rosenbauer',
      modelo: 'Fox IV',
      dataAquisicao: '2024-11-02',
      unidadeId: 'unit_spcb_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_dir_spcb_hua', 'unit_spcb_caala', 'unit_cmd_mun_caala'],
      responsavelAtualId: 'pers_2',
      responsavelAtualNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      estado: 'Em Arrecadação',
      observacoes: 'Reserva operacional do destacamento SPCB.',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'bem_3',
      numeroSerie: 'SIC-KIT-9012',
      categoria: 'Kit Pericial Biométrico',
      marca: 'Dermalog',
      modelo: 'ZF10 Mobile',
      dataAquisicao: '2025-06-20',
      unidadeId: 'unit_sic_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_dir_sic_hua', 'unit_sic_caala', 'unit_cmd_mun_caala'],
      responsavelAtualId: 'pers_3',
      responsavelAtualNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      estado: 'Atribuído',
      observacoes: 'Equipamento de diligência municipal.',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'bem_4',
      numeroSerie: 'LDA-SRV-0102',
      categoria: 'Terminal Satélite Móvel',
      marca: 'Thuraya',
      modelo: 'IP Voyager',
      dataAquisicao: '2025-01-18',
      unidadeId: 'unit_cmd_mun_talatona',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_lda', 'unit_cmd_mun_talatona'],
      responsavelAtualId: null,
      responsavelAtualNome: 'Arrecadação',
      piiProtected: true,
      estado: 'Em Arrecadação',
      observacoes: 'Disponível para despacho.',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'bem_5',
      numeroSerie: 'GLK-HUA-1042',
      categoria: 'Pistola Semi-Automática',
      marca: 'Glock',
      modelo: '19 Gen5 (9mm)',
      dataAquisicao: '2025-02-10',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelAtualId: 'pers_4',
      responsavelAtualNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      estado: 'Atribuído',
      observacoes: 'Armamento individual atribuído para serviço de patrulha.',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'bem_6',
      numeroSerie: 'AKM-CAA-0039',
      categoria: 'Espingarda Automática',
      marca: 'Kalashnikov',
      modelo: 'AKM 7.62mm',
      dataAquisicao: '2024-08-22',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelAtualId: null,
      responsavelAtualNome: 'Arrecadação',
      piiProtected: true,
      estado: 'Em Arrecadação',
      observacoes: 'Armamento em cofre da 1.ª Esquadra da Caála.',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'bem_7',
      numeroSerie: 'BRT-CAA-0518',
      categoria: 'Pistola de Serviço',
      marca: 'Beretta',
      modelo: '92FS (9mm)',
      dataAquisicao: '2023-10-05',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelAtualId: null,
      responsavelAtualNome: 'Arrecadação',
      piiProtected: true,
      estado: 'Em Manutenção',
      observacoes: 'Revisão técnica do percutor e limpeza periódica.',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'bem_8',
      numeroSerie: 'MP5-LDA-0211',
      categoria: 'Submetralhadora',
      marca: 'Heckler & Koch',
      modelo: 'MP5A3 (9mm)',
      dataAquisicao: '2025-04-03',
      unidadeId: 'unit_cmd_mun_talatona',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_lda', 'unit_cmd_mun_talatona'],
      responsavelAtualId: 'pers_5',
      responsavelAtualNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      estado: 'Atribuído',
      observacoes: 'Destacada para equipa de intervenção rápida.',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'bem_9',
      numeroSerie: 'AKM-CAL-0117',
      categoria: 'Espingarda Automática',
      marca: 'Kalashnikov',
      modelo: 'AKM 7.62mm',
      dataAquisicao: '2024-05-11',
      unidadeId: 'unit_posto_calenga',
      provinceId: 'huambo',
      unidadeAncestorIds: [
        'unit_cmd_nac',
        'unit_cmd_prov_hua',
        'unit_cmd_mun_caala',
        'unit_esq_1_caala',
        'unit_posto_calenga',
      ],
      responsavelAtualId: null,
      responsavelAtualNome: 'Arrecadação',
      piiProtected: true,
      estado: 'Em Arrecadação',
      observacoes: 'Reserva do Posto Policial da Calenga.',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'bem_10',
      numeroSerie: 'GLK-CAA-0788',
      categoria: 'Pistola de Serviço',
      marca: 'Glock',
      modelo: '17 Gen4 (9mm)',
      dataAquisicao: '2024-03-08',
      unidadeId: 'unit_cmd_mun_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala'],
      responsavelAtualId: null,
      responsavelAtualNome: 'Arrecadação',
      piiProtected: true,
      estado: 'Extraviado',
      observacoes: 'Ocorrência sob averiguação técnica.',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
  ];

  const movements: Movement[] = [
    {
      id: 'mov_1',
      tipo: 'Atribuição',
      dataHora: ts,
      bemId: 'bem_1',
      bemNumeroSerie: 'MOT-HUA-00841',
      unidadeOrigemId: 'unit_esq_1_caala',
      unidadeDestinoId: 'unit_esq_1_caala',
      unitScopeIds: ['unit_esq_1_caala'],
      provinceScopeIds: ['huambo'],
      ancestorScopeIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelRecebedorId: 'pers_1',
      responsavelRecebedorNome: PROTECTED_PII_PLACEHOLDER,
      responsavelRecebedorCargo: 'Cargo Protegido',
      registadoPorUid: 'dev_operador_esq1',
      registadoPorNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      docReferencia: 'GUIA-HUA-2025-014',
      observacoes: 'Entrega formal ao comandante de turno.',
      estadoBemResultante: 'Atribuído',
      createdAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'mov_2',
      tipo: 'Atribuição',
      dataHora: new Date(Date.now() - 3600_000).toISOString(),
      bemId: 'bem_5',
      bemNumeroSerie: 'GLK-HUA-1042',
      unidadeOrigemId: 'unit_esq_1_caala',
      unidadeDestinoId: 'unit_esq_1_caala',
      unitScopeIds: ['unit_esq_1_caala'],
      provinceScopeIds: ['huambo'],
      ancestorScopeIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelRecebedorId: 'pers_4',
      responsavelRecebedorNome: PROTECTED_PII_PLACEHOLDER,
      responsavelRecebedorCargo: 'Cargo Protegido',
      registadoPorUid: 'dev_operador_esq1',
      registadoPorNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      docReferencia: 'GUIA-CAA-2025-088',
      observacoes: 'Atribuição de arma curta de serviço operacional.',
      estadoBemResultante: 'Atribuído',
      createdAt: new Date(Date.now() - 3600_000).toISOString(),
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'mov_3',
      tipo: 'Manutenção',
      dataHora: new Date(Date.now() - 7200_000).toISOString(),
      bemId: 'bem_7',
      bemNumeroSerie: 'BRT-CAA-0518',
      unidadeOrigemId: 'unit_esq_1_caala',
      unidadeDestinoId: 'unit_esq_1_caala',
      unitScopeIds: ['unit_esq_1_caala'],
      provinceScopeIds: ['huambo'],
      ancestorScopeIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Arrecadação',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'dev_operador_esq1',
      registadoPorNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      docReferencia: 'OF-MNT-2025-019',
      observacoes: 'Envio à bancada de armeiro para inspecção.',
      estadoBemResultante: 'Em Manutenção',
      createdAt: new Date(Date.now() - 7200_000).toISOString(),
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'mov_4',
      tipo: 'Entrada',
      dataHora: new Date(Date.now() - 10800_000).toISOString(),
      bemId: 'bem_6',
      bemNumeroSerie: 'AKM-CAA-0039',
      unidadeOrigemId: 'unit_esq_1_caala',
      unidadeDestinoId: 'unit_esq_1_caala',
      unitScopeIds: ['unit_esq_1_caala'],
      provinceScopeIds: ['huambo'],
      ancestorScopeIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Arrecadação',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'dev_admin_mun_caala',
      registadoPorNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      docReferencia: 'GUIA-ENT-2025-004',
      observacoes: 'Recepção em arrecadação da 1.ª Esquadra.',
      estadoBemResultante: 'Em Arrecadação',
      createdAt: new Date(Date.now() - 10800_000).toISOString(),
      syncMeta: CONFIRMED_SYNC,
    },
    {
      id: 'mov_5',
      tipo: 'Atribuição',
      dataHora: new Date(Date.now() - 14400_000).toISOString(),
      bemId: 'bem_8',
      bemNumeroSerie: 'MP5-LDA-0211',
      unidadeOrigemId: 'unit_cmd_mun_talatona',
      unidadeDestinoId: 'unit_cmd_mun_talatona',
      unitScopeIds: ['unit_cmd_mun_talatona'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit_cmd_nac', 'unit_cmd_prov_lda', 'unit_cmd_mun_talatona'],
      responsavelRecebedorId: 'pers_5',
      responsavelRecebedorNome: PROTECTED_PII_PLACEHOLDER,
      responsavelRecebedorCargo: 'Cargo Protegido',
      registadoPorUid: 'dev_admin_nac',
      registadoPorNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      docReferencia: 'GUIA-LDA-2025-031',
      observacoes: 'Entrega para patrulha táctica municipal.',
      estadoBemResultante: 'Atribuído',
      createdAt: new Date(Date.now() - 14400_000).toISOString(),
      syncMeta: CONFIRMED_SYNC,
    },
  ];

  const policies: SecurityPolicy[] = [
    {
      id: 'prov_luanda',
      targetType: 'PROVINCE',
      targetId: 'luanda',
      targetName: 'Luanda',
      provinceId: 'luanda',
      level: 3,
      lockdown: false,
      lockdownReason: '',
      allowOfflineMovements: true,
      allowCrossUnitTransfers: true,
      allowCsvExport: true,
      allowPiiView: true,
      requireDualCheckAbate: false,
      maxAssignableRole: 'ADMIN_MUNICIPAL',
      updatedByUid: 'dev_admin_nac',
      updatedByNome: 'Cmdt. Silveira Neto',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
      invalidPolicy: false,
    },
    {
      id: 'prov_huambo',
      targetType: 'PROVINCE',
      targetId: 'huambo',
      targetName: 'Huambo',
      provinceId: 'huambo',
      level: 3,
      lockdown: false,
      lockdownReason: '',
      allowOfflineMovements: true,
      allowCrossUnitTransfers: true,
      allowCsvExport: true,
      allowPiiView: true,
      requireDualCheckAbate: false,
      maxAssignableRole: 'ADMIN_MUNICIPAL',
      updatedByUid: 'dev_admin_nac',
      updatedByNome: 'Cmdt. Silveira Neto',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
      invalidPolicy: false,
    },
    {
      id: 'unit_unit_cmd_mun_caala',
      targetType: 'UNIT',
      targetId: 'unit_cmd_mun_caala',
      targetName: 'Comando Municipal da Caála',
      provinceId: 'huambo',
      level: 4,
      lockdown: false,
      lockdownReason: '',
      allowOfflineMovements: true,
      allowCrossUnitTransfers: true,
      allowCsvExport: true,
      allowPiiView: true,
      requireDualCheckAbate: true,
      maxAssignableRole: 'OPERADOR',
      updatedByUid: 'dev_admin_nac',
      updatedByNome: 'Cmdt. Silveira Neto',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
      invalidPolicy: false,
    },
  ];

  const incidents: SecurityIncident[] = [
    {
      id: 'inc_1',
      titulo: 'Extravio de Rádio Portátil em Ocorrência Nocturna',
      descricao:
        'Equipamento SPCB-COM-04 não localizado após intervenção de combate a incêndio no perímetro sul da Caála.',
      categoria: 'EXTRAVIO',
      severidade: 'ALTA',
      estado: 'EM_CONTENCAO',
      unidadeId: 'unit_spcb_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: [
        'unit_cmd_nac',
        'unit_cmd_prov_hua',
        'unit_dir_spcb_hua',
        'unit_spcb_caala',
        'unit_cmd_mun_caala',
      ],
      assetId: 'bem_2',
      triggeredLockdown: false,
      primaryDiligenceUnitId: 'unit_cmd_mun_caala',
      technicalKnowledgeUnitId: 'unit_dir_spcb_hua',
      technicalKnowledgeStatus: 'ENCAMINHADO',
      unitBranchType: 'SPCB',
      reportedByUid: 'dev_admin_mun_caala',
      reportedByNome: 'Subcom. Rosa Ngongo',
      resolvedByUid: null,
      resolvedByNome: null,
      resolucaoNotas: '',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
  ];

  const incidentRoutings: IncidentRouting[] = [
    {
      id: 'inc_1',
      incidentId: 'inc_1',
      categoria: 'EXTRAVIO',
      severidade: 'ALTA',
      estado: 'EM_CONTENCAO',
      sourceUnitId: 'unit_spcb_caala',
      provinceId: 'huambo',
      branchType: 'SPCB',
      primaryDiligenceUnitId: 'unit_cmd_mun_caala',
      technicalKnowledgeUnitId: 'unit_dir_spcb_hua',
      technicalKnowledgeStatus: 'ENCAMINHADO',
      requiresCentralSupervision: true,
      createdByUid: 'dev_admin_mun_caala',
      createdAt: ts,
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
  ];

  const piiRecords: PiiRecord[] = [
    {
      id: 'inventory_bem_1',
      entityType: 'inventory',
      entityId: 'bem_1',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelNome: 'Chefe de Esquadra Joaquim Sambambi',
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'inventory_bem_3',
      entityType: 'inventory',
      entityId: 'bem_3',
      unidadeId: 'unit_sic_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_dir_sic_hua', 'unit_sic_caala', 'unit_cmd_mun_caala'],
      responsavelNome: 'Inspector SIC Carla Baptista',
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'movements_mov_1',
      entityType: 'movements',
      entityId: 'mov_1',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelNome: 'Chefe de Esquadra Joaquim Sambambi',
      responsavelCargo: 'Comandante de Esquadra',
      registadoPorNome: 'Ag. 1.ª Classe Paulo Kiala',
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'inventory_bem_5',
      entityType: 'inventory',
      entityId: 'bem_5',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelNome: 'Agente Principal Bernardo Muconda',
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'inventory_bem_8',
      entityType: 'inventory',
      entityId: 'bem_8',
      unidadeId: 'unit_cmd_mun_talatona',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_lda', 'unit_cmd_mun_talatona'],
      responsavelNome: 'Subinspector Mário Kangamba',
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'movements_mov_2',
      entityType: 'movements',
      entityId: 'mov_2',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      responsavelNome: 'Agente Principal Bernardo Muconda',
      responsavelCargo: 'Chefe de Turno Operacional',
      registadoPorNome: 'Ag. 1.ª Classe Paulo Kiala',
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'movements_mov_5',
      entityType: 'movements',
      entityId: 'mov_5',
      unidadeId: 'unit_cmd_mun_talatona',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_lda', 'unit_cmd_mun_talatona'],
      responsavelNome: 'Subinspector Mário Kangamba',
      responsavelCargo: 'Oficial de Armamento',
      registadoPorNome: 'Cmdt. Silveira Neto',
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'aud_init_1',
      acao: 'BOOTSTRAP_ADMIN',
      entidade: 'system',
      entidadeId: 'bootstrap',
      unidadeId: 'unit_cmd_nac',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit_cmd_nac'],
      actorUid: 'dev_admin_nac',
      actorNome: PROTECTED_PII_PLACEHOLDER,
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: true,
      resumo: 'Ambiente Sandbox DEV inicializado com topologia Lei n.º 14/24 e Dec. Exec. n.º 487/18.',
      dataHora: ts,
      createdAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
  ];

  const catalogLogs: TerritorialCatalogLog[] = [
    {
      id: 'cat_log_1',
      acao: 'CATALOG_SEED',
      entidade: 'provinces',
      entidadeId: 'official_21_provinces',
      provinceId: 'luanda',
      actorUid: 'dev_admin_nac',
      actorRole: 'ADMIN_NACIONAL',
      diplomaReferencia: 'Lei n.º 14/24',
      origem: TERRITORIAL_SEED_ORIGIN,
      versao: TERRITORIAL_SEED_VERSION,
      dataImportacao: ts,
      resumo: `Catálogo base carregado (${provinces.length} províncias, ${municipalities.length} municípios, ${communes.length} comunas).`,
      dataHora: ts,
      createdAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
  ];

  const unitCodeRegistry: SandboxStore['unitCodeRegistry'] = {};
  for (const u of units) {
    if (u.unitCode) {
      unitCodeRegistry[u.unitCode] = {
        unitCode: u.unitCode,
        unitId: u.id,
        provinceId: u.provinceId,
        createdAt: ts,
      };
    }
  }

  return {
    provinces,
    municipalities,
    communes,
    catalogLogs,
    units,
    unitCodeRegistry,
    users,
    personnel,
    assets,
    movements,
    policies,
    incidents,
    incidentRoutings,
    piiRecords,
    auditLogs,
    activationCodes: [],
    activationRegistry: [],
    centralIdentityDirectory: [
      {
        uid: 'dev_admin_nac',
        nomeCivil: 'Comissário Manuel António',
        numeroNip: 'NIP-100241-LDA',
        unidadeId: 'unit_cmd_nac',
        role: 'ADMIN_NACIONAL',
        sessionAlias: 'OP-DEV1-NAC0',
        updatedByUid: 'dev_admin_nac',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        uid: 'dev_operador_esq1',
        nomeCivil: 'Agente José Armando',
        numeroNip: 'NIP-448912-HUA',
        unidadeId: 'unit_esq_1_caala',
        role: 'OPERADOR',
        sessionAlias: 'OP-DEV4-ESQ1',
        updatedByUid: 'dev_admin_nac',
        createdAt: ts,
        updatedAt: ts,
      },
    ],
    credentialKeys: [],
    revocationList: [],
    revocationConfig: {
      id: 'global',
      standardMaxAgeHours: 24,
      remoteMaxAgeHours: 72,
      updatedByUid: 'dev_admin_nac',
      updatedAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    trustedDevices: [],
  };
}

let store: SandboxStore = buildInitialSandboxStore();

type CollectionKey =
  | 'provinces'
  | 'municipalities'
  | 'communes'
  | 'catalogLogs'
  | 'units'
  | 'users'
  | 'personnel'
  | 'assets'
  | 'movements'
  | 'policies'
  | 'incidents'
  | 'incidentRoutings'
  | 'piiRecords'
  | 'auditLogs'
  | 'activationRegistry'
  | 'credentialKeys'
  | 'revocationList'
  | 'revocationConfig'
  | 'trustedDevices';

const collectionListeners: Record<CollectionKey, Set<() => void>> = {
  provinces: new Set(),
  municipalities: new Set(),
  communes: new Set(),
  catalogLogs: new Set(),
  units: new Set(),
  users: new Set(),
  personnel: new Set(),
  assets: new Set(),
  movements: new Set(),
  policies: new Set(),
  incidents: new Set(),
  incidentRoutings: new Set(),
  piiRecords: new Set(),
  auditLogs: new Set(),
  activationRegistry: new Set(),
  credentialKeys: new Set(),
  revocationList: new Set(),
  revocationConfig: new Set(),
  trustedDevices: new Set(),
};

function notifyCollections(...keys: CollectionKey[]): void {
  keys.forEach((k) => collectionListeners[k].forEach((fn) => fn()));
}

function addListener(key: CollectionKey, emit: () => void): () => void {
  collectionListeners[key].add(emit);
  emit();
  return () => {
    collectionListeners[key].delete(emit);
  };
}

function appendAudit(input: {
  acao: AuditAction;
  entidade: AuditLog['entidade'];
  entidadeId: string;
  unidadeId: string;
  provinceId: ProvinceId;
  unidadeAncestorIds: string[];
  actor: ActorContext;
  resumo: string;
  canViewPii?: boolean;
}): string {
  const id = nextId('aud');
  const ts = nowIso();
  const canStoreActorPii = input.canViewPii !== false && !isAuditorRole(input.actor.role);
  store.auditLogs = [
    {
      id,
      acao: input.acao,
      entidade: input.entidade,
      entidadeId: input.entidadeId,
      unidadeId: input.unidadeId,
      provinceId: input.provinceId,
      unidadeAncestorIds: input.unidadeAncestorIds,
      actorUid: input.actor.uid,
      actorNome: PROTECTED_PII_PLACEHOLDER,
      actorRole: input.actor.role,
      piiProtected: true,
      resumo: input.resumo,
      dataHora: ts,
      createdAt: ts,
      syncMeta: CONFIRMED_SYNC,
    },
    ...store.auditLogs,
  ];
  store.piiRecords = [
    {
      id: `audit_logs_${id}`,
      entityType: 'audit_logs',
      entityId: id,
      unidadeId: input.unidadeId,
      provinceId: input.provinceId,
      unidadeAncestorIds: input.unidadeAncestorIds,
      actorNome: canStoreActorPii
        ? input.actor.nome
        : getPersonnelOperationalCodename(input.actor.uid),
      createdAt: ts,
      updatedAt: ts,
    },
    ...store.piiRecords,
  ];
  return id;
}

function recordMatchesScope(
  rec: { unidadeId: string; provinceId?: ProvinceId; unidadeAncestorIds?: string[] },
  scope: RepositoryScope
): boolean {
  if (scope.scopeMode === 'NATIONAL') return true;
  const anchorId = scope.scopeUnitId ?? scope.unidadeId;
  if (scope.scopeMode === 'EXACT' || !anchorId) {
    return rec.unidadeId === anchorId;
  }
  if (scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0) {
    return rec.provinceId ? scope.provinceIds.includes(rec.provinceId) : false;
  }
  return (
    rec.unidadeId === anchorId ||
    Boolean(rec.unidadeAncestorIds?.includes(anchorId))
  );
}

function filterUnitsByScope(scope: RepositoryScope): Unit[] {
  const actorLike = {
    scopeMode: scope.scopeMode,
    scopeType: scope.scopeType,
    scopeUnitId: scope.scopeUnitId,
    unidadeId: scope.unidadeId,
    provinceIds: scope.provinceIds,
  };
  return store.units
    .filter((u) => isUnitWithinScope(u, actorLike))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
}

let activeSession: DevSandboxSessionSnapshot | null = null;
const authListeners = new Set<
  (authUser: { uid: string; email: string | null; emailVerified: boolean } | null) => void
>();
const sessionListeners = new Set<() => void>();

function emitAuthState(): void {
  const authUser = activeSession
    ? {
        uid: activeSession.uid,
        email: activeSession.email,
        emailVerified: true,
      }
    : null;
  authListeners.forEach((cb) => cb(authUser));
  sessionListeners.forEach((cb) => cb());
}

function persistSessionToStorage(session: DevSandboxSessionSnapshot | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      window.sessionStorage.removeItem(DEV_SANDBOX_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(
        DEV_SANDBOX_STORAGE_KEY,
        JSON.stringify({ panel: session.panel, role: session.role })
      );
    }
  } catch {
    // storage indisponível
  }
}

function buildSessionForRole(panel: DevSandboxPanel, role: RoleCode): DevSandboxSessionSnapshot {
  const effectiveRole: RoleCode = panel === 'central' ? 'ADMIN_NACIONAL' : role;
  const targetUid = ROLE_TO_DEV_UID[effectiveRole] ?? 'dev_admin_nac';
  const user = store.users.find((u) => u.uid === targetUid) ?? store.users[0];
  return {
    active: true,
    panel,
    role: effectiveRole,
    uid: user.uid,
    email: user.email,
    nome: user.nome,
  };
}

export const devSandboxRepositories: SincraRepositories = {
  auth: {
    onAuthStateChange(callback) {
      authListeners.add(callback);
      callback(
        activeSession
          ? { uid: activeSession.uid, email: activeSession.email, emailVerified: true }
          : null
      );
      return () => {
        authListeners.delete(callback);
      };
    },
    async signIn(email, password) {
      if (password.trim() === DEV_SANDBOX_ACCESS_CODE) {
        activeSession = buildSessionForRole(
          activeSession?.panel ?? 'central',
          'ADMIN_NACIONAL'
        );
        persistSessionToStorage(activeSession);
        emitAuthState();
        return { uid: activeSession.uid, email: activeSession.email, emailVerified: true };
      }
      const normalized = email.trim().toLowerCase();
      const matched =
        store.users.find((u) => u.email.toLowerCase() === normalized) ?? store.users[0];
      return { uid: matched.uid, email: matched.email, emailVerified: true };
    },
    async signInWithGoogle() {
      activeSession = buildSessionForRole('central', 'ADMIN_NACIONAL');
      persistSessionToStorage(activeSession);
      emitAuthState();
      return { uid: activeSession.uid, email: activeSession.email, emailVerified: true };
    },
    async updateCurrentUserPassword() {},
    async signOut() {
      deactivateDevSandbox();
    },
    async isolateAndResetSession() {
      return {
        flushedPendingWrites: true,
        clearedLocalPersistence: true,
        abortedReason: null,
      };
    },
    async sendVerificationEmail() {},
    async sendPasswordReset() {},
    async reloadCurrentUser() {
      return activeSession
        ? { uid: activeSession.uid, email: activeSession.email, emailVerified: true }
        : null;
    },
    async registerBootstrapAccount(email) {
      return { uid: 'dev_admin_nac', email, emailVerified: true };
    },
  },

  bootstrap: {
    async getBootstrapStatus(): Promise<BootstrapStatus> {
      return { initialized: true, firstAdminUid: 'dev_admin_nac' };
    },
    async initializeFirstAdmin(_input: BootstrapAdminInput): Promise<void> {},
  },

  units: {
    subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Unit>) {
      return addListener('units', () => cb.onData(filterUnitsByScope(scope)));
    },

    async create(
      input: CreateUnitInput,
      actor: ActorContext,
      parentUnit?: Unit | null,
      jurisdictionCommandUnit?: Unit | null
    ): Promise<string> {
      if (!canManageUnits(actor.role)) {
        throw new Error('Apenas Administradores podem criar unidades orgânicas.');
      }
      const resolvedParent =
        input.unidadeSuperiorId
          ? parentUnit && parentUnit.id === input.unidadeSuperiorId
            ? parentUnit
            : store.units.find((u) => u.id === input.unidadeSuperiorId) ?? null
          : null;
      const requestedJurId =
        input.jurisdictionCommandId ??
        input.delegacaoMunicipalId ??
        (isDualAnchoredUnitType(input.tipoUnidade) &&
        resolvedParent?.tipoUnidade === 'COMANDO_MUNICIPAL'
          ? resolvedParent.id
          : null);
      const resolvedJur =
        requestedJurId
          ? jurisdictionCommandUnit && jurisdictionCommandUnit.id === requestedJurId
            ? jurisdictionCommandUnit
            : store.units.find((u) => u.id === requestedJurId) ?? null
          : null;

      const resolved = assertValidUnitTopology(input, {
        parentUnit: resolvedParent,
        jurisdictionCommandUnit: resolvedJur,
        existingUnits: store.units,
        provinces: store.provinces,
        municipalities: store.municipalities,
        communes: store.communes,
      });

      const reservedCodes = new Set(Object.keys(store.unitCodeRegistry));
      let unitCode = input.unitCode ? normalizeUnitCode(input.unitCode) : '';
      if (unitCode) {
        if (!isValidUnitCode(unitCode)) {
          throw new Error(
            `Código orgânico inválido ("${unitCode}"). Utilize o padrão PROV-MUN-TIPO-SEQ (ex: HUA-CAA-ESQ01).`
          );
        }
        if (store.unitCodeRegistry[unitCode]) {
          throw new Error(`Código orgânico "${unitCode}" já está atribuído a outra unidade.`);
        }
      } else {
        unitCode = generateOrganicUnitCode({
          provinceId: resolved.provinceId,
          municipalityId: resolved.municipalityId,
          tipoUnidade: resolved.tipoUnidade,
          nome: input.nome,
          branchType: resolved.branchType,
          existingUnits: store.units,
          reservedCodes,
          provinces: store.provinces,
          municipalities: store.municipalities,
        });
      }

      const id = nextId('unit');
      const ts = nowIso();
      const created: Unit = {
        id,
        nome: input.nome.trim(),
        codigo: input.codigo.trim().toUpperCase() || unitCode,
        unitCode,
        provincia: resolved.provincia,
        provinceId: resolved.provinceId,
        tipoUnidade: resolved.tipoUnidade,
        branchType: resolved.branchType,
        municipalityId: resolved.municipalityId,
        communeId: resolved.communeId,
        unidadeSuperiorId: resolved.unidadeSuperiorId,
        ancestorIds: resolved.ancestorIds,
        jurisdictionCommandId: resolved.jurisdictionCommandId,
        delegacaoMunicipalId: resolved.delegacaoMunicipalId,
        coordenadas: input.coordenadas ?? null,
        estado: input.estado,
        createdAt: ts,
        updatedAt: ts,
        syncMeta: CONFIRMED_SYNC,
      };

      store.unitCodeRegistry = {
        ...store.unitCodeRegistry,
        [unitCode]: { unitCode, unitId: id, provinceId: created.provinceId, createdAt: ts },
      };
      store.units = [...store.units, created];
      appendAudit({
        acao: 'UNIT_CREATE',
        entidade: 'units',
        entidadeId: id,
        unidadeId: id,
        provinceId: created.provinceId,
        unidadeAncestorIds: buildExtendedAncestorIdsForUnit(created),
        actor,
        resumo: `Nova unidade (${created.tipoUnidade} · ${created.branchType}): [${unitCode}] — ${created.nome}`,
      });
      notifyCollections('units', 'auditLogs', 'piiRecords');
      return id;
    },

    async update(
      input: UpdateUnitInput,
      actor: ActorContext,
      parentUnit?: Unit | null,
      jurisdictionCommandUnit?: Unit | null
    ): Promise<void> {
      if (!canManageUnits(actor.role)) {
        throw new Error('Apenas Administradores podem editar unidades orgânicas.');
      }
      const prev = store.units.find((u) => u.id === input.id);
      if (!prev) throw new Error('Unidade alvo não encontrada.');

      const resolvedParent =
        input.unidadeSuperiorId
          ? parentUnit && parentUnit.id === input.unidadeSuperiorId
            ? parentUnit
            : store.units.find((u) => u.id === input.unidadeSuperiorId) ?? null
          : null;
      const requestedJurId =
        input.jurisdictionCommandId ??
        input.delegacaoMunicipalId ??
        (isDualAnchoredUnitType(input.tipoUnidade) &&
        resolvedParent?.tipoUnidade === 'COMANDO_MUNICIPAL'
          ? resolvedParent.id
          : null);
      const resolvedJur =
        requestedJurId
          ? jurisdictionCommandUnit && jurisdictionCommandUnit.id === requestedJurId
            ? jurisdictionCommandUnit
            : store.units.find((u) => u.id === requestedJurId) ?? null
          : null;

      const resolved = assertValidUnitTopology(input, {
        unitId: input.id,
        parentUnit: resolvedParent,
        jurisdictionCommandUnit: resolvedJur,
        existingUnits: store.units,
        provinces: store.provinces,
        municipalities: store.municipalities,
        communes: store.communes,
        allowLegacyCompatibility:
          prev.tipoUnidade === input.tipoUnidade &&
          prev.unidadeSuperiorId === (input.unidadeSuperiorId || null),
      });

      const requestedUnitCode = input.unitCode ? normalizeUnitCode(input.unitCode) : '';
      let nextUnitCode = prev.unitCode;
      if (prev.unitCode) {
        if (requestedUnitCode && requestedUnitCode !== prev.unitCode) {
          throw new Error(
            `O código orgânico "${prev.unitCode}" é imutável após activação da unidade.`
          );
        }
        nextUnitCode = prev.unitCode;
      } else if (requestedUnitCode) {
        if (!isValidUnitCode(requestedUnitCode)) {
          throw new Error(`Código orgânico inválido ("${requestedUnitCode}").`);
        }
        if (store.unitCodeRegistry[requestedUnitCode]) {
          throw new Error(`Código orgânico "${requestedUnitCode}" já está atribuído a outra unidade.`);
        }
        nextUnitCode = requestedUnitCode;
        store.unitCodeRegistry = {
          ...store.unitCodeRegistry,
          [nextUnitCode]: {
            unitCode: nextUnitCode,
            unitId: prev.id,
            provinceId: resolved.provinceId,
            createdAt: nowIso(),
          },
        };
      }

      const updated: Unit = {
        ...prev,
        nome: input.nome.trim(),
        codigo: input.codigo.trim().toUpperCase() || nextUnitCode || prev.codigo,
        unitCode: nextUnitCode,
        provincia: resolved.provincia,
        provinceId: resolved.provinceId,
        tipoUnidade: resolved.tipoUnidade,
        branchType: resolved.branchType,
        municipalityId: resolved.municipalityId,
        communeId: resolved.communeId,
        unidadeSuperiorId: resolved.unidadeSuperiorId,
        ancestorIds: resolved.ancestorIds,
        jurisdictionCommandId: resolved.jurisdictionCommandId,
        delegacaoMunicipalId: resolved.delegacaoMunicipalId,
        coordenadas: input.coordenadas ?? null,
        estado: input.estado,
        updatedAt: nowIso(),
      };

      store.units = store.units.map((u) => (u.id === input.id ? updated : u));
      appendAudit({
        acao: 'UNIT_UPDATE',
        entidade: 'units',
        entidadeId: input.id,
        unidadeId: input.id,
        provinceId: updated.provinceId,
        unidadeAncestorIds: buildExtendedAncestorIdsForUnit(updated),
        actor,
        resumo: `Atualização de unidade: ${updated.nome} (${updated.estado})`,
      });
      notifyCollections('units', 'auditLogs', 'piiRecords');
    },

    async reparentUnitSubtree(unitId, newParentId, actor, options) {
      if (!canManageUnits(actor.role)) {
        throw new Error('Apenas Administradores podem reorganizar a topologia orgânica.');
      }
      const plan = planSubtreeReparent({
        unitId,
        newParentId,
        allUnits: store.units,
        newJurisdictionCommandId: options?.newJurisdictionCommandId,
        provinces: store.provinces,
        municipalities: store.municipalities,
        communes: store.communes,
      });

      const updatedMap = new Map<string, Unit>(
        plan.affectedUnits.map((item) => [item.id, item.next])
      );
      const ts = nowIso();
      store.units = store.units.map((u) => {
        const next = updatedMap.get(u.id);
        return next ? { ...next, unitCode: u.unitCode, codigo: u.codigo, updatedAt: ts } : u;
      });

      const rootItem = plan.affectedUnits[0];
      if (rootItem) {
        appendAudit({
          acao: 'UNIT_REPARENT',
          entidade: 'units',
          entidadeId: rootItem.id,
          unidadeId: rootItem.id,
          provinceId: rootItem.next.provinceId,
          unidadeAncestorIds: buildExtendedAncestorIdsForUnit(rootItem.next),
          actor,
          resumo: `Reorganização orgânica atómica de ${rootItem.next.nome} (${plan.affectedUnits.length} unidade(s)).`,
        });
      }
      notifyCollections('units', 'auditLogs', 'piiRecords');
      return { updatedUnits: plan.affectedUnits.length };
    },

    async migrateLegacyUnits(units, actor) {
      let migrated = 0;
      const ts = nowIso();
      const reservedCodes = new Set(Object.keys(store.unitCodeRegistry));
      for (const u of store.units) {
        if (u.unitCode) reservedCodes.add(u.unitCode);
      }
      const map = new Map(store.units.map((u) => [u.id, u]));
      for (const u of units) {
        const existing = map.get(u.id);
        if (!existing) continue;
        const needsCode = !existing.unitCode;
        if (!u.needsTerritorialMigration && !needsCode) continue;
        let nextCode = existing.unitCode;
        if (needsCode) {
          nextCode = generateOrganicUnitCode({
            provinceId: existing.provinceId,
            municipalityId: existing.municipalityId,
            tipoUnidade: existing.tipoUnidade,
            nome: existing.nome,
            branchType: existing.branchType,
            existingUnits: Array.from(map.values()),
            reservedCodes,
            provinces: store.provinces,
            municipalities: store.municipalities,
            excludeUnitId: existing.id,
          });
          reservedCodes.add(nextCode);
          store.unitCodeRegistry = {
            ...store.unitCodeRegistry,
            [nextCode]: {
              unitCode: nextCode,
              unitId: existing.id,
              provinceId: existing.provinceId,
              createdAt: ts,
            },
          };
        }
        map.set(u.id, {
          ...existing,
          unitCode: nextCode,
          needsTerritorialMigration: false,
          updatedAt: ts,
        });
        migrated += 1;
      }
      store.units = Array.from(map.values());
      if (migrated > 0) {
        appendAudit({
          acao: 'UNIT_MIGRATE',
          entidade: 'units',
          entidadeId: actor.unidadeId,
          unidadeId: actor.unidadeId,
          provinceId: actor.provinceIds[0] ?? 'luanda',
          unidadeAncestorIds: [actor.unidadeId],
          actor,
          resumo: `Migração orgânica/territorial idempotente concluída para ${migrated} unidade(s).`,
        });
        notifyCollections('units', 'auditLogs', 'piiRecords');
      }
      return migrated;
    },
  },

  catalog: {
    subscribeProvinces(cb: SnapshotCallbacks<Province>) {
      return addListener('provinces', () =>
        cb.onData([...store.provinces].sort((a, b) => a.name.localeCompare(b.name, 'pt')))
      );
    },
    subscribeMunicipalities(cb: SnapshotCallbacks<Municipality>) {
      return addListener('municipalities', () =>
        cb.onData([...store.municipalities].sort((a, b) => a.name.localeCompare(b.name, 'pt')))
      );
    },
    subscribeCommunes(cb: SnapshotCallbacks<Commune>) {
      return addListener('communes', () =>
        cb.onData([...store.communes].sort((a, b) => a.name.localeCompare(b.name, 'pt')))
      );
    },
    subscribeLogs(cb: SnapshotCallbacks<TerritorialCatalogLog>) {
      return addListener('catalogLogs', () => cb.onData([...store.catalogLogs]));
    },

    async createProvince(input: CreateProvinceInput, actor: ActorContext): Promise<string> {
      if (!canManageTerritorialCatalog(actor)) {
        throw new Error('Gestão territorial restrita ao Administrador Nacional.');
      }
      const id = normalizeProvinceId(input.id || slugifyTerritorialPart(input.name), '', store.provinces);
      const finalId = id || slugifyTerritorialPart(input.name);
      if (store.provinces.some((p) => p.id === finalId)) {
        throw new Error(`Já existe uma província com identificador "${finalId}".`);
      }
      const ts = nowIso();
      const created: Province = {
        id: finalId,
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        legacyName: (input.legacyName ?? input.name).trim(),
        capital: input.capital.trim(),
        region: input.region.trim(),
        diplomaReferencia: input.diplomaReferencia.trim() || 'Lei n.º 14/24',
        origem: input.origem ?? 'ADMIN_CENTRAL_DEV',
        versao: input.versao ?? '1.0',
        dataImportacao: ts,
        estado: input.estado,
        createdAt: ts,
        updatedAt: ts,
        syncMeta: CONFIRMED_SYNC,
      };
      store.provinces = [...store.provinces, created];
      store.catalogLogs = [
        {
          id: nextId('cat'),
          acao: 'PROVINCE_CREATE',
          entidade: 'provinces',
          entidadeId: finalId,
          provinceId: finalId,
          actorUid: actor.uid,
          actorRole: actor.role,
          diplomaReferencia: created.diplomaReferencia ?? 'Lei n.º 14/24',
          resumo: `Província criada: ${created.name} (${created.code})`,
          dataHora: ts,
          createdAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
        ...store.catalogLogs,
      ];
      appendAudit({
        acao: 'PROVINCE_CREATE',
        entidade: 'provinces',
        entidadeId: finalId,
        unidadeId: actor.unidadeId,
        provinceId: finalId,
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Província adicionada: ${created.name}`,
      });
      notifyCollections('provinces', 'catalogLogs', 'auditLogs', 'piiRecords');
      return finalId;
    },

    async updateProvince(input: UpdateProvinceInput, actor: ActorContext): Promise<void> {
      if (!canManageTerritorialCatalog(actor)) {
        throw new Error('Gestão territorial restrita ao Administrador Nacional.');
      }
      const ts = nowIso();
      store.provinces = store.provinces.map((p) =>
        p.id === input.id
          ? {
              ...p,
              code: input.code.trim().toUpperCase(),
              name: input.name.trim(),
              legacyName: (input.legacyName ?? input.name).trim(),
              capital: input.capital.trim(),
              region: input.region.trim(),
              diplomaReferencia: input.diplomaReferencia.trim(),
              estado: input.estado,
              updatedAt: ts,
            }
          : p
      );
      store.catalogLogs = [
        {
          id: nextId('cat'),
          acao: 'PROVINCE_UPDATE',
          entidade: 'provinces',
          entidadeId: input.id,
          provinceId: input.id,
          actorUid: actor.uid,
          actorRole: actor.role,
          diplomaReferencia: input.diplomaReferencia,
          resumo: `Província actualizada: ${input.name} (${input.estado})`,
          dataHora: ts,
          createdAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
        ...store.catalogLogs,
      ];
      notifyCollections('provinces', 'catalogLogs');
    },

    async createMunicipality(input: CreateMunicipalityInput, actor: ActorContext): Promise<string> {
      if (!canManageTerritorialCatalog(actor)) {
        throw new Error('Gestão territorial restrita ao Administrador Nacional.');
      }
      const id = `${input.provinceId}__${slugifyTerritorialPart(input.name)}`;
      if (store.municipalities.some((m) => m.id === id)) {
        throw new Error(`O município "${input.name}" já existe nesta província.`);
      }
      const ts = nowIso();
      const created: Municipality = {
        id,
        provinceId: input.provinceId,
        name: input.name.trim(),
        isProvincialSeat: input.isProvincialSeat,
        diplomaReferencia: input.diplomaReferencia.trim() || 'Lei n.º 14/24',
        origem: input.origem ?? 'ADMIN_CENTRAL_DEV',
        versao: input.versao ?? '1.0',
        dataImportacao: ts,
        estado: input.estado,
        createdAt: ts,
        updatedAt: ts,
        syncMeta: CONFIRMED_SYNC,
      };
      store.municipalities = [...store.municipalities, created];
      store.catalogLogs = [
        {
          id: nextId('cat'),
          acao: 'MUNICIPALITY_CREATE',
          entidade: 'municipalities',
          entidadeId: id,
          provinceId: input.provinceId,
          actorUid: actor.uid,
          actorRole: actor.role,
          diplomaReferencia: created.diplomaReferencia,
          resumo: `Município criado: ${created.name}`,
          dataHora: ts,
          createdAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
        ...store.catalogLogs,
      ];
      notifyCollections('municipalities', 'catalogLogs');
      return id;
    },

    async updateMunicipality(input: UpdateMunicipalityInput, actor: ActorContext): Promise<void> {
      if (!canManageTerritorialCatalog(actor)) {
        throw new Error('Gestão territorial restrita ao Administrador Nacional.');
      }
      const ts = nowIso();
      store.municipalities = store.municipalities.map((m) =>
        m.id === input.id
          ? {
              ...m,
              provinceId: input.provinceId,
              name: input.name.trim(),
              isProvincialSeat: input.isProvincialSeat,
              diplomaReferencia: input.diplomaReferencia.trim(),
              estado: input.estado,
              updatedAt: ts,
            }
          : m
      );
      store.catalogLogs = [
        {
          id: nextId('cat'),
          acao: 'MUNICIPALITY_UPDATE',
          entidade: 'municipalities',
          entidadeId: input.id,
          provinceId: input.provinceId,
          actorUid: actor.uid,
          actorRole: actor.role,
          diplomaReferencia: input.diplomaReferencia,
          resumo: `Município actualizado: ${input.name} (${input.estado})`,
          dataHora: ts,
          createdAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
        ...store.catalogLogs,
      ];
      notifyCollections('municipalities', 'catalogLogs');
    },

    async createCommune(input: CreateCommuneInput, actor: ActorContext): Promise<string> {
      if (!canManageTerritorialCatalog(actor)) {
        throw new Error('Gestão territorial restrita ao Administrador Nacional.');
      }
      const id = `${input.municipalityId}__${slugifyTerritorialPart(input.name)}`;
      if (store.communes.some((c) => c.id === id)) {
        throw new Error(`A comuna "${input.name}" já existe neste município.`);
      }
      const ts = nowIso();
      const created: Commune = {
        id,
        provinceId: input.provinceId,
        municipalityId: input.municipalityId,
        name: input.name.trim(),
        diplomaReferencia: input.diplomaReferencia.trim() || 'Lei n.º 14/24',
        origem: input.origem ?? 'ADMIN_CENTRAL_DEV',
        versao: input.versao ?? '1.0',
        dataImportacao: ts,
        estado: input.estado,
        createdAt: ts,
        updatedAt: ts,
        syncMeta: CONFIRMED_SYNC,
      };
      store.communes = [...store.communes, created];
      store.catalogLogs = [
        {
          id: nextId('cat'),
          acao: 'COMMUNE_CREATE',
          entidade: 'communes',
          entidadeId: id,
          provinceId: input.provinceId,
          actorUid: actor.uid,
          actorRole: actor.role,
          diplomaReferencia: created.diplomaReferencia,
          resumo: `Comuna criada: ${created.name}`,
          dataHora: ts,
          createdAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
        ...store.catalogLogs,
      ];
      notifyCollections('communes', 'catalogLogs');
      return id;
    },

    async updateCommune(input: UpdateCommuneInput, actor: ActorContext): Promise<void> {
      if (!canManageTerritorialCatalog(actor)) {
        throw new Error('Gestão territorial restrita ao Administrador Nacional.');
      }
      const ts = nowIso();
      store.communes = store.communes.map((c) =>
        c.id === input.id
          ? {
              ...c,
              provinceId: input.provinceId,
              municipalityId: input.municipalityId,
              name: input.name.trim(),
              diplomaReferencia: input.diplomaReferencia.trim(),
              estado: input.estado,
              updatedAt: ts,
            }
          : c
      );
      store.catalogLogs = [
        {
          id: nextId('cat'),
          acao: 'COMMUNE_UPDATE',
          entidade: 'communes',
          entidadeId: input.id,
          provinceId: input.provinceId,
          actorUid: actor.uid,
          actorRole: actor.role,
          diplomaReferencia: input.diplomaReferencia,
          resumo: `Comuna actualizada: ${input.name} (${input.estado})`,
          dataHora: ts,
          createdAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
        ...store.catalogLogs,
      ];
      notifyCollections('communes', 'catalogLogs');
    },

    async seedOfficialCatalog(actor: ActorContext) {
      if (!canManageTerritorialCatalog(actor)) {
        throw new Error('Gestão territorial restrita ao Administrador Nacional.');
      }
      const ts = nowIso();
      let provCount = 0;
      let munCount = 0;
      let comCount = 0;

      const provMap = new Map(store.provinces.map((p) => [p.id, p]));
      for (const p of OFFICIAL_PROVINCES_SEED) {
        if (!provMap.has(p.id)) {
          provMap.set(p.id, {
            ...p,
            origem: TERRITORIAL_SEED_ORIGIN,
            versao: TERRITORIAL_SEED_VERSION,
            dataImportacao: ts,
            estado: 'Ativo',
            createdAt: ts,
            updatedAt: ts,
            syncMeta: CONFIRMED_SYNC,
          });
          provCount += 1;
        }
      }
      const munMap = new Map(store.municipalities.map((m) => [m.id, m]));
      for (const m of OFFICIAL_MUNICIPALITIES_SEED) {
        if (!munMap.has(m.id)) {
          munMap.set(m.id, {
            ...m,
            origem: TERRITORIAL_SEED_ORIGIN,
            versao: TERRITORIAL_SEED_VERSION,
            dataImportacao: ts,
            createdAt: ts,
            updatedAt: ts,
            syncMeta: CONFIRMED_SYNC,
          });
          munCount += 1;
        }
      }
      const comMap = new Map(store.communes.map((c) => [c.id, c]));
      for (const c of OFFICIAL_COMMUNES_SEED) {
        if (!comMap.has(c.id)) {
          comMap.set(c.id, {
            ...c,
            origem: TERRITORIAL_SEED_ORIGIN,
            versao: TERRITORIAL_SEED_VERSION,
            dataImportacao: ts,
            createdAt: ts,
            updatedAt: ts,
            syncMeta: CONFIRMED_SYNC,
          });
          comCount += 1;
        }
      }

      store.provinces = Array.from(provMap.values());
      store.municipalities = Array.from(munMap.values());
      store.communes = Array.from(comMap.values());

      store.catalogLogs = [
        {
          id: nextId('cat'),
          acao: 'CATALOG_SEED',
          entidade: 'provinces',
          entidadeId: 'official_lei_14_24',
          provinceId: 'luanda',
          actorUid: actor.uid,
          actorRole: actor.role,
          diplomaReferencia: 'Lei n.º 14/24',
          resumo: `Sincronização do catálogo oficial (+${provCount} prov., +${munCount} mun., +${comCount} com.).`,
          dataHora: ts,
          createdAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
        ...store.catalogLogs,
      ];

      notifyCollections('provinces', 'municipalities', 'communes', 'catalogLogs');
      return { provinces: provCount, municipalities: munCount, communes: comCount };
    },
  },

  policies: {
    subscribeAll(cb: SnapshotCallbacks<SecurityPolicy>) {
      return addListener('policies', () => cb.onData([...store.policies]));
    },

    async upsertPolicy(input: UpsertSecurityPolicyInput, actor: ActorContext): Promise<string> {
      if (actor.role !== 'ADMIN_NACIONAL' || actor.scopeMode !== 'NATIONAL') {
        throw new Error('Apenas o Administrador Nacional pode definir políticas de segurança.');
      }
      if (input.lockdown && input.lockdownReason.trim().length < 3) {
        throw new Error('Indique o motivo formal do lockdown (mínimo 3 caracteres).');
      }
      const policyId =
        input.targetType === 'PROVINCE' ? `prov_${input.targetId}` : `unit_${input.targetId}`;
      const existing = store.policies.find((p) => p.id === policyId);
      const ts = nowIso();
      const nextPolicy: SecurityPolicy = {
        id: policyId,
        targetType: input.targetType,
        targetId: input.targetId,
        targetName: input.targetName.trim(),
        provinceId: input.provinceId,
        level: input.level,
        lockdown: input.lockdown,
        lockdownReason: input.lockdownReason.trim(),
        allowOfflineMovements: input.lockdown ? false : input.allowOfflineMovements,
        allowCrossUnitTransfers: input.lockdown ? false : input.allowCrossUnitTransfers,
        allowCsvExport: input.lockdown ? false : input.allowCsvExport,
        allowPiiView: input.lockdown ? false : input.allowPiiView,
        requireDualCheckAbate: input.level >= 4 ? true : input.requireDualCheckAbate,
        maxAssignableRole: input.maxAssignableRole,
        updatedByUid: actor.uid,
        updatedByNome: actor.nome,
        createdAt: existing?.createdAt ?? ts,
        updatedAt: ts,
        syncMeta: CONFIRMED_SYNC,
        invalidPolicy: false,
      };
      store.policies = existing
        ? store.policies.map((p) => (p.id === policyId ? nextPolicy : p))
        : [nextPolicy, ...store.policies];

      appendAudit({
        acao:
          !existing?.lockdown && input.lockdown
            ? 'SECTOR_LOCKDOWN'
            : existing?.lockdown && !input.lockdown
              ? 'SECTOR_UNLOCK'
              : 'POLICY_UPDATE',
        entidade: 'security_policies',
        entidadeId: policyId,
        unidadeId: actor.unidadeId,
        provinceId: input.provinceId,
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `${input.targetName} -> ${
          input.lockdown ? `LOCKDOWN (${input.lockdownReason.trim()})` : `Nível ${input.level}`
        }`,
      });
      notifyCollections('policies', 'auditLogs', 'piiRecords');
      return policyId;
    },
  },

  incidents: {
    subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<SecurityIncident>) {
      return addListener('incidents', () => {
        if (scope.scopeMode === 'NATIONAL') {
          cb.onData([...store.incidents]);
          return;
        }
        const anchorId = scope.scopeUnitId ?? scope.unidadeId;
        const filtered = store.incidents.filter((inc) => {
          if (scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0) {
            return scope.provinceIds.includes(inc.provinceId);
          }
          return (
            inc.unidadeId === anchorId ||
            inc.unidadeAncestorIds.includes(anchorId) ||
            inc.primaryDiligenceUnitId === anchorId ||
            inc.technicalKnowledgeUnitId === anchorId
          );
        });
        cb.onData(filtered);
      });
    },

    subscribeRoutings(scope: RepositoryScope, cb: SnapshotCallbacks<IncidentRouting>) {
      return addListener('incidentRoutings', () => {
        if (scope.scopeMode === 'NATIONAL') {
          cb.onData([...store.incidentRoutings]);
          return;
        }
        const anchorId = scope.scopeUnitId ?? scope.unidadeId;
        const filtered = store.incidentRoutings.filter((r) => {
          if (scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0) {
            return scope.provinceIds.includes(r.provinceId);
          }
          return (
            r.sourceUnitId === anchorId ||
            r.primaryDiligenceUnitId === anchorId ||
            r.technicalKnowledgeUnitId === anchorId
          );
        });
        cb.onData(filtered);
      });
    },

    async create(input: CreateIncidentInput, actor: ActorContext, unit?: Unit | null): Promise<string> {
      if (isAuditorRole(actor.role)) {
        throw new Error('Perfil Auditor apenas permite consulta.');
      }
      const resolvedUnit = unit ?? store.units.find((u) => u.id === input.unidadeId) ?? null;
      if (!resolvedUnit) throw new Error('Unidade inválida para registo de incidente.');
      if (!isUnitWithinScope(resolvedUnit, actor)) {
        throw new Error('A unidade seleccionada está fora da sua competência territorial.');
      }

      const branchType: BranchType = inferDefaultBranchType(
        resolvedUnit.tipoUnidade,
        resolvedUnit.branchType
      );
      const isLossOrTheft = input.categoria === 'EXTRAVIO' || input.categoria === 'ROUBO';
      const primaryDiligenceUnitId =
        resolvedUnit.delegacaoMunicipalId ??
        resolvedUnit.jurisdictionCommandId ??
        (resolvedUnit.tipoUnidade === 'COMANDO_MUNICIPAL'
          ? resolvedUnit.id
          : resolvedUnit.tipoUnidade === 'ESQUADRA' && resolvedUnit.unidadeSuperiorId
            ? resolvedUnit.unidadeSuperiorId
            : resolvedUnit.id);

      let technicalKnowledgeUnitId: string | null = null;
      let technicalKnowledgeStatus: TechnicalKnowledgeStatus = 'NAO_APLICAVEL';
      if (isLossOrTheft) {
        const dir = store.units.find(
          (u) =>
            u.provinceId === resolvedUnit.provinceId &&
            u.tipoUnidade === 'DIRECCAO_PROVINCIAL' &&
            u.estado === 'Ativa' &&
            u.branchType === branchType
        );
        if (dir) {
          technicalKnowledgeUnitId = dir.id;
          technicalKnowledgeStatus = 'ENCAMINHADO';
        } else {
          technicalKnowledgeStatus = 'PENDENTE_DIRECCAO';
        }
      }

      const id = nextId('inc');
      const ts = nowIso();
      const ancestors = buildExtendedAncestorIdsForUnit(resolvedUnit);
      const created: SecurityIncident = {
        id,
        titulo: input.titulo.trim(),
        descricao: input.descricao.trim(),
        categoria: input.categoria,
        severidade: input.severidade,
        estado: 'ABERTO',
        unidadeId: resolvedUnit.id,
        provinceId: resolvedUnit.provinceId,
        unidadeAncestorIds: ancestors,
        assetId: input.assetId ?? null,
        triggeredLockdown:
          actor.role === 'ADMIN_NACIONAL' && actor.scopeMode === 'NATIONAL'
            ? Boolean(input.triggeredLockdown)
            : false,
        primaryDiligenceUnitId: isLossOrTheft ? primaryDiligenceUnitId : null,
        technicalKnowledgeUnitId,
        technicalKnowledgeStatus,
        unitBranchType: branchType,
        reportedByUid: actor.uid,
        reportedByNome: actor.nome,
        resolvedByUid: null,
        resolvedByNome: null,
        resolucaoNotas: '',
        createdAt: ts,
        updatedAt: ts,
        syncMeta: CONFIRMED_SYNC,
      };
      store.incidents = [created, ...store.incidents];

      if (isLossOrTheft) {
        store.incidentRoutings = [
          {
            id,
            incidentId: id,
            categoria: input.categoria,
            severidade: input.severidade,
            estado: 'ABERTO',
            sourceUnitId: resolvedUnit.id,
            provinceId: resolvedUnit.provinceId,
            branchType,
            primaryDiligenceUnitId,
            technicalKnowledgeUnitId,
            technicalKnowledgeStatus,
            requiresCentralSupervision: true,
            createdByUid: actor.uid,
            createdAt: ts,
            updatedAt: ts,
            syncMeta: CONFIRMED_SYNC,
          },
          ...store.incidentRoutings,
        ];
      }

      appendAudit({
        acao: 'INCIDENT_CREATE',
        entidade: 'incidents',
        entidadeId: id,
        unidadeId: resolvedUnit.id,
        provinceId: resolvedUnit.provinceId,
        unidadeAncestorIds: ancestors,
        actor,
        resumo: `Incidente [${input.categoria} · ${input.severidade}]: ${created.titulo}`,
      });
      notifyCollections('incidents', 'incidentRoutings', 'auditLogs', 'piiRecords');
      return id;
    },

    async update(input: UpdateIncidentInput, actor: ActorContext): Promise<void> {
      const prev = store.incidents.find((i) => i.id === input.id);
      if (!prev) throw new Error('Incidente não encontrado.');
      const ts = nowIso();
      const updated: SecurityIncident = {
        ...prev,
        estado: input.estado,
        resolucaoNotas: input.resolucaoNotas.trim(),
        resolvedByUid: input.estado === 'RESOLVIDO' ? actor.uid : null,
        resolvedByNome: input.estado === 'RESOLVIDO' ? actor.nome : null,
        updatedAt: ts,
      };
      store.incidents = store.incidents.map((i) => (i.id === input.id ? updated : i));
      store.incidentRoutings = store.incidentRoutings.map((r) =>
        r.id === input.id ? { ...r, estado: input.estado, updatedAt: ts } : r
      );
      appendAudit({
        acao: 'INCIDENT_UPDATE',
        entidade: 'incidents',
        entidadeId: input.id,
        unidadeId: prev.unidadeId,
        provinceId: prev.provinceId,
        unidadeAncestorIds: prev.unidadeAncestorIds,
        actor,
        resumo: `Incidente actualizado para ${input.estado}`,
      });
      notifyCollections('incidents', 'incidentRoutings', 'auditLogs', 'piiRecords');
    },
  },

  pii: {
    subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<PiiRecord>) {
      return addListener('piiRecords', () => {
        if (isAuditorRole(scope.role)) {
          cb.onData([]);
          return;
        }
        cb.onData(store.piiRecords.filter((rec) => recordMatchesScope(rec, scope)));
      });
    },
  },

  personnel: {
    subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Personnel>) {
      return addListener('personnel', () => {
        if (isAuditorRole(scope.role)) {
          cb.onData([]);
          return;
        }
        cb.onData(
          store.personnel
            .filter((p) => recordMatchesScope(p, scope))
            .sort((a, b) => a.nomeCompleto.localeCompare(b.nomeCompleto, 'pt'))
        );
      });
    },

    async create(
      input: CreatePersonnelInput,
      actor: ActorContext,
      unit?: Unit | null,
      options?: { canViewPii?: boolean }
    ): Promise<string> {
      if (isAuditorRole(actor.role) || options?.canViewPii === false) {
        throw new Error('Gestão nominal bloqueada pela política de sigilo PII deste sector.');
      }
      const resolvedUnit = unit ?? store.units.find((u) => u.id === input.unidadeId);
      const id = nextId('pers');
      const ts = nowIso();
      const provinceId = resolvedUnit?.provinceId ?? actor.provinceIds[0] ?? 'luanda';
      const ancestors = buildExtendedAncestorIdsForUnit(resolvedUnit);
      store.personnel = [
        ...store.personnel,
        {
          id,
          nomeCompleto: input.nomeCompleto.trim(),
          numeroMatricula: input.numeroMatricula.trim().toUpperCase(),
          cargo: input.cargo.trim(),
          unidadeId: input.unidadeId,
          provinceId,
          unidadeAncestorIds: ancestors,
          estado: input.estado,
          createdAt: ts,
          updatedAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
      ];
      appendAudit({
        acao: 'PERSONNEL_CREATE',
        entidade: 'personnel',
        entidadeId: id,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds: ancestors,
        actor,
        resumo: `Novo responsável: ${input.nomeCompleto.trim()}`,
      });
      notifyCollections('personnel', 'auditLogs', 'piiRecords');
      return id;
    },

    async update(
      input: UpdatePersonnelInput,
      actor: ActorContext,
      unit?: Unit | null,
      options?: { canViewPii?: boolean }
    ): Promise<void> {
      if (isAuditorRole(actor.role) || options?.canViewPii === false) {
        throw new Error('Gestão nominal bloqueada pela política de sigilo PII deste sector.');
      }
      const resolvedUnit = unit ?? store.units.find((u) => u.id === input.unidadeId);
      const ts = nowIso();
      const provinceId = resolvedUnit?.provinceId ?? actor.provinceIds[0] ?? 'luanda';
      const ancestors = buildExtendedAncestorIdsForUnit(resolvedUnit);
      store.personnel = store.personnel.map((p) =>
        p.id === input.id
          ? {
              ...p,
              nomeCompleto: input.nomeCompleto.trim(),
              numeroMatricula: input.numeroMatricula.trim().toUpperCase(),
              cargo: input.cargo.trim(),
              unidadeId: input.unidadeId,
              provinceId,
              unidadeAncestorIds: ancestors,
              estado: input.estado,
              updatedAt: ts,
            }
          : p
      );
      appendAudit({
        acao: 'PERSONNEL_UPDATE',
        entidade: 'personnel',
        entidadeId: input.id,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds: ancestors,
        actor,
        resumo: `Atualização de responsável: ${input.nomeCompleto.trim()}`,
      });
      notifyCollections('personnel', 'auditLogs', 'piiRecords');
    },
  },

  users: {
    async getByUid(uid: string): Promise<AppUser | null> {
      return store.users.find((u) => u.uid === uid) ?? null;
    },
    subscribeScoped(scope: RepositoryScope, cb: SnapshotCallbacks<AppUser>) {
      return addListener('users', () => {
        if (scope.scopeMode === 'NATIONAL') {
          cb.onData([...store.users].sort((a, b) => a.nome.localeCompare(b.nome, 'pt')));
          return;
        }
        const unitMap = new Map(store.units.map((u) => [u.id, u]));
        const actorLike = {
          scopeMode: scope.scopeMode,
          scopeType: scope.scopeType,
          scopeUnitId: scope.scopeUnitId,
          unidadeId: scope.unidadeId,
          provinceIds: scope.provinceIds,
        };
        cb.onData(
          store.users
            .filter((u) => {
              const unit = unitMap.get(u.unidadeId);
              if (unit) return isUnitWithinScope(unit, actorLike);
              return u.unidadeId === (scope.scopeUnitId ?? scope.unidadeId);
            })
            .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'))
        );
      });
    },
    async provisionUser(
      input: ProvisionUserInput,
      actor: ActorContext,
      options?: { canViewPii?: boolean }
    ): Promise<string> {
      if (!canManageUsers(actor.role)) {
        throw new Error('Apenas Administradores podem provisionar utilizadores.');
      }
      if (isAuditorRole(actor.role) || options?.canViewPii === false) {
        throw new Error('Provisionamento nominal bloqueado pela política de sigilo PII deste sector.');
      }
      const targetUnit = store.units.find((u) => u.id === input.unidadeId);
      if (!targetUnit) throw new Error('A unidade seleccionada não existe.');
      const effProvs =
        input.scopeMode === 'NATIONAL'
          ? []
          : input.provinceIds.length > 0
            ? input.provinceIds
            : [targetUnit.provinceId];
      const check = validateUserScopeAssignment(
        actor,
        input.role,
        input.scopeType,
        input.scopeMode,
        effProvs,
        targetUnit
      );
      if (!check.allowed) throw new Error(check.reason ?? 'Âmbito territorial inválido.');

      const isCodenamePin = input.authMethod === 'CODENAME_PIN';
      const canonicalCodename = isCodenamePin
        ? (input.codename ?? input.nome).trim().toUpperCase()
        : '';
      if (isCodenamePin) {
        const dup = store.users.some(
          (u) => (u.codename ?? '').toUpperCase() === canonicalCodename
        );
        if (dup) {
          throw new Error(`O codinome "${canonicalCodename}" já está atribuído.`);
        }
      }

      const uid = nextId('dev_user');
      const ts = nowIso();
      const isNationalProvisioner =
        actor.role === 'ADMIN_NACIONAL' && actor.scopeMode === 'NATIONAL';
      const operationalAlias = isCodenamePin
        ? canonicalCodename
        : getPersonnelOperationalCodename(uid);
      const civilNome = input.nome.trim();
      const civilNip = (input.numeroNip?.trim() || 'PENDENTE').toUpperCase();
      const hasCivilIdentity =
        !isCodenamePin ||
        (Boolean(civilNome) && civilNome !== canonicalCodename && !isOperationalCodename(civilNome)) ||
        Boolean(input.numeroNip?.trim());
      const ancestors = buildExtendedAncestorIdsForUnit(targetUnit);

      if (isNationalProvisioner && hasCivilIdentity) {
        store.centralIdentityDirectory = [
          {
            uid,
            nomeCivil: civilNome || canonicalCodename,
            numeroNip: civilNip,
            unidadeId: input.unidadeId,
            role: input.role,
            sessionAlias: operationalAlias,
            updatedByUid: actor.uid,
            createdAt: ts,
            updatedAt: ts,
          },
          ...store.centralIdentityDirectory,
        ];
        appendAudit({
          acao: 'DIRECTORY_UPSERT',
          entidade: 'central_identity_directory',
          entidadeId: uid,
          unidadeId: input.unidadeId,
          provinceId: targetUnit.provinceId,
          unidadeAncestorIds: ancestors,
          actor,
          resumo: `Registo Dicionário Central UID=${uid} · Motivo: ${(input.motivo?.trim() || 'Provisionamento administrativo').slice(0, 140)}`,
        });
      }

      store.users = [
        ...store.users,
        {
          uid,
          nome: isNationalProvisioner ? operationalAlias : civilNome,
          email: input.email.trim().toLowerCase(),
          ...(isCodenamePin
            ? {
                authMethod: 'CODENAME_PIN' as const,
                codename: canonicalCodename,
                mustChangePin: input.mustChangePin ?? true,
              }
            : {}),
          role: input.role,
          unidadeId: input.unidadeId,
          scopeType: input.scopeType,
          scopeMode: input.scopeMode,
          scopeUnitId: input.scopeMode === 'NATIONAL' ? null : input.scopeUnitId ?? input.unidadeId,
          provinceIds: effProvs,
          status: input.estado,
          estado: input.estado,
          createdAt: ts,
          updatedAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
      ];
      appendAudit({
        acao: 'USER_PROVISION',
        entidade: 'users',
        entidadeId: uid,
        unidadeId: input.unidadeId,
        provinceId: targetUnit.provinceId,
        unidadeAncestorIds: ancestors,
        actor,
        resumo: `Provisionado: ${operationalAlias} (${input.role})`,
      });
      notifyCollections('users', 'auditLogs', 'piiRecords');
      return uid;
    },
    async updateUser(
      input: UpdateUserInput,
      actor: ActorContext,
      options?: { canViewPii?: boolean }
    ): Promise<void> {
      const modCheck = canAdminModifyUser(actor.uid, input.uid, actor.role);
      if (!modCheck.allowed) throw new Error(modCheck.reason ?? 'Operação não autorizada.');
      const targetUnit = store.units.find((u) => u.id === input.unidadeId);
      if (!targetUnit) throw new Error('A unidade seleccionada não existe.');
      const effProvs =
        input.scopeMode === 'NATIONAL'
          ? []
          : input.provinceIds.length > 0
            ? input.provinceIds
            : [targetUnit.provinceId];
      const check = validateUserScopeAssignment(
        actor,
        input.role,
        input.scopeType,
        input.scopeMode,
        effProvs,
        targetUnit
      );
      if (!check.allowed) throw new Error(check.reason ?? 'Âmbito territorial inválido.');

      const canHandlePii = !isAuditorRole(actor.role) && options?.canViewPii !== false;
      const shouldUpdateNome =
        canHandlePii &&
        Boolean(input.nome.trim()) &&
        !isOperationalCodename(input.nome) &&
        !containsExplicitNipPattern(input.nome);
      const ts = nowIso();
      store.users = store.users.map((u) =>
        u.uid === input.uid
          ? {
              ...u,
              ...(shouldUpdateNome ? { nome: input.nome.trim() } : {}),
              role: input.role,
              unidadeId: input.unidadeId,
              scopeType: input.scopeType,
              scopeMode: input.scopeMode,
              scopeUnitId: input.scopeMode === 'NATIONAL' ? null : input.scopeUnitId ?? input.unidadeId,
              provinceIds: effProvs,
              status: input.estado,
              estado: input.estado,
              updatedAt: ts,
            }
          : u
      );
      const targetDisplayRef = shouldUpdateNome
        ? input.nome.trim()
        : getPersonnelOperationalCodename(input.uid);
      appendAudit({
        acao: 'USER_UPDATE',
        entidade: 'users',
        entidadeId: input.uid,
        unidadeId: input.unidadeId,
        provinceId: targetUnit.provinceId,
        unidadeAncestorIds: buildExtendedAncestorIdsForUnit(targetUnit),
        actor,
        canViewPii: canHandlePii,
        resumo: `Atualização de utilizador: ${targetDisplayRef} -> ${input.role}`,
      });
      notifyCollections('users', 'auditLogs', 'piiRecords');
    },
    async completeCodenamePinSetup(uid: string): Promise<void> {
      const ts = nowIso();
      store.users = store.users.map((u) =>
        u.uid === uid ? { ...u, mustChangePin: false, updatedAt: ts } : u
      );
      notifyCollections('users');
    },
  },

  inventory: {
    subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Asset>) {
      return addListener('assets', () => {
        cb.onData(store.assets.filter((a) => recordMatchesScope(a, scope)));
      });
    },
    async create(
      input: CreateAssetInput,
      actor: ActorContext,
      unit?: Unit | null,
      options?: { canViewPii?: boolean }
    ): Promise<string> {
      const resolvedUnit = unit ?? store.units.find((u) => u.id === input.unidadeId);
      const id = nextId('bem');
      const ts = nowIso();
      const provinceId = resolvedUnit?.provinceId ?? actor.provinceIds[0] ?? 'luanda';
      const ancestors = buildExtendedAncestorIdsForUnit(resolvedUnit);
      const canHandlePii = !isAuditorRole(actor.role) && options?.canViewPii !== false;
      const isInstitutionalState =
        input.estado === 'Em Arrecadação' || input.estado === 'Abatido';
      const effectiveRespId = isInstitutionalState ? null : input.responsavelAtualId || null;
      if (!canHandlePii && containsExplicitNipPattern(input.observacoes)) {
        throw new Error('Sigilo PII activo: observações não podem conter NIP ou matrícula civil.');
      }
      if (
        !canHandlePii &&
        !isInstitutionalState &&
        !effectiveRespId &&
        !isSafeNonCivilCustodianLabel(input.responsavelAtualNome)
      ) {
        throw new Error(
          'Sigilo PII activo: utilize apenas referências operacionais (OP-...) ao atribuir bens.'
        );
      }
      const rawResp =
        input.estado === 'Em Arrecadação'
          ? 'Arrecadação'
          : input.estado === 'Abatido'
            ? 'Abatido'
            : !canHandlePii
              ? effectiveRespId
                ? getPersonnelOperationalCodename(effectiveRespId)
                : 'Atribuído (OP-Sigilo)'
              : input.responsavelAtualNome.trim() || 'Arrecadação';
      const hasPersonalName =
        Boolean(effectiveRespId) ||
        (rawResp !== 'Arrecadação' && rawResp !== 'Abatido');
      store.assets = [
        {
          id,
          numeroSerie: input.numeroSerie.trim().toUpperCase(),
          categoria: input.categoria.trim(),
          marca: input.marca.trim(),
          modelo: input.modelo.trim(),
          dataAquisicao: input.dataAquisicao,
          unidadeId: input.unidadeId,
          provinceId,
          unidadeAncestorIds: ancestors,
          responsavelAtualId: effectiveRespId,
          responsavelAtualNome: hasPersonalName ? PROTECTED_PII_PLACEHOLDER : rawResp,
          piiProtected: true,
          estado: input.estado,
          observacoes: input.observacoes.trim(),
          createdAt: ts,
          updatedAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
        ...store.assets,
      ];
      store.piiRecords = [
        {
          id: `inventory_${id}`,
          entityType: 'inventory',
          entityId: id,
          unidadeId: input.unidadeId,
          provinceId,
          unidadeAncestorIds: ancestors,
          responsavelNome: rawResp,
          createdAt: ts,
          updatedAt: ts,
        },
        ...store.piiRecords,
      ];
      appendAudit({
        acao: 'ASSET_CREATE',
        entidade: 'inventory',
        entidadeId: id,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds: ancestors,
        actor,
        canViewPii: canHandlePii,
        resumo: `Novo bem: ${input.numeroSerie.trim().toUpperCase()} (${input.categoria.trim()})`,
      });
      notifyCollections('assets', 'piiRecords', 'auditLogs');
      return id;
    },
    async update(
      input: UpdateAssetInput,
      actor: ActorContext,
      unit?: Unit | null,
      options?: { canViewPii?: boolean }
    ): Promise<void> {
      const resolvedUnit = unit ?? store.units.find((u) => u.id === input.unidadeId);
      const ts = nowIso();
      const provinceId = resolvedUnit?.provinceId ?? actor.provinceIds[0] ?? 'luanda';
      const ancestors = buildExtendedAncestorIdsForUnit(resolvedUnit);
      const canHandlePii = !isAuditorRole(actor.role) && options?.canViewPii !== false;
      const isInstitutionalState =
        input.estado === 'Em Arrecadação' || input.estado === 'Abatido';
      if (!canHandlePii && containsExplicitNipPattern(input.observacoes)) {
        throw new Error('Sigilo PII activo: observações não podem conter NIP ou matrícula civil.');
      }

      const prevAsset = store.assets.find((a) => a.id === input.id) ?? null;
      const prevRespId = prevAsset?.responsavelAtualId ?? null;
      const effectiveRespId = isInstitutionalState
        ? null
        : input.responsavelAtualId || prevRespId || null;

      if (
        !canHandlePii &&
        !isInstitutionalState &&
        !effectiveRespId &&
        !isSafeNonCivilCustodianLabel(input.responsavelAtualNome)
      ) {
        throw new Error(
          'Sigilo PII activo: utilize apenas referências operacionais (OP-...) ao editar bens.'
        );
      }

      const rawResp =
        input.estado === 'Em Arrecadação'
          ? 'Arrecadação'
          : input.estado === 'Abatido'
            ? 'Abatido'
            : !canHandlePii
              ? effectiveRespId
                ? getPersonnelOperationalCodename(effectiveRespId)
                : 'Atribuído (OP-Sigilo)'
              : input.responsavelAtualNome.trim() || 'Arrecadação';
      const hasPersonalName =
        Boolean(effectiveRespId) ||
        (rawResp !== 'Arrecadação' && rawResp !== 'Abatido');
      store.assets = store.assets.map((a) =>
        a.id === input.id
          ? {
              ...a,
              numeroSerie: canManageUnits(actor.role) ? input.numeroSerie.trim().toUpperCase() : a.numeroSerie,
              categoria: canManageUnits(actor.role) ? input.categoria.trim() : a.categoria,
              marca: canManageUnits(actor.role) ? input.marca.trim() : a.marca,
              modelo: canManageUnits(actor.role) ? input.modelo.trim() : a.modelo,
              dataAquisicao: canManageUnits(actor.role) ? input.dataAquisicao : a.dataAquisicao,
              unidadeId: input.unidadeId,
              provinceId,
              unidadeAncestorIds: ancestors,
              responsavelAtualId: effectiveRespId,
              responsavelAtualNome: hasPersonalName ? PROTECTED_PII_PLACEHOLDER : rawResp,
              estado: input.estado,
              observacoes: input.observacoes.trim(),
              updatedAt: ts,
            }
          : a
      );

      const existingPii = store.piiRecords.find(
        (r) => r.entityType === 'inventory' && r.entityId === input.id
      );
      const custodianUnchanged = Boolean(prevAsset) && effectiveRespId === prevRespId;
      const shouldPreservePii =
        !isInstitutionalState &&
        Boolean(existingPii) &&
        custodianUnchanged &&
        (!canHandlePii || isSafeNonCivilCustodianLabel(input.responsavelAtualNome));

      store.piiRecords = [
        shouldPreservePii && existingPii
          ? {
              ...existingPii,
              unidadeId: input.unidadeId,
              provinceId,
              unidadeAncestorIds: ancestors,
              updatedAt: ts,
            }
          : {
              id: `inventory_${input.id}`,
              entityType: 'inventory',
              entityId: input.id,
              unidadeId: input.unidadeId,
              provinceId,
              unidadeAncestorIds: ancestors,
              responsavelNome: rawResp,
              createdAt: existingPii?.createdAt ?? ts,
              updatedAt: ts,
            },
        ...store.piiRecords.filter((r) => !(r.entityType === 'inventory' && r.entityId === input.id)),
      ];
      appendAudit({
        acao: 'ASSET_UPDATE',
        entidade: 'inventory',
        entidadeId: input.id,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds: ancestors,
        actor,
        canViewPii: canHandlePii,
        resumo: `Edição de bem ${input.numeroSerie.trim().toUpperCase()} (${input.estado})`,
      });
      notifyCollections('assets', 'piiRecords', 'auditLogs');
    },
    async revalidateFromServer(assetId: string): Promise<Asset | null> {
      return store.assets.find((a) => a.id === assetId) ?? null;
    },
  },

  movements: {
    subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Movement>) {
      return addListener('movements', () => {
        if (scope.scopeMode === 'NATIONAL') {
          cb.onData([...store.movements]);
          return;
        }
        const anchorId = scope.scopeUnitId ?? scope.unidadeId;
        cb.onData(
          store.movements.filter((m) => {
            if (scope.scopeMode === 'EXACT' || !anchorId) {
              return (
                m.unidadeOrigemId === anchorId ||
                m.unidadeDestinoId === anchorId ||
                Boolean(m.unitScopeIds?.includes(anchorId))
              );
            }
            if (scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0) {
              return Boolean(
                m.provinceScopeIds?.some((p) => scope.provinceIds.includes(p))
              );
            }
            return Boolean(m.ancestorScopeIds?.includes(anchorId));
          })
        );
      });
    },
    async registerMovement(
      input,
      asset,
      actor,
      isOnline,
      originUnit,
      destUnit,
      policies
    ): Promise<string> {
      const destId = input.tipo === 'Transferência' ? input.unidadeDestinoId : asset.unidadeId;
      const resolvedOrigin = originUnit ?? store.units.find((u) => u.id === asset.unidadeId) ?? null;
      const resolvedDest =
        destId === asset.unidadeId
          ? resolvedOrigin
          : destUnit ?? store.units.find((u) => u.id === destId) ?? null;
      const resolvedPolicies = policies ?? store.policies;

      const perm = canRegisterMovement(
        actor,
        input.tipo,
        isOnline,
        resolvedOrigin ?? asset.unidadeId,
        resolvedDest ?? destId,
        resolvedPolicies
      );
      if (!perm.allowed) throw new Error(perm.reason ?? 'Movimento não autorizado.');

      const origCaps = evaluateEffectiveCapabilities(
        actor,
        resolvedOrigin ?? { unitId: asset.unidadeId, provinceId: asset.provinceId ?? null },
        resolvedPolicies
      );
      if (input.tipo === 'Abate') {
        if (origCaps.effectiveLevel < 4 || !origCaps.requireDualCheckAbate) {
          throw new Error('Abate exige política explícita de Nível 4 com dupla verificação.');
        }
        if (input.docReferencia.trim().length < 4) {
          throw new Error('Abate exige documento/guia formal (mínimo 4 caracteres).');
        }
      }

      const trans = canTransitionAssetStatus(asset.estado, input.tipo);
      if (!trans.allowed) throw new Error(trans.reason ?? 'Transição de estado inválida.');

      const resultingStatus = resolveResultingAssetStatus(input.tipo);
      const originProv = resolvedOrigin?.provinceId ?? asset.provinceId ?? 'luanda';
      const destProv = resolvedDest?.provinceId ?? originProv;
      const origAncestors = buildExtendedAncestorIdsForUnit(resolvedOrigin);
      const destAncestors = buildExtendedAncestorIdsForUnit(resolvedDest);
      const allAncestors = Array.from(new Set([...origAncestors, ...destAncestors]));
      const ts = nowIso();
      const movementId = nextId('mov');

      const canHandlePii = origCaps.canViewPii && !isAuditorRole(actor.role);
      if (
        !canHandlePii &&
        (containsExplicitNipPattern(input.docReferencia) ||
          containsExplicitNipPattern(input.observacoes))
      ) {
        throw new Error(
          'Sigilo PII activo: guia ou observações não podem conter NIP ou matrícula civil.'
        );
      }
      if (
        !canHandlePii &&
        resultingStatus !== 'Em Arrecadação' &&
        resultingStatus !== 'Abatido' &&
        input.tipo !== 'Transferência' &&
        !input.responsavelRecebedorId &&
        !isSafeNonCivilCustodianLabel(input.responsavelRecebedorNome)
      ) {
        throw new Error(
          'Sigilo PII activo: seleccione uma referência operacional (OP-...) em vez de nome civil.'
        );
      }

      const nextResponsavelId =
        resultingStatus === 'Em Arrecadação' || resultingStatus === 'Abatido'
          ? null
          : input.responsavelRecebedorId || asset.responsavelAtualId || null;

      const realResponsavelNome =
        resultingStatus === 'Em Arrecadação'
          ? 'Arrecadação'
          : resultingStatus === 'Abatido'
            ? 'Abatido'
            : !canHandlePii
              ? nextResponsavelId
                ? getPersonnelOperationalCodename(nextResponsavelId)
                : 'Atribuído (OP-Sigilo)'
              : input.responsavelRecebedorNome.trim() || asset.responsavelAtualNome || 'Atribuído';

      const realResponsavelCargo = canHandlePii ? input.responsavelRecebedorCargo.trim() : '';
      const realActorNome = canHandlePii ? actor.nome : getPersonnelOperationalCodename(actor.uid);

      const publicResp =
        resultingStatus === 'Em Arrecadação' || resultingStatus === 'Abatido'
          ? resultingStatus === 'Abatido'
            ? 'Abatido'
            : 'Arrecadação'
          : PROTECTED_PII_PLACEHOLDER;

      store.assets = store.assets.map((a) =>
        a.id === asset.id
          ? {
              ...a,
              unidadeId: destId,
              provinceId: destProv,
              unidadeAncestorIds: destAncestors,
              responsavelAtualId: nextResponsavelId,
              responsavelAtualNome: publicResp,
              estado: resultingStatus,
              observacoes: input.observacoes.trim() || a.observacoes,
              updatedAt: ts,
            }
          : a
      );

      store.movements = [
        {
          id: movementId,
          tipo: input.tipo,
          dataHora: ts,
          bemId: asset.id,
          bemNumeroSerie: asset.numeroSerie,
          unidadeOrigemId: asset.unidadeId,
          unidadeDestinoId: destId,
          unitScopeIds: Array.from(new Set([asset.unidadeId, destId])),
          provinceScopeIds: Array.from(new Set([originProv, destProv])),
          ancestorScopeIds: allAncestors,
          responsavelRecebedorId: nextResponsavelId,
          responsavelRecebedorNome: publicResp,
          responsavelRecebedorCargo: realResponsavelCargo ? 'Cargo Protegido' : '',
          registadoPorUid: actor.uid,
          registadoPorNome: PROTECTED_PII_PLACEHOLDER,
          piiProtected: true,
          docReferencia: input.docReferencia.trim(),
          observacoes: input.observacoes.trim(),
          estadoBemResultante: resultingStatus,
          createdAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
        ...store.movements,
      ];

      const existingAssetPii = store.piiRecords.find(
        (r) => r.entityType === 'inventory' && r.entityId === asset.id
      );
      const custodianChanged = Boolean(
        nextResponsavelId && nextResponsavelId !== asset.responsavelAtualId
      );
      const preserveAssetPii =
        resultingStatus !== 'Em Arrecadação' &&
        resultingStatus !== 'Abatido' &&
        Boolean(existingAssetPii) &&
        !custodianChanged &&
        (!canHandlePii || isSafeNonCivilCustodianLabel(input.responsavelRecebedorNome));

      const updatedAssetPiiRecord: PiiRecord =
        preserveAssetPii && existingAssetPii
          ? {
              ...existingAssetPii,
              unidadeId: destId,
              provinceId: destProv,
              unidadeAncestorIds: destAncestors,
              updatedAt: ts,
            }
          : {
              id: `inventory_${asset.id}`,
              entityType: 'inventory',
              entityId: asset.id,
              unidadeId: destId,
              provinceId: destProv,
              unidadeAncestorIds: destAncestors,
              responsavelNome: realResponsavelNome,
              createdAt: existingAssetPii?.createdAt ?? ts,
              updatedAt: ts,
            };

      store.piiRecords = [
        {
          id: `movements_${movementId}`,
          entityType: 'movements',
          entityId: movementId,
          unidadeId: asset.unidadeId,
          provinceId: originProv,
          unidadeAncestorIds: allAncestors,
          responsavelNome: realResponsavelNome,
          responsavelCargo: realResponsavelCargo,
          registadoPorNome: realActorNome,
          createdAt: ts,
          updatedAt: ts,
        },
        updatedAssetPiiRecord,
        ...store.piiRecords.filter((r) => !(r.entityType === 'inventory' && r.entityId === asset.id)),
      ];

      appendAudit({
        acao: 'MOVEMENT_REGISTER',
        entidade: 'movements',
        entidadeId: movementId,
        unidadeId: asset.unidadeId,
        provinceId: originProv,
        unidadeAncestorIds: allAncestors,
        actor,
        resumo: `${input.tipo} · ${asset.numeroSerie} -> ${resultingStatus}`,
      });
      notifyCollections('assets', 'movements', 'piiRecords', 'auditLogs');
      return movementId;
    },
  },

  audit: {
    subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<AuditLog>) {
      return addListener('auditLogs', () => {
        cb.onData(store.auditLogs.filter((l) => recordMatchesScope(l, scope)));
      });
    },
  },

  zeroTrust: {
    subscribeActivationRegistry(cb) {
      return addListener('activationRegistry', () => {
        cb.onData([...store.activationRegistry]);
      });
    },

    async issueActivationCode(input, actor) {
      if (actor.role !== 'ADMIN_NACIONAL' || actor.scopeMode !== 'NATIONAL') {
        throw new Error('Emissão de token restrita ao Administrador Nacional com âmbito NATIONAL.');
      }
      const targetUnit = store.units.find((u) => u.id === input.unidadeId);
      if (!targetUnit) throw new Error('Unidade seleccionada não encontrada.');
      const { rawToken, canonicalToken } = generateActivationToken();
      const tokenHash = await sha256Hex(canonicalToken);
      const tokenFingerprint = tokenHash.slice(0, 8).toUpperCase();
      const ts = nowIso();
      const expiraEm = new Date(
        Date.now() + Math.max(1, Math.min(168, input.expiresInHours || 24)) * 3_600_000
      ).toISOString();

      if (containsExplicitNipPattern(input.targetLabel) || containsExplicitNipPattern(input.sessionAlias)) {
        throw new Error('Rótulo ou pseudónimo operacional não pode conter NIP ou matrícula civil.');
      }

      const boundUnitCode = input.unitCode || targetUnit.unitCode || undefined;
      const hasIdentityInput = Boolean(input.nomeCivil?.trim() || input.numeroNip?.trim());
      let centralIdentityRef: string | null = null;
      if (hasIdentityInput) {
        if ((input.nomeCivil?.trim().length ?? 0) < 2 || (input.numeroNip?.trim().length ?? 0) < 2) {
          throw new Error('Nome civil e NIP são obrigatórios para pré-vínculo no Dicionário Central.');
        }
        if ((input.motivo?.trim().length ?? 0) < 8) {
          throw new Error('Justificação auditável obrigatória (mín. 8 caracteres).');
        }
        centralIdentityRef = `pend_${tokenHash.slice(0, 20)}`;
        store.centralIdentityDirectory = [
          {
            uid: centralIdentityRef,
            nomeCivil: input.nomeCivil!.trim(),
            numeroNip: input.numeroNip!.trim().toUpperCase(),
            unidadeId: input.unidadeId,
            role: input.role,
            sessionAlias: input.sessionAlias?.trim() || `OP-${tokenFingerprint.slice(0, 6)}`,
            updatedByUid: actor.uid,
            createdAt: ts,
            updatedAt: ts,
          },
          ...store.centralIdentityDirectory,
        ];
        appendAudit({
          acao: 'DIRECTORY_UPSERT',
          entidade: 'central_identity_directory',
          entidadeId: centralIdentityRef,
          unidadeId: input.unidadeId,
          provinceId: targetUnit.provinceId,
          unidadeAncestorIds: buildExtendedAncestorIdsForUnit(targetUnit),
          actor,
          resumo: `Pré-vínculo Dicionário Central REF=${centralIdentityRef} ([${boundUnitCode || targetUnit.codigo}]) · Motivo: ${input.motivo!.trim()}`,
        });
      }

      const codeDoc: ActivationCodeDoc = {
        tokenHash,
        unidadeId: input.unidadeId,
        unitCode: boundUnitCode,
        centralIdentityRef,
        role: input.role,
        scopeType: input.scopeType,
        scopeMode: input.scopeMode,
        scopeUnitId: input.scopeMode === 'NATIONAL' ? null : input.scopeUnitId ?? input.unidadeId,
        provinceIds:
          input.scopeMode === 'NATIONAL'
            ? []
            : input.provinceIds.length > 0
              ? input.provinceIds
              : [targetUnit.provinceId],
        expiraEm,
        revoked: false,
        used: false,
        usedByUid: null,
        createdByUid: actor.uid,
        createdAt: ts,
        updatedAt: ts,
      };
      const registryItem: ActivationCodeRegistryItem = {
        id: tokenHash,
        tokenFingerprint,
        targetLabel:
          input.targetLabel.trim() ||
          `${input.role} · [${boundUnitCode || targetUnit.codigo}] — ${targetUnit.nome}`,
        unidadeId: codeDoc.unidadeId,
        unitCode: boundUnitCode,
        centralIdentityRef,
        role: codeDoc.role,
        scopeType: codeDoc.scopeType,
        scopeMode: codeDoc.scopeMode,
        scopeUnitId: codeDoc.scopeUnitId,
        provinceIds: codeDoc.provinceIds,
        expiraEm,
        revoked: false,
        used: false,
        usedByUid: null,
        createdByUid: actor.uid,
        createdAt: ts,
        updatedAt: ts,
        syncMeta: CONFIRMED_SYNC,
      };
      store.activationCodes = [codeDoc, ...store.activationCodes];
      store.activationRegistry = [registryItem, ...store.activationRegistry];
      appendAudit({
        acao: 'TOKEN_ISSUE',
        entidade: 'activation_codes',
        entidadeId: tokenHash,
        unidadeId: input.unidadeId,
        provinceId: targetUnit.provinceId,
        unidadeAncestorIds: buildExtendedAncestorIdsForUnit(targetUnit),
        actor,
        resumo: `Token DEV emitido (${tokenFingerprint} · ${input.role} · [${boundUnitCode || targetUnit.codigo}]).`,
      });
      notifyCollections('activationRegistry', 'auditLogs');
      return { rawToken, tokenHash, registryItem };
    },

    async revokeActivationCode(tokenHash, actor) {
      if (actor.role !== 'ADMIN_NACIONAL' || actor.scopeMode !== 'NATIONAL') {
        throw new Error('Revogação de token restrita ao Administrador Nacional com âmbito NATIONAL.');
      }
      const ts = nowIso();
      store.activationCodes = store.activationCodes.map((c) =>
        c.tokenHash === tokenHash ? { ...c, revoked: true, updatedAt: ts } : c
      );
      store.activationRegistry = store.activationRegistry.map((r) =>
        r.id === tokenHash ? { ...r, revoked: true, updatedAt: ts } : r
      );
      appendAudit({
        acao: 'TOKEN_REVOKE',
        entidade: 'activation_codes',
        entidadeId: tokenHash,
        unidadeId: actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Token revogado (${tokenHash.slice(0, 8).toUpperCase()}).`,
      });
      notifyCollections('activationRegistry', 'auditLogs');
    },

    async verifyActivationTokenByRaw(rawToken) {
      const canonical = normalizeActivationToken(rawToken);
      const tokenHash = await sha256Hex(canonical);
      const code = store.activationCodes.find((c) => c.tokenHash === tokenHash);
      if (!code || code.used || code.revoked || Date.parse(code.expiraEm) <= Date.now()) {
        throw new Error('Token inválido, expirado, revogado ou já utilizado.');
      }
      return {
        tokenHash,
        unidadeId: code.unidadeId,
        unitCode: code.unitCode,
        centralIdentityRef: code.centralIdentityRef,
        role: code.role,
        scopeType: code.scopeType,
        scopeMode: code.scopeMode,
        scopeUnitId: code.scopeUnitId,
        provinceIds: code.provinceIds,
        expiraEm: code.expiraEm,
      };
    },

    async activateAccountWithToken(input) {
      const preview = await this.verifyActivationTokenByRaw(input.rawToken);
      const uid = nextId('dev_usr');
      const ts = nowIso();
      const targetUnit = store.units.find((u) => u.id === preview.unidadeId);
      const operationalAlias = getPersonnelOperationalCodename(uid);
      store.users = [
        ...store.users,
        {
          uid,
          nome: operationalAlias,
          email: input.email.trim().toLowerCase(),
          role: preview.role,
          unidadeId: preview.unidadeId,
          scopeType: preview.scopeType,
          scopeMode: preview.scopeMode,
          scopeUnitId: preview.scopeUnitId,
          provinceIds: preview.provinceIds,
          status: 'Ativo',
          estado: 'Ativo',
          createdAt: ts,
          updatedAt: ts,
          syncMeta: CONFIRMED_SYNC,
        },
      ];
      store.activationCodes = store.activationCodes.map((c) =>
        c.tokenHash === preview.tokenHash ? { ...c, used: true, usedByUid: uid, updatedAt: ts } : c
      );
      store.activationRegistry = store.activationRegistry.map((r) =>
        r.id === preview.tokenHash ? { ...r, used: true, usedByUid: uid, updatedAt: ts } : r
      );
      appendAudit({
        acao: 'TOKEN_CONSUME',
        entidade: 'activation_codes',
        entidadeId: preview.tokenHash,
        unidadeId: preview.unidadeId,
        provinceId: targetUnit?.provinceId ?? 'luanda',
        unidadeAncestorIds: targetUnit ? buildExtendedAncestorIdsForUnit(targetUnit) : [preview.unidadeId],
        canViewPii: false,
        actor: {
          uid,
          nome: operationalAlias,
          email: input.email.trim().toLowerCase(),
          role: preview.role,
          rawRole: preview.role,
          isLegacyCompat: false,
          unidadeId: preview.unidadeId,
          scopeType: preview.scopeType,
          scopeMode: preview.scopeMode,
          scopeUnitId: preview.scopeUnitId,
          provinceIds: preview.provinceIds,
        },
        resumo: `Conta activada por token único (${preview.tokenHash.slice(0, 8).toUpperCase()} · [${preview.unitCode || preview.unidadeId}]).`,
      });
      notifyCollections('users', 'activationRegistry', 'auditLogs');
      return { uid, email: input.email.trim().toLowerCase(), emailVerified: true };
    },

    async lookupCentralIdentity(targetUid, motivo, actor) {
      if (actor.role !== 'ADMIN_NACIONAL' || actor.scopeMode !== 'NATIONAL') {
        throw new Error('Acesso ao Dicionário Central exclusivo para ADMIN_NACIONAL com âmbito NATIONAL.');
      }
      if (motivo.trim().length < 8) {
        throw new Error('Motivo/justificação obrigatória com pelo menos 8 caracteres.');
      }
      const auditLogId = appendAudit({
        acao: 'DIRECTORY_ACCESS',
        entidade: 'central_identity_directory',
        entidadeId: targetUid.trim(),
        unidadeId: actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Consulta Dicionário Central UID=${targetUid.trim()} · Motivo: ${motivo.trim()}`,
      });
      notifyCollections('auditLogs');
      const entry =
        store.centralIdentityDirectory.find((e) => e.uid === targetUid.trim()) ?? null;
      return { entry, auditLogId, checkedAt: nowIso() };
    },

    async upsertCentralIdentity(input, actor) {
      if (actor.role !== 'ADMIN_NACIONAL' || actor.scopeMode !== 'NATIONAL') {
        throw new Error('Escrita no Dicionário Central exclusiva para ADMIN_NACIONAL com âmbito NATIONAL.');
      }
      if (input.motivo.trim().length < 8) {
        throw new Error('Motivo/justificação obrigatória (mín. 8 caracteres).');
      }
      const ts = nowIso();
      const idx = store.centralIdentityDirectory.findIndex((e) => e.uid === input.uid.trim());
      const entry: CentralIdentityDirectoryEntry = {
        uid: input.uid.trim(),
        nomeCivil: input.nomeCivil.trim(),
        numeroNip: input.numeroNip.trim(),
        unidadeId: input.unidadeId,
        role: input.role,
        sessionAlias: input.sessionAlias.trim() || 'OP-DEV',
        updatedByUid: actor.uid,
        createdAt: idx >= 0 ? store.centralIdentityDirectory[idx].createdAt : ts,
        updatedAt: ts,
      };
      if (idx >= 0) {
        store.centralIdentityDirectory[idx] = entry;
      } else {
        store.centralIdentityDirectory = [entry, ...store.centralIdentityDirectory];
      }
      appendAudit({
        acao: 'DIRECTORY_UPSERT',
        entidade: 'central_identity_directory',
        entidadeId: entry.uid,
        unidadeId: entry.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId, entry.unidadeId],
        actor,
        resumo: `Registo Dicionário Central UID=${entry.uid} · Motivo: ${input.motivo.trim()}`,
      });
      notifyCollections('auditLogs');
    },

    subscribePublicKeys(cb) {
      return addListener('credentialKeys', () => {
        writeOfflineZeroTrustCache({ publicKeys: store.credentialKeys });
        cb.onData([...store.credentialKeys]);
      });
    },

    async publishCredentialPublicKey(record, actor) {
      if (actor.role !== 'ADMIN_NACIONAL') {
        throw new Error('Publicação de chave pública restrita ao Administrador Nacional.');
      }
      const ts = nowIso();
      const nextRec: CredentialPublicKeyRecord = {
        ...record,
        createdAt: ts,
        updatedAt: ts,
        syncMeta: CONFIRMED_SYNC,
      };
      store.credentialKeys = [
        nextRec,
        ...store.credentialKeys.filter((k) => k.keyVersion !== record.keyVersion),
      ];
      appendAudit({
        acao: 'CREDENTIAL_KEY_PUBLISH',
        entidade: 'credential_keys',
        entidadeId: record.keyVersion,
        unidadeId: actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Chave pública ECDSA P-256 publicada (${record.keyVersion}).`,
      });
      notifyCollections('credentialKeys', 'auditLogs');
    },

    subscribeRevocations(cb) {
      return addListener('revocationList', () => {
        writeOfflineZeroTrustCache({
          revocations: store.revocationList,
          lastRevocationSyncAt: new Date().toISOString(),
        });
        cb.onData([...store.revocationList]);
      });
    },

    async revokeCredential(input, actor) {
      if (actor.role !== 'ADMIN_NACIONAL') {
        throw new Error('Revogação de credencial restrita ao Administrador Nacional.');
      }
      const ts = nowIso();
      const item: RevocationListEntry = {
        credentialId: input.credentialId.trim(),
        revoked: true,
        reason: input.reason.trim(),
        unitId: input.unitId || actor.unidadeId,
        revokedByUid: actor.uid,
        revokedAt: ts,
        syncMeta: CONFIRMED_SYNC,
      };
      store.revocationList = [
        item,
        ...store.revocationList.filter((r) => r.credentialId !== item.credentialId),
      ];
      appendAudit({
        acao: 'CREDENTIAL_REVOKE',
        entidade: 'revocation_list',
        entidadeId: item.credentialId,
        unidadeId: item.unitId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId, item.unitId],
        actor,
        resumo: `Credencial ${item.credentialId} revogada: ${item.reason}`,
      });
      notifyCollections('revocationList', 'auditLogs');
    },

    async getRevocationConfig() {
      return store.revocationConfig;
    },

    subscribeRevocationConfig(cb) {
      return addListener('revocationConfig', () => {
        writeOfflineZeroTrustCache({ config: store.revocationConfig });
        cb(store.revocationConfig);
      });
    },

    async updateRevocationConfig(input, actor) {
      if (actor.role !== 'ADMIN_NACIONAL') {
        throw new Error('Alteração de janela offline restrita ao Administrador Nacional.');
      }
      const standard = Math.max(1, Math.min(72, Math.round(input.standardMaxAgeHours)));
      const remote = Math.max(standard, Math.min(168, Math.round(input.remoteMaxAgeHours)));
      store.revocationConfig = {
        id: 'global',
        standardMaxAgeHours: standard,
        remoteMaxAgeHours: remote,
        updatedByUid: actor.uid,
        updatedAt: nowIso(),
        syncMeta: CONFIRMED_SYNC,
      };
      appendAudit({
        acao: 'CREDENTIAL_CONFIG_UPDATE',
        entidade: 'credential_keys',
        entidadeId: 'global',
        unidadeId: actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Limiar revogações: padrão ${standard}h · remotas ${remote}h.`,
      });
      notifyCollections('revocationConfig', 'auditLogs');
    },

    subscribeDevicesForUid(uid, cb) {
      return addListener('trustedDevices', () => {
        cb.onData(store.trustedDevices.filter((d) => d.uid === uid));
      });
    },

    subscribeAllDevices(cb) {
      return addListener('trustedDevices', () => {
        cb.onData([...store.trustedDevices]);
      });
    },

    async registerOrHeartbeatDevice(input, actor) {
      const ts = nowIso();
      const existing = store.trustedDevices.find((d) => d.deviceId === input.deviceId);
      if (existing) {
        if (existing.status === 'REVOKED') return existing;
        const updated: TrustedDevice = {
          ...existing,
          label: input.label,
          lastSeen: ts,
          updatedAt: ts,
        };
        store.trustedDevices = store.trustedDevices.map((d) =>
          d.deviceId === input.deviceId ? updated : d
        );
        notifyCollections('trustedDevices');
        return updated;
      }
      const maxDevices = input.maxActiveDevices ?? 3;
      const activeCount = store.trustedDevices.filter(
        (d) => d.uid === input.uid && d.status === 'ACTIVE'
      ).length;
      if (activeCount >= maxDevices) {
        throw new Error(
          `Limite de dispositivos atingido (${activeCount}/${maxDevices}). Revogue um terminal antigo.`
        );
      }
      const created: TrustedDevice = {
        deviceId: input.deviceId,
        uid: input.uid,
        label: input.label,
        publicKeyFingerprint: input.publicKeyFingerprint,
        publicKeyJwk: input.publicKeyJwk,
        status: 'ACTIVE',
        revokedReason: null,
        lastSeen: ts,
        createdAt: ts,
        updatedAt: ts,
        syncMeta: CONFIRMED_SYNC,
      };
      store.trustedDevices = [created, ...store.trustedDevices];
      if (actor) {
        appendAudit({
          acao: 'DEVICE_REGISTER',
          entidade: 'trusted_devices',
          entidadeId: created.deviceId,
          unidadeId: actor.unidadeId,
          provinceId: actor.provinceIds[0] ?? 'luanda',
          unidadeAncestorIds: [actor.unidadeId],
          actor,
          resumo: `Dispositivo confiável registado: ${created.label}.`,
        });
      }
      notifyCollections('trustedDevices', 'auditLogs');
      return created;
    },

    async revokeDevice(deviceId, reason, actor) {
      const target = store.trustedDevices.find((d) => d.deviceId === deviceId);
      if (!target) throw new Error('Dispositivo não encontrado.');
      if (actor.role !== 'ADMIN_NACIONAL' && target.uid !== actor.uid) {
        throw new Error('Sem permissão para revogar este dispositivo.');
      }
      const ts = nowIso();
      store.trustedDevices = store.trustedDevices.map((d) =>
        d.deviceId === deviceId
          ? {
              ...d,
              status: 'REVOKED',
              revokedReason: reason.trim() || 'Revogação administrativa',
              updatedAt: ts,
            }
          : d
      );
      appendAudit({
        acao: 'DEVICE_REVOKE',
        entidade: 'trusted_devices',
        entidadeId: deviceId,
        unidadeId: actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Dispositivo ${deviceId} revogado: ${reason.trim() || 'Revogação administrativa'}`,
      });
      notifyCollections('trustedDevices', 'auditLogs');
    },
  },
};

export function activateDevSandbox(
  code: string,
  panel: DevSandboxPanel,
  role: RoleCode = 'ADMIN_NACIONAL'
): boolean {
  if (!import.meta.env.DEV) return false;
  if (code.trim() !== DEV_SANDBOX_ACCESS_CODE) return false;
  activeSession = buildSessionForRole(panel, role);
  persistSessionToStorage(activeSession);
  setDevSandboxRepositories(devSandboxRepositories);
  emitAuthState();
  return true;
}

export function restoreDevSandboxIfEnabled(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(DEV_SANDBOX_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { panel?: DevSandboxPanel; role?: RoleCode };
    const panel: DevSandboxPanel = parsed.panel === 'operational' ? 'operational' : 'central';
    const role: RoleCode = parsed.role ?? 'ADMIN_NACIONAL';
    activeSession = buildSessionForRole(panel, role);
    setDevSandboxRepositories(devSandboxRepositories);
    emitAuthState();
    return true;
  } catch {
    return false;
  }
}

export function switchDevSandboxPanel(panel: DevSandboxPanel): void {
  if (!import.meta.env.DEV || !activeSession) return;
  activeSession = buildSessionForRole(panel, activeSession.role);
  persistSessionToStorage(activeSession);
  emitAuthState();
}

export function switchDevSandboxRole(role: RoleCode): void {
  if (!import.meta.env.DEV || !activeSession) return;
  activeSession = buildSessionForRole('operational', role);
  persistSessionToStorage(activeSession);
  emitAuthState();
}

export function resetDevSandboxData(): void {
  if (!import.meta.env.DEV) return;
  store = buildInitialSandboxStore();
  notifyCollections(
    'provinces',
    'municipalities',
    'communes',
    'catalogLogs',
    'units',
    'users',
    'personnel',
    'assets',
    'movements',
    'policies',
    'incidents',
    'incidentRoutings',
    'piiRecords',
    'auditLogs'
  );
}

export function seedDevSandboxDemo(): { units: number; assets: number; movements: number } {
  if (!import.meta.env.DEV) {
    return { units: 0, assets: 0, movements: 0 };
  }
  resetDevSandboxData();
  return {
    units: store.units.length,
    assets: store.assets.length,
    movements: store.movements.length,
  };
}

export function deactivateDevSandbox(): void {
  if (!import.meta.env.DEV) return;
  activeSession = null;
  persistSessionToStorage(null);
  setDevSandboxRepositories(null);
  emitAuthState();
}

export function getDevSandboxSessionSnapshot(): DevSandboxSessionSnapshot | null {
  if (!import.meta.env.DEV) return null;
  return activeSession;
}

export function subscribeDevSandboxSession(listener: () => void): () => void {
  if (!import.meta.env.DEV) return () => {};
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}
