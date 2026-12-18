import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from '../components/AppShell';
import { CentralAdminShell } from '../components/CentralAdminShell';
import { QuickVerifyModal } from '../components/QuickVerifyModal';
import {
  TargetResponsiblePicker,
  buildResponsibleLookupOptions,
  filterResponsibleLookupOptions,
  resolveTargetResponsiblePayload,
} from '../components/TargetResponsiblePicker';
import { TerritorySelector } from '../components/TerritorySelector';
import { UnitFormModal } from '../components/UnitFormModal';
import {
  UnitInlinePicker,
  buildUnitDetailsMetadata,
  computeFloatingBoxPosition,
  filterUnitPickerOptions,
  resolveUnitSyncDisplayStatus,
} from '../components/UnitInlinePicker';
import { DashboardPage } from '../pages/DashboardPage';
import { InventoryPage } from '../pages/InventoryPage';
import { MovementsPage } from '../pages/MovementsPage';
import { UsersPage } from '../pages/UsersPage';
import {
  OperationType,
  formatReadableSyncError,
  handleFirestoreError,
  logFirestoreErrorOnce,
} from '../services/firebase/errors';

const swReloadMock = vi.fn(async () => undefined);
const swUpdateMock = vi.fn(async () => undefined);
let capturedRegisterCallbacks: {
  onRegisteredSW?: (swUrl: string, reg?: ServiceWorkerRegistration) => void;
  onNeedRefresh?: () => void;
} = {};

vi.mock('virtual:pwa-register', () => ({
  registerSW: vi.fn((opts?: {
    onRegisteredSW?: (swUrl: string, reg?: ServiceWorkerRegistration) => void;
    onNeedRefresh?: () => void;
  }) => {
    capturedRegisterCallbacks = opts ?? {};
    return swReloadMock;
  }),
}));
import {
  OFFICIAL_COMMUNES_COUNT,
  OFFICIAL_COMMUNES_SEED,
  OFFICIAL_MUNICIPALITIES_COUNT,
  OFFICIAL_MUNICIPALITIES_SEED,
  OFFICIAL_PROVINCES_COUNT,
  OFFICIAL_PROVINCES_SEED,
  PROVINCES,
  TERRITORIAL_SEED_ORIGIN,
  TERRITORIAL_SEED_VERSION,
  assertValidOfficialCatalogSeed,
  normalizeProvinceId,
  provinceIdToLegacyName,
  validateOfficialCatalogSeed,
} from '../data/angolaGeography';
import { MOCK_TERRITORIAL_UNITS } from '../data/mockSincraData';
import {
  DEV_SANDBOX_ACCESS_CODE,
  activateDevSandbox,
  deactivateDevSandbox,
  devSandboxRepositories,
  getDevSandboxSessionSnapshot,
  resetDevSandboxData,
  seedDevSandboxDemo,
  switchDevSandboxPanel,
  switchDevSandboxRole,
} from '../dev/devSandboxRepository';
import { getRepositories, isDevSandboxRepositoriesActive } from '../services/repositories';
import { mapUnitData } from '../services/repositories/firestore/mappers';
import { mapPolicyDoc } from '../services/repositories/firestore/securityPolicyRepository';
import {
  clearSincraBrowserStorageCaches,
  executeSessionIsolationPipeline,
} from '../services/firebase/sessionIsolation';
import {
  canSwitchAccountInBrowser,
  markIsolationCompleted,
  markIsolationStarted,
  markTabSessionActive,
  releaseTabSession,
} from '../services/firebase/tabCoordination';
import {
  CONTINGENCY_KEY_PREFIX,
  dismissAnalyzedContingencyEntry,
  enqueueContingencyEntry,
  hasPendingContingencyForUid,
  inspectTerminalContingencySummary,
  markContingencyRejected,
  preservePendingMovementsToContingency,
  readContingencyQueue,
  removeSyncedContingencyEntry,
} from '../services/offline/contingencyQueue';
import { SentinelLockOverlay, SentinelPinSetupModal } from '../components/SentinelLockOverlay';
import { LoginPage } from '../pages/LoginPage';
import {
  clearSentinelLockState,
  clearSentinelUnlockedInRuntime,
  configureAndLockSentinel,
  generateNonTrivialProvisionalPin6,
  listTerminalSentinelOperators,
  readSentinelLockState,
  shouldLockTerminalOnMount,
  validateShiftPinFormat,
  verifySentinelPin,
} from '../services/auth/sentinelPin';
import {
  codenameToAuthEmail,
  deriveCodenameAuthPassword,
  isCodenameAuthEmail,
  normalizeCodenameSlug,
  validateCodenameFormat,
} from '../services/auth/codenameAuth';
import {
  evaluateSafeSwapDecision,
  initLiveUpdater,
  notifySafeUpdateWindow,
  setLiveUpdateSafetyProvider,
  shouldTriggerChunkRecovery,
} from '../services/pwa/liveUpdater';
import {
  buildOpaqueReference,
  computePublicKeyFingerprint,
  derivePbkdf2Hex,
  exportPublicKeyJwk,
  generateActivationToken,
  generateEcdsaP256KeyPair,
  generateRotatingSessionAlias,
  normalizeActivationToken,
  sha256Hex,
  signCarryCredential,
  verifyCarryCredentialOffline,
} from '../services/security/webCrypto';
import {
  clearSessionAlias,
  getOrRotateSessionAlias,
  readOfflineZeroTrustCache,
  writeOfflineZeroTrustCache,
} from '../services/security/localDeviceIdentity';
import { encodeQrMatrix } from '../services/security/miniQrSvg';
import {
  buildJurisdictionalLookupIndex,
  executeTacticalLookup,
  hashNipToken,
  maskNipValue,
} from '../services/security/tacticalLookupService';
import {
  formatUnitOptionLabel,
  generateOrganicUnitCode,
  isValidUnitCode,
  matchesUnitFilter,
} from '../utils/unitCode';
import {
  ANGOLA_PROVINCES,
  type ActorContext,
  type AppUser,
  type Asset,
  type AuditLog,
  type CarryCredentialPayload,
  type CredentialPublicKeyRecord,
  type Movement,
  type Personnel,
  type PiiRecord,
  type ProvinceId,
  type SecurityPolicy,
  type SyncMetadata,
  type Unit,
} from '../types';
import {
  buildAuditCsv,
  buildInventoryCsv,
  buildMovementsCsv,
  buildPersonnelCsv,
  sanitizeCsvCell,
} from '../utils/csv';
import {
  PROTECTED_PII_PLACEHOLDER,
  REDACTED_ID,
  REDACTED_NAME,
  getPersonnelOperationalCodename,
  maskEmail,
  maskMatricula,
  maskPersonName,
  projectAssetForActor,
  projectAuditLogForActor,
  projectMovementForActor,
  projectPersonnelForActor,
  projectUserForActor,
} from '../utils/masking';
import {
  buildTerritorialCatalogTelemetry,
  isOfflineOrUnavailableError,
  isPermissionDeniedError,
  resolveCatalogResourceState,
} from '../utils/territorialCatalogState';
import {
  canAdminModifyUser,
  canManageTerritorialCatalog,
  canManageUnits,
  canManageUsers,
  canReadUsersScope,
  canRegisterMovement,
  canTransitionAssetStatus,
  canWriteInventory,
  computeUnitAncestorIds,
  evaluateEffectiveCapabilities,
  getAssignableRolesForCreator,
  isCriticalMovementBlockedOffline,
  isProfileActiveForRules,
  isRoleWithinPolicyCeiling,
  isUnitWithinScope,
  resolveEffectiveSectorPolicy,
  resolveResultingAssetStatus,
  resolveTerritorialScope,
  validateUserScopeAssignment,
} from '../utils/permissions';
import {
  assertValidUnitTopology,
  buildExtendedAncestorIdsForUnit,
  deriveUnitFormTerritory,
  getAllowedParentTypesForUnitType,
  planSubtreeReparent,
  resolveAndValidateUnitTopology,
} from '../utils/unitTopology';
import { ANGOLA_PROJECTED_PROVINCES } from '../data/angolaVectorMapData';
import {
  clampSvgMarkerPosition,
  getProvinceBounds,
  isPointInProvincePolygon,
  isValidAngolaCoordinates,
  parseSvgPolygonPoints,
  resolveUnitMapPositions,
  wgs84ToSvg,
} from '../utils/provinceGeometry';

const CONFIRMED: SyncMetadata = {
  syncStatus: 'Confirmado',
  hasPendingWrites: false,
  fromCache: false,
};

const PENDING: SyncMetadata = {
  syncStatus: 'Pendente',
  hasPendingWrites: true,
  fromCache: true,
};

const SAMPLE_UNITS: Unit[] = [
  {
    id: 'unit-nac',
    nome: 'Comando Geral',
    codigo: 'CG-01',
    provincia: 'Luanda',
    provinceId: 'luanda',
    tipoUnidade: 'COMANDO_NACIONAL',
    municipalityId: 'luanda__ingombota',
    communeId: null,
    unidadeSuperiorId: null,
    ancestorIds: [],
    coordenadas: { latitude: -8.8147, longitude: 13.2302, verification: 'VERIFIED' },
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  },
  {
    id: 'unit-luanda',
    nome: 'Unidade Central Luanda',
    codigo: 'UCL-01',
    provincia: 'Luanda',
    provinceId: 'luanda',
    tipoUnidade: 'COMANDO_PROVINCIAL',
    municipalityId: 'luanda__ingombota',
    communeId: null,
    unidadeSuperiorId: 'unit-nac',
    ancestorIds: ['unit-nac'],
    coordenadas: { latitude: -8.8383, longitude: 13.2344, verification: 'PROVISIONAL' },
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  },
  {
    id: 'unit-cazenga',
    nome: 'Esquadra Cazenga',
    codigo: 'ECZ-01',
    provincia: 'Luanda',
    provinceId: 'luanda',
    tipoUnidade: 'ESQUADRA',
    municipalityId: 'luanda__cazenga',
    communeId: null,
    unidadeSuperiorId: 'unit-luanda',
    ancestorIds: ['unit-nac', 'unit-luanda'],
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  },
  {
    id: 'unit-icb',
    nome: 'Esquadra Catete',
    codigo: 'EC-02',
    provincia: 'Icolo e Bengo',
    provinceId: 'icolo_e_bengo',
    tipoUnidade: 'COMANDO_PROVINCIAL',
    municipalityId: 'icolo_e_bengo__catete',
    communeId: null,
    unidadeSuperiorId: 'unit-nac',
    ancestorIds: ['unit-nac'],
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  },
];

function makeActor(overrides: Partial<ActorContext>): ActorContext {
  return {
    uid: 'actor-1',
    nome: 'Actor Teste',
    email: 'actor@sincra.ao',
    role: 'ADMIN_NACIONAL',
    rawRole: 'ADMIN_NACIONAL',
    isLegacyCompat: false,
    unidadeId: 'unit-nac',
    scopeType: 'NATIONAL',
    scopeMode: 'NATIONAL',
    scopeUnitId: null,
    provinceIds: [],
    ...overrides,
  };
}

describe('SINCRA — Geografia Oficial Lei n.º 14/24 (21 Províncias)', () => {
  it('inclui exatamente as 21 províncias fixas e normaliza variantes textuais', () => {
    expect(ANGOLA_PROVINCES).toHaveLength(21);
    expect(PROVINCES).toHaveLength(21);
    expect(ANGOLA_PROVINCES).toContain('Icolo e Bengo');
    expect(ANGOLA_PROVINCES).toContain('Moxico Leste');
    expect(ANGOLA_PROVINCES).toContain('Cuando');
    expect(ANGOLA_PROVINCES).toContain('Cubango');
    expect(ANGOLA_PROVINCES).not.toContain('Cuando Cubango');

    expect(normalizeProvinceId('Cuanza-Norte')).toBe('cuanza_norte');
    expect(normalizeProvinceId('Cuanza Norte')).toBe('cuanza_norte');
    expect(normalizeProvinceId('Icolo e Bengo')).toBe('icolo_e_bengo');
    expect(normalizeProvinceId('MLS')).toBe('moxico_leste');
    expect(provinceIdToLegacyName('cubango')).toBe('Cubango');

    expect(OFFICIAL_PROVINCES_SEED).toHaveLength(OFFICIAL_PROVINCES_COUNT);
    expect(OFFICIAL_MUNICIPALITIES_SEED).toHaveLength(OFFICIAL_MUNICIPALITIES_COUNT);
    expect(OFFICIAL_COMMUNES_SEED).toHaveLength(OFFICIAL_COMMUNES_COUNT);
    expect(OFFICIAL_PROVINCES_COUNT).toBe(21);
    expect(OFFICIAL_MUNICIPALITIES_COUNT).toBe(326);
    expect(OFFICIAL_COMMUNES_COUNT).toBe(378);

    const caala = OFFICIAL_MUNICIPALITIES_SEED.find((m) => m.id === 'huambo__caala');
    expect(caala).toBeDefined();
    expect(caala?.provinceId).toBe('huambo');
    expect(caala?.name).toBe('Caála');

    // Confirma cobertura municipal nas novas províncias da Lei n.º 14/24
    for (const newProv of ['icolo_e_bengo', 'moxico_leste', 'cubango', 'cuando']) {
      expect(OFFICIAL_MUNICIPALITIES_SEED.some((m) => m.provinceId === newProv)).toBe(true);
    }

    const audit = assertValidOfficialCatalogSeed();
    expect(audit.valid).toBe(true);
    expect(audit.stats.provinces).toBe(OFFICIAL_PROVINCES_COUNT);
    expect(audit.stats.municipalities).toBe(OFFICIAL_MUNICIPALITIES_COUNT);
    expect(audit.stats.communes).toBe(OFFICIAL_COMMUNES_COUNT);

    for (const mun of OFFICIAL_MUNICIPALITIES_SEED) {
      expect(mun.origem).toBe(TERRITORIAL_SEED_ORIGIN);
      expect(mun.versao).toBe(TERRITORIAL_SEED_VERSION);
    }
    for (const com of OFFICIAL_COMMUNES_SEED) {
      expect(com.origem).toBe(TERRITORIAL_SEED_ORIGIN);
      expect(com.versao).toBe(TERRITORIAL_SEED_VERSION);
    }

    const dupAudit = validateOfficialCatalogSeed(
      PROVINCES,
      [...OFFICIAL_MUNICIPALITIES_SEED, OFFICIAL_MUNICIPALITIES_SEED[0]],
      OFFICIAL_COMMUNES_SEED
    );
    expect(dupAudit.valid).toBe(false);
    expect(dupAudit.errors.length).toBeGreaterThan(0);
  });
});

describe('SINCRA — Perfis Territoriais (6 Níveis), Compatibilidade Legada e Hierarquia', () => {
  it('restringe contas legadas (Administrador / Auditor) sem vínculo explícito a EXACT e nunca promove a NATIONAL/PROVINCE', () => {
    const legacyAdmin: AppUser = {
      uid: 'leg-adm',
      nome: 'Admin Legado',
      email: 'leg@sincra.ao',
      role: 'Administrador',
      unidadeId: 'unit-luanda',
      estado: 'Ativo',
      createdAt: '',
      updatedAt: '',
      syncMeta: CONFIRMED,
    };
    const resolvedAdmin = resolveTerritorialScope(legacyAdmin, 'luanda');
    expect(resolvedAdmin.role).toBe('ADMIN_MUNICIPAL');
    expect(resolvedAdmin.scopeMode).toBe('EXACT');
    expect(resolvedAdmin.scopeType).toBe('UNIT');
    expect(resolvedAdmin.scopeUnitId).toBe('unit-luanda');
    expect(resolvedAdmin.provinceIds).toEqual([]);
    expect(resolvedAdmin.isLegacyCompat).toBe(true);
    expect(getAssignableRolesForCreator(resolvedAdmin)).toEqual([]);

    const legacyAuditor: AppUser = {
      ...legacyAdmin,
      uid: 'leg-aud',
      role: 'Auditor',
    };
    const resolvedAud = resolveTerritorialScope(legacyAuditor, 'luanda');
    expect(resolvedAud.role).toBe('AUDITOR_PROVINCIAL');
    expect(resolvedAud.scopeMode).toBe('EXACT');
    expect(resolvedAud.scopeType).toBe('UNIT');
    expect(resolvedAud.scopeUnitId).toBe('unit-luanda');
    expect(resolvedAud.provinceIds).toEqual([]);
    expect(resolvedAud.isLegacyCompat).toBe(true);

    // Conta provincial explicitamente atribuída mantém PROVINCE + SUBTREE
    const explicitProvAdmin = resolveTerritorialScope({
      role: 'ADMIN_PROVINCIAL',
      unidadeId: 'unit-luanda',
      scopeType: 'PROVINCE',
      scopeMode: 'SUBTREE',
      scopeUnitId: 'unit-luanda',
      provinceIds: ['luanda'],
    });
    expect(explicitProvAdmin.role).toBe('ADMIN_PROVINCIAL');
    expect(explicitProvAdmin.scopeType).toBe('PROVINCE');
    expect(explicitProvAdmin.scopeMode).toBe('SUBTREE');
    expect(explicitProvAdmin.provinceIds).toEqual(['luanda']);
  });

  it('restringe catálogo territorial estritamente a ADMIN_NACIONAL', () => {
    expect(canManageTerritorialCatalog(makeActor({ role: 'ADMIN_NACIONAL', scopeMode: 'NATIONAL', scopeType: 'NATIONAL' }))).toBe(true);
    expect(canManageTerritorialCatalog(makeActor({ role: 'ADMIN_PROVINCIAL', scopeMode: 'SUBTREE', scopeType: 'PROVINCE' }))).toBe(false);
    expect(canManageTerritorialCatalog(makeActor({ role: 'AUDITOR_NACIONAL', scopeMode: 'NATIONAL', scopeType: 'NATIONAL' }))).toBe(false);
  });

  it('valida isUnitWithinScope para NATIONAL, PROVINCE, SUBTREE e EXACT', () => {
    const nac = makeActor({ role: 'ADMIN_NACIONAL', scopeMode: 'NATIONAL', scopeType: 'NATIONAL' });
    const provLuanda = makeActor({
      role: 'ADMIN_PROVINCIAL',
      scopeMode: 'SUBTREE',
      scopeType: 'PROVINCE',
      unidadeId: 'unit-luanda',
      scopeUnitId: 'unit-luanda',
      provinceIds: ['luanda'],
    });
    const munLuanda = makeActor({
      role: 'ADMIN_MUNICIPAL',
      scopeMode: 'SUBTREE',
      scopeType: 'UNIT',
      unidadeId: 'unit-luanda',
      scopeUnitId: 'unit-luanda',
      provinceIds: ['luanda'],
    });
    const opCazenga = makeActor({
      role: 'OPERADOR',
      scopeMode: 'EXACT',
      scopeType: 'UNIT',
      unidadeId: 'unit-cazenga',
      scopeUnitId: 'unit-cazenga',
      provinceIds: ['luanda'],
    });

    expect(isUnitWithinScope(SAMPLE_UNITS[3], nac)).toBe(true);
    expect(isUnitWithinScope(SAMPLE_UNITS[2], provLuanda)).toBe(true);
    expect(isUnitWithinScope(SAMPLE_UNITS[3], provLuanda)).toBe(false); // Icolo e Bengo fora
    expect(isUnitWithinScope(SAMPLE_UNITS[2], munLuanda)).toBe(true); // Sub-árvore
    expect(isUnitWithinScope(SAMPLE_UNITS[3], munLuanda)).toBe(false);
    expect(isUnitWithinScope(SAMPLE_UNITS[2], opCazenga)).toBe(true);
    expect(isUnitWithinScope(SAMPLE_UNITS[1], opCazenga)).toBe(false); // EXACT não vê o pai
  });

  it('computa ancestorIds reais e impede escalada de privilégios na criação de utilizadores', () => {
    expect(computeUnitAncestorIds(null)).toEqual([]);
    expect(computeUnitAncestorIds(SAMPLE_UNITS[1])).toEqual(['unit-nac', 'unit-luanda']);

    const provAdmin = makeActor({
      role: 'ADMIN_PROVINCIAL',
      scopeMode: 'SUBTREE',
      scopeType: 'PROVINCE',
      unidadeId: 'unit-luanda',
      scopeUnitId: 'unit-luanda',
      provinceIds: ['luanda'],
    });

    expect(getAssignableRolesForCreator(provAdmin)).not.toContain('ADMIN_NACIONAL');
    expect(getAssignableRolesForCreator(provAdmin)).not.toContain('AUDITOR_NACIONAL');

    const escalate = validateUserScopeAssignment(
      provAdmin,
      'ADMIN_NACIONAL',
      'NATIONAL',
      'NATIONAL',
      [],
      null
    );
    expect(escalate.allowed).toBe(false);

    const crossProv = validateUserScopeAssignment(
      provAdmin,
      'OPERADOR',
      'UNIT',
      'EXACT',
      ['icolo_e_bengo'],
      SAMPLE_UNITS[3]
    );
    expect(crossProv.allowed).toBe(false);

    const validAssign = validateUserScopeAssignment(
      provAdmin,
      'OPERADOR',
      'UNIT',
      'EXACT',
      ['luanda'],
      SAMPLE_UNITS[2]
    );
    expect(validAssign.allowed).toBe(true);
  });

  it('valida permissões clássicas e bloqueio de auto-alteração do Admin', () => {
    expect(canManageUnits('ADMIN_NACIONAL')).toBe(true);
    expect(canManageUnits('ADMIN_PROVINCIAL')).toBe(true);
    expect(canManageUnits('ADMIN_MUNICIPAL')).toBe(true);
    expect(canManageUnits('Administrador')).toBe(true);
    expect(canManageUnits('OPERADOR')).toBe(false);
    expect(canManageUnits('AUDITOR_NACIONAL')).toBe(false);

    expect(canManageUsers('AUDITOR_PROVINCIAL')).toBe(false);
    expect(canWriteInventory('AUDITOR_NACIONAL')).toBe(false);
    expect(canWriteInventory('OPERADOR')).toBe(true);

    expect(canAdminModifyUser('admin-1', 'admin-1', 'ADMIN_NACIONAL').allowed).toBe(false);
    expect(canAdminModifyUser('admin-1', 'op-1', 'ADMIN_NACIONAL').allowed).toBe(true);
  });
});

describe('SINCRA — Movimentações (Origem+Destino) e Isolamento Documental PII', () => {
  it('valida origem e destino nas transferências e bloqueia offline para operações críticas', () => {
    const provAdmin = makeActor({
      role: 'ADMIN_PROVINCIAL',
      scopeMode: 'SUBTREE',
      scopeType: 'PROVINCE',
      unidadeId: 'unit-luanda',
      scopeUnitId: 'unit-luanda',
      provinceIds: ['luanda'],
    });

    const explicitTransferPolicies: SecurityPolicy[] = [
      makePolicy({
        id: 'prov_luanda',
        targetType: 'PROVINCE',
        targetId: 'luanda',
        level: 3,
        allowCrossUnitTransfers: true,
        allowCsvExport: true,
      }),
    ];

    // Transferência dentro de Luanda com política explícita Nível 3 -> permitida
    expect(
      canRegisterMovement(
        provAdmin,
        'Transferência',
        true,
        SAMPLE_UNITS[1],
        SAMPLE_UNITS[2],
        explicitTransferPolicies
      ).allowed
    ).toBe(true);

    // Transferência dentro de Luanda sem política explícita -> bloqueada (fail-closed)
    expect(
      canRegisterMovement(provAdmin, 'Transferência', true, SAMPLE_UNITS[1], SAMPLE_UNITS[2]).allowed
    ).toBe(false);

    // Transferência de Luanda para Icolo e Bengo -> bloqueada para ADMIN_PROVINCIAL de Luanda
    expect(
      canRegisterMovement(
        provAdmin,
        'Transferência',
        true,
        SAMPLE_UNITS[1],
        SAMPLE_UNITS[3],
        explicitTransferPolicies
      ).allowed
    ).toBe(false);

    expect(isCriticalMovementBlockedOffline('Transferência', false)).toBe(true);
    expect(isCriticalMovementBlockedOffline('Abate', false)).toBe(true);
    expect(canTransitionAssetStatus('Abatido', 'Atribuição').allowed).toBe(false);
    expect(resolveResultingAssetStatus('Transferência')).toBe('Atribuído');
  });

  it('isola e projeta PII apenas para perfis não-Auditores', () => {
    const piiMap = new Map<string, PiiRecord>([
      [
        'inventory:bem-1',
        {
          id: 'pii_inventory_bem-1',
          entityType: 'inventory',
          entityId: 'bem-1',
          unidadeId: 'unit-luanda',
          provinceId: 'luanda',
          unidadeAncestorIds: ['unit-nac', 'unit-luanda'],
          responsavelNome: 'Inspector João Silva',
          createdAt: '',
          updatedAt: '',
        },
      ],
      [
        'movements:mov-1',
        {
          id: 'pii_movements_mov-1',
          entityType: 'movements',
          entityId: 'mov-1',
          unidadeId: 'unit-luanda',
          provinceId: 'luanda',
          unidadeAncestorIds: ['unit-nac', 'unit-luanda'],
          responsavelNome: 'Inspector João Silva',
          responsavelCargo: 'Chefe Operações',
          registadoPorNome: 'Operador Central',
          createdAt: '',
          updatedAt: '',
        },
      ],
      [
        'audit_logs:log-1',
        {
          id: 'pii_audit_logs_log-1',
          entityType: 'audit_logs',
          entityId: 'log-1',
          unidadeId: 'unit-luanda',
          provinceId: 'luanda',
          unidadeAncestorIds: ['unit-nac', 'unit-luanda'],
          actorNome: 'Admin Central',
          createdAt: '',
          updatedAt: '',
        },
      ],
    ]);

    const asset: Asset = {
      id: 'bem-1',
      numeroSerie: 'SN-100',
      categoria: 'Informática',
      marca: 'Dell',
      modelo: 'OptiPlex',
      dataAquisicao: '2026-02-01',
      unidadeId: 'unit-luanda',
      responsavelAtualId: 'pers-1',
      responsavelAtualNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      estado: 'Atribuído',
      observacoes: '',
      createdAt: '',
      updatedAt: '',
      syncMeta: CONFIRMED,
    };

    const mov: Movement = {
      id: 'mov-1',
      tipo: 'Atribuição',
      dataHora: '2026-02-02T10:00:00Z',
      bemId: 'bem-1',
      bemNumeroSerie: 'SN-100',
      unidadeOrigemId: 'unit-luanda',
      unidadeDestinoId: 'unit-luanda',
      responsavelRecebedorId: 'pers-1',
      responsavelRecebedorNome: PROTECTED_PII_PLACEHOLDER,
      responsavelRecebedorCargo: 'Cargo Protegido',
      registadoPorUid: 'op-1',
      registadoPorNome: PROTECTED_PII_PLACEHOLDER,
      piiProtected: true,
      docReferencia: 'GUIA-1',
      observacoes: '',
      estadoBemResultante: 'Atribuído',
      createdAt: '',
      syncMeta: CONFIRMED,
    };

    const log: AuditLog = {
      id: 'log-1',
      acao: 'MOVEMENT_REGISTER',
      entidade: 'movements',
      entidadeId: 'mov-1',
      unidadeId: 'unit-luanda',
      actorUid: 'admin-1',
      actorNome: PROTECTED_PII_PLACEHOLDER,
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: true,
      resumo: 'Atribuição',
      dataHora: '2026-02-02T10:00:00Z',
      createdAt: '',
      syncMeta: CONFIRMED,
    };

    // Admin hidrata nomes a partir de /pii_records
    expect(projectAssetForActor(asset, 'ADMIN_NACIONAL', piiMap).responsavelAtualNome).toBe(
      'Inspector João Silva'
    );
    expect(projectMovementForActor(mov, 'OPERADOR', piiMap).registadoPorNome).toBe(
      'Operador Central'
    );
    expect(projectAuditLogForActor(log, 'ADMIN_PROVINCIAL', piiMap).actorNome).toBe('Admin Central');

    // Auditores recebem sigilo total mesmo que piiMap fosse passado
    expect(projectAssetForActor(asset, 'AUDITOR_NACIONAL', piiMap).responsavelAtualNome).toBe(
      REDACTED_NAME
    );
    expect(
      projectMovementForActor(mov, 'AUDITOR_PROVINCIAL', piiMap).responsavelRecebedorNome
    ).toBe(REDACTED_NAME);
    expect(projectAuditLogForActor(log, 'Auditor', piiMap).actorNome).toBe(REDACTED_NAME);

    expect(maskPersonName('João Manuel', 'AUDITOR_NACIONAL')).toBe(REDACTED_NAME);
    expect(maskMatricula('MAT-9901', 'AUDITOR_PROVINCIAL')).toBe(REDACTED_ID);
    expect(maskEmail('joao@sincra.ao', 'Auditor')).toBe(REDACTED_ID);
  });
});

describe('SINCRA — Mapa SVG, Projecção WGS84 e Dados de Teste', () => {
  it('projecta coordenadas WGS84 de Angola e respeita prioridade visual GPS > Provisório > Centro', () => {
    expect(isValidAngolaCoordinates(-8.8383, 13.2344)).toBe(true);
    expect(isValidAngolaCoordinates(48.85, 2.35)).toBe(false);

    const [x, y] = wgs84ToSvg(-8.8383, 13.2344);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(500);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(550);

    const positions = resolveUnitMapPositions(SAMPLE_UNITS, 'luanda');
    expect(positions.get('unit-nac')?.source).toBe('GPS_VERIFIED');
    expect(positions.get('unit-luanda')?.source).toBe('GPS_PROVISIONAL');
    expect(positions.get('unit-cazenga')?.source).toBe('PROVINCE_ESTIMATE');
  });

  it('separa projecção WGS84 pura do clamp visual de marcadores (incluindo costa de Cabinda)', () => {
    // Extremo noroeste válido dentro da ANGOLA_BBOX: wgs84ToSvg não força clamp [4..496, 4..546]
    const [rawX, rawY] = wgs84ToSvg(-4.45, 11.75);
    expect(rawX).toBeLessThan(4);
    expect(rawY).toBeLessThan(4);

    const [clampedX, clampedY] = clampSvgMarkerPosition(rawX, rawY);
    expect(clampedX).toBe(4);
    expect(clampedY).toBe(4);

    // Porto/cidade de Cabinda (-5.55, 12.19) preserva projecção fiel e resolve marcador sem falha
    const [portX, portY] = wgs84ToSvg(-5.55, 12.19);
    expect(portX).toBe(19.8);
    expect(portY).toBe(46.5);

    const cabindaPortUnit: Unit = {
      ...SAMPLE_UNITS[0],
      id: 'unit-cabinda-porto',
      provinceId: 'cabinda',
      coordenadas: { latitude: -5.55, longitude: 12.19, verification: 'VERIFIED' },
    };
    const cabPos = resolveUnitMapPositions([cabindaPortUnit], 'cabinda').get('unit-cabinda-porto');
    expect(cabPos).toEqual({ x: 19.8, y: 46.5, source: 'GPS_VERIFIED' });
  });

  it('garante geometria poligonal limpa das 21 províncias (sem duplicados, auto-intersecções ou sobreposições)', () => {
    expect(ANGOLA_PROJECTED_PROVINCES).toHaveLength(21);
    const ids = new Set(ANGOLA_PROJECTED_PROVINCES.map((p) => p.provinceId));
    expect(ids.has('icolo_e_bengo')).toBe(true);
    expect(ids.has('moxico_leste')).toBe(true);
    expect(ids.has('cubango')).toBe(true);
    expect(ids.has('cuando')).toBe(true);

    const ccw = (
      p1: readonly [number, number],
      p2: readonly [number, number],
      p3: readonly [number, number]
    ) => (p3[1] - p1[1]) * (p2[0] - p1[0]) - (p2[1] - p1[1]) * (p3[0] - p1[0]);

    const strictSegIntersect = (
      a: readonly [number, number],
      b: readonly [number, number],
      c: readonly [number, number],
      d: readonly [number, number]
    ) => {
      if (
        (a[0] === c[0] && a[1] === c[1]) ||
        (a[0] === d[0] && a[1] === d[1]) ||
        (b[0] === c[0] && b[1] === c[1]) ||
        (b[0] === d[0] && b[1] === d[1])
      ) {
        return false;
      }
      const d1 = ccw(c, d, a);
      const d2 = ccw(c, d, b);
      const d3 = ccw(a, b, c);
      const d4 = ccw(a, b, d);
      return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
    };

    const polygons = ANGOLA_PROJECTED_PROVINCES.map((prov) => ({
      provinceId: prov.provinceId,
      bounds: getProvinceBounds(prov.provinceId),
      pts: parseSvgPolygonPoints(prov.pathD),
    }));

    const duplicateVertices: string[] = [];
    const foldbacks: string[] = [];
    const selfIntersections: string[] = [];
    const crossIntersections: string[] = [];

    for (const prov of ANGOLA_PROJECTED_PROVINCES) {
      const pts = parseSvgPolygonPoints(prov.pathD);
      expect(pts.length).toBeGreaterThanOrEqual(20);
      const bounds = getProvinceBounds(prov.provinceId);
      expect(bounds.minX).toBeGreaterThan(0);
      expect(bounds.maxX).toBeLessThan(500);
      expect(bounds.minY).toBeGreaterThan(0);
      expect(bounds.maxY).toBeLessThan(550);

      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const c = pts[(i + 2) % pts.length];
        if (a[0] === b[0] && a[1] === b[1]) {
          duplicateVertices.push(`${prov.provinceId}[${i}]`);
        }

        const v1x = b[0] - a[0];
        const v1y = b[1] - a[1];
        const v2x = c[0] - b[0];
        const v2y = c[1] - b[1];
        const cross = v1x * v2y - v1y * v2x;
        const dot = v1x * v2x + v1y * v2y;
        if (Math.abs(cross) < 1e-6 && dot < 0) {
          foldbacks.push(`${prov.provinceId}[${i}]`);
        }

        for (let j = i + 2; j < pts.length; j++) {
          if (i === 0 && j === pts.length - 1) continue;
          const p = pts[j];
          const q = pts[(j + 1) % pts.length];
          if (strictSegIntersect(a, b, p, q)) {
            selfIntersections.push(`${prov.provinceId}[${i}x${j}]`);
          }
        }
      }
    }

    // Zero intersecções/sobreposições entre quaisquer pares de províncias distintas
    for (let i = 0; i < polygons.length; i++) {
      for (let j = i + 1; j < polygons.length; j++) {
        const b1 = polygons[i].bounds;
        const b2 = polygons[j].bounds;
        if (b1.maxX < b2.minX || b2.maxX < b1.minX || b1.maxY < b2.minY || b2.maxY < b1.minY) {
          continue;
        }
        const p1 = polygons[i].pts;
        const p2 = polygons[j].pts;
        for (let aIdx = 0; aIdx < p1.length; aIdx++) {
          const a = p1[aIdx];
          const b = p1[(aIdx + 1) % p1.length];
          const minAx = Math.min(a[0], b[0]);
          const maxAx = Math.max(a[0], b[0]);
          const minAy = Math.min(a[1], b[1]);
          const maxAy = Math.max(a[1], b[1]);
          for (let bIdx = 0; bIdx < p2.length; bIdx++) {
            const c = p2[bIdx];
            const d = p2[(bIdx + 1) % p2.length];
            if (
              Math.max(c[0], d[0]) < minAx ||
              Math.min(c[0], d[0]) > maxAx ||
              Math.max(c[1], d[1]) < minAy ||
              Math.min(c[1], d[1]) > maxAy
            ) {
              continue;
            }
            if (strictSegIntersect(a, b, c, d)) {
              crossIntersections.push(`${polygons[i].provinceId}[${aIdx}]x${polygons[j].provinceId}[${bIdx}]`);
            }
          }
        }
      }
    }

    expect(duplicateVertices).toEqual([]);
    expect(foldbacks).toEqual([]);
    expect(selfIntersections).toEqual([]);
    expect(crossIntersections).toEqual([]);
  });

  it('valida inclusão real point-in-polygon (PIP) via wgs84ToSvg nas 12 localidades críticas', () => {
    const cases: Array<{ label: string; lat: number; lon: number; expected: ProvinceId }> = [
      { label: 'Luanda', lat: -8.8383, lon: 13.2344, expected: 'luanda' },
      { label: 'Catete (Icolo e Bengo)', lat: -9.11, lon: 13.7, expected: 'icolo_e_bengo' },
      { label: 'Caxito (Bengo)', lat: -8.5785, lon: 13.6643, expected: 'bengo' },
      { label: 'Huambo', lat: -12.7761, lon: 15.7392, expected: 'huambo' },
      { label: 'Cabinda interior', lat: -5.55, lon: 12.25, expected: 'cabinda' },
      { label: 'Dundo', lat: -7.38, lon: 20.83, expected: 'lunda_norte' },
      { label: 'Saurimo', lat: -9.6608, lon: 20.3916, expected: 'lunda_sul' },
      { label: 'Luena', lat: -11.7833, lon: 19.9167, expected: 'moxico' },
      { label: 'Cazombo', lat: -11.8833, lon: 22.9, expected: 'moxico_leste' },
      { label: 'Menongue', lat: -14.6585, lon: 17.691, expected: 'cubango' },
      { label: 'Cuito Cuanavale', lat: -15.1667, lon: 19.1667, expected: 'cuando' },
      { label: 'Mavinga', lat: -15.79, lon: 20.36, expected: 'cuando' },
    ];

    for (const item of cases) {
      const [sx, sy] = wgs84ToSvg(item.lat, item.lon);
      expect(
        isPointInProvincePolygon(sx, sy, item.expected),
        `${item.label} -> (${sx}, ${sy}) esperado em ${item.expected}`
      ).toBe(true);
    }
  });

  it('garante integridade de MOCK_TERRITORIAL_UNITS sem termos PNAP', () => {
    expect(MOCK_TERRITORIAL_UNITS.length).toBeGreaterThanOrEqual(5);
    for (const u of MOCK_TERRITORIAL_UNITS) {
      expect(JSON.stringify(u).toUpperCase()).not.toContain('PNAP');
      expect(u.provinceId).toBeTruthy();
      expect(u.tipoUnidade).toBeTruthy();
    }
  });
});

describe('SINCRA — Exportação CSV Segura e Sem Injeção de Fórmulas', () => {
  it('neutraliza payloads de formula injection e mascara PII para Auditores', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(sanitizeCsvCell('-2+3')).toBe('"\'-2+3"');
    expect(sanitizeCsvCell('@SUM(A1)')).toBe('"\'@SUM(A1)"');

    const assets: Asset[] = [
      {
        id: 'bem-1',
        numeroSerie: 'SN-100',
        categoria: 'Informática',
        marca: 'Dell',
        modelo: 'OptiPlex',
        dataAquisicao: '2026-02-01',
        unidadeId: 'unit-luanda',
        responsavelAtualId: 'pers-1',
        responsavelAtualNome: 'Carlos António',
        estado: 'Atribuído',
        observacoes: '=1+1',
        createdAt: '2026-02-01T00:00:00Z',
        updatedAt: '2026-02-01T00:00:00Z',
        syncMeta: PENDING,
      },
    ];

    const movements: Movement[] = [
      {
        id: 'mov-1',
        tipo: 'Transferência',
        dataHora: '2026-02-02T10:00:00Z',
        bemId: 'bem-1',
        bemNumeroSerie: 'SN-100',
        unidadeOrigemId: 'unit-luanda',
        unidadeDestinoId: 'unit-icb',
        responsavelRecebedorId: 'pers-1',
        responsavelRecebedorNome: 'Carlos António',
        responsavelRecebedorCargo: 'Técnico',
        registadoPorUid: 'admin-1',
        registadoPorNome: 'Admin Chefe',
        docReferencia: 'GUIA-1',
        observacoes: '',
        estadoBemResultante: 'Atribuído',
        createdAt: '2026-02-02T10:00:00Z',
        syncMeta: CONFIRMED,
      },
    ];

    const personnel: Personnel[] = [
      {
        id: 'pers-1',
        nomeCompleto: 'Carlos António',
        numeroMatricula: 'MAT-01',
        cargo: 'Técnico',
        unidadeId: 'unit-luanda',
        estado: 'Ativo',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        syncMeta: CONFIRMED,
      },
    ];

    const logs: AuditLog[] = [
      {
        id: 'log-1',
        acao: 'MOVEMENT_REGISTER',
        entidade: 'movements',
        entidadeId: 'mov-1',
        unidadeId: 'unit-luanda',
        actorUid: 'admin-1',
        actorNome: 'Admin Chefe',
        actorRole: 'ADMIN_NACIONAL',
        resumo: 'Transferência SN-100',
        dataHora: '2026-02-02T10:00:00Z',
        createdAt: '2026-02-02T10:00:00Z',
        syncMeta: CONFIRMED,
      },
    ];

    const invCsvAuditor = buildInventoryCsv(assets, SAMPLE_UNITS, 'AUDITOR_NACIONAL');
    expect(invCsvAuditor).toContain('[UCL-01] — Unidade Central Luanda');
    expect(invCsvAuditor).toContain('Pendente');
    expect(invCsvAuditor).toContain(REDACTED_NAME);
    expect(invCsvAuditor).not.toContain('Carlos António');
    expect(invCsvAuditor).toContain("'=1+1");

    const movCsvAdmin = buildMovementsCsv(movements, SAMPLE_UNITS, 'ADMIN_NACIONAL');
    expect(movCsvAdmin).toContain('Carlos António');

    const movCsvAuditor = buildMovementsCsv(movements, SAMPLE_UNITS, 'AUDITOR_PROVINCIAL');
    expect(movCsvAuditor).not.toContain('Carlos António');
    expect(movCsvAuditor).not.toContain('Admin Chefe');

    const persCsvAuditor = buildPersonnelCsv(personnel, SAMPLE_UNITS, 'Auditor');
    expect(persCsvAuditor).not.toContain('Carlos António');

    const auditCsvAuditor = buildAuditCsv(logs, SAMPLE_UNITS, 'AUDITOR_NACIONAL');
    expect(auditCsvAuditor).not.toContain('Admin Chefe');
  });
});

describe('SINCRA — Compatibilidade Retroativa com Registos Legados', () => {
  it('normaliza unidades antigas sem provinceId, tipoUnidade, ancestorIds ou coordenadas sem quebrar referências', () => {
    const mappedLegacyUnit = mapUnitData(
      'unit-legacy-1',
      {
        nome: 'Posto Comando Antigo',
        codigo: 'PCA-01',
        provincia: 'Cuanza-Norte',
        estado: 'Ativa',
      },
      CONFIRMED
    );

    expect(mappedLegacyUnit.id).toBe('unit-legacy-1');
    expect(mappedLegacyUnit.provinceId).toBe('cuanza_norte');
    expect(mappedLegacyUnit.provincia).toBe('Cuanza Norte');
    expect(mappedLegacyUnit.tipoUnidade).toBe('COMANDO_PROVINCIAL');
    expect(mappedLegacyUnit.ancestorIds).toEqual([]);
    expect(mappedLegacyUnit.coordenadas).toBeNull();
    expect(mappedLegacyUnit.needsTerritorialMigration).toBe(true);

    const legacyAsset: Asset = {
      id: 'bem-legado',
      numeroSerie: 'SN-LEG-01',
      categoria: 'Informática',
      marca: 'HP',
      modelo: 'ProDesk',
      dataAquisicao: '2023-05-10',
      unidadeId: 'unit-legacy-1',
      responsavelAtualId: null,
      responsavelAtualNome: 'Chefe Manuel',
      estado: 'Atribuído',
      observacoes: 'Registo pré-migração',
      createdAt: '2023-05-10T00:00:00Z',
      updatedAt: '2023-05-10T00:00:00Z',
      syncMeta: CONFIRMED,
    };

    const piiMap = new Map<string, PiiRecord>();
    expect(projectAssetForActor(legacyAsset, 'OPERADOR', piiMap).responsavelAtualNome).toBe(
      'Chefe Manuel'
    );
    expect(projectAssetForActor(legacyAsset, 'AUDITOR_PROVINCIAL', piiMap).responsavelAtualNome).toBe(
      REDACTED_NAME
    );
  });
});

function makePolicy(overrides: Partial<SecurityPolicy>): SecurityPolicy {
  return {
    id: 'prov_luanda',
    targetType: 'PROVINCE',
    targetId: 'luanda',
    targetName: 'Luanda',
    provinceId: 'luanda',
    level: 2,
    lockdown: false,
    lockdownReason: '',
    allowOfflineMovements: false,
    allowCrossUnitTransfers: false,
    allowCsvExport: false,
    allowPiiView: true,
    requireDualCheckAbate: true,
    maxAssignableRole: 'ADMIN_MUNICIPAL',
    updatedByUid: 'admin-nac',
    updatedByNome: 'Admin Central',
    lastAuditLogId: 'log-pol-1',
    createdAt: '2026-03-01T00:00:00Z',
    updatedAt: '2026-03-01T00:00:00Z',
    syncMeta: CONFIRMED,
    ...overrides,
  };
}

describe('SINCRA — Isolamento Explícito de Sessão (Pipeline & Storage)', () => {
  it('executa a ordem exacta (flush online -> signOut -> terminate -> clearPersistence -> deleteApp -> cache)', async () => {
    const steps: string[] = [];
    const resOnline = await executeSessionIsolationPipeline({
      isOnline: true,
      waitForPendingWrites: async () => {
        steps.push('flush');
      },
      signOutAuth: async () => {
        steps.push('signOut');
      },
      terminateFirestore: async () => {
        steps.push('terminate');
      },
      clearFirestorePersistence: async () => {
        steps.push('clearPersistence');
      },
      deleteFirebaseApp: async () => {
        steps.push('deleteApp');
      },
      clearResidualBrowserCaches: () => {
        steps.push('clearCache');
      },
    });

    expect(steps).toEqual([
      'flush',
      'signOut',
      'terminate',
      'clearPersistence',
      'deleteApp',
      'clearCache',
    ]);
    expect(resOnline.flushedPendingWrites).toBe(true);
    expect(resOnline.clearedLocalPersistence).toBe(true);

    // Offline nunca tenta flush nem apaga IndexedDB silenciosamente
    const offlineSteps: string[] = [];
    const resOffline = await executeSessionIsolationPipeline({
      isOnline: false,
      waitForPendingWrites: async () => {
        offlineSteps.push('flush');
      },
      signOutAuth: async () => {
        offlineSteps.push('signOut');
      },
      terminateFirestore: async () => {
        offlineSteps.push('terminate');
      },
      clearFirestorePersistence: async () => {
        offlineSteps.push('clearPersistence');
      },
      deleteFirebaseApp: async () => {
        offlineSteps.push('deleteApp');
      },
      clearResidualBrowserCaches: () => {
        offlineSteps.push('clearCache');
      },
    });

    expect(offlineSteps).toEqual([
      'signOut',
      'terminate',
      'deleteApp',
      'clearCache',
    ]);
    expect(resOffline.flushedPendingWrites).toBe(false);
    expect(resOffline.clearedLocalPersistence).toBe(false);
    expect(resOffline.abortedReason).toBe('OFFLINE_PENDING_WRITES');
  });

  it('limpa apenas chaves sincra_* do localStorage e sessionStorage sem destruir outras', () => {
    const createMockStorage = (initial: Record<string, string>): Storage => {
      const data = new Map<string, string>(Object.entries(initial));
      return {
        get length() {
          return data.size;
        },
        clear: () => data.clear(),
        getItem: (k: string) => data.get(k) ?? null,
        key: (i: number) => Array.from(data.keys())[i] ?? null,
        removeItem: (k: string) => {
          data.delete(k);
        },
        setItem: (k: string, v: string) => {
          data.set(k, v);
        },
      };
    };

    const local = createMockStorage({
      sincra_last_route: 'dashboard',
      SINCRA_CACHE: '1',
      firebase_keep: 'ok',
    });
    const session = createMockStorage({
      sincra_temp_unit: 'u1',
      unrelated_key: 'keep',
    });

    const origWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: local, sessionStorage: session },
      configurable: true,
    });

    try {
      clearSincraBrowserStorageCaches();
      expect(local.getItem('sincra_last_route')).toBeNull();
      expect(local.getItem('SINCRA_CACHE')).toBeNull();
      expect(local.getItem('firebase_keep')).toBe('ok');
      expect(session.getItem('sincra_temp_unit')).toBeNull();
      expect(session.getItem('unrelated_key')).toBe('keep');
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: origWindow,
        configurable: true,
      });
    }
  });
});

describe('SINCRA — Políticas Dinâmicas de Segurança (Níveis 1–4 e Lockdown)', () => {
  const provAdmin = makeActor({
    role: 'ADMIN_PROVINCIAL',
    scopeType: 'PROVINCE',
    scopeMode: 'SUBTREE',
    unidadeId: 'unit-luanda',
    scopeUnitId: 'unit-luanda',
    provinceIds: ['luanda'],
  });
  const opCazenga = makeActor({
    role: 'OPERADOR',
    scopeType: 'UNIT',
    scopeMode: 'EXACT',
    unidadeId: 'unit-cazenga',
    scopeUnitId: 'unit-cazenga',
    provinceIds: ['luanda'],
  });
  const audProv = makeActor({
    role: 'AUDITOR_PROVINCIAL',
    scopeType: 'PROVINCE',
    scopeMode: 'SUBTREE',
    unidadeId: 'unit-luanda',
    scopeUnitId: 'unit-luanda',
    provinceIds: ['luanda'],
  });

  it('nunca permite que o nível de segurança eleve o perfil base do utilizador', () => {
    const level4 = [
      makePolicy({
        id: 'unit_unit-cazenga',
        targetType: 'UNIT',
        targetId: 'unit-cazenga',
        level: 4,
        allowCrossUnitTransfers: true,
        allowCsvExport: true,
        allowPiiView: true,
        maxAssignableRole: 'ADMIN_PROVINCIAL',
      }),
    ];

    const opCaps = evaluateEffectiveCapabilities(opCazenga, SAMPLE_UNITS[2], level4);
    expect(opCaps.effectiveLevel).toBe(4);
    expect(opCaps.canRegisterMovementTypes.Abate).toBe(false);
    expect(opCaps.canManageUnitsInSector).toBe(false);
    expect(opCaps.canManageUsersInSector).toBe(false);

    const audCaps = evaluateEffectiveCapabilities(audProv, SAMPLE_UNITS[1], level4);
    expect(audCaps.canCreateAssets).toBe(false);
    expect(audCaps.canEditAssets).toBe(false);
    expect(audCaps.canManagePersonnel).toBe(false);
    expect(audCaps.canViewPii).toBe(false);
    expect(audCaps.canRegisterMovementTypes.Entrada).toBe(false);
    expect(audCaps.canRegisterMovementTypes.Devolução).toBe(false);
  });

  it('aplica precedência Unidade > Província e Lockdown congela toda a operação operacional', () => {
    const provLevel3 = makePolicy({
      id: 'prov_luanda',
      targetType: 'PROVINCE',
      targetId: 'luanda',
      level: 3,
      allowCrossUnitTransfers: true,
      allowCsvExport: true,
      lockdown: false,
    });
    const unitLockdown = makePolicy({
      id: 'unit_unit-cazenga',
      targetType: 'UNIT',
      targetId: 'unit-cazenga',
      level: 1,
      lockdown: true,
      lockdownReason: 'Extravio grave de armamento em investigação',
    });

    const resolved = resolveEffectiveSectorPolicy([provLevel3, unitLockdown], SAMPLE_UNITS[2]);
    expect(resolved.effectivePolicy?.id).toBe('unit_unit-cazenga');
    expect(resolved.isLockdown).toBe(true);

    const lockedCaps = evaluateEffectiveCapabilities(provAdmin, SAMPLE_UNITS[2], [provLevel3, unitLockdown]);
    expect(lockedCaps.isLockdown).toBe(true);
    expect(lockedCaps.canCreateAssets).toBe(false);
    expect(lockedCaps.canEditAssets).toBe(false);
    expect(lockedCaps.canManageUnitsInSector).toBe(false);
    expect(lockedCaps.canExportCsv).toBe(false);
    expect(lockedCaps.canViewPii).toBe(false);
    expect(lockedCaps.canRegisterMovementTypes.Devolução).toBe(false);
    expect(lockedCaps.canRegisterMovementTypes.Entrada).toBe(false);

    expect(
      canRegisterMovement(provAdmin, 'Devolução', true, SAMPLE_UNITS[2], SAMPLE_UNITS[2], [
        provLevel3,
        unitLockdown,
      ]).allowed
    ).toBe(false);

    // Painel Central (ADMIN_NACIONAL com bypass explícito) mantém autoridade para levantar lockdown
    const nacAdmin = makeActor({ role: 'ADMIN_NACIONAL', scopeType: 'NATIONAL', scopeMode: 'NATIONAL' });
    const centralCaps = evaluateEffectiveCapabilities(
      nacAdmin,
      SAMPLE_UNITS[2],
      [provLevel3, unitLockdown],
      { centralCommandBypass: true }
    );
    expect(centralCaps.canManageUnitsInSector).toBe(true);
    expect(centralCaps.canRegisterMovementTypes.Abate).toBe(true);
  });

  it('enforce Nível 1 (Contenção), Nível 2 (Operacional), Nível 3 (Transferências/CSV) e Nível 4 (Abate)', () => {
    const level1 = [makePolicy({ level: 1, allowCrossUnitTransfers: false, allowCsvExport: false, allowPiiView: false })];
    const caps1 = evaluateEffectiveCapabilities(provAdmin, SAMPLE_UNITS[1], level1);
    expect(caps1.canRegisterMovementTypes.Devolução).toBe(true);
    expect(caps1.canRegisterMovementTypes.Manutenção).toBe(true);
    expect(caps1.canRegisterMovementTypes.Entrada).toBe(false);
    expect(caps1.canRegisterMovementTypes.Atribuição).toBe(false);
    expect(caps1.canRegisterMovementTypes.Transferência).toBe(false);
    expect(caps1.canRegisterMovementTypes.Abate).toBe(false);
    expect(caps1.canCreateAssets).toBe(false);
    expect(caps1.canExportCsv).toBe(false);
    expect(caps1.canViewPii).toBe(false);
    expect(
      canRegisterMovement(provAdmin, 'Entrada', true, SAMPLE_UNITS[1], SAMPLE_UNITS[1], level1).allowed
    ).toBe(false);
    expect(
      canRegisterMovement(provAdmin, 'Devolução', true, SAMPLE_UNITS[1], SAMPLE_UNITS[1], level1).allowed
    ).toBe(true);

    const level2 = [makePolicy({ level: 2, allowCrossUnitTransfers: false, allowCsvExport: false })];
    const caps2 = evaluateEffectiveCapabilities(provAdmin, SAMPLE_UNITS[1], level2);
    expect(caps2.canRegisterMovementTypes.Entrada).toBe(true);
    expect(caps2.canRegisterMovementTypes.Atribuição).toBe(true);
    expect(caps2.canRegisterMovementTypes.Transferência).toBe(false);
    expect(caps2.canRegisterMovementTypes.Abate).toBe(false);
    expect(
      canRegisterMovement(provAdmin, 'Transferência', true, SAMPLE_UNITS[1], SAMPLE_UNITS[2], level2)
        .allowed
    ).toBe(false);

    const level3 = [makePolicy({ level: 3, allowCrossUnitTransfers: true, allowCsvExport: true })];
    const caps3 = evaluateEffectiveCapabilities(provAdmin, SAMPLE_UNITS[1], level3);
    expect(caps3.canRegisterMovementTypes.Transferência).toBe(true);
    expect(caps3.canExportCsv).toBe(true);
    expect(caps3.canRegisterMovementTypes.Abate).toBe(false);
    expect(
      canRegisterMovement(provAdmin, 'Transferência', true, SAMPLE_UNITS[1], SAMPLE_UNITS[2], level3)
        .allowed
    ).toBe(true);

    const level4 = [
      makePolicy({ level: 4, allowCrossUnitTransfers: true, allowCsvExport: true, requireDualCheckAbate: true }),
    ];
    const caps4 = evaluateEffectiveCapabilities(provAdmin, SAMPLE_UNITS[1], level4);
    expect(caps4.canRegisterMovementTypes.Abate).toBe(true);
    expect(caps4.requireDualCheckAbate).toBe(true);
    expect(isRoleWithinPolicyCeiling('ADMIN_PROVINCIAL', 'ADMIN_MUNICIPAL')).toBe(false);
    expect(isRoleWithinPolicyCeiling('OPERADOR', 'ADMIN_MUNICIPAL')).toBe(true);
  });
});

describe('SINCRA — Auditoria: Correcções Fail-Closed, Sessão, Multi-Aba e Fila de Contingência', () => {
  const createMockStorage = (initial: Record<string, string> = {}): Storage => {
    const data = new Map<string, string>(Object.entries(initial));
    return {
      get length() {
        return data.size;
      },
      clear: () => data.clear(),
      getItem: (k: string) => data.get(k) ?? null,
      key: (i: number) => Array.from(data.keys())[i] ?? null,
      removeItem: (k: string) => {
        data.delete(k);
      },
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
    };
  };

  it('Cenários 8–11: preserva IndexedDB e aborta troca ao Painel Central em timeout, erro, offline e conta bloqueada com pendentes', async () => {
    // Cenário 8: Timeout em waitForPendingWrites com abortBeforeSignOutOnSyncFailure=true bloqueia Painel Central e NÃO limpa IndexedDB
    let clearedOnTimeout = false;
    let signedOutOnTimeout = false;
    const resTimeout = await executeSessionIsolationPipeline(
      {
        isOnline: true,
        waitForPendingWrites: () => new Promise<void>(() => {}),
        signOutAuth: async () => {
          signedOutOnTimeout = true;
        },
        terminateFirestore: async () => {},
        clearFirestorePersistence: async () => {
          clearedOnTimeout = true;
        },
        deleteFirebaseApp: async () => {},
        clearResidualBrowserCaches: () => {},
      },
      { timeoutMs: 15, abortBeforeSignOutOnSyncFailure: true }
    );
    expect(resTimeout.flushedPendingWrites).toBe(false);
    expect(resTimeout.abortedBeforeSignOut).toBe(true);
    expect(resTimeout.abortedReason).toBe('SYNC_FAILED_OR_TIMEOUT');
    expect(signedOutOnTimeout).toBe(false);
    expect(clearedOnTimeout).toBe(false);
    expect(resTimeout.clearedLocalPersistence).toBe(false);

    // Cenário 9: Erro explícito de sincronização NÃO limpa IndexedDB (mesmo no signOut)
    let clearedOnErr = false;
    const resFlushErr = await executeSessionIsolationPipeline({
      isOnline: true,
      waitForPendingWrites: async () => {
        throw new Error('network error');
      },
      signOutAuth: async () => {},
      terminateFirestore: async () => {},
      clearFirestorePersistence: async () => {
        clearedOnErr = true;
      },
      deleteFirebaseApp: async () => {},
      clearResidualBrowserCaches: () => {},
    });
    expect(resFlushErr.flushedPendingWrites).toBe(false);
    expect(resFlushErr.clearedLocalPersistence).toBe(false);
    expect(resFlushErr.abortedReason).toBe('SYNC_FAILED_OR_TIMEOUT');
    expect(clearedOnErr).toBe(false);

    // Cenário 10: Logout offline salta flush, NÃO apaga IndexedDB e sinaliza OFFLINE_PENDING_WRITES
    let flushCalledOffline = false;
    let clearedOffline = false;
    const resOfflineLogout = await executeSessionIsolationPipeline(
      {
        isOnline: false,
        waitForPendingWrites: async () => {
          flushCalledOffline = true;
        },
        signOutAuth: async () => {},
        terminateFirestore: async () => {},
        clearFirestorePersistence: async () => {
          clearedOffline = true;
        },
        deleteFirebaseApp: async () => {},
        clearResidualBrowserCaches: () => {},
      },
      { flushPendingOnline: true, hasPendingWrites: true }
    );
    expect(flushCalledOffline).toBe(false);
    expect(clearedOffline).toBe(false);
    expect(resOfflineLogout.clearedLocalPersistence).toBe(false);
    expect(resOfflineLogout.abortedReason).toBe('OFFLINE_PENDING_WRITES');

    // Cenário 11: Conta bloqueada com pendentes locais preserva IndexedDB sem limpeza silenciosa
    let clearedOnBlockedWithPending = false;
    const resBlockedPending = await executeSessionIsolationPipeline(
      {
        isOnline: true,
        waitForPendingWrites: async () => {},
        signOutAuth: async () => {},
        terminateFirestore: async () => {},
        clearFirestorePersistence: async () => {
          clearedOnBlockedWithPending = true;
        },
        deleteFirebaseApp: async () => {},
        clearResidualBrowserCaches: () => {},
      },
      { flushPendingOnline: false, hasPendingWrites: true, allowPurgeWithoutFlush: false }
    );
    expect(resBlockedPending.clearedLocalPersistence).toBe(false);
    expect(resBlockedPending.abortedReason).toBe('OFFLINE_PENDING_WRITES');
    expect(clearedOnBlockedWithPending).toBe(false);

    // Multi-aba impede clearIndexedDbPersistence -> clearedLocalPersistence=false sem bloquear deleteApp
    let appDeletedOnLock = false;
    const resMultiTabLock = await executeSessionIsolationPipeline({
      isOnline: true,
      waitForPendingWrites: async () => {},
      signOutAuth: async () => {},
      terminateFirestore: async () => {},
      clearFirestorePersistence: async () => {
        throw new Error('failed-precondition: another tab active');
      },
      deleteFirebaseApp: async () => {
        appDeletedOnLock = true;
      },
      clearResidualBrowserCaches: () => {},
    });
    expect(resMultiTabLock.flushedPendingWrites).toBe(true);
    expect(resMultiTabLock.clearedLocalPersistence).toBe(false);
    expect(resMultiTabLock.abortedReason).toBe('MULTI_TAB_PERSISTENCE_LOCKED');
    expect(appDeletedOnLock).toBe(true);
  });

  it('Cenários 1–7: aplica fail-closed em política ausente/corrompida, dupla verificação Abate e transferências simétricas', () => {
    const provAdmin = makeActor({
      role: 'ADMIN_PROVINCIAL',
      scopeType: 'PROVINCE',
      scopeMode: 'SUBTREE',
      unidadeId: 'unit-luanda',
      scopeUnitId: 'unit-luanda',
      provinceIds: ['luanda'],
    });
    const nacAdmin = makeActor({
      role: 'ADMIN_NACIONAL',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      unidadeId: 'unit-nac',
      scopeUnitId: 'unit-nac',
      provinceIds: ['luanda'],
    });

    // Cenários 1–3: Política ausente bloqueia Transferência, Abate e exportação CSV (permite apenas operações locais de Nível 2)
    const defaultCaps = evaluateEffectiveCapabilities(provAdmin, SAMPLE_UNITS[1], []);
    expect(defaultCaps.isDefaultPolicy).toBe(true);
    expect(defaultCaps.effectiveLevel).toBe(2);
    expect(defaultCaps.canRegisterMovementTypes.Entrada).toBe(true);
    expect(defaultCaps.canRegisterMovementTypes.Atribuição).toBe(true);
    expect(defaultCaps.canRegisterMovementTypes.Transferência).toBe(false);
    expect(defaultCaps.canRegisterMovementTypes.Abate).toBe(false);
    expect(defaultCaps.canExportCsv).toBe(false);
    expect(
      canRegisterMovement(provAdmin, 'Transferência', true, SAMPLE_UNITS[1], SAMPLE_UNITS[2], []).allowed
    ).toBe(false);
    expect(
      canRegisterMovement(provAdmin, 'Abate', true, SAMPLE_UNITS[1], SAMPLE_UNITS[1], []).allowed
    ).toBe(false);
    expect(
      canRegisterMovement(nacAdmin, 'Abate', true, SAMPLE_UNITS[1], SAMPLE_UNITS[1], []).allowed
    ).toBe(false);

    // Cenário 4: Política corrompida em mapPolicyDoc falha fechado para Nível 1 com invalidPolicy=true
    const corrupted = mapPolicyDoc('unit_unit-cazenga', { level: 'CORROMPIDO', lockdown: 'sim' }, CONFIRMED);
    expect(corrupted.invalidPolicy).toBe(true);
    expect(corrupted.level).toBe(1);
    expect(corrupted.allowCrossUnitTransfers).toBe(false);
    expect(corrupted.allowCsvExport).toBe(false);
    const corruptedCaps = evaluateEffectiveCapabilities(provAdmin, SAMPLE_UNITS[2], [corrupted]);
    expect(corruptedCaps.hasInvalidPolicy).toBe(true);
    expect(corruptedCaps.effectiveLevel).toBe(1);
    expect(corruptedCaps.canCreateAssets).toBe(false);
    expect(corruptedCaps.canExportCsv).toBe(false);
    expect(corruptedCaps.canRegisterMovementTypes.Transferência).toBe(false);
    expect(corruptedCaps.canRegisterMovementTypes.Abate).toBe(false);

    // Cenário 5: Nível 4 com requireDualCheckAbate=false não autoriza Abate
    const level4NoDual = [
      makePolicy({
        id: 'unit_unit-luanda',
        targetType: 'UNIT',
        targetId: 'unit-luanda',
        level: 4,
        requireDualCheckAbate: false,
      }),
    ];
    expect(
      evaluateEffectiveCapabilities(provAdmin, SAMPLE_UNITS[1], level4NoDual).canRegisterMovementTypes.Abate
    ).toBe(false);

    // Cenário 6: Transferência assimétrica (Origem Nível 3, Destino Nível 3 sem allowCrossUnitTransfers) -> bloqueada
    const asymTransferPolicies: SecurityPolicy[] = [
      makePolicy({
        id: 'unit_unit-luanda',
        targetType: 'UNIT',
        targetId: 'unit-luanda',
        level: 3,
        allowCrossUnitTransfers: true,
      }),
      makePolicy({
        id: 'unit_unit-cazenga',
        targetType: 'UNIT',
        targetId: 'unit-cazenga',
        level: 3,
        allowCrossUnitTransfers: false,
      }),
    ];
    expect(
      canRegisterMovement(provAdmin, 'Transferência', true, SAMPLE_UNITS[1], SAMPLE_UNITS[2], asymTransferPolicies)
        .allowed
    ).toBe(false);

    // Cenário 7: Lockdown na origem OU no destino bloqueia transferência
    const destLockPolicies: SecurityPolicy[] = [
      makePolicy({
        id: 'unit_unit-luanda',
        targetType: 'UNIT',
        targetId: 'unit-luanda',
        level: 3,
        allowCrossUnitTransfers: true,
        lockdown: false,
      }),
      makePolicy({
        id: 'unit_unit-cazenga',
        targetType: 'UNIT',
        targetId: 'unit-cazenga',
        level: 3,
        allowCrossUnitTransfers: true,
        lockdown: true,
        lockdownReason: 'Lockdown no destino',
      }),
    ];
    expect(
      canRegisterMovement(provAdmin, 'Transferência', true, SAMPLE_UNITS[1], SAMPLE_UNITS[2], destLockPolicies)
        .allowed
    ).toBe(false);
    expect(
      canRegisterMovement(nacAdmin, 'Transferência', true, SAMPLE_UNITS[1], SAMPLE_UNITS[2], destLockPolicies)
        .allowed
    ).toBe(false);

    // Em Nível 1 (canViewPii=false), até ADMIN_PROVINCIAL recebe PII mascarado e CSV bloqueado
    const capsLevel1 = evaluateEffectiveCapabilities(provAdmin, SAMPLE_UNITS[2], [
      makePolicy({
        id: 'unit_unit-cazenga',
        targetType: 'UNIT',
        targetId: 'unit-cazenga',
        level: 1,
        allowPiiView: false,
        allowCsvExport: false,
      }),
    ]);
    expect(capsLevel1.canViewPii).toBe(false);
    expect(capsLevel1.canExportCsv).toBe(false);
    expect(maskPersonName('Subinspector Paulo', provAdmin.role, capsLevel1.canViewPii)).toBe(
      REDACTED_NAME
    );
  });

  it('Cenário 12: coordenação multi-aba impede troca de conta durante sessão activa/isolamento pendente', () => {
    const sharedStorage = createMockStorage();

    // Aba 1 autentica utilizador A
    markTabSessionActive('uid-a', { storage: sharedStorage, tabId: 'tab-1', now: () => 1000 });
    expect(
      canSwitchAccountInBrowser('uid-b', { storage: sharedStorage, tabId: 'tab-2', now: () => 2000 }).allowed
    ).toBe(false);

    // Aba 1 inicia isolamento -> Aba 2 continua bloqueada para uid-b
    markIsolationStarted('uid-a', { storage: sharedStorage, tabId: 'tab-1', now: () => 2500 });
    expect(
      canSwitchAccountInBrowser('uid-b', { storage: sharedStorage, tabId: 'tab-2', now: () => 3000 }).allowed
    ).toBe(false);

    // Se limpeza falhou/offline, grava lock persistente -> uid-b continua bloqueado, mesmo uid-a pode retomar para sincronizar
    markIsolationCompleted(false, 'uid-a', 'OFFLINE_PENDING_WRITES', {
      storage: sharedStorage,
      tabId: 'tab-1',
      now: () => 3500,
    });
    expect(
      canSwitchAccountInBrowser('uid-b', { storage: sharedStorage, tabId: 'tab-2', now: () => 4000 }).allowed
    ).toBe(false);
    expect(
      canSwitchAccountInBrowser('uid-a', { storage: sharedStorage, tabId: 'tab-2', now: () => 4000 }).allowed
    ).toBe(true);

    // Após sincronização online e limpeza bem sucedida, lock é removido e uid-b é permitido
    markIsolationCompleted(true, 'uid-a', null, {
      storage: sharedStorage,
      tabId: 'tab-1',
      now: () => 5000,
    });
    releaseTabSession('uid-a', { storage: sharedStorage, tabId: 'tab-1', now: () => 5001 });
    expect(
      canSwitchAccountInBrowser('uid-b', { storage: sharedStorage, tabId: 'tab-2', now: () => 5100 }).allowed
    ).toBe(true);
  });

  it('Cenários 13–15: fila de contingência isolada por UID, bloqueio definitivo pós-Lockdown e recuperação pós-reinício', () => {
    const persistentStorage = createMockStorage();

    // Enfileira movimento offline para uid-op1 (PII minimizado: sem nome completo do recebedor/operador)
    enqueueContingencyEntry(
      {
        id: 'mov-off-1',
        uid: 'uid-op1',
        unidadeOrigem: 'unit-cazenga',
        timestamp: '2026-12-05T10:00:00.000Z',
        payload: {
          kind: 'MOVEMENT',
          tipo: 'Atribuição',
          bemId: 'bem-1',
          bemNumeroSerie: 'SN-001',
          unidadeDestinoId: 'unit-cazenga',
          responsavelRecebedorId: 'pers-1',
          docReferencia: 'GUIA-OFF-1',
          observacoes: 'Registo offline',
          estadoBemResultante: 'Atribuído',
        },
        status: 'PRESERVED_UNSYNCED',
        motivoRejeicao: null,
      },
      persistentStorage
    );

    // Deduplicação impede duplicar operação idêntica
    enqueueContingencyEntry(
      {
        id: 'mov-off-1-dup',
        uid: 'uid-op1',
        unidadeOrigem: 'unit-cazenga',
        timestamp: '2026-12-05T10:00:05.000Z',
        payload: {
          kind: 'MOVEMENT',
          tipo: 'Atribuição',
          bemId: 'bem-1',
          bemNumeroSerie: 'SN-001',
          unidadeDestinoId: 'unit-cazenga',
          responsavelRecebedorId: 'pers-1',
          docReferencia: 'GUIA-OFF-1',
          observacoes: 'Registo offline',
          estadoBemResultante: 'Atribuído',
        },
        status: 'PRESERVED_UNSYNCED',
        motivoRejeicao: null,
      },
      persistentStorage
    );

    // Cenário 13: Isolamento estrito por UID e preservação perante clearSincraBrowserStorageCaches
    expect(readContingencyQueue('uid-op1', persistentStorage)).toHaveLength(1);
    expect(readContingencyQueue('uid-op2', persistentStorage)).toHaveLength(0);
    expect(hasPendingContingencyForUid('uid-op1', persistentStorage)).toBe(true);
    expect(hasPendingContingencyForUid('uid-op2', persistentStorage)).toBe(false);

    const rawSerialized = persistentStorage.getItem(`${CONTINGENCY_KEY_PREFIX}uid-op1`) ?? '';
    expect(rawSerialized).not.toContain('responsavelRecebedorNome');

    // Simula clearSincraBrowserStorageCaches com window mockado -> mantém fila de contingência intacta
    const origWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: persistentStorage, sessionStorage: createMockStorage() },
      configurable: true,
    });
    try {
      clearSincraBrowserStorageCaches();
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: origWindow,
        configurable: true,
      });
    }
    expect(readContingencyQueue('uid-op1', persistentStorage)).toHaveLength(1);

    // Cenário 14: Após rejeição por Lockdown, entrada fica bloqueada para auto-replay e não é apagada nem rebaixada
    const rejected = markContingencyRejected(
      'uid-op1',
      'mov-off-1',
      'REJECTED_LOCKDOWN',
      'Sector em Lockdown durante reconexão.',
      persistentStorage
    );
    expect(rejected?.lockedForAutoReplay).toBe(true);
    expect(rejected?.status).toBe('REJECTED_LOCKDOWN');
    expect(hasPendingContingencyForUid('uid-op1', persistentStorage)).toBe(false);

    // removeSyncedContingencyEntry nunca elimina entradas REJECTED_LOCKDOWN (apenas auditoria humana)
    removeSyncedContingencyEntry('uid-op1', 'mov-off-1', persistentStorage);
    expect(readContingencyQueue('uid-op1', persistentStorage)).toHaveLength(1);

    // Tentativa de marcar novamente como PENDING_SYNC não rebaixa lockedForAutoReplay
    enqueueContingencyEntry(
      {
        id: 'mov-off-1',
        uid: 'uid-op1',
        unidadeOrigem: 'unit-cazenga',
        timestamp: '2026-12-05T10:05:00.000Z',
        payload: {
          kind: 'MOVEMENT',
          tipo: 'Atribuição',
          bemId: 'bem-1',
          bemNumeroSerie: 'SN-001',
          unidadeDestinoId: 'unit-cazenga',
          responsavelRecebedorId: 'pers-1',
          docReferencia: 'GUIA-OFF-1',
          observacoes: 'Tentativa reenvio',
          estadoBemResultante: 'Atribuído',
        },
        status: 'PENDING_SYNC',
        motivoRejeicao: null,
      },
      persistentStorage
    );
    expect(readContingencyQueue('uid-op1', persistentStorage)[0]?.status).toBe('REJECTED_LOCKDOWN');

    // Cenário 15: Simula reinício do browser (leitura fresca do mesmo storage persistente) e dispensa apenas após análise
    const afterRestart = readContingencyQueue('uid-op1', persistentStorage);
    expect(afterRestart).toHaveLength(1);
    expect(afterRestart[0].id).toBe('mov-off-1');

    // preservePendingMovementsToContingency também preserva movimentos com syncMeta.hasPendingWrites
    const preservedList = preservePendingMovementsToContingency(
      'uid-op1',
      [
        {
          id: 'mov-off-2',
          tipo: 'Devolução',
          dataHora: '2026-12-05T10:10:00.000Z',
          bemId: 'bem-2',
          bemNumeroSerie: 'SN-002',
          unidadeOrigemId: 'unit-cazenga',
          unidadeDestinoId: 'unit-cazenga',
          responsavelRecebedorId: null,
          responsavelRecebedorNome: 'Arrecadação',
          responsavelRecebedorCargo: '',
          registadoPorUid: 'uid-op1',
          registadoPorNome: 'Operador 1',
          docReferencia: 'DEV-02',
          observacoes: '',
          estadoBemResultante: 'Em Arrecadação',
          createdAt: '2026-12-05T10:10:00.000Z',
          syncMeta: PENDING,
        },
      ],
      persistentStorage
    );
    expect(preservedList.some((e) => e.id === 'mov-off-2' && e.status === 'PRESERVED_UNSYNCED')).toBe(
      true
    );

    // dismissAnalyzedContingencyEntry só remove entradas lockedForAutoReplay, nunca pendentes
    dismissAnalyzedContingencyEntry('uid-op1', 'mov-off-2', persistentStorage);
    expect(readContingencyQueue('uid-op1', persistentStorage).some((e) => e.id === 'mov-off-2')).toBe(
      true
    );
    dismissAnalyzedContingencyEntry('uid-op1', 'mov-off-1', persistentStorage);
    expect(readContingencyQueue('uid-op1', persistentStorage).some((e) => e.id === 'mov-off-1')).toBe(
      false
    );
  });
});

describe('SINCRA — Modo Sentinela (PIN de Turno) e Resumo Anónimo Pré-Login', () => {
  it('rejeita PINs triviais, armazena apenas hash com salt e bloqueia após 3 tentativas falhadas', async () => {
    expect(validateShiftPinFormat('1234').valid).toBe(false);
    expect(validateShiftPinFormat('123456').valid).toBe(false);
    expect(validateShiftPinFormat('111111').valid).toBe(false);
    expect(validateShiftPinFormat('112211').valid).toBe(false);
    expect(validateShiftPinFormat('482915').valid).toBe(true);

    const storeData = new Map<string, string>();
    const sessionMock = {
      getItem: (k: string) => storeData.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeData.set(k, v);
      },
      removeItem: (k: string) => {
        storeData.delete(k);
      },
    };

    await configureAndLockSentinel('uid-sentinel-1', '482915', true, sessionMock);
    const storedRaw = [...storeData.values()].join(' ');
    expect(storedRaw).not.toContain('482915');
    expect(readSentinelLockState('uid-sentinel-1', sessionMock)?.locked).toBe(true);

    const fail1 = await verifySentinelPin('uid-sentinel-1', '904123', sessionMock);
    expect(fail1.ok).toBe(false);
    expect(fail1.lockedOut).toBe(false);
    expect(fail1.attemptsRemaining).toBe(2);

    const fail2 = await verifySentinelPin('uid-sentinel-1', '904124', sessionMock);
    expect(fail2.ok).toBe(false);
    expect(fail2.lockedOut).toBe(false);
    expect(fail2.attemptsRemaining).toBe(1);

    const fail3 = await verifySentinelPin('uid-sentinel-1', '904125', sessionMock);
    expect(fail3.ok).toBe(false);
    expect(fail3.lockedOut).toBe(true);
    expect(fail3.attemptsRemaining).toBe(0);
    expect(readSentinelLockState('uid-sentinel-1', sessionMock)).toBeNull();

    // Novo ciclo: desbloqueio válido limpa falhas e destrava
    await configureAndLockSentinel('uid-sentinel-1', '739104', true, sessionMock);
    const okUnlock = await verifySentinelPin('uid-sentinel-1', '739104', sessionMock);
    expect(okUnlock.ok).toBe(true);
    expect(okUnlock.lockedOut).toBe(false);
    expect(readSentinelLockState('uid-sentinel-1', sessionMock)?.locked).toBe(false);

    clearSentinelLockState('uid-sentinel-1', sessionMock);
    expect(readSentinelLockState('uid-sentinel-1', sessionMock)).toBeNull();
  });

  it('resume contingência pré-login por contagem agregada sem expor UID nem PII', () => {
    const storeData = new Map<string, string>();
    const storageMock = {
      get length() {
        return storeData.size;
      },
      key: (idx: number) => Array.from(storeData.keys())[idx] ?? null,
      getItem: (k: string) => storeData.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeData.set(k, v);
      },
      removeItem: (k: string) => {
        storeData.delete(k);
      },
    };

    enqueueContingencyEntry(
      {
        id: 'mov-pre-1',
        uid: 'uid-secreto-1',
        unidadeOrigem: 'unit-secreta',
        timestamp: '2026-12-10T10:00:00.000Z',
        payload: {
          kind: 'MOVEMENT',
          tipo: 'Atribuição',
          bemId: 'bem-1',
          bemNumeroSerie: 'SN-CONFIDENCIAL',
          unidadeDestinoId: 'unit-secreta',
          responsavelRecebedorId: 'pers-1',
          docReferencia: 'GUIA-99',
          observacoes: '',
          estadoBemResultante: 'Atribuído',
        },
        status: 'PRESERVED_UNSYNCED',
        motivoRejeicao: null,
      },
      storageMock
    );
    enqueueContingencyEntry(
      {
        id: 'mov-pre-2',
        uid: 'uid-secreto-2',
        unidadeOrigem: 'unit-secreta-2',
        timestamp: '2026-12-10T10:01:00.000Z',
        payload: {
          kind: 'MOVEMENT',
          tipo: 'Transferência',
          bemId: 'bem-2',
          bemNumeroSerie: 'SN-2',
          unidadeDestinoId: 'unit-3',
          responsavelRecebedorId: null,
          docReferencia: 'GUIA-100',
          observacoes: '',
          estadoBemResultante: 'Em Arrecadação',
        },
        status: 'REJECTED_LOCKDOWN',
        motivoRejeicao: 'Lockdown',
      },
      storageMock
    );

    const summary = inspectTerminalContingencySummary(storageMock);
    expect(summary).toEqual({
      hasPending: true,
      pendingCount: 1,
      lockedRejectedCount: 1,
    });
    expect(JSON.stringify(summary)).not.toContain('uid-secreto');
    expect(JSON.stringify(summary)).not.toContain('SN-CONFIDENCIAL');
  });
});

describe('SINCRA — Actualização Silenciosa PWA (Janelas Seguras & Anti-Loop)', () => {
  it('aplica actualização apenas em janelas seguras sem interromper escrita nem edição activa', () => {
    expect(
      evaluateSafeSwapDecision({
        isOnline: false,
        hasPendingWrites: false,
        isIdleSurface: true,
        isUserEditing: false,
        hasOpenDialog: false,
        withinBootGrace: true,
      })
    ).toBe('WAIT_OFFLINE');

    expect(
      evaluateSafeSwapDecision({
        isOnline: true,
        hasPendingWrites: true,
        isIdleSurface: true,
        isUserEditing: false,
        hasOpenDialog: false,
        withinBootGrace: true,
      })
    ).toBe('WAIT_PENDING_WRITES');

    expect(
      evaluateSafeSwapDecision({
        isOnline: true,
        hasPendingWrites: false,
        isIdleSurface: false,
        isUserEditing: true,
        hasOpenDialog: false,
        withinBootGrace: false,
      })
    ).toBe('DEFER_ACTIVE_WORK');

    expect(
      evaluateSafeSwapDecision({
        isOnline: true,
        hasPendingWrites: false,
        isIdleSurface: true,
        isUserEditing: false,
        hasOpenDialog: false,
        withinBootGrace: false,
      })
    ).toBe('APPLY_NOW');

    expect(
      evaluateSafeSwapDecision({
        isOnline: true,
        hasPendingWrites: false,
        isIdleSurface: false,
        isUserEditing: false,
        hasOpenDialog: false,
        withinBootGrace: false,
        resumedAfterIdle: true,
      })
    ).toBe('APPLY_NOW');
  });

  it('recupera de ChunkLoadError apenas online, sem pendentes e respeitando cooldown anti-loop', () => {
    expect(
      shouldTriggerChunkRecovery({
        message: 'Failed to fetch dynamically imported module: /assets/index-old.js',
        isOnline: true,
        hasPendingWrites: false,
        lastReloadAt: null,
        now: 100_000,
      })
    ).toBe(true);

    expect(
      shouldTriggerChunkRecovery({
        message: 'Failed to fetch dynamically imported module: /assets/index-old.js',
        isOnline: true,
        hasPendingWrites: false,
        lastReloadAt: 90_000,
        now: 100_000,
      })
    ).toBe(false);

    expect(
      shouldTriggerChunkRecovery({
        message: 'Failed to fetch dynamically imported module: /assets/index-old.js',
        isOnline: true,
        hasPendingWrites: true,
        lastReloadAt: null,
        now: 100_000,
      })
    ).toBe(false);
  });
});

describe('SINCRA — Auditoria Pós-Implementação (SW, Offline, Multi-Aba, Alojamentos e Pipeline)', () => {
  const createMockStorage = (initial: Record<string, string> = {}): Storage => {
    const data = new Map<string, string>(Object.entries(initial));
    return {
      get length() {
        return data.size;
      },
      clear: () => data.clear(),
      getItem: (k: string) => data.get(k) ?? null,
      key: (i: number) => Array.from(data.keys())[i] ?? null,
      removeItem: (k: string) => {
        data.delete(k);
      },
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
    };
  };

  it('Cenários Offline e Persistência: bloqueia swap com movimentos pendentes, sem rede, na reconexão e após reinício sem perda de fila', async () => {
    const persistentStorage = createMockStorage();
    const uid = 'uid-aud-offline';

    // 1. Movimento registado offline entra na fila persistente por UID
    enqueueContingencyEntry(
      {
        id: 'mov-aud-1',
        uid,
        unidadeOrigem: 'unit-luanda',
        timestamp: '2026-12-10T16:00:00.000Z',
        payload: {
          kind: 'MOVEMENT',
          tipo: 'Atribuição',
          bemId: 'bem-aud-1',
          bemNumeroSerie: 'SN-AUD-01',
          unidadeDestinoId: 'unit-luanda',
          responsavelRecebedorId: 'pers-1',
          docReferencia: 'GUIA-AUD-1',
          observacoes: 'Registo offline antes de update',
          estadoBemResultante: 'Atribuído',
        },
        status: 'PRESERVED_UNSYNCED',
        motivoRejeicao: null,
      },
      persistentStorage
    );

    // 2. Actualização sem ligação à Internet -> WAIT_OFFLINE
    expect(
      evaluateSafeSwapDecision({
        isOnline: false,
        hasPendingWrites: hasPendingContingencyForUid(uid, persistentStorage),
        isIdleSurface: true,
        isUserEditing: false,
        hasOpenDialog: false,
        withinBootGrace: true,
      })
    ).toBe('WAIT_OFFLINE');

    // 3. Regresso à rede durante gravação pendente -> continua WAIT_PENDING_WRITES
    expect(
      evaluateSafeSwapDecision({
        isOnline: true,
        hasPendingWrites: hasPendingContingencyForUid(uid, persistentStorage),
        isIdleSurface: true,
        isUserEditing: false,
        hasOpenDialog: false,
        withinBootGrace: true,
      })
    ).toBe('WAIT_PENDING_WRITES');

    // 4. Fecho e reabertura da PWA + reinício do navegador: dados persistem e resumo pré-login sinaliza pendência
    const reloadedQueue = readContingencyQueue(uid, persistentStorage);
    expect(reloadedQueue).toHaveLength(1);
    expect(reloadedQueue[0].id).toBe('mov-aud-1');
    expect(inspectTerminalContingencySummary(persistentStorage).hasPending).toBe(true);

    // 5. Isolamento em modo offline também não elimina fila pendente nem limpa IndexedDB
    const isolation = await executeSessionIsolationPipeline(
      {
        isOnline: false,
        waitForPendingWrites: async () => undefined,
        signOutAuth: async () => undefined,
        terminateFirestore: async () => undefined,
        clearFirestorePersistence: async () => {
          throw new Error('Proibido limpar persistência com fila offline');
        },
        deleteFirebaseApp: async () => undefined,
        clearResidualBrowserCaches: () => undefined,
      },
      {
        flushPendingOnline: true,
        hasPendingWrites: true,
      }
    );
    expect(isolation.clearedLocalPersistence).toBe(false);
    expect(isolation.abortedReason).toBe('OFFLINE_PENDING_WRITES');
    expect(readContingencyQueue(uid, persistentStorage)).toHaveLength(1);

    // 6. Mudança de versão com formulário aberto / edição ou diálogo modal aberto -> DEFER_ACTIVE_WORK
    expect(
      evaluateSafeSwapDecision({
        isOnline: true,
        hasPendingWrites: false,
        isIdleSurface: false,
        isUserEditing: true,
        hasOpenDialog: false,
        withinBootGrace: true,
      })
    ).toBe('DEFER_ACTIVE_WORK');
    expect(
      evaluateSafeSwapDecision({
        isOnline: true,
        hasPendingWrites: false,
        isIdleSurface: false,
        isUserEditing: false,
        hasOpenDialog: true,
        withinBootGrace: true,
      })
    ).toBe('DEFER_ACTIVE_WORK');

    // 7. Só após conclusão da escrita (fila limpa) e em janela segura -> APPLY_NOW
    removeSyncedContingencyEntry(uid, 'mov-aud-1', persistentStorage);
    expect(hasPendingContingencyForUid(uid, persistentStorage)).toBe(false);
    expect(
      evaluateSafeSwapDecision({
        isOnline: true,
        hasPendingWrites: false,
        isIdleSurface: true,
        isUserEditing: false,
        hasOpenDialog: false,
        withinBootGrace: false,
      })
    ).toBe('APPLY_NOW');
  });

  it('Cenário Duas Abas Simultâneas: coordenação de sessão isola contas, enquanto liveUpdater não coordena SKIP_WAITING entre abas', () => {
    const sharedStorage = createMockStorage();

    // Aba A tem sessão activa do utilizador 1
    markTabSessionActive('uid-tab-a', {
      storage: sharedStorage,
      now: () => 1000,
      tabId: 'tab-A',
    });

    // Aba B tenta autenticar outro utilizador enquanto Aba A está viva
    const switchBlocked = canSwitchAccountInBrowser('uid-tab-b', {
      storage: sharedStorage,
      now: () => 2000,
      tabId: 'tab-B',
    });
    expect(switchBlocked.allowed).toBe(false);

    // Aba A inicia isolamento; Aba B continua bloqueada até conclusão
    markIsolationStarted('uid-tab-a', {
      storage: sharedStorage,
      now: () => 2500,
      tabId: 'tab-A',
    });
    expect(
      canSwitchAccountInBrowser('uid-tab-b', {
        storage: sharedStorage,
        now: () => 3000,
        tabId: 'tab-B',
      }).allowed
    ).toBe(false);

    // Aba A falha flush e aborta limpeza; Aba B fica bloqueada por cache pendente
    markIsolationCompleted(false, 'uid-tab-a', 'SYNC_FAILED_OR_TIMEOUT', {
      storage: sharedStorage,
      now: () => 3500,
      tabId: 'tab-A',
    });
    expect(
      canSwitchAccountInBrowser('uid-tab-b', {
        storage: sharedStorage,
        now: () => 4000,
        tabId: 'tab-B',
      }).allowed
    ).toBe(false);

    // Verifica que liveUpdater.ts ainda não consulta estado de edição de outras abas antes de SKIP_WAITING
    const liveUpdaterSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/pwa/liveUpdater.ts'),
      'utf8'
    );
    expect(liveUpdaterSrc).not.toContain('BroadcastChannel');
  });

  it('Auditoria de Alojamentos e Pipeline: valida dist/sw.js (se gerado) e regista comportamento de firebase.json, render.yaml e workflow', () => {
    const firebaseJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'firebase.json'), 'utf8')
    ) as {
      hosting?: { headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }> };
    };
    const renderYaml = fs.readFileSync(path.resolve(process.cwd(), 'render.yaml'), 'utf8');
    const workflowYml = fs.readFileSync(
      path.resolve(process.cwd(), '.github/workflows/firebase-deploy.yml'),
      'utf8'
    );

    // render.yaml define no-cache para ficheiros críticos e immutable para /assets/*
    expect(renderYaml).toContain('path: /version.json');
    expect(renderYaml).toContain('Cache-Control');
    expect(renderYaml).toContain('public, max-age=31536000, immutable');

    // firebase.json tem /assets/** immutable, mas a regra actual '/@(index.html|...)' NÃO inclui '/' explicitamente
    const sources = (firebaseJson.hosting?.headers ?? []).map((h) => h.source);
    expect(sources.some((s) => s.includes('version.json'))).toBe(true);
    expect(sources).not.toContain('/');

    // Workflow actual ignora silenciosamente se RENDER_DEPLOY_HOOK_URL faltar e não faz polling do estado do deploy no Render
    expect(workflowYml).toContain('RENDER_DEPLOY_HOOK_URL');
    expect(workflowYml).toContain('passo ignorado');

    // Se dist/sw.js existir, confirma cleanupOutdatedCaches, clientsClaim e exclusão de /version.json
    const swPath = path.resolve(process.cwd(), 'dist/sw.js');
    if (fs.existsSync(swPath)) {
      const swContent = fs.readFileSync(swPath, 'utf8');
      expect(swContent).toContain('SKIP_WAITING');
      expect(swContent).toContain('clientsClaim');
      expect(swContent).toContain('cleanupOutdatedCaches');
      expect(swContent).toContain('version');
    }
  });

  it('Execução DOM real do liveUpdater: bloqueia em edição/diálogo, reage a visibilitychange/online e aplica cooldown de ChunkLoadError', async () => {
    swReloadMock.mockClear();
    swUpdateMock.mockClear();

    const listeners: Record<string, Array<(e?: unknown) => void>> = {};
    const docListeners: Record<string, Array<(e?: unknown) => void>> = {};
    let activeTag = 'INPUT';
    let modalOpen = false;
    let visState: 'visible' | 'hidden' = 'visible';
    let online = true;
    const sessStore = createMockStorage();
    const localStore = createMockStorage();

    const origWin = globalThis.window;
    const origDoc = globalThis.document;
    const origNav = globalThis.navigator;
    const origFetch = globalThis.fetch;

    Object.defineProperty(globalThis, 'navigator', {
      value: { get onLine() { return online; } },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: {
        get visibilityState() { return visState; },
        get activeElement() { return { tagName: activeTag, isContentEditable: false }; },
        querySelector: (sel: string) => (modalOpen && sel.includes('dialog') ? {} : null),
        addEventListener: (ev: string, fn: (e?: unknown) => void) => {
          docListeners[ev] = [...(docListeners[ev] ?? []), fn];
        },
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: localStore,
        sessionStorage: sessStore,
        location: { reload: vi.fn() },
        addEventListener: (ev: string, fn: (e?: unknown) => void) => {
          listeners[ev] = [...(listeners[ev] ?? []), fn];
        },
        setInterval: () => 1,
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'fetch', {
      value: vi.fn(async () => ({ ok: true, json: async () => ({ version: 'test-v1' }) })),
      configurable: true,
    });

    try {
      setLiveUpdateSafetyProvider({
        hasPendingWrites: () => false,
        isIdleSurface: () => true,
      });

      initLiveUpdater();
      capturedRegisterCallbacks.onRegisteredSW?.('/sw.js', {
        update: swUpdateMock,
      } as unknown as ServiceWorkerRegistration);

      // 1. SW entra em waiting (onNeedRefresh) enquanto foco está num INPUT -> NÃO recarrega!
      capturedRegisterCallbacks.onNeedRefresh?.();
      expect(swReloadMock).not.toHaveBeenCalled();

      // 2. Sai do INPUT mas abre diálogo modal -> continua bloqueado!
      activeTag = 'BODY';
      modalOpen = true;
      notifySafeUpdateWindow();
      expect(swReloadMock).not.toHaveBeenCalled();

      // 3. Simula ChunkLoadError offline -> NÃO recarrega
      modalOpen = false;
      online = false;
      listeners.error?.forEach((fn) =>
        fn({ message: 'Failed to fetch dynamically imported module: /assets/x.js' })
      );
      expect(swReloadMock).not.toHaveBeenCalled();

      // 4. Online novamente: dispara evento 'online' -> verifica SW e aplica janela segura
      online = true;
      listeners.online?.forEach((fn) => fn());
      await new Promise((r) => setTimeout(r, 15));
      expect(swUpdateMock).toHaveBeenCalled();
      expect(swReloadMock).toHaveBeenCalledTimes(1);

      // 5. Simula retorno de segundo plano (visibilitychange -> visible)
      visState = 'hidden';
      docListeners.visibilitychange?.forEach((fn) => fn());
      visState = 'visible';
      docListeners.visibilitychange?.forEach((fn) => fn());
      await new Promise((r) => setTimeout(r, 15));
      expect(swUpdateMock).toHaveBeenCalled();

      // 6. Cooldown anti-loop de ChunkLoadError bloqueia segundo reload em < 30s
      swReloadMock.mockClear();
      listeners.error?.forEach((fn) =>
        fn({ message: 'Failed to fetch dynamically imported module: /assets/y.js' })
      );
      expect(swReloadMock).toHaveBeenCalledTimes(1);
      listeners.error?.forEach((fn) =>
        fn({ message: 'Failed to fetch dynamically imported module: /assets/y.js' })
      );
      expect(swReloadMock).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(globalThis, 'window', { value: origWin, configurable: true });
      Object.defineProperty(globalThis, 'document', { value: origDoc, configurable: true });
      Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
      Object.defineProperty(globalThis, 'fetch', { value: origFetch, configurable: true });
    }
  });
});

describe('SINCRA — Topologia Orgânica, Dupla Ancoragem (Dec. Exec. 487/18) e Reorganização de Subárvore', () => {
  const cmdNac: Unit = {
    id: 'u-cmd-nac',
    nome: 'Comando Geral Nacional',
    codigo: 'CGN-01',
    provincia: 'Luanda',
    provinceId: 'luanda',
    tipoUnidade: 'COMANDO_NACIONAL',
    branchType: 'DELEGACAO_MININT',
    municipalityId: 'luanda__ingombota',
    communeId: null,
    unidadeSuperiorId: null,
    ancestorIds: [],
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  };

  const cmdProvHuambo: Unit = {
    id: 'u-cmd-prov-huambo',
    nome: 'Comando Provincial do Huambo',
    codigo: 'CPH-01',
    provincia: 'Huambo',
    provinceId: 'huambo',
    tipoUnidade: 'COMANDO_PROVINCIAL',
    branchType: 'DELEGACAO_MININT',
    municipalityId: 'huambo__huambo',
    communeId: null,
    unidadeSuperiorId: 'u-cmd-nac',
    ancestorIds: ['u-cmd-nac'],
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  };

  const cmdMunCaala: Unit = {
    id: 'u-cmd-mun-caala',
    nome: 'Comando Municipal da Caála',
    codigo: 'CMC-01',
    provincia: 'Huambo',
    provinceId: 'huambo',
    tipoUnidade: 'COMANDO_MUNICIPAL',
    branchType: 'DELEGACAO_MININT',
    municipalityId: 'huambo__caala',
    communeId: null,
    unidadeSuperiorId: 'u-cmd-prov-huambo',
    ancestorIds: ['u-cmd-nac', 'u-cmd-prov-huambo'],
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  };

  const cmdMunBailundo: Unit = {
    id: 'u-cmd-mun-bailundo',
    nome: 'Comando Municipal do Bailundo',
    codigo: 'CMB-01',
    provincia: 'Huambo',
    provinceId: 'huambo',
    tipoUnidade: 'COMANDO_MUNICIPAL',
    branchType: 'DELEGACAO_MININT',
    municipalityId: 'huambo__bailundo',
    communeId: null,
    unidadeSuperiorId: 'u-cmd-prov-huambo',
    ancestorIds: ['u-cmd-nac', 'u-cmd-prov-huambo'],
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  };

  const esqCaala: Unit = {
    id: 'u-esq-caala-1',
    nome: '1ª Esquadra da Caála',
    codigo: 'ESC-01',
    provincia: 'Huambo',
    provinceId: 'huambo',
    tipoUnidade: 'ESQUADRA',
    branchType: 'PNA',
    municipalityId: 'huambo__caala',
    communeId: null,
    unidadeSuperiorId: 'u-cmd-mun-caala',
    ancestorIds: ['u-cmd-nac', 'u-cmd-prov-huambo', 'u-cmd-mun-caala'],
    jurisdictionCommandId: 'u-cmd-mun-caala',
    delegacaoMunicipalId: 'u-cmd-mun-caala',
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  };

  const dirSpcbHuambo: Unit = {
    id: 'u-dir-spcb-huambo',
    nome: 'Direcção Provincial de Protecção Civil e Bombeiros do Huambo',
    codigo: 'DP-SPCB-HBO',
    provincia: 'Huambo',
    provinceId: 'huambo',
    tipoUnidade: 'DIRECCAO_PROVINCIAL',
    branchType: 'SPCB',
    municipalityId: 'huambo__huambo',
    communeId: null,
    unidadeSuperiorId: 'u-cmd-prov-huambo',
    ancestorIds: ['u-cmd-nac', 'u-cmd-prov-huambo'],
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  };

  const dirSicHuambo: Unit = {
    id: 'u-dir-sic-huambo',
    nome: 'Direcção Provincial do SIC Huambo',
    codigo: 'DP-SIC-HBO',
    provincia: 'Huambo',
    provinceId: 'huambo',
    tipoUnidade: 'DIRECCAO_PROVINCIAL',
    branchType: 'SIC',
    municipalityId: 'huambo__huambo',
    communeId: null,
    unidadeSuperiorId: 'u-cmd-prov-huambo',
    ancestorIds: ['u-cmd-nac', 'u-cmd-prov-huambo'],
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  };

  const spcbCaala: Unit = {
    id: 'u-spcb-caala',
    nome: 'Quartel Municipal SPCB Caála',
    codigo: 'SPCB-CAA-01',
    provincia: 'Huambo',
    provinceId: 'huambo',
    tipoUnidade: 'PROTECCAO_CIVIL',
    branchType: 'SPCB',
    municipalityId: 'huambo__caala',
    communeId: null,
    unidadeSuperiorId: 'u-dir-spcb-huambo',
    ancestorIds: ['u-cmd-nac', 'u-cmd-prov-huambo', 'u-dir-spcb-huambo'],
    jurisdictionCommandId: 'u-cmd-mun-caala',
    delegacaoMunicipalId: 'u-cmd-mun-caala',
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  };

  const segPrivCaala: Unit = {
    id: 'u-segpriv-caala',
    nome: 'Núcleo de Segurança Privada Caála',
    codigo: 'SPRV-CAA-01',
    provincia: 'Huambo',
    provinceId: 'huambo',
    tipoUnidade: 'UNIDADE_EXECUTIVA',
    branchType: 'SEGURANCA_PRIVADA',
    municipalityId: 'huambo__caala',
    communeId: null,
    unidadeSuperiorId: 'u-cmd-mun-caala',
    ancestorIds: ['u-cmd-nac', 'u-cmd-prov-huambo', 'u-cmd-mun-caala'],
    jurisdictionCommandId: 'u-cmd-mun-caala',
    delegacaoMunicipalId: 'u-cmd-mun-caala',
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  };

  it('impõe matriz orgânica estrita, herança territorial e excepção de Posto Policial sem Esquadra activa', () => {
    expect(getAllowedParentTypesForUnitType('COMANDO_NACIONAL')).toEqual([]);
    expect(getAllowedParentTypesForUnitType('COMANDO_PROVINCIAL')).toEqual(['COMANDO_NACIONAL']);
    expect(getAllowedParentTypesForUnitType('COMANDO_MUNICIPAL')).toEqual(['COMANDO_PROVINCIAL']);
    expect(getAllowedParentTypesForUnitType('ESQUADRA')).toEqual(['COMANDO_MUNICIPAL']);
    expect(getAllowedParentTypesForUnitType('POSTO_POLICIAL')).toEqual([
      'ESQUADRA',
      'COMANDO_MUNICIPAL',
    ]);
    expect(getAllowedParentTypesForUnitType('PROTECCAO_CIVIL')).toEqual([
      'DIRECCAO_PROVINCIAL',
      'COMANDO_MUNICIPAL',
    ]);

    const allUnits: Unit[] = [cmdNac, cmdProvHuambo, cmdMunCaala, cmdMunBailundo, esqCaala];

    // Esquadra herda obrigatoriamente provinceId e municipalityId do Comando Municipal superior
    const esqCheck = resolveAndValidateUnitTopology(
      {
        nome: '2ª Esquadra da Caála',
        codigo: 'ESC-02',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'ESQUADRA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: cmdMunCaala.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: cmdMunCaala,
        existingUnits: allUnits,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(esqCheck.valid).toBe(true);
    expect(esqCheck.resolved.provinceId).toBe('huambo');
    expect(esqCheck.resolved.municipalityId).toBe('huambo__caala');
    expect(esqCheck.resolved.jurisdictionCommandId).toBe(cmdMunCaala.id);
    expect(esqCheck.resolved.ancestorIds).toEqual(['u-cmd-nac', 'u-cmd-prov-huambo', 'u-cmd-mun-caala']);

    // Posto Policial directo sob Comando Municipal é REJEITADO na Caála porque já existe 1ª Esquadra activa
    const postoCaalaFail = resolveAndValidateUnitTopology(
      {
        nome: 'Posto Policial Catata',
        codigo: 'PP-CAA-1',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'POSTO_POLICIAL',
        municipalityId: 'huambo__caala',
        communeId: null,
        unidadeSuperiorId: cmdMunCaala.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: cmdMunCaala,
        existingUnits: allUnits,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(postoCaalaFail.valid).toBe(false);

    // Posto Policial sob a 1ª Esquadra da Caála é VÁLIDO
    const postoUnderEsq = resolveAndValidateUnitTopology(
      {
        nome: 'Posto Policial Catata',
        codigo: 'PP-CAA-1',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'POSTO_POLICIAL',
        municipalityId: 'huambo__caala',
        communeId: null,
        unidadeSuperiorId: esqCaala.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: esqCaala,
        existingUnits: allUnits,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(postoUnderEsq.valid).toBe(true);
    expect(postoUnderEsq.resolved.usedPostoWithoutEsquadraException).toBe(false);
    expect(postoUnderEsq.resolved.jurisdictionCommandId).toBe(cmdMunCaala.id);

    // Posto Policial directo sob Comando Municipal do Bailundo (0 Esquadras activas) é PERMITIDO por excepção
    const postoBailundoOk = resolveAndValidateUnitTopology(
      {
        nome: 'Posto Policial Lunge',
        codigo: 'PP-BAI-1',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'POSTO_POLICIAL',
        municipalityId: 'huambo__bailundo',
        communeId: null,
        unidadeSuperiorId: cmdMunBailundo.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: cmdMunBailundo,
        existingUnits: allUnits,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(postoBailundoOk.valid).toBe(true);
    expect(postoBailundoOk.resolved.usedPostoWithoutEsquadraException).toBe(true);
    expect(postoBailundoOk.resolved.municipalityId).toBe('huambo__bailundo');
  });

  it('valida Dupla Ancoragem (SPCB e Segurança Privada), impede privilégios via branchType e propaga Lockdown municipal', () => {
    // Rejeita PROTECCAO_CIVIL sem Comando Municipal de jurisdição
    const missingJur = resolveAndValidateUnitTopology(
      {
        nome: 'SPCB Caála',
        codigo: 'SPCB-1',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'PROTECCAO_CIVIL',
        branchType: 'SPCB',
        municipalityId: 'huambo__caala',
        communeId: null,
        unidadeSuperiorId: dirSpcbHuambo.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: dirSpcbHuambo,
        jurisdictionCommandUnit: null,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(missingJur.valid).toBe(false);

    // Rejeita incompatibilidade de ramo entre Direcção Provincial (SIC) e unidade (SPCB)
    const wrongBranch = resolveAndValidateUnitTopology(
      {
        nome: 'SPCB Caála',
        codigo: 'SPCB-1',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'PROTECCAO_CIVIL',
        branchType: 'SPCB',
        municipalityId: 'huambo__caala',
        communeId: null,
        unidadeSuperiorId: dirSicHuambo.id,
        jurisdictionCommandId: cmdMunCaala.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: dirSicHuambo,
        jurisdictionCommandUnit: cmdMunCaala,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(wrongBranch.valid).toBe(false);

    // Aceita SPCB ligado tecnicamente à Direcção SPCB Huambo + jurisdição Comando Municipal da Caála
    const validSpcb = assertValidUnitTopology(
      {
        nome: 'Quartel SPCB Caála',
        codigo: 'SPCB-CAA-2',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'PROTECCAO_CIVIL',
        branchType: 'SPCB',
        municipalityId: 'huambo__caala',
        communeId: null,
        unidadeSuperiorId: dirSpcbHuambo.id,
        jurisdictionCommandId: cmdMunCaala.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: dirSpcbHuambo,
        jurisdictionCommandUnit: cmdMunCaala,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(validSpcb.jurisdictionCommandId).toBe(cmdMunCaala.id);
    expect(validSpcb.delegacaoMunicipalId).toBe(cmdMunCaala.id);
    expect(validSpcb.branchType).toBe('SPCB');

    // buildExtendedAncestorIdsForUnit inclui âncora de jurisdição municipal para visibilidade territorial
    expect(buildExtendedAncestorIdsForUnit(spcbCaala)).toEqual([
      'u-cmd-nac',
      'u-cmd-prov-huambo',
      'u-dir-spcb-huambo',
      'u-spcb-caala',
      'u-cmd-mun-caala',
    ]);

    // Gestor da Direcção Provincial SPCB (scope UNIT + SUBTREE) vê o seu ramo subordinado mas NÃO vê Esquadra PNA nem Segurança Privada
    const dirSpcbManager = makeActor({
      role: 'ADMIN_MUNICIPAL',
      scopeType: 'UNIT',
      scopeMode: 'SUBTREE',
      unidadeId: dirSpcbHuambo.id,
      scopeUnitId: dirSpcbHuambo.id,
      provinceIds: ['huambo'],
    });
    expect(isUnitWithinScope(spcbCaala, dirSpcbManager)).toBe(true);
    expect(isUnitWithinScope(esqCaala, dirSpcbManager)).toBe(false);
    expect(isUnitWithinScope(segPrivCaala, dirSpcbManager)).toBe(false);

    // Comando Municipal da Caála vê Esquadra PNA, SPCB Caála e Segurança Privada Caála via jurisdição territorial
    const adminMunCaala = makeActor({
      role: 'ADMIN_MUNICIPAL',
      scopeType: 'UNIT',
      scopeMode: 'SUBTREE',
      unidadeId: cmdMunCaala.id,
      scopeUnitId: cmdMunCaala.id,
      provinceIds: ['huambo'],
    });
    expect(isUnitWithinScope(esqCaala, adminMunCaala)).toBe(true);
    expect(isUnitWithinScope(spcbCaala, adminMunCaala)).toBe(true);
    expect(isUnitWithinScope(segPrivCaala, adminMunCaala)).toBe(true);

    // Lockdown no Comando Municipal da Caála propaga-se automaticamente ao Quartel SPCB Caála
    const munLockPolicy = makePolicy({
      id: `unit_${cmdMunCaala.id}`,
      targetType: 'UNIT',
      targetId: cmdMunCaala.id,
      targetName: cmdMunCaala.nome,
      provinceId: 'huambo',
      level: 1,
      lockdown: true,
      lockdownReason: 'Cerco operacional na jurisdição da Caála',
    });
    const spcbSectorEval = resolveEffectiveSectorPolicy([munLockPolicy], spcbCaala);
    expect(spcbSectorEval.isLockdown).toBe(true);
    expect(spcbSectorEval.jurisdictionPolicy?.id).toBe(`unit_${cmdMunCaala.id}`);

    const spcbOp = makeActor({
      role: 'OPERADOR',
      scopeType: 'UNIT',
      scopeMode: 'EXACT',
      unidadeId: spcbCaala.id,
      scopeUnitId: spcbCaala.id,
      provinceIds: ['huambo'],
    });
    expect(
      canRegisterMovement(spcbOp, 'Entrada', true, spcbCaala, spcbCaala, [munLockPolicy]).allowed
    ).toBe(false);
  });

  it('reorganiza subárvore em cascata (planSubtreeReparent) e impede ciclos hierárquicos', () => {
    const postoCaala: Unit = {
      id: 'u-posto-caala-1',
      nome: 'Posto Policial 1 Caála',
      codigo: 'PPC-01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'POSTO_POLICIAL',
      branchType: 'PNA',
      municipalityId: 'huambo__caala',
      communeId: null,
      unidadeSuperiorId: esqCaala.id,
      ancestorIds: ['u-cmd-nac', 'u-cmd-prov-huambo', 'u-cmd-mun-caala', esqCaala.id],
      jurisdictionCommandId: cmdMunCaala.id,
      delegacaoMunicipalId: cmdMunCaala.id,
      coordenadas: null,
      estado: 'Ativa',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      syncMeta: CONFIRMED,
    };

    const allUnits: Unit[] = [
      cmdNac,
      cmdProvHuambo,
      cmdMunCaala,
      cmdMunBailundo,
      esqCaala,
      postoCaala,
    ];

    // Ciclo hierárquico (subordinar Comando Municipal à sua própria Esquadra descendente) -> Erro
    expect(() =>
      planSubtreeReparent({
        unitId: cmdMunCaala.id,
        newParentId: esqCaala.id,
        allUnits,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      })
    ).toThrow();

    // Mover Esquadra + Posto Policial descendente da Caála para o Comando Municipal do Bailundo -> Cascata atómica
    const plan = planSubtreeReparent({
      unitId: esqCaala.id,
      newParentId: cmdMunBailundo.id,
      allUnits,
      provinces: OFFICIAL_PROVINCES_SEED,
      municipalities: OFFICIAL_MUNICIPALITIES_SEED,
    });

    expect(plan.affectedUnits).toHaveLength(2);
    expect(plan.touchedMunicipalityIds.sort()).toEqual(['huambo__bailundo', 'huambo__caala']);

    const movedEsq = plan.affectedUnits.find((a) => a.id === esqCaala.id)?.next;
    const movedPosto = plan.affectedUnits.find((a) => a.id === postoCaala.id)?.next;

    expect(movedEsq?.unidadeSuperiorId).toBe(cmdMunBailundo.id);
    expect(movedEsq?.municipalityId).toBe('huambo__bailundo');
    expect(movedEsq?.jurisdictionCommandId).toBe(cmdMunBailundo.id);
    expect(movedEsq?.ancestorIds).toEqual(['u-cmd-nac', 'u-cmd-prov-huambo', cmdMunBailundo.id]);

    expect(movedPosto?.municipalityId).toBe('huambo__bailundo');
    expect(movedPosto?.jurisdictionCommandId).toBe(cmdMunBailundo.id);
    expect(movedPosto?.ancestorIds).toEqual([
      'u-cmd-nac',
      'u-cmd-prov-huambo',
      cmdMunBailundo.id,
      esqCaala.id,
    ]);
  });

  it('deriva herança territorial automática do superior (deriveUnitFormTerritory) e limpa incompatibilidades ao trocar superior', () => {
    const caalaCom = OFFICIAL_COMMUNES_SEED.find((c) => c.municipalityId === 'huambo__caala');
    const bailundoCom = OFFICIAL_COMMUNES_SEED.find((c) => c.municipalityId === 'huambo__bailundo');
    expect(caalaCom).toBeDefined();
    expect(bailundoCom).toBeDefined();

    // 1. Nível Provincial: Comando Provincial permite escolher província e município opcional
    const cmdProvDerived = deriveUnitFormTerritory({
      tipoUnidade: 'COMANDO_PROVINCIAL',
      parentUnit: cmdNac,
      jurisdictionCommandUnit: null,
      manualProvinceId: 'huambo',
      manualMunicipalityId: 'huambo__huambo',
      manualCommuneId: null,
      municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      communes: OFFICIAL_COMMUNES_SEED,
    });
    expect(cmdProvDerived.lockProvince).toBe(false);
    expect(cmdProvDerived.lockMunicipality).toBe(false);
    expect(cmdProvDerived.provinceId).toBe('huambo');
    expect(cmdProvDerived.municipalityId).toBe('huambo__huambo');

    // Direcção Provincial sob Comando Provincial herda e trava província, mantendo município opcional
    const dirProvDerived = deriveUnitFormTerritory({
      tipoUnidade: 'DIRECCAO_PROVINCIAL',
      parentUnit: cmdProvHuambo,
      jurisdictionCommandUnit: null,
      manualProvinceId: 'luanda',
      manualMunicipalityId: 'luanda__ingombota',
      manualCommuneId: null,
      municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      communes: OFFICIAL_COMMUNES_SEED,
    });
    expect(dirProvDerived.lockProvince).toBe(true);
    expect(dirProvDerived.lockMunicipality).toBe(false);
    expect(dirProvDerived.provinceId).toBe('huambo');
    expect(dirProvDerived.municipalityId).toBeNull();

    // 2. Comando Municipal sob Comando Provincial: herda e trava província, limpa município incompatível
    const cmdMunReset = deriveUnitFormTerritory({
      tipoUnidade: 'COMANDO_MUNICIPAL',
      parentUnit: cmdProvHuambo,
      jurisdictionCommandUnit: null,
      manualProvinceId: 'luanda',
      manualMunicipalityId: 'luanda__ingombota',
      manualCommuneId: null,
      municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      communes: OFFICIAL_COMMUNES_SEED,
    });
    expect(cmdMunReset.lockProvince).toBe(true);
    expect(cmdMunReset.lockMunicipality).toBe(false);
    expect(cmdMunReset.provinceId).toBe('huambo');
    expect(cmdMunReset.municipalityId).toBeNull();

    // 3. Subordinadas a Unidade Municipal (Esquadra / Posto / SPCB / Executiva / Outra):
    // herdam e travam província + município e limitam/limpam comuna ao trocar superior
    const esqUnderCaala = deriveUnitFormTerritory({
      tipoUnidade: 'ESQUADRA',
      parentUnit: cmdMunCaala,
      jurisdictionCommandUnit: null,
      manualProvinceId: 'luanda',
      manualMunicipalityId: 'luanda__ingombota',
      manualCommuneId: caalaCom!.id,
      municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      communes: OFFICIAL_COMMUNES_SEED,
    });
    expect(esqUnderCaala.lockProvince).toBe(true);
    expect(esqUnderCaala.lockMunicipality).toBe(true);
    expect(esqUnderCaala.provinceId).toBe('huambo');
    expect(esqUnderCaala.municipalityId).toBe('huambo__caala');
    expect(esqUnderCaala.communeId).toBe(caalaCom!.id);
    expect(esqUnderCaala.effectiveJurisdictionCommandId).toBe(cmdMunCaala.id);

    // Troca superior de Caála para Bailundo -> recalcula município e limpa comuna da Caála
    const esqSwitchedToBailundo = deriveUnitFormTerritory({
      tipoUnidade: 'ESQUADRA',
      parentUnit: cmdMunBailundo,
      jurisdictionCommandUnit: null,
      manualProvinceId: 'huambo',
      manualMunicipalityId: 'huambo__caala',
      manualCommuneId: caalaCom!.id,
      municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      communes: OFFICIAL_COMMUNES_SEED,
    });
    expect(esqSwitchedToBailundo.lockProvince).toBe(true);
    expect(esqSwitchedToBailundo.lockMunicipality).toBe(true);
    expect(esqSwitchedToBailundo.municipalityId).toBe('huambo__bailundo');
    expect(esqSwitchedToBailundo.communeId).toBeNull();

    // Posto sob Esquadra + OUTRA_UNIDADE sob Comando Municipal também travam província e município
    const postoUnderEsq = deriveUnitFormTerritory({
      tipoUnidade: 'POSTO_POLICIAL',
      parentUnit: esqCaala,
      jurisdictionCommandUnit: null,
      manualProvinceId: 'benguela',
      manualMunicipalityId: 'benguela__benguela',
      manualCommuneId: bailundoCom!.id,
      municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      communes: OFFICIAL_COMMUNES_SEED,
    });
    expect(postoUnderEsq.lockProvince).toBe(true);
    expect(postoUnderEsq.lockMunicipality).toBe(true);
    expect(postoUnderEsq.provinceId).toBe('huambo');
    expect(postoUnderEsq.municipalityId).toBe('huambo__caala');
    expect(postoUnderEsq.communeId).toBeNull();
    expect(postoUnderEsq.effectiveJurisdictionCommandId).toBe(cmdMunCaala.id);

    const spcbDualAnchored = deriveUnitFormTerritory({
      tipoUnidade: 'PROTECCAO_CIVIL',
      parentUnit: dirSpcbHuambo,
      jurisdictionCommandUnit: cmdMunCaala,
      manualProvinceId: 'luanda',
      manualMunicipalityId: null,
      manualCommuneId: null,
      municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      communes: OFFICIAL_COMMUNES_SEED,
    });
    expect(spcbDualAnchored.lockProvince).toBe(true);
    expect(spcbDualAnchored.lockMunicipality).toBe(true);
    expect(spcbDualAnchored.provinceId).toBe('huambo');
    expect(spcbDualAnchored.municipalityId).toBe('huambo__caala');
    expect(spcbDualAnchored.effectiveJurisdictionCommandId).toBe(cmdMunCaala.id);

    const outraUnderMun = deriveUnitFormTerritory({
      tipoUnidade: 'OUTRA_UNIDADE',
      parentUnit: cmdMunCaala,
      jurisdictionCommandUnit: null,
      manualProvinceId: 'luanda',
      manualMunicipalityId: 'luanda__ingombota',
      manualCommuneId: null,
      municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      communes: OFFICIAL_COMMUNES_SEED,
    });
    expect(outraUnderMun.lockProvince).toBe(true);
    expect(outraUnderMun.lockMunicipality).toBe(true);
    expect(outraUnderMun.municipalityId).toBe('huambo__caala');
  });

  it('bloqueia ciclos transitivos, auto-subordinação, referências inexistentes e incompatibilidades cruzadas preservando legados', () => {
    const caalaCom = OFFICIAL_COMMUNES_SEED.find((c) => c.municipalityId === 'huambo__caala');
    const bailundoCom = OFFICIAL_COMMUNES_SEED.find((c) => c.municipalityId === 'huambo__bailundo');
    expect(caalaCom).toBeDefined();
    expect(bailundoCom).toBeDefined();

    // 1. Auto-subordinação bloqueada
    const selfParent = resolveAndValidateUnitTopology(
      {
        nome: 'Auto',
        codigo: 'AUTO-1',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'COMANDO_MUNICIPAL',
        municipalityId: 'huambo__caala',
        communeId: null,
        unidadeSuperiorId: cmdMunCaala.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        unitId: cmdMunCaala.id,
        parentUnit: cmdMunCaala,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(selfParent.valid).toBe(false);
    expect(selfParent.blockingErrors.length).toBeGreaterThan(0);

    // 2. Ciclo transitivo mesmo com ancestorIds vazios/desactualizados
    const staleRoot: Unit = { ...cmdProvHuambo, id: 'u-cyc-root', ancestorIds: [] };
    const staleMid: Unit = {
      ...cmdMunCaala,
      id: 'u-cyc-mid',
      unidadeSuperiorId: 'u-cyc-root',
      ancestorIds: [],
    };
    const staleLeaf: Unit = {
      ...esqCaala,
      id: 'u-cyc-leaf',
      unidadeSuperiorId: 'u-cyc-mid',
      ancestorIds: [],
    };
    const transitiveCycle = resolveAndValidateUnitTopology(
      {
        nome: 'Root Ciclico',
        codigo: 'CYC-1',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'COMANDO_PROVINCIAL',
        municipalityId: 'huambo__huambo',
        communeId: null,
        unidadeSuperiorId: 'u-cyc-leaf',
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        unitId: 'u-cyc-root',
        parentUnit: staleLeaf,
        existingUnits: [staleRoot, staleMid, staleLeaf],
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(transitiveCycle.valid).toBe(false);
    expect(transitiveCycle.blockingErrors.some((m) => m.includes('Ciclo hierárquico'))).toBe(true);

    // 3. Referência superior inexistente bloqueada
    const missingParent = resolveAndValidateUnitTopology(
      {
        nome: 'Esquadra Fantasma',
        codigo: 'FAN-1',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'ESQUADRA',
        municipalityId: 'huambo__caala',
        communeId: null,
        unidadeSuperiorId: 'id-inexistente',
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: null,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(missingParent.valid).toBe(false);
    expect(missingParent.blockingErrors.length).toBeGreaterThan(0);

    // 4. Localização cruzada: município de outra província & comuna de outro município & comuna sem município
    const crossMun = resolveAndValidateUnitTopology(
      {
        nome: 'Comando Municipal Cruzado',
        codigo: 'CRZ-1',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'COMANDO_MUNICIPAL',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: cmdProvHuambo.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: cmdProvHuambo,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(crossMun.valid).toBe(false);
    expect(crossMun.blockingErrors.length).toBeGreaterThan(0);

    const crossCom = resolveAndValidateUnitTopology(
      {
        nome: 'Esquadra Comuna Cruzada',
        codigo: 'CRZ-2',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'ESQUADRA',
        municipalityId: 'huambo__caala',
        communeId: bailundoCom!.id,
        unidadeSuperiorId: cmdMunCaala.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: cmdMunCaala,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
        communes: OFFICIAL_COMMUNES_SEED,
      }
    );
    expect(crossCom.valid).toBe(false);
    expect(crossCom.blockingErrors.length).toBeGreaterThan(0);

    const comWithoutMun = resolveAndValidateUnitTopology(
      {
        nome: 'Comando Provincial Com Comuna Sem Município',
        codigo: 'CRZ-3',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'COMANDO_PROVINCIAL',
        municipalityId: null,
        communeId: caalaCom!.id,
        unidadeSuperiorId: cmdNac.id,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: cmdNac,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
        communes: OFFICIAL_COMMUNES_SEED,
      }
    );
    expect(comWithoutMun.valid).toBe(false);
    expect(comWithoutMun.blockingErrors.length).toBeGreaterThan(0);

    // 5. Campos por escolher (sem erro real): valid=false, mas blockingErrors=[]
    const incompleteDraft = resolveAndValidateUnitTopology(
      {
        nome: 'Nova Esquadra',
        codigo: 'NE-01',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'ESQUADRA',
        municipalityId: null,
        communeId: null,
        unidadeSuperiorId: null,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        parentUnit: null,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(incompleteDraft.valid).toBe(false);
    expect(incompleteDraft.errors.length).toBeGreaterThan(0);
    expect(incompleteDraft.blockingErrors).toEqual([]);

    // 6. Compatibilidade legada preservada em COMANDO_MUNICIPAL antigo sem superior definido
    const legacyCompatible = resolveAndValidateUnitTopology(
      {
        nome: 'Delegação Legada',
        codigo: 'LEG-01',
        provincia: 'Huambo',
        provinceId: 'huambo',
        tipoUnidade: 'COMANDO_MUNICIPAL',
        municipalityId: 'huambo__caala',
        communeId: null,
        unidadeSuperiorId: null,
        coordenadas: null,
        estado: 'Ativa',
      },
      {
        allowLegacyCompatibility: true,
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED,
      }
    );
    expect(legacyCompatible.valid).toBe(true);
    expect(legacyCompatible.blockingErrors).toEqual([]);
  });
});

describe('SINCRA — Sandbox DEV (Acesso 123654 sem Impacto em Produção)', () => {
  it('activa com código 123654, alterna painéis/perfis em memória e desactiva restaurando repositórios Firestore', async () => {
    expect(activateDevSandbox('000000', 'central')).toBe(false);
    expect(isDevSandboxRepositoriesActive()).toBe(false);

    expect(activateDevSandbox(DEV_SANDBOX_ACCESS_CODE, 'central')).toBe(true);
    expect(isDevSandboxRepositoriesActive()).toBe(true);
    expect(getDevSandboxSessionSnapshot()?.panel).toBe('central');
    expect(getDevSandboxSessionSnapshot()?.role).toBe('ADMIN_NACIONAL');

    const repos = getRepositories();
    const user = await repos.users.getByUid('dev_admin_nac');
    expect(user?.role).toBe('ADMIN_NACIONAL');

    switchDevSandboxRole('ADMIN_MUNICIPAL');
    expect(getDevSandboxSessionSnapshot()?.panel).toBe('operational');
    expect(getDevSandboxSessionSnapshot()?.role).toBe('ADMIN_MUNICIPAL');

    switchDevSandboxPanel('central');
    expect(getDevSandboxSessionSnapshot()?.panel).toBe('central');
    expect(getDevSandboxSessionSnapshot()?.role).toBe('ADMIN_NACIONAL');

    resetDevSandboxData();
    deactivateDevSandbox();
    expect(isDevSandboxRepositoriesActive()).toBe(false);
    expect(getDevSandboxSessionSnapshot()).toBeNull();
  });

  it('isola estritamente o SANDBOX DEV atrás de import.meta.env.DEV (sem CSS hiding nem resíduo em dist/)', () => {
    const rootDir = path.resolve(process.cwd());
    const appSource = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf8');
    const loginSource = fs.readFileSync(path.join(rootDir, 'src/pages/LoginPage.tsx'), 'utf8');
    const mainSource = fs.readFileSync(path.join(rootDir, 'src/main.tsx'), 'utf8');
    const repoIdxSource = fs.readFileSync(path.join(rootDir, 'src/services/repositories/index.ts'), 'utf8');

    expect(appSource).toContain('import.meta.env.DEV');
    expect(loginSource).toContain('{import.meta.env.DEV &&');
    expect(mainSource).toContain('if (import.meta.env.DEV)');
    expect(repoIdxSource).toContain('if (!import.meta.env.DEV)');

    const distAssetsDir = path.join(rootDir, 'dist/assets');
    if (fs.existsSync(distAssetsDir)) {
      const jsFiles = fs
        .readdirSync(distAssetsDir)
        .filter((f) => f.endsWith('.js'))
        .map((f) => fs.readFileSync(path.join(distAssetsDir, f), 'utf8'));
      const combined = jsFiles.join('\n');
      expect(combined).not.toContain('DEV_SANDBOX_ACCESS_CODE');
      expect(combined).not.toContain('DevSandboxSwitcher');
      expect(combined).not.toContain('Acesso Rápido DEV');
      expect(combined).not.toContain('123654');
    }
  });
});

describe('SINCRA — Zero Trust Identity, Credenciais ECDSA P-256 e Dispositivos Confiáveis', () => {
  it('gera tokens únicos >= 128 bits via crypto.getRandomValues, armazena apenas hash SHA-256 e impede reutilização', async () => {
    const { rawToken, canonicalToken } = generateActivationToken();
    // 20 bytes (160 bits) em Base32 -> 32 caracteres canónicos
    expect(canonicalToken.length).toBeGreaterThanOrEqual(32);
    expect(normalizeActivationToken(rawToken)).toBe(canonicalToken);

    const hashA = await sha256Hex(canonicalToken);
    const hashB = await sha256Hex(normalizeActivationToken(rawToken.toLowerCase()));
    expect(hashA).toMatch(/^[a-f0-9]{64}$/);
    expect(hashA).toBe(hashB);

    // Testa ciclo completo de emissão e consumo atómico no repositório sandbox
    expect(activateDevSandbox(DEV_SANDBOX_ACCESS_CODE, 'central')).toBe(true);
    resetDevSandboxData();
    const repos = getRepositories();
    const adminActor: ActorContext = {
      uid: 'dev_admin_nac',
      nome: 'Cmdt. Silveira Neto',
      email: 'central@sincra.gov.ao',
      role: 'ADMIN_NACIONAL',
      rawRole: 'ADMIN_NACIONAL',
      isLegacyCompat: false,
      unidadeId: 'unit_cmd_nac',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: null,
      provinceIds: [],
    };

    const issued = await repos.zeroTrust.issueActivationCode(
      {
        targetLabel: 'Operador Teste Caála',
        unidadeId: 'unit_esq_1_caala',
        role: 'OPERADOR',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit_esq_1_caala',
        provinceIds: ['huambo'],
        expiresInHours: 24,
      },
      adminActor
    );
    expect(issued.rawToken).toBeTruthy();
    expect(issued.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(issued.tokenHash).not.toContain(issued.rawToken);

    const preview = await repos.zeroTrust.verifyActivationTokenByRaw(issued.rawToken);
    expect(preview.unidadeId).toBe('unit_esq_1_caala');
    expect(preview.role).toBe('OPERADOR');

    const activatedUser = await repos.zeroTrust.activateAccountWithToken({
      rawToken: issued.rawToken,
      nome: 'Agente Zero Trust',
      email: 'agente.zt@sincra.ao',
      password: 'Password123!',
    });
    expect(activatedUser.uid).toBeTruthy();

    // Segunda utilização do mesmo token deve falhar
    await expect(repos.zeroTrust.verifyActivationTokenByRaw(issued.rawToken)).rejects.toThrow();

    // Token revogado também deve falhar
    const issued2 = await repos.zeroTrust.issueActivationCode(
      {
        targetLabel: 'Token Para Revogar',
        unidadeId: 'unit_esq_1_caala',
        role: 'OPERADOR',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit_esq_1_caala',
        provinceIds: ['huambo'],
        expiresInHours: 12,
      },
      adminActor
    );
    await repos.zeroTrust.revokeActivationCode(issued2.tokenHash, adminActor);
    await expect(repos.zeroTrust.verifyActivationTokenByRaw(issued2.rawToken)).rejects.toThrow();

    deactivateDevSandbox();
  });

  it('separa pseudónimo rotativo de sessão do Dicionário Central e exige justificação auditada', async () => {
    const alias1 = generateRotatingSessionAlias();
    expect(alias1).toMatch(/^OP-[A-F0-9]{4}-[A-F0-9]{4}$/);

    const win = typeof window !== 'undefined' ? window : undefined;
    if (win) {
      clearSessionAlias('uid-pseudo-1');
      const a = getOrRotateSessionAlias('uid-pseudo-1');
      const b = getOrRotateSessionAlias('uid-pseudo-1');
      expect(a).toBe(b);
      const c = getOrRotateSessionAlias('uid-pseudo-1', true);
      expect(c).not.toBe(a);
      clearSessionAlias('uid-pseudo-1');
    }

    expect(activateDevSandbox(DEV_SANDBOX_ACCESS_CODE, 'central')).toBe(true);
    resetDevSandboxData();
    const repos = getRepositories();
    const adminActor: ActorContext = {
      uid: 'dev_admin_nac',
      nome: 'Cmdt. Silveira Neto',
      email: 'central@sincra.gov.ao',
      role: 'ADMIN_NACIONAL',
      rawRole: 'ADMIN_NACIONAL',
      isLegacyCompat: false,
      unidadeId: 'unit_cmd_nac',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: null,
      provinceIds: [],
    };
    const nonAdminActor: ActorContext = {
      ...adminActor,
      uid: 'dev_operador_esq1',
      role: 'OPERADOR',
      rawRole: 'OPERADOR',
      scopeType: 'UNIT',
      scopeMode: 'EXACT',
      scopeUnitId: 'unit_esq_1_caala',
      provinceIds: ['huambo'],
    };

    // Bloqueia acesso sem ADMIN_NACIONAL e bloqueia motivo curto/ausente
    await expect(
      repos.zeroTrust.lookupCentralIdentity('dev_operador_esq1', 'Inspecção interna', nonAdminActor)
    ).rejects.toThrow();
    await expect(
      repos.zeroTrust.lookupCentralIdentity('dev_operador_esq1', 'curto', adminActor)
    ).rejects.toThrow();

    const lookup = await repos.zeroTrust.lookupCentralIdentity(
      'dev_operador_esq1',
      'Auditoria disciplinar n.º 42/2026',
      adminActor
    );
    expect(lookup.entry?.uid).toBe('dev_operador_esq1');
    expect(lookup.entry?.numeroNip).toBeTruthy();
    expect(lookup.auditLogId).toBeTruthy();

    const opaqueHolder = await buildOpaqueReference('PORT', 'NIP-123456');
    expect(opaqueHolder).toMatch(/^PORT-[A-F0-9]{12}$/);
    expect(opaqueHolder).not.toContain('123456');

    deactivateDevSandbox();
  });

  it('assina credenciais ECDSA P-256 nativas, gera QR SVG e distingue os 4 estados offline + assinatura adulterada', async () => {
    const keyPair = await generateEcdsaP256KeyPair({ extractable: false });
    const pubJwk = await exportPublicKeyJwk(keyPair.publicKey);
    const fingerprint = await computePublicKeyFingerprint(pubJwk);
    expect(fingerprint).toMatch(/^[A-F0-9]{16}$/);

    const pubRecord: CredentialPublicKeyRecord = {
      keyVersion: 'v2026-test',
      algorithm: 'ECDSA_P256_SHA256',
      jwk: pubJwk,
      active: true,
      createdByUid: 'admin-1',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      syncMeta: CONFIRMED,
    };

    const nowMs = Date.parse('2026-06-15T12:00:00.000Z');
    const payload: CarryCredentialPayload = {
      credentialId: 'CRED-TEST-001',
      weaponRef: 'ARMA-AABBCCDDEEFF',
      holderRef: 'PORT-112233445566',
      unitId: 'unit_esq_1_caala',
      issuedAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-12-31T23:59:59.000Z',
      keyVersion: 'v2026-test',
      purpose: 'PORTE_SERVICO',
    };

    const signed = await signCarryCredential(payload, keyPair.privateKey);
    expect(signed.compactToken.startsWith('SINCRA1.')).toBe(true);
    const qrMatrix = encodeQrMatrix(signed.compactToken);
    expect(qrMatrix).not.toBeNull();
    expect(qrMatrix!.length).toBeGreaterThanOrEqual(21);

    // 1. Assinatura Válida (Sincronizada) (< 24h)
    const syncedRes = await verifyCarryCredentialOffline({
      rawInput: signed.compactToken,
      publicKeys: [pubRecord],
      revocations: [],
      lastRevocationSyncAt: new Date(nowMs - 4 * 3_600_000).toISOString(),
      nowMs,
      isRemoteUnit: false,
      standardMaxAgeHours: 24,
      remoteMaxAgeHours: 72,
    });
    expect(syncedRes.status).toBe('VALID_SYNCED');

    // 2. Assinatura Válida (Revogação Desactualizada > 24h em perfil padrão, mas válida até 72h em unidade remota)
    const staleStandard = await verifyCarryCredentialOffline({
      rawInput: signed.compactToken,
      publicKeys: [pubRecord],
      revocations: [],
      lastRevocationSyncAt: new Date(nowMs - 36 * 3_600_000).toISOString(),
      nowMs,
      isRemoteUnit: false,
      standardMaxAgeHours: 24,
      remoteMaxAgeHours: 72,
    });
    expect(staleStandard.status).toBe('VALID_STALE_REVOCATIONS');

    const validRemoteWithin72h = await verifyCarryCredentialOffline({
      rawInput: signed.compactToken,
      publicKeys: [pubRecord],
      revocations: [],
      lastRevocationSyncAt: new Date(nowMs - 36 * 3_600_000).toISOString(),
      nowMs,
      isRemoteUnit: true,
      standardMaxAgeHours: 24,
      remoteMaxAgeHours: 72,
    });
    expect(validRemoteWithin72h.status).toBe('VALID_SYNCED');

    const staleRemoteOver72h = await verifyCarryCredentialOffline({
      rawInput: signed.compactToken,
      publicKeys: [pubRecord],
      revocations: [],
      lastRevocationSyncAt: new Date(nowMs - 80 * 3_600_000).toISOString(),
      nowMs,
      isRemoteUnit: true,
      standardMaxAgeHours: 24,
      remoteMaxAgeHours: 72,
    });
    expect(staleRemoteOver72h.status).toBe('VALID_STALE_REVOCATIONS');

    // 3. Credencial Expirada
    const expiredSigned = await signCarryCredential(
      { ...payload, credentialId: 'CRED-TEST-EXP', expiresAt: '2026-06-10T00:00:00.000Z' },
      keyPair.privateKey
    );
    const expiredRes = await verifyCarryCredentialOffline({
      rawInput: expiredSigned.compactToken,
      publicKeys: [pubRecord],
      revocations: [],
      lastRevocationSyncAt: new Date(nowMs - 1_000).toISOString(),
      nowMs,
    });
    expect(expiredRes.status).toBe('EXPIRED');

    // 4. Credencial Revogada
    const revokedRes = await verifyCarryCredentialOffline({
      rawInput: signed.compactToken,
      publicKeys: [pubRecord],
      revocations: [
        {
          credentialId: 'CRED-TEST-001',
          revoked: true,
          reason: 'Suspensão cautelar',
          unitId: 'unit_esq_1_caala',
          revokedByUid: 'admin-1',
          revokedAt: '2026-06-14T18:00:00.000Z',
          syncMeta: CONFIRMED,
        },
      ],
      lastRevocationSyncAt: new Date(nowMs - 1_000).toISOString(),
      nowMs,
    });
    expect(revokedRes.status).toBe('REVOKED');

    // 5. Payload adulterado deve invalidar assinatura
    const parts = signed.compactToken.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ ...payload, unitId: 'unit_outra' }),
      'utf8'
    ).toString('base64url');
    const tamperedRes = await verifyCarryCredentialOffline({
      rawInput: `SINCRA1.${tamperedPayload}.${parts[2]}`,
      publicKeys: [pubRecord],
      revocations: [],
      lastRevocationSyncAt: new Date(nowMs - 1_000).toISOString(),
      nowMs,
    });
    expect(tamperedRes.status).toBe('INVALID_SIGNATURE');
  });

  it('impõe limite de 3 dispositivos activos e revogação remota não apaga fila de contingência offline', async () => {
    const origWindow = globalThis.window;
    const makeMemStorage = () => {
      const map = new Map<string, string>();
      return {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => {
          map.set(k, v);
        },
        removeItem: (k: string) => {
          map.delete(k);
        },
      };
    };
    const mockLocal = makeMemStorage();
    const mockSession = makeMemStorage();
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: mockLocal, sessionStorage: mockSession },
      configurable: true,
    });

    try {
      expect(activateDevSandbox(DEV_SANDBOX_ACCESS_CODE, 'central')).toBe(true);
      resetDevSandboxData();
      const repos = getRepositories();
      const adminActor: ActorContext = {
        uid: 'dev_admin_nac',
        nome: 'Cmdt. Silveira Neto',
        email: 'central@sincra.gov.ao',
        role: 'ADMIN_NACIONAL',
        rawRole: 'ADMIN_NACIONAL',
        isLegacyCompat: false,
        unidadeId: 'unit_cmd_nac',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        scopeUnitId: null,
        provinceIds: [],
      };

      const kp = await generateEcdsaP256KeyPair({ extractable: false });
      const jwk = await exportPublicKeyJwk(kp.publicKey);
      const fp = await computePublicKeyFingerprint(jwk);

      for (let i = 1; i <= 3; i += 1) {
        await repos.zeroTrust.registerOrHeartbeatDevice({
          deviceId: `dev-limit-${i}`,
          uid: 'uid-limit-test',
          label: `Terminal ${i}`,
          publicKeyFingerprint: fp,
          publicKeyJwk: jwk,
          maxActiveDevices: 3,
        });
      }

      await expect(
        repos.zeroTrust.registerOrHeartbeatDevice({
          deviceId: 'dev-limit-4',
          uid: 'uid-limit-test',
          label: 'Terminal Excedente 4',
          publicKeyFingerprint: fp,
          publicKeyJwk: jwk,
          maxActiveDevices: 3,
        })
      ).rejects.toThrow();

      // Coloca movimento na fila de contingência do utilizador e revoga o dispositivo
      enqueueContingencyEntry(
        {
          id: 'cq-zt-1',
          uid: 'uid-limit-test',
          unidadeOrigem: 'unit_esq_1_caala',
          timestamp: '2026-06-15T12:00:00Z',
          status: 'PENDING_SYNC',
          motivoRejeicao: null,
          lockedForAutoReplay: false,
          payload: {
            kind: 'MOVEMENT',
            tipo: 'Atribuição',
            bemId: 'bem_1',
            bemNumeroSerie: 'MOT-HUA-00841',
            unidadeDestinoId: 'unit_esq_1_caala',
            responsavelRecebedorId: 'pers_1',
            docReferencia: 'GUIA-ZT-1',
            observacoes: 'Teste preservação contingência',
            estadoBemResultante: 'Atribuído',
          },
        },
        mockLocal
      );

      await repos.zeroTrust.revokeDevice('dev-limit-1', 'Perda do terminal', adminActor);

      // Fila de contingência permanece intacta após revogação remota
      const queueAfterRevoke = readContingencyQueue('uid-limit-test', mockLocal);
      expect(queueAfterRevoke.length).toBe(1);
      expect(queueAfterRevoke[0].id).toBe('cq-zt-1');

      // Agora é possível registar um 3.º dispositivo após revogar um antigo
      const replacement = await repos.zeroTrust.registerOrHeartbeatDevice({
        deviceId: 'dev-limit-4',
        uid: 'uid-limit-test',
        label: 'Terminal Substituto',
        publicKeyFingerprint: fp,
        publicKeyJwk: jwk,
        maxActiveDevices: 3,
      });
      expect(replacement.status).toBe('ACTIVE');

      // Offline cache preserva configuração
      writeOfflineZeroTrustCache({
        lastRevocationSyncAt: '2026-06-15T12:00:00.000Z',
      });
      expect(readOfflineZeroTrustCache().lastRevocationSyncAt).toBe('2026-06-15T12:00:00.000Z');

      removeSyncedContingencyEntry('uid-limit-test', 'cq-zt-1', mockLocal);
      deactivateDevSandbox();
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: origWindow,
        configurable: true,
      });
    }
  });
});

describe('SINCRA — Códigos Orgânicos (PROV-MUN-TIPO-SEQ), Migração Idempotente, Lookup Táctico e Tokens Vinculados', () => {
  it('gera códigos orgânicos padronizados e formata/filtra selectores [unitCode] — Nome', () => {
    const cmdNac = generateOrganicUnitCode({
      provinceId: 'luanda',
      municipalityId: null,
      tipoUnidade: 'COMANDO_NACIONAL',
      nome: 'Comando Geral PNA',
    });
    expect(cmdNac).toBe('LDA-NAC-CMD01');
    expect(isValidUnitCode(cmdNac)).toBe(true);

    const cmdHuambo = generateOrganicUnitCode({
      provinceId: 'huambo',
      municipalityId: 'huambo__huambo',
      tipoUnidade: 'COMANDO_MUNICIPAL',
      nome: 'Comando Municipal do Huambo',
    });
    expect(cmdHuambo).toBe('HUA-HUA-CMD01');

    const armCaala = generateOrganicUnitCode({
      provinceId: 'huambo',
      municipalityId: 'huambo__caala',
      tipoUnidade: 'OUTRA_UNIDADE',
      nome: 'Armazém Logístico Central da Caála',
    });
    expect(armCaala).toBe('HUA-CAA-ARM01');

    const esq1 = generateOrganicUnitCode({
      provinceId: 'huambo',
      municipalityId: 'huambo__caala',
      tipoUnidade: 'ESQUADRA',
      nome: '1ª Esquadra da Caála',
    });
    expect(esq1).toBe('HUA-CAA-ESQ01');

    const esq2 = generateOrganicUnitCode({
      provinceId: 'huambo',
      municipalityId: 'huambo__caala',
      tipoUnidade: 'ESQUADRA',
      nome: '2ª Esquadra da Caála',
      reservedCodes: new Set([esq1]),
    });
    expect(esq2).toBe('HUA-CAA-ESQ02');

    const unitObj = {
      id: 'u1',
      nome: '1ª Esquadra da Caála',
      codigo: 'ESQ-CAA-01',
      unitCode: esq1,
      provincia: 'Huambo',
    };
    expect(formatUnitOptionLabel(unitObj)).toBe('[HUA-CAA-ESQ01] — 1ª Esquadra da Caála');
    expect(matchesUnitFilter(unitObj, 'hua-caa-esq01')).toBe(true);
    expect(matchesUnitFilter(unitObj, 'caala')).toBe(true);
    expect(matchesUnitFilter(unitObj, 'benguela')).toBe(false);
  });

  it('garante unicidade, imutabilidade após activação e migração idempotente no repositório', async () => {
    const mockLocal = new Map<string, string>();
    const origWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: (k: string) => mockLocal.get(k) ?? null,
          setItem: (k: string, v: string) => void mockLocal.set(k, v),
          removeItem: (k: string) => void mockLocal.delete(k),
          clear: () => void mockLocal.clear(),
          key: (i: number) => Array.from(mockLocal.keys())[i] ?? null,
          get length() {
            return mockLocal.size;
          },
        },
        sessionStorage: {
          getItem: () => null,
          setItem: () => undefined,
          removeItem: () => undefined,
          clear: () => undefined,
        },
      },
      configurable: true,
    });

    try {
      resetDevSandboxData();
      const adminActor: ActorContext = {
        uid: 'dev_admin_nac',
        nome: 'Cmdt. Silveira Neto',
        email: 'admin.nacional@sincra.dev',
        role: 'ADMIN_NACIONAL',
        rawRole: 'ADMIN_NACIONAL',
        isLegacyCompat: false,
        unidadeId: 'unit_cmd_nac',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        scopeUnitId: null,
        provinceIds: [],
      };

      let unitsSnapshot: Unit[] = [];
      const unsubUnits = devSandboxRepositories.units.subscribe(
        {
          role: 'ADMIN_NACIONAL',
          unidadeId: 'unit_cmd_nac',
          scopeType: 'NATIONAL',
          scopeMode: 'NATIONAL',
          scopeUnitId: null,
          provinceIds: [],
        },
        {
          onData: (rows) => {
            unitsSnapshot = rows;
          },
          onError: () => undefined,
        }
      );

      let auditSnapshot: AuditLog[] = [];
      const unsubAudit = devSandboxRepositories.audit.subscribe(
        {
          role: 'ADMIN_NACIONAL',
          unidadeId: 'unit_cmd_nac',
          scopeType: 'NATIONAL',
          scopeMode: 'NATIONAL',
          scopeUnitId: null,
          provinceIds: [],
        },
        {
          onData: (rows) => {
            auditSnapshot = rows;
          },
          onError: () => undefined,
        }
      );

      // Rejeita colisão com unitCode já registado na Caála
      await expect(
        devSandboxRepositories.units.create(
          {
            nome: '2.ª Esquadra Duplicada',
            codigo: 'ESQ-DUP',
            unitCode: 'HUA-CAA-ESQ01',
            provincia: 'Huambo',
            provinceId: 'huambo',
            tipoUnidade: 'ESQUADRA',
            branchType: 'PNA',
            municipalityId: 'huambo__caala',
            communeId: null,
            unidadeSuperiorId: 'unit_cmd_mun_caala',
            coordenadas: null,
            estado: 'Ativa',
          },
          adminActor
        )
      ).rejects.toThrow();

      // Criação automática gera sequência HUA-CAA-ESQ02
      const newUnitId = await devSandboxRepositories.units.create(
        {
          nome: '2.ª Esquadra da Caála',
          codigo: 'ESQ-CAA-02',
          provincia: 'Huambo',
          provinceId: 'huambo',
          tipoUnidade: 'ESQUADRA',
          branchType: 'PNA',
          municipalityId: 'huambo__caala',
          communeId: null,
          unidadeSuperiorId: 'unit_cmd_mun_caala',
          coordenadas: null,
          estado: 'Ativa',
        },
        adminActor
      );

      const created = unitsSnapshot.find((u) => u.id === newUnitId)!;
      expect(created.unitCode).toBe('HUA-CAA-ESQ02');

      // Tentativa de mutar unitCode em update falha (imutabilidade após activação)
      await expect(
        devSandboxRepositories.units.update(
          {
            id: created.id,
            nome: created.nome,
            codigo: created.codigo,
            unitCode: 'HUA-CAA-ESQ99',
            provincia: created.provincia,
            provinceId: created.provinceId,
            tipoUnidade: created.tipoUnidade,
            branchType: created.branchType,
            municipalityId: created.municipalityId,
            communeId: created.communeId,
            unidadeSuperiorId: created.unidadeSuperiorId,
            coordenadas: created.coordenadas,
            estado: created.estado,
          },
          adminActor
        )
      ).rejects.toThrow();

      // Reorganização territorial preserva unitCode histórico intacto
      await devSandboxRepositories.units.reparentUnitSubtree(
        created.id,
        'unit_cmd_mun_huambo',
        adminActor
      );
      const afterReparent = unitsSnapshot.find((u) => u.id === created.id)!;
      expect(afterReparent.municipalityId).toBe('huambo__huambo');
      expect(afterReparent.unitCode).toBe('HUA-CAA-ESQ02');

      // Migração idempotente: todas as unidades seed já têm unitCode -> 0 migradas;
      // se simularmos um registo legado sem unitCode, atribui sem sobrescrever existentes.
      const legacyUnit: Unit = {
        ...created,
        id: 'unit_legacy_nocode',
        unitCode: undefined,
        needsTerritorialMigration: true,
      };
      const firstRun = await devSandboxRepositories.units.migrateLegacyUnits(
        [...unitsSnapshot, legacyUnit],
        adminActor
      );
      // Como legacyUnit não está no store interno do sandbox, valida ao menos 0 alterações em registos já completos
      expect(firstRun).toBe(0);
      expect(auditSnapshot.some((l) => l.acao === 'UNIT_REPARENT')).toBe(true);

      unsubUnits();
      unsubAudit();
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: origWindow,
        configurable: true,
      });
    }
  });

  it('executa Lookup Táctico Offline restrito à jurisdição, protege NIP como PII e distingue ausência local de inexistência', async () => {
    const units: Unit[] = [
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
        coordenadas: null,
        estado: 'Ativa',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        syncMeta: { syncStatus: 'Confirmado', fromCache: false, hasPendingWrites: false },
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
        communeId: null,
        unidadeSuperiorId: 'unit_cmd_mun_caala',
        ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala'],
        jurisdictionCommandId: 'unit_cmd_mun_caala',
        delegacaoMunicipalId: 'unit_cmd_mun_caala',
        coordenadas: null,
        estado: 'Ativa',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        syncMeta: { syncStatus: 'Confirmado', fromCache: false, hasPendingWrites: false },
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
        coordenadas: null,
        estado: 'Ativa',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        syncMeta: { syncStatus: 'Confirmado', fromCache: false, hasPendingWrites: false },
      },
    ];

    const assets: Asset[] = [
      {
        id: 'bem_caala_1',
        numeroSerie: 'AKM-CAA-0091',
        categoria: 'Armamento',
        marca: 'Kalashnikov',
        modelo: 'AKM-47',
        dataAquisicao: '2025-01-01',
        unidadeId: 'unit_esq_1_caala',
        provinceId: 'huambo',
        unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
        responsavelAtualId: 'pers_caa_1',
        responsavelAtualNome: 'Ref. Protegida',
        piiProtected: true,
        estado: 'Atribuído',
        observacoes: '',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        syncMeta: { syncStatus: 'Confirmado', fromCache: false, hasPendingWrites: false },
      },
      {
        id: 'bem_tal_1',
        numeroSerie: 'AKM-TAL-9999',
        categoria: 'Armamento',
        marca: 'Kalashnikov',
        modelo: 'AKM-47',
        dataAquisicao: '2025-01-01',
        unidadeId: 'unit_cmd_mun_talatona',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_lda', 'unit_cmd_mun_talatona'],
        responsavelAtualId: 'pers_tal_1',
        responsavelAtualNome: 'Ref. Protegida',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        syncMeta: { syncStatus: 'Confirmado', fromCache: false, hasPendingWrites: false },
      },
    ];

    const personnel: Personnel[] = [
      {
        id: 'pers_caa_1',
        nomeCompleto: 'Agente Civil Caála Confidencial',
        numeroMatricula: 'PNA-44102',
        cargo: 'Agente de Patrulha',
        unidadeId: 'unit_esq_1_caala',
        provinceId: 'huambo',
        unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
        estado: 'Ativo',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        syncMeta: { syncStatus: 'Confirmado', fromCache: false, hasPendingWrites: false },
      },
      {
        id: 'pers_tal_1',
        nomeCompleto: 'Agente Talatona Fora Escopo',
        numeroMatricula: 'PNA-88888',
        cargo: 'Comandante',
        unidadeId: 'unit_cmd_mun_talatona',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_lda', 'unit_cmd_mun_talatona'],
        estado: 'Ativo',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        syncMeta: { syncStatus: 'Confirmado', fromCache: false, hasPendingWrites: false },
      },
    ];

    const munActor: ActorContext = {
      uid: 'admin-mun-caala',
      nome: 'Subcom. Rosa',
      email: 'caala@sincra.ao',
      role: 'ADMIN_MUNICIPAL',
      rawRole: 'ADMIN_MUNICIPAL',
      isLegacyCompat: false,
      unidadeId: 'unit_cmd_mun_caala',
      scopeType: 'UNIT',
      scopeMode: 'SUBTREE',
      scopeUnitId: 'unit_cmd_mun_caala',
      provinceIds: ['huambo'],
    };

    const idx = await buildJurisdictionalLookupIndex({
      actor: munActor,
      units,
      assets,
      personnel,
      canViewPii: true,
    });

    // Talatona é excluída do índice local da Caála
    expect(idx.allowedUnitIds).toEqual(['unit_cmd_mun_caala', 'unit_esq_1_caala']);
    expect(idx.assets.map((a) => a.numeroSerie)).toEqual(['AKM-CAA-0091']);
    expect(idx.personnel.length).toBe(1);
    expect(idx.personnel[0].nipMasked).toBe(maskNipValue('PNA-44102'));
    expect(idx.personnel[0].nipTokenHash).toBe(await hashNipToken('pna-44102'));

    const nowMs = Date.parse('2026-06-15T12:00:00Z');
    const freshTs = '2026-06-15T10:00:00Z';

    // Pesquisa por série encontra arma e armaria formatada [HUA-CAA-ESQ01]
    const gunRes = await executeTacticalLookup(idx, 'AKM-CAA-0091', {
      isOnline: false,
      cacheSyncedAt: freshTs,
      lastRevocationSyncAt: freshTs,
      isRemoteUnit: false,
      revocationConfig: { standardMaxAgeHours: 24, remoteMaxAgeHours: 72 },
      nowMs,
    });
    expect(gunRes.resolutionStatus).toBe('FOUND');
    expect(gunRes.assetMatches[0].armoryLabel).toBe('[HUA-CAA-ESQ01] — 1.ª Esquadra Policial da Caála');

    // Pesquisa por NIP com permissão PII encontra via hash e nunca expõe nome civil
    const nipRes = await executeTacticalLookup(idx, 'PNA-44102', {
      isOnline: false,
      cacheSyncedAt: freshTs,
      lastRevocationSyncAt: freshTs,
      isRemoteUnit: false,
      revocationConfig: { standardMaxAgeHours: 24, remoteMaxAgeHours: 72 },
      nowMs,
    });
    expect(nipRes.resolutionStatus).toBe('FOUND');
    expect(nipRes.personnelMatches[0].nipMasked).toBe('******102');
    expect(JSON.stringify(nipRes)).not.toContain('Agente Civil Caála Confidencial');

    // Registo fora da jurisdição (Talatona) devolve NOT_FOUND_IN_LOCAL_CACHE (não afirma Inexistente)
    const outsideRes = await executeTacticalLookup(idx, 'AKM-TAL-9999', {
      isOnline: true,
      cacheSyncedAt: freshTs,
      lastRevocationSyncAt: freshTs,
      isRemoteUnit: false,
      revocationConfig: { standardMaxAgeHours: 24, remoteMaxAgeHours: 72 },
      nowMs,
    });
    expect(outsideRes.resolutionStatus).toBe('NOT_FOUND_IN_LOCAL_CACHE');

    // Auditor não indexa nem consulta NIP
    const auditorActor: ActorContext = {
      ...munActor,
      uid: 'aud-nac',
      role: 'AUDITOR_NACIONAL',
      rawRole: 'AUDITOR_NACIONAL',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: null,
      provinceIds: [],
    };
    const audIdx = await buildJurisdictionalLookupIndex({
      actor: auditorActor,
      units,
      assets,
      personnel,
      canViewPii: true,
    });
    expect(audIdx.canMatchNip).toBe(false);
    expect(audIdx.personnel.length).toBe(0);

    const audNipSearch = await executeTacticalLookup(audIdx, 'PNA-44102', {
      isOnline: true,
      cacheSyncedAt: freshTs,
      lastRevocationSyncAt: freshTs,
      isRemoteUnit: false,
      revocationConfig: { standardMaxAgeHours: 24, remoteMaxAgeHours: 72 },
      nowMs,
    });
    expect(audNipSearch.personnelMatches.length).toBe(0);
    // Online + Nacional + cache/revogação frescas => Inexistente
    expect(audNipSearch.resolutionStatus).toBe('NOT_EXISTENT');

    // Com cache expirada em âmbito Nacional -> NOT_FOUND_IN_LOCAL_CACHE + flags expiradas
    const staleSearch = await executeTacticalLookup(audIdx, 'DESCONHECIDO-000', {
      isOnline: true,
      cacheSyncedAt: '2026-06-10T00:00:00Z',
      lastRevocationSyncAt: '2026-06-10T00:00:00Z',
      isRemoteUnit: false,
      revocationConfig: { standardMaxAgeHours: 24, remoteMaxAgeHours: 72 },
      nowMs,
    });
    expect(staleSearch.cacheExpired).toBe(true);
    expect(staleSearch.revocationStale).toBe(true);
    expect(staleSearch.resolutionStatus).toBe('NOT_FOUND_IN_LOCAL_CACHE');
  });

  it('emite token vinculado ao unitCode com pré-vínculo ao Dicionário Central e regista TOKEN_CONSUME', async () => {
    resetDevSandboxData();
    const adminActor: ActorContext = {
      uid: 'dev_admin_nac',
      nome: 'Cmdt. Silveira Neto',
      email: 'admin.nacional@sincra.dev',
      role: 'ADMIN_NACIONAL',
      rawRole: 'ADMIN_NACIONAL',
      isLegacyCompat: false,
      unidadeId: 'unit_cmd_nac',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: null,
      provinceIds: [],
    };

    let auditLogs: AuditLog[] = [];
    const unsub = devSandboxRepositories.audit.subscribe(
      {
        role: 'ADMIN_NACIONAL',
        unidadeId: 'unit_cmd_nac',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        scopeUnitId: null,
        provinceIds: [],
      },
      {
        onData: (rows) => {
          auditLogs = rows;
        },
        onError: () => undefined,
      }
    );

    const issued = await devSandboxRepositories.zeroTrust.issueActivationCode(
      {
        unidadeId: 'unit_esq_1_caala',
        role: 'OPERADOR',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit_esq_1_caala',
        provinceIds: ['huambo'],
        targetLabel: 'Operador Armeiro Turno A',
        expiresInHours: 24,
        nomeCivil: 'Inspector Civil Antunes',
        numeroNip: 'PNA-99210',
        motivo: 'Provisionamento inicial da 1ª Esquadra da Caála',
      },
      adminActor
    );

    expect(issued.registryItem.unitCode).toBe('HUA-CAA-ESQ01');
    expect(issued.registryItem.centralIdentityRef).toBeTruthy();

    const preview = await devSandboxRepositories.zeroTrust.verifyActivationTokenByRaw(
      issued.rawToken
    );
    expect(preview.unitCode).toBe('HUA-CAA-ESQ01');
    expect(preview.centralIdentityRef).toBe(issued.registryItem.centralIdentityRef);

    const activated = await devSandboxRepositories.zeroTrust.activateAccountWithToken({
      rawToken: issued.rawToken,
      nome: 'Agente Turno A',
      email: 'turno.a@sincra.dev',
      password: 'PasswordSegura2026!',
    });
    expect(activated.email).toBe('turno.a@sincra.dev');

    expect(auditLogs.some((l) => l.acao === 'DIRECTORY_UPSERT')).toBe(true);
    expect(auditLogs.some((l) => l.acao === 'TOKEN_ISSUE')).toBe(true);
    expect(auditLogs.some((l) => l.acao === 'TOKEN_CONSUME')).toBe(true);

    // Reutilização do mesmo token deve falhar
    await expect(
      devSandboxRepositories.zeroTrust.verifyActivationTokenByRaw(issued.rawToken)
    ).rejects.toThrow();

    unsub();
  });
});

describe('SINCRA — UnitInlinePicker & Revelação Progressiva (UX Minimalista)', () => {
  const sampleParent: Unit = {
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
    coordenadas: { latitude: -12.8521, longitude: 15.5608, verification: 'VERIFIED' },
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: { syncStatus: 'Confirmado', fromCache: false, hasPendingWrites: false },
  };

  const sampleChild: Unit = {
    id: 'unit_esq_1_caala',
    nome: '1.ª Esquadra Policial da Caála',
    codigo: 'ESQ-CAA-01',
    unitCode: 'HUA-CAA-ESQ01',
    provincia: 'Huambo',
    provinceId: 'huambo',
    tipoUnidade: 'ESQUADRA',
    branchType: 'PNA',
    municipalityId: 'huambo__caala',
    communeId: null,
    unidadeSuperiorId: 'unit_cmd_mun_caala',
    ancestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala'],
    jurisdictionCommandId: 'unit_cmd_mun_caala',
    delegacaoMunicipalId: 'unit_cmd_mun_caala',
    coordenadas: { latitude: -12.854, longitude: 15.562, verification: 'PROVISIONAL' },
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: { syncStatus: 'Pendente', fromCache: true, hasPendingWrites: true },
  };

  it('filtra opções por código orgânico e nome e resolve metadados autorizados do escopo', () => {
    const units = [sampleParent, sampleChild];
    const filteredByCode = filterUnitPickerOptions(units, 'HUA-CAA-ESQ01', {
      value: 'ALL',
      label: 'Todas Unidades',
    });
    expect(filteredByCode.map((o) => o.value)).toEqual(['unit_esq_1_caala']);

    const filteredEmpty = filterUnitPickerOptions(units, 'Todas');
    expect(filteredEmpty.length).toBe(0);

    const filteredWithSentinel = filterUnitPickerOptions(units, 'Todas', {
      value: 'ALL',
      label: 'Todas Unidades',
    });
    expect(filteredWithSentinel.map((o) => o.value)).toEqual(['ALL']);

    const refMap = new Map(units.map((u) => [u.id, u]));
    const munMap = new Map([['huambo__caala', 'Caála']]);
    const metaPending = buildUnitDetailsMetadata({
      unit: sampleChild,
      referenceUnitMap: refMap,
      provinces: OFFICIAL_PROVINCES_SEED,
      munMap,
      isOnline: true,
    });

    expect(metaPending.provName).toBe('Huambo');
    expect(metaPending.munName).toBe('Caála');
    expect(metaPending.branchLabel).toContain('Polícia Nacional de Angola');
    expect(metaPending.delegacaoLabel).toBe('[HUA-CAA-CMD01] — Comando Municipal da Caála');
    expect(metaPending.wgs84Label).toContain('-12.85400, 15.56200');
    expect(metaPending.syncStatus).toBe('Pendente');

    expect(resolveUnitSyncDisplayStatus(sampleParent, true)).toBe('Sincronizado');
    expect(resolveUnitSyncDisplayStatus(sampleParent, false)).toBe('Offline');
    expect(resolveUnitSyncDisplayStatus(sampleChild, false)).toBe('Pendente');
  });

  it('reposiciona o Portal automaticamente dentro dos limites da viewport', () => {
    // Próximo ao fundo do ecrã -> vira para cima ('top') e faz clamp horizontal
    const flippedTop = computeFloatingBoxPosition({
      anchor: { top: 680, bottom: 724, left: 950, right: 1020, width: 70 },
      viewport: { width: 1024, height: 740 },
      desiredWidth: 360,
      measuredHeight: 260,
      alignRight: true,
    });
    expect(flippedTop.placement).toBe('top');
    expect(flippedTop.left + flippedTop.width).toBeLessThanOrEqual(1016);
    expect(flippedTop.top).toBeGreaterThanOrEqual(8);

    // Viewport mobile estreita (320px) -> adapta largura com margem de 8px
    const narrowMobile = computeFloatingBoxPosition({
      anchor: { top: 100, bottom: 144, left: 200, right: 310, width: 110 },
      viewport: { width: 320, height: 640 },
      desiredWidth: 360,
      measuredHeight: 240,
      alignRight: true,
    });
    expect(narrowMobile.placement).toBe('bottom');
    expect(narrowMobile.left).toBe(8);
    expect(narrowMobile.width).toBe(304);
  });

  it('renderiza UnitInlinePicker em linha única com alvo táctil >=44px e zero pills rounded-full', () => {
    const html = renderToStaticMarkup(
      createElement(UnitInlinePicker, {
        value: 'unit_esq_1_caala',
        onChange: () => undefined,
        units: [sampleParent, sampleChild],
        isOnline: true,
      })
    );

    expect(html).toContain('role="combobox"');
    expect(html).toContain('[HUA-CAA-ESQ01] — 1.ª Esquadra Policial da Caála');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('Detalhes');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain('rounded-full');
  });

  it('renderiza badges compactos herdados e secção + Detalhes recolhida em UnitFormModal', () => {
    const munHtml = renderToStaticMarkup(
      createElement(TerritorySelector, {
        provinceId: 'huambo',
        municipalityId: 'huambo__caala',
        communeId: null,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED.filter((m) => m.provinceId === 'huambo'),
        communes: [],
        allowedProvinceIds: 'ALL',
        lockProvince: true,
        lockMunicipality: true,
        compactInheritedBadges: true,
        onChange: () => undefined,
      })
    );
    expect(munHtml).toContain('Província (Herdado):');
    expect(munHtml).toContain('Município (Herdado):');
    expect(munHtml).not.toContain('<select');

    const adminActor: ActorContext = {
      uid: 'admin-nac',
      nome: 'Admin Central',
      email: 'central@sincra.ao',
      role: 'ADMIN_NACIONAL',
      rawRole: 'ADMIN_NACIONAL',
      isLegacyCompat: false,
      unidadeId: 'unit_cmd_nac',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: null,
      provinceIds: [],
    };

    const formHtml = renderToStaticMarkup(
      createElement(UnitFormModal, {
        open: true,
        editing: null,
        actor: adminActor,
        units: [sampleParent, sampleChild],
        provinces: OFFICIAL_PROVINCES_SEED,
        municipalities: OFFICIAL_MUNICIPALITIES_SEED.filter((m) => m.provinceId === 'huambo'),
        communes: [],
        allowedProvinceIds: 'ALL',
        defaultProvinceId: 'huambo',
        onClose: () => undefined,
        onSaved: () => undefined,
        onError: () => undefined,
      })
    );
    expect(formHtml).toContain('+ Detalhes');
    expect(formHtml).toContain('aria-expanded="false"');
    // Campos secundários recolhidos inicialmente
    expect(formHtml).not.toContain('Georreferenciação GPS (Opcional — WGS84)');
    expect(formHtml).not.toContain('rounded-full');
  });
});

describe('SINCRA — Consolidação Módulo Início: Catálogo Resiliente, Rules e Pseudonimização no Estado', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  const sampleUnit: Unit = {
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
    coordenadas: null,
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  };

  const samplePersonnel: Personnel[] = [
    {
      id: 'pers_alpha_01',
      nomeCompleto: 'Comissário Mateus Tchivela',
      numeroMatricula: 'NIP-88241-HUA',
      cargo: 'Comandante de Esquadra',
      unidadeId: 'unit_esq_1_caala',
      provinceId: 'huambo',
      unidadeAncestorIds: ['unit_cmd_nac', 'unit_cmd_prov_hua', 'unit_cmd_mun_caala', 'unit_esq_1_caala'],
      estado: 'Ativo',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      syncMeta: CONFIRMED,
    },
  ];

  it('1. firestore.rules bloqueia utilizador com estado "Ativo" + status "SUSPENSO" (precedência de revogação)', () => {
    expect(rulesText).toContain('function isRevokedOrInactiveStatus(val)');
    expect(rulesText).toContain("'SUSPENSO'");
    expect(rulesText).toContain('!isRevokedOrInactiveStatus(estadoVal)');
    expect(rulesText).toContain('!isRevokedOrInactiveStatus(statusVal)');
    expect(rulesText).toContain("(estadoVal == null || estadoVal == 'Ativo')");
    expect(rulesText).toContain("(statusVal == null || statusVal == 'Ativo')");
    expect(rulesText).toContain("p.get('revoked', false) != true");
    expect(rulesText).toContain("p.get('suspended', false) != true");
  });

  it('2. firestore.rules exige emailVerified == true de forma uniforme (Opção A) no catálogo territorial e restringe escrita a ADMIN_NACIONAL', () => {
    expect(rulesText).toContain('function isVerifiedEmail()');
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('function isLegacyValidProfileP(p)');
    expect(rulesText).toMatch(/function isActiveUser\(\)\s*\{\s*return isVerifiedActiveUser\(\);/);
    expect(rulesText).toMatch(/function isVerifiedActiveUser\(\)\s*\{\s*let u = callerRes\(\);\s*return isVerifiedEmail\(\) && u != null && isActiveP\(u\.data\);/);
    expect(rulesText).not.toContain('isVerifiedEmail() || isLegacyValidProfileP');
    expect(rulesText).toMatch(/match \/provinces\/\{provinceId\}[\s\S]*allow get: if isValidId\(provinceId\) && isActiveUser\(\);\s*allow list: if isActiveUser\(\);/);
    expect(rulesText).toMatch(/match \/municipalities\/\{munId\}[\s\S]*allow get: if isValidId\(munId\) && isActiveUser\(\);\s*allow list: if isActiveUser\(\);/);
    expect(rulesText).toMatch(/match \/communes\/\{comId\}[\s\S]*allow get: if isValidId\(comId\) && isActiveUser\(\);\s*allow list: if isActiveUser\(\);/);
    expect(rulesText).toMatch(/match \/communes\/\{comId\}[\s\S]*isNationalAdminAuth\(\)/);
  });

  it('3. Pesquisa sem canViewPii exibe apenas codinome operacional (OP-...) com zero nomes civis ou NIPs', () => {
    const projected = samplePersonnel.map((p) =>
      projectPersonnelForActor(p, 'OPERADOR', false)
    );
    const expectedCodename = getPersonnelOperationalCodename('pers_alpha_01');
    expect(expectedCodename).toBe('OP-PHA_01');
    expect(projected[0].nomeCompleto).toBe(expectedCodename);
    expect(projected[0].numeroMatricula).toBe(REDACTED_ID);
    expect(projected[0].cargo).toBe(REDACTED_ID);

    // Mesmo que o componente receba lista bruta, canViewPii=false impede carregar PII no estado das opções
    const optionsNoPii = buildResponsibleLookupOptions(samplePersonnel, [sampleUnit], false);
    expect(optionsNoPii).toHaveLength(1);
    expect(optionsNoPii[0].codename).toBe(expectedCodename);
    expect(optionsNoPii[0].civilName).toBeUndefined();
    expect(optionsNoPii[0].numeroMatricula).toBeUndefined();
    expect(optionsNoPii[0].cargo).toBeUndefined();
    expect(JSON.stringify(optionsNoPii)).not.toContain('Mateus Tchivela');
    expect(JSON.stringify(optionsNoPii)).not.toContain('NIP-88241-HUA');
    expect(JSON.stringify(optionsNoPii)).not.toContain('Comandante de Esquadra');

    // Pesquisar por nome civil ou NIP sem canViewPii devolve vazio; pesquisar por OP-... encontra
    expect(filterResponsibleLookupOptions(optionsNoPii, 'Mateus')).toHaveLength(0);
    expect(filterResponsibleLookupOptions(optionsNoPii, 'NIP-88241')).toHaveLength(0);
    expect(filterResponsibleLookupOptions(optionsNoPii, expectedCodename)).toHaveLength(1);

    const htmlNoPii = renderToStaticMarkup(
      createElement(TargetResponsiblePicker, {
        value: '',
        selectedPersonId: 'pers_alpha_01',
        onChange: () => undefined,
        personnel: samplePersonnel,
        units: [sampleUnit],
        canViewPii: false,
        movementType: 'Atribuição',
      })
    );
    expect(htmlNoPii).toContain('data-pii-mode="pseudonymized"');
    expect(htmlNoPii).toContain(expectedCodename);
    expect(htmlNoPii).not.toContain('Mateus Tchivela');
    expect(htmlNoPii).not.toContain('NIP-88241-HUA');
  });

  it('4. Movimento persistido sem canViewPii tem zero PII (nomeCivil, cargo, NIP) no payload/estado e preserva separação semântica', async () => {
    const resolvedNoPii = resolveTargetResponsiblePayload({
      targetValue: getPersonnelOperationalCodename('pers_alpha_01'),
      selectedPersonId: 'pers_alpha_01',
      personnel: samplePersonnel,
      units: [sampleUnit],
      canViewPii: false,
      movementType: 'Atribuição',
    });
    expect(resolvedNoPii.responsavelRecebedorId).toBe('pers_alpha_01');
    expect(resolvedNoPii.responsavelRecebedorNome).toBe('OP-PHA_01');
    expect(resolvedNoPii.responsavelRecebedorCargo).toBe('');

    // Separação semântica: unitCode nunca é atribuído a responsavelRecebedorId
    const unitCodeAttempt = resolveTargetResponsiblePayload({
      targetValue: 'HUA-CAA-ESQ01',
      selectedPersonId: 'HUA-CAA-ESQ01',
      personnel: samplePersonnel,
      units: [sampleUnit],
      canViewPii: true,
      movementType: 'Atribuição',
    });
    expect(unitCodeAttempt.responsavelRecebedorId).toBeNull();

    // Fluxo persistido no repositório sem canViewPii (Nível 1 Contenção)
    resetDevSandboxData();
    const opActor: ActorContext = {
      uid: 'dev_operador_esq1',
      nome: 'Ag. 1.ª Classe Paulo Kiala',
      email: 'operador.esq1@sincra.dev',
      role: 'OPERADOR',
      rawRole: 'OPERADOR',
      isLegacyCompat: false,
      unidadeId: 'unit_esq_1_caala',
      scopeType: 'UNIT',
      scopeMode: 'EXACT',
      scopeUnitId: 'unit_esq_1_caala',
      provinceIds: ['huambo'],
    };
    const strictLevel1Policy: SecurityPolicy[] = [
      makePolicy({
        id: 'unit_unit_esq_1_caala',
        targetType: 'UNIT',
        targetId: 'unit_esq_1_caala',
        provinceId: 'huambo',
        level: 2,
        allowPiiView: false,
      }),
    ];

    let capturedAssets: Asset[] = [];
    const unsubAssets = devSandboxRepositories.inventory.subscribe(
      {
        role: opActor.role,
        unidadeId: opActor.unidadeId,
        scopeType: opActor.scopeType,
        scopeMode: opActor.scopeMode,
        scopeUnitId: opActor.scopeUnitId,
        provinceIds: opActor.provinceIds,
      },
      {
        onData: (rows) => {
          capturedAssets = rows;
        },
        onError: () => undefined,
      }
    );
    let capturedMovements: Movement[] = [];
    const unsubMovs = devSandboxRepositories.movements.subscribe(
      {
        role: opActor.role,
        unidadeId: opActor.unidadeId,
        scopeType: opActor.scopeType,
        scopeMode: opActor.scopeMode,
        scopeUnitId: opActor.scopeUnitId,
        provinceIds: opActor.provinceIds,
      },
      {
        onData: (rows) => {
          capturedMovements = rows;
        },
        onError: () => undefined,
      }
    );
    let capturedPii: PiiRecord[] = [];
    const unsubPii = devSandboxRepositories.pii.subscribe(
      {
        role: opActor.role,
        unidadeId: opActor.unidadeId,
        scopeType: opActor.scopeType,
        scopeMode: opActor.scopeMode,
        scopeUnitId: opActor.scopeUnitId,
        provinceIds: opActor.provinceIds,
      },
      {
        onData: (rows) => {
          capturedPii = rows;
        },
        onError: () => undefined,
      }
    );

    const targetAsset = capturedAssets[0];
    const movId = await devSandboxRepositories.movements.registerMovement(
      {
        tipo: 'Manutenção',
        bemId: targetAsset.id,
        unidadeDestinoId: targetAsset.unidadeId,
        responsavelRecebedorId: 'pers_1',
        responsavelRecebedorNome: 'Chefe de Esquadra Joaquim Sambambi',
        responsavelRecebedorCargo: 'Comandante de Esquadra',
        docReferencia: 'GUIA-MAN-01',
        observacoes: 'Sem PII',
      },
      targetAsset,
      opActor,
      true,
      sampleUnit,
      sampleUnit,
      strictLevel1Policy
    );

    const savedMovement = capturedMovements.find((m) => m.id === movId);
    const savedPii = capturedPii.find((p) => p.entityId === movId);
    expect(savedMovement).toBeTruthy();
    expect(savedMovement?.responsavelRecebedorCargo).toBe('');
    expect(JSON.stringify(savedMovement)).not.toContain('Joaquim Sambambi');
    expect(JSON.stringify(savedMovement)).not.toContain('Comandante de Esquadra');
    expect(JSON.stringify(savedMovement)).not.toContain('PNA-44102');
    expect(savedPii?.responsavelNome).toBe('OP-PERS_1');
    expect(savedPii?.responsavelCargo).toBe('');
    expect(savedPii?.registadoPorNome).toBe(getPersonnelOperationalCodename(opActor.uid));
    expect(JSON.stringify(savedPii)).not.toContain('Joaquim Sambambi');
    expect(JSON.stringify(savedPii)).not.toContain('Paulo Kiala');

    // DashboardPage renderiza UnitInlinePicker em Transferência e TargetResponsiblePicker pseudonimizado em Atribuição
    const dashTransferHtml = renderToStaticMarkup(
      createElement(DashboardPage, {
        actor: opActor,
        assets: capturedAssets,
        movements: capturedMovements,
        units: [sampleUnit],
        personnel: samplePersonnel.map((p) => projectPersonnelForActor(p, opActor.role, false)),
        securityPolicies: strictLevel1Policy,
        capabilities: evaluateEffectiveCapabilities(opActor, sampleUnit, strictLevel1Policy),
        isOnline: true,
        onError: () => undefined,
      })
    );
    expect(dashTransferHtml).toContain('data-pii-mode="pseudonymized"');
    expect(dashTransferHtml).not.toContain('Mateus Tchivela');
    expect(dashTransferHtml).not.toContain('NIP-88241-HUA');

    unsubAssets();
    unsubMovs();
    unsubPii();
  });

  it('5. Catálogo territorial distingue remoto, fallback local (vazio), desactualizado, erro 403 e offline sem mascarar 403 como offline', () => {
    // 5a. Remoto vazio online -> fallback_local usando seeds oficiais
    const emptyFallback = resolveCatalogResourceState({
      remoteItems: [],
      seedItems: OFFICIAL_COMMUNES_SEED,
      isOnline: true,
      error: null,
      expectedVersion: TERRITORIAL_SEED_VERSION,
    });
    expect(emptyFallback.status.state).toBe('local_fallback');
    expect(emptyFallback.status.syncCode).toBe('LOCAL_FALLBACK');
    expect(emptyFallback.status.usingFallbackSeed).toBe(true);
    expect(emptyFallback.items.length).toBe(OFFICIAL_COMMUNES_SEED.length);

    // 5b. Offline -> offline com fallback se vazio
    const offlineEmpty = resolveCatalogResourceState({
      remoteItems: [],
      seedItems: OFFICIAL_MUNICIPALITIES_SEED,
      isOnline: false,
      error: new Error('unavailable: client is offline'),
      expectedVersion: TERRITORIAL_SEED_VERSION,
    });
    expect(offlineEmpty.status.state).toBe('offline');
    expect(offlineEmpty.status.syncCode).toBe('CONNECTIVITY_ERROR');
    expect(offlineEmpty.items.length).toBe(OFFICIAL_MUNICIPALITIES_SEED.length);

    // 5c. Erro 403 / permission-denied NUNCA é mascarado como offline (mesmo quando isOnline=false)
    const permErr = new Error(
      '{"error":"Missing or insufficient permissions (permission-denied)","operationType":"list","path":"communes"}'
    );
    expect(isPermissionDeniedError(permErr)).toBe(true);
    expect(isOfflineOrUnavailableError(permErr)).toBe(false);

    const permDenied = resolveCatalogResourceState({
      remoteItems: [],
      seedItems: OFFICIAL_COMMUNES_SEED,
      isOnline: false,
      error: permErr,
      expectedVersion: TERRITORIAL_SEED_VERSION,
    });
    expect(permDenied.status.state).toBe('permission_error');
    expect(permDenied.status.syncCode).toBe('AUTHORIZATION_ERROR');
    expect(permDenied.status.errorMessage).toBeTruthy();

    // 5d. Remoto desactualizado (fromCache ou versão divergente) -> stale / LOCAL_FALLBACK
    const staleByVersion = resolveCatalogResourceState({
      remoteItems: [
        {
          ...OFFICIAL_PROVINCES_SEED[0],
          versao: '2024.01.0',
          syncMeta: CONFIRMED,
        },
      ],
      seedItems: OFFICIAL_PROVINCES_SEED,
      isOnline: true,
      error: null,
      expectedVersion: TERRITORIAL_SEED_VERSION,
    });
    expect(staleByVersion.status.state).toBe('stale');
    expect(staleByVersion.status.syncCode).toBe('LOCAL_FALLBACK');

    // 5e. Remoto fresco e confirmado -> remote / REMOTE_SYNCED
    const freshRemote = resolveCatalogResourceState({
      remoteItems: [
        {
          ...OFFICIAL_PROVINCES_SEED[0],
          versao: TERRITORIAL_SEED_VERSION,
          syncMeta: CONFIRMED,
        },
      ],
      seedItems: OFFICIAL_PROVINCES_SEED,
      isOnline: true,
      error: null,
      expectedVersion: TERRITORIAL_SEED_VERSION,
    });
    expect(freshRemote.status.state).toBe('remote');
    expect(freshRemote.status.syncCode).toBe('REMOTE_SYNCED');

    const telemetry = buildTerritorialCatalogTelemetry({
      provinces: freshRemote.status,
      municipalities: emptyFallback.status,
      communes: permDenied.status,
    });
    expect(telemetry.overallState).toBe('permission_error');
    expect(telemetry.overallSyncCode).toBe('AUTHORIZATION_ERROR');
  });
});

describe('SINCRA — Consolidação Transversal de Identidade & Pseudonimização (Movimentações, Inventário e Equipa)', () => {
  it('Movimentações e Inventário: canViewPii=false bloqueia nomes civis/NIPs na UI, pickers e persistência dos repositórios', async () => {
    resetDevSandboxData();

    const adminProvActor: ActorContext = {
      uid: 'dev_admin_prov_hua',
      nome: 'Comissário Provincial Civil Real',
      email: 'admin.hua@sincra.dev',
      role: 'ADMIN_PROVINCIAL',
      rawRole: 'ADMIN_PROVINCIAL',
      isLegacyCompat: false,
      unidadeId: 'unit_cmd_prov_huambo',
      scopeType: 'PROVINCE',
      scopeMode: 'SUBTREE',
      scopeUnitId: 'unit_cmd_prov_huambo',
      provinceIds: ['huambo'],
    };

    const strictUnit: Unit = {
      id: 'unit_esq_1_caala',
      nome: '1.ª Esquadra da Caála',
      codigo: 'ESQ1-CAA',
      unitCode: 'HUA-CAA-ESQ01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'ESQUADRA',
      branchType: 'PNA',
      municipalityId: 'huambo__caala',
      communeId: null,
      unidadeSuperiorId: 'unit_cmd_mun_caala',
      ancestorIds: ['unit_cmd_prov_huambo', 'unit_cmd_mun_caala'],
      coordenadas: null,
      estado: 'Ativa',
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
      syncMeta: CONFIRMED,
    };

    const hiddenPolicies: SecurityPolicy[] = [
      makePolicy({
        id: 'prov_huambo',
        targetType: 'PROVINCE',
        targetId: 'huambo',
        provinceId: 'huambo',
        level: 3,
        allowCrossUnitTransfers: true,
        allowPiiView: false,
      }),
    ];

    const capsNoPii = evaluateEffectiveCapabilities(adminProvActor, strictUnit, hiddenPolicies);
    expect(capsNoPii.canViewPii).toBe(false);

    const sensitivePersonnel: Personnel[] = [
      {
        id: 'pers_sigilo_09',
        nomeCompleto: 'Subinspector Eugénio Chipopa',
        numeroMatricula: 'NIP-99402-HUA',
        cargo: 'Comandante de Pelotão',
        unidadeId: strictUnit.id,
        provinceId: 'huambo',
        estado: 'Ativo',
        createdAt: '2026-04-01T00:00:00Z',
        updatedAt: '2026-04-01T00:00:00Z',
        syncMeta: CONFIRMED,
      },
    ];
    const projectedPersonnel = sensitivePersonnel.map((p) =>
      projectPersonnelForActor(p, adminProvActor.role, capsNoPii.canViewPii)
    );

    let capturedAssets: Asset[] = [];
    let capturedPii: PiiRecord[] = [];
    let capturedLogs: AuditLog[] = [];
    const scope = {
      role: adminProvActor.role,
      unidadeId: adminProvActor.unidadeId,
      scopeType: adminProvActor.scopeType,
      scopeMode: adminProvActor.scopeMode,
      scopeUnitId: adminProvActor.scopeUnitId,
      provinceIds: adminProvActor.provinceIds,
    };
    const unsubAssets = devSandboxRepositories.inventory.subscribe(scope, {
      onData: (rows) => {
        capturedAssets = rows;
      },
      onError: () => undefined,
    });
    const unsubPii = devSandboxRepositories.pii.subscribe(scope, {
      onData: (rows) => {
        capturedPii = rows;
      },
      onError: () => undefined,
    });
    const unsubLogs = devSandboxRepositories.audit.subscribe(scope, {
      onData: (rows) => {
        capturedLogs = rows;
      },
      onError: () => undefined,
    });

    // Criação e edição em inventário com canViewPii: false nunca persiste nome civil
    const createdBemId = await devSandboxRepositories.inventory.create(
      {
        numeroSerie: 'AKM-PII-001',
        categoria: 'Armamento',
        marca: 'Kalashnikov',
        modelo: 'AKM-47',
        dataAquisicao: '2026-04-05',
        unidadeId: strictUnit.id,
        responsavelAtualId: 'pers_sigilo_09',
        responsavelAtualNome: 'Subinspector Eugénio Chipopa',
        estado: 'Atribuído',
        observacoes: 'Teste sigilo inventário',
      },
      adminProvActor,
      strictUnit,
      { canViewPii: false }
    );

    const createdAsset = capturedAssets.find((a) => a.id === createdBemId);
    const createdPii = capturedPii.find((p) => p.entityId === createdBemId);
    expect(createdAsset).toBeTruthy();
    expect(createdAsset?.responsavelAtualId).toBe('pers_sigilo_09');
    expect(createdPii?.responsavelNome).toBe(getPersonnelOperationalCodename('pers_sigilo_09'));
    expect(JSON.stringify(createdAsset)).not.toContain('Eugénio Chipopa');
    expect(JSON.stringify(createdPii)).not.toContain('Eugénio Chipopa');

    // Actualização em inventário com canViewPii: false também bloqueia PII nominal e actorNome civil
    await devSandboxRepositories.inventory.update(
      {
        id: createdBemId,
        numeroSerie: 'AKM-PII-001',
        categoria: 'Armamento',
        marca: 'Kalashnikov',
        modelo: 'AKM-47',
        dataAquisicao: '2026-04-05',
        unidadeId: strictUnit.id,
        responsavelAtualId: 'pers_sigilo_09',
        responsavelAtualNome: 'Subinspector Eugénio Chipopa',
        estado: 'Em Manutenção',
        observacoes: 'Revisão oficina',
      },
      adminProvActor,
      strictUnit,
      { canViewPii: false }
    );
    const updatedPii = capturedPii.find((p) => p.entityId === createdBemId);
    const latestAudit = capturedLogs[0];
    const latestAuditPii = capturedPii.find((p) => p.entityId === latestAudit?.id);
    expect(updatedPii?.responsavelNome).toBe('OP-ILO_09');
    expect(latestAuditPii?.actorNome).toBe(getPersonnelOperationalCodename(adminProvActor.uid));
    expect(JSON.stringify(latestAuditPii)).not.toContain('Comissário Provincial Civil Real');

    // Gestão nominal em personnelRepository é bloqueada quando canViewPii === false
    await expect(
      devSandboxRepositories.personnel.create(
        {
          nomeCompleto: 'Agente Bloqueado',
          numeroMatricula: 'NIP-0001',
          cargo: 'Agente',
          unidadeId: strictUnit.id,
          estado: 'Ativo',
        },
        adminProvActor,
        strictUnit,
        { canViewPii: false }
      )
    ).rejects.toThrow();

    // Renderização estática de MovementsPage e InventoryPage sem fuga de PII
    const movSample: Movement[] = [
      {
        id: 'mov-sig-1',
        tipo: 'Atribuição',
        dataHora: '2026-04-06T09:00:00Z',
        bemId: createdBemId,
        bemNumeroSerie: 'AKM-PII-001',
        unidadeOrigemId: strictUnit.id,
        unidadeDestinoId: strictUnit.id,
        responsavelRecebedorId: null,
        responsavelRecebedorNome: REDACTED_NAME,
        responsavelRecebedorCargo: REDACTED_ID,
        registadoPorUid: adminProvActor.uid,
        registadoPorNome: REDACTED_NAME,
        docReferencia: 'GUIA-SIG-01',
        observacoes: '',
        estadoBemResultante: 'Atribuído',
        createdAt: '2026-04-06T09:00:00Z',
        syncMeta: CONFIRMED,
      },
    ];
    const movementsHtml = renderToStaticMarkup(
      createElement(MovementsPage, {
        actor: adminProvActor,
        movements: movSample,
        assets: capturedAssets,
        units: [strictUnit],
        personnel: projectedPersonnel,
        securityPolicies: hiddenPolicies,
        capabilities: capsNoPii,
        isOnline: true,
        onError: () => undefined,
      })
    );
    expect(movementsHtml).not.toContain('Eugénio Chipopa');
    expect(movementsHtml).not.toContain('NIP-99402-HUA');

    const inventoryHtml = renderToStaticMarkup(
      createElement(InventoryPage, {
        actor: adminProvActor,
        assets: [
          {
            ...createdAsset!,
            responsavelAtualNome: 'Subinspector Eugénio Chipopa',
          },
        ],
        units: [strictUnit],
        personnel: projectedPersonnel,
        capabilities: capsNoPii,
        isOnline: true,
        onError: () => undefined,
      })
    );
    expect(inventoryHtml).toContain(REDACTED_NAME);
    expect(inventoryHtml).not.toContain('Eugénio Chipopa');
    expect(inventoryHtml).not.toContain('NIP-99402-HUA');

    // Garante uso de TargetResponsiblePicker em MovementsPage e InventoryPage
    const movPageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/MovementsPage.tsx'), 'utf8');
    const invPageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/InventoryPage.tsx'), 'utf8');
    expect(movPageSrc).toContain('TargetResponsiblePicker');
    expect(movPageSrc).toContain('UnitInlinePicker');
    expect(invPageSrc).toContain('TargetResponsiblePicker');
    expect(invPageSrc).toContain('UnitInlinePicker');

    unsubAssets();
    unsubPii();
    unsubLogs();
  });

  it('Equipa/Provisionamento: canViewPii=false pseudonimiza utilizadores, preserva nome armazenado e isola /central_identity_directory', async () => {
    resetDevSandboxData();

    const adminProvActor: ActorContext = {
      uid: 'dev_admin_prov_hua',
      nome: 'Comissário Provincial Civil Real',
      email: 'admin.hua@sincra.dev',
      role: 'ADMIN_PROVINCIAL',
      rawRole: 'ADMIN_PROVINCIAL',
      isLegacyCompat: false,
      unidadeId: 'unit_cmd_prov_huambo',
      scopeType: 'PROVINCE',
      scopeMode: 'SUBTREE',
      scopeUnitId: 'unit_cmd_prov_huambo',
      provinceIds: ['huambo'],
    };

    const rawTargetUser: AppUser = {
      uid: 'usr_real_007',
      nome: 'Agente Civil Confidencial',
      email: 'confidencial@sincra.ao',
      role: 'OPERADOR',
      unidadeId: 'unit_esq_1_caala',
      scopeType: 'UNIT',
      scopeMode: 'EXACT',
      scopeUnitId: 'unit_esq_1_caala',
      provinceIds: ['huambo'],
      status: 'Ativo',
      estado: 'Ativo',
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
      syncMeta: CONFIRMED,
    };

    const maskedUser = projectUserForActor(rawTargetUser, 'ADMIN_PROVINCIAL', false);
    expect(maskedUser.nome).toBe(getPersonnelOperationalCodename(rawTargetUser.uid));
    expect(maskedUser.email).toBe(REDACTED_ID);

    const strictUnit: Unit = {
      id: 'unit_esq_1_caala',
      nome: '1.ª Esquadra da Caála',
      codigo: 'ESQ1-CAA',
      unitCode: 'HUA-CAA-ESQ01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'ESQUADRA',
      branchType: 'PNA',
      municipalityId: 'huambo__caala',
      communeId: null,
      unidadeSuperiorId: 'unit_cmd_mun_caala',
      ancestorIds: ['unit_cmd_prov_huambo', 'unit_cmd_mun_caala'],
      coordenadas: null,
      estado: 'Ativa',
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
      syncMeta: CONFIRMED,
    };

    const capsNoPii = evaluateEffectiveCapabilities(adminProvActor, strictUnit, [
      makePolicy({
        id: 'prov_huambo',
        targetType: 'PROVINCE',
        targetId: 'huambo',
        provinceId: 'huambo',
        level: 2,
        allowPiiView: false,
      }),
    ]);
    expect(capsNoPii.canViewPii).toBe(false);

    // UsersPage operacional com canViewPii=false oculta nome civil e email e nunca expõe /central_identity_directory
    const usersHtml = renderToStaticMarkup(
      createElement(UsersPage, {
        actor: adminProvActor,
        users: [rawTargetUser],
        units: [strictUnit],
        capabilities: capsNoPii,
        isOnline: true,
        onError: () => undefined,
      })
    );
    expect(usersHtml).toContain(getPersonnelOperationalCodename(rawTargetUser.uid));
    expect(usersHtml).not.toContain('Agente Civil Confidencial');
    expect(usersHtml).not.toContain('confidencial@sincra.ao');
    expect(usersHtml).not.toContain('/central_identity_directory');

    // Repositório users bloqueia provisionamento nominal quando canViewPii === false
    await expect(
      devSandboxRepositories.users.provisionUser(
        {
          nome: 'Novo Civil',
          email: 'novo@sincra.ao',
          password: 'Password123!',
          role: 'OPERADOR',
          unidadeId: strictUnit.id,
          scopeType: 'UNIT',
          scopeMode: 'EXACT',
          scopeUnitId: strictUnit.id,
          provinceIds: ['huambo'],
          estado: 'Ativo',
        },
        adminProvActor,
        { canViewPii: false }
      )
    ).rejects.toThrow();

    // updateUser com canViewPii=false preserva nome civil armazenado sem vazar PII na auditoria
    let capturedUsers: AppUser[] = [];
    let capturedLogs: AuditLog[] = [];
    const scope = {
      role: adminProvActor.role,
      unidadeId: adminProvActor.unidadeId,
      scopeType: adminProvActor.scopeType,
      scopeMode: adminProvActor.scopeMode,
      scopeUnitId: adminProvActor.scopeUnitId,
      provinceIds: adminProvActor.provinceIds,
    };
    const unsubUsers = devSandboxRepositories.users.subscribeScoped(scope, {
      onData: (rows) => {
        capturedUsers = rows;
      },
      onError: () => undefined,
    });
    const unsubLogs = devSandboxRepositories.audit.subscribe(scope, {
      onData: (rows) => {
        capturedLogs = rows;
      },
      onError: () => undefined,
    });

    const targetDevUser = capturedUsers.find((u) => u.uid === 'dev_operador_esq1');
    expect(targetDevUser).toBeTruthy();
    const originalStoredNome = targetDevUser!.nome;

    await devSandboxRepositories.users.updateUser(
      {
        uid: targetDevUser!.uid,
        nome: getPersonnelOperationalCodename(targetDevUser!.uid),
        role: 'OPERADOR',
        unidadeId: targetDevUser!.unidadeId,
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: targetDevUser!.unidadeId,
        provinceIds: ['huambo'],
        estado: 'Bloqueado',
      },
      adminProvActor,
      { canViewPii: false }
    );

    const updatedDevUser = capturedUsers.find((u) => u.uid === targetDevUser!.uid);
    expect(updatedDevUser?.estado).toBe('Bloqueado');
    expect(updatedDevUser?.nome).toBe(originalStoredNome);
    const updateAudit = capturedLogs[0];
    expect(updateAudit?.acao).toBe('USER_UPDATE');
    expect(updateAudit?.resumo).toContain(getPersonnelOperationalCodename(targetDevUser!.uid));
    expect(updateAudit?.resumo).not.toContain(originalStoredNome);

    // Dicionário Central (/central_identity_directory) rejeita actores fora de ADMIN_NACIONAL NATIONAL
    await expect(
      devSandboxRepositories.zeroTrust.lookupCentralIdentity(
        'dev_operador_esq1',
        'Auditoria operacional sem permissão',
        adminProvActor
      )
    ).rejects.toThrow();

    unsubUsers();
    unsubLogs();
  });
});

describe('SINCRA — Estabilização Listeners/Rules, isProfileActiveForRules e Catálogo Local', () => {
  it('alinha isProfileActiveForRules com isActiveP das Firestore Rules', () => {
    expect(isProfileActiveForRules({ estado: 'Ativo', status: 'Ativo' })).toBe(true);
    expect(isProfileActiveForRules({ estado: 'Ativo', rawEstado: 'Ativo', rawStatus: null })).toBe(true);
    expect(
      isProfileActiveForRules({ estado: 'Ativo', rawEstado: 'Ativo', rawStatus: 'SUSPENSO' })
    ).toBe(false);
    expect(isProfileActiveForRules({ estado: 'Ativo', rawEstado: null, rawStatus: null })).toBe(false);
    expect(isProfileActiveForRules({ estado: 'Ativo', revoked: true })).toBe(false);
    expect(isProfileActiveForRules({ estado: 'Ativo', active: false })).toBe(false);
  });

  it('impede subscrição de /users para Administrador legado EXACT e permite para âmbitos válidos', () => {
    expect(
      canReadUsersScope({ role: 'ADMIN_MUNICIPAL', rawRole: 'Administrador', scopeMode: 'EXACT' })
    ).toBe(false);
    expect(
      canReadUsersScope({ role: 'ADMIN_PROVINCIAL', rawRole: 'Administrador', scopeMode: 'SUBTREE' })
    ).toBe(true);
    expect(
      canReadUsersScope({ role: 'ADMIN_NACIONAL', rawRole: 'ADMIN_NACIONAL', scopeMode: 'NATIONAL' })
    ).toBe(true);
    expect(
      canReadUsersScope({ role: 'OPERADOR', rawRole: 'OPERADOR', scopeMode: 'EXACT' })
    ).toBe(false);
  });

  it('não faz log incondicional em handleFirestoreError e deduplica erros repetidos com logFirestoreErrorOnce', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() =>
        handleFirestoreError(new Error('permission-denied'), OperationType.LIST, 'security_policies', null)
      ).toThrow();
      expect(errSpy).not.toHaveBeenCalled();

      const wrapped = new Error(
        JSON.stringify({
          error: 'Missing or insufficient permissions (dedup-test)',
          operationType: 'list',
          path: 'security_policies',
        })
      );
      logFirestoreErrorOnce(wrapped);
      logFirestoreErrorOnce(wrapped);
      logFirestoreErrorOnce(wrapped);
      expect(errSpy).toHaveBeenCalledTimes(1);
    } finally {
      errSpy.mockRestore();
    }
  });

  it('exibe indicador discreto Catálogo Local em LOCAL_FALLBACK e no fallback silencioso de municipalities/communes sem banner vermelho bloqueante', () => {
    const actor = makeActor({});
    const caps = evaluateEffectiveCapabilities(actor, SAMPLE_UNITS[0], []);

    const makeTelemetry = (overallSyncCode: 'REMOTE_SYNCED' | 'LOCAL_FALLBACK' | 'AUTHORIZATION_ERROR' | 'CONNECTIVITY_ERROR') => {
      const base = resolveCatalogResourceState({
        remoteItems:
          overallSyncCode === 'REMOTE_SYNCED'
            ? [{ ...OFFICIAL_PROVINCES_SEED[0], versao: TERRITORIAL_SEED_VERSION, syncMeta: CONFIRMED }]
            : [],
        seedItems: OFFICIAL_PROVINCES_SEED,
        isOnline: overallSyncCode !== 'CONNECTIVITY_ERROR',
        error:
          overallSyncCode === 'AUTHORIZATION_ERROR'
            ? new Error('permission-denied')
            : overallSyncCode === 'CONNECTIVITY_ERROR'
              ? new Error('unavailable: client is offline')
              : null,
        expectedVersion: TERRITORIAL_SEED_VERSION,
      });
      return buildTerritorialCatalogTelemetry({
        provinces: base.status,
        municipalities: base.status,
        communes: base.status,
      });
    };

    const localShell = renderToStaticMarkup(
      createElement(AppShell, {
        activeRoute: 'dashboard',
        onNavigate: () => {},
        actor,
        unitName: 'CG-01',
        capabilities: caps,
        openIncidentsCount: 0,
        networkSyncState: 'Online',
        catalogStatus: makeTelemetry('LOCAL_FALLBACK'),
        pendingWritesCount: 0,
        syncError: null,
        onDismissError: () => {},
        onRequestCentralAccess: () => {},
        onReportIncident: () => {},
        onSignOut: () => {},
        children: null,
      })
    );
    expect(localShell).toContain('Catálogo Local');

    const remoteCentral = renderToStaticMarkup(
      createElement(CentralAdminShell, {
        activeRoute: 'command',
        onNavigate: () => {},
        actor,
        networkSyncState: 'Online',
        catalogStatus: makeTelemetry('REMOTE_SYNCED'),
        pendingWritesCount: 0,
        lockdownCount: 0,
        openIncidentsCount: 0,
        syncError: null,
        onDismissError: () => {},
        onSignOut: () => {},
        children: null,
      })
    );
    expect(remoteCentral).not.toContain('Catálogo Local');

    const authFallbackTelemetry = makeTelemetry('AUTHORIZATION_ERROR');
    expect(authFallbackTelemetry.usingLocalFallback).toBe(true);
    expect(authFallbackTelemetry.technicalErrorCode).toBe('AUTHORIZATION_ERROR');

    const authFallbackShell = renderToStaticMarkup(
      createElement(AppShell, {
        activeRoute: 'dashboard',
        onNavigate: () => {},
        actor,
        unitName: 'CG-01',
        capabilities: caps,
        openIncidentsCount: 0,
        networkSyncState: 'Online',
        catalogStatus: authFallbackTelemetry,
        pendingWritesCount: 0,
        syncError: null,
        onDismissError: () => {},
        onRequestCentralAccess: () => {},
        onReportIncident: () => {},
        onSignOut: () => {},
        children: null,
      })
    );
    expect(authFallbackShell).toContain('Catálogo Local');
    expect(authFallbackShell).not.toContain('role="alert"');

    const connFallbackTelemetry = makeTelemetry('CONNECTIVITY_ERROR');
    expect(connFallbackTelemetry.usingLocalFallback).toBe(true);
    expect(connFallbackTelemetry.technicalErrorCode).toBe('CONNECTIVITY_ERROR');
  });

  it('useSincraData ativa fallback silencioso em provinces/municipalities/communes sem banner nem erro de consola e sem retry loop', () => {
    const useSincraDataSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/hooks/useSincraData.ts'),
      'utf8'
    );
    const catalogRepoSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/repositories/firestore/territorialCatalogRepository.ts'),
      'utf8'
    );
    expect(useSincraDataSource).toContain('catalogFallbackLockedRef');
    expect(useSincraDataSource).toContain("if (key === 'provinces')");
    expect(useSincraDataSource).toContain("if (key === 'municipalities' || key === 'communes')");
    expect(useSincraDataSource).toContain('catalogFallbackLockedRef.current.provinces');
    expect(useSincraDataSource).toContain('logFirestoreErrorOnce(err)');
    const catalogErrorBlock = useSincraDataSource.slice(
      useSincraDataSource.indexOf('const handleCatalogError'),
      useSincraDataSource.indexOf('if (catalogFallbackLockedRef.current.provinces)')
    );
    expect(catalogErrorBlock).not.toContain('handleSubError(err)');
    expect(catalogErrorBlock).not.toContain('logFirestoreErrorOnce(err)');
    expect(catalogRepoSource).toContain("collection(services.db, 'provinces')");
    expect(catalogRepoSource).not.toContain("query(collection(services.db, 'provinces'), orderBy");
  });

  it('DashboardPage expõe atalho minimalista Verificar Porte / NIP em mobile acima da grelha 2x2 de KPIs e QuickVerifyModal abre consulta offline', () => {
    const actor = makeActor({});
    const caps = evaluateEffectiveCapabilities(actor, SAMPLE_UNITS[0], []);
    const dashHtml = renderToStaticMarkup(
      createElement(DashboardPage, {
        actor,
        assets: [],
        movements: [],
        units: SAMPLE_UNITS,
        personnel: [],
        securityPolicies: [],
        capabilities: caps,
        isOnline: false,
        onError: () => {},
      })
    );

    const shortcutIdx = dashHtml.indexOf('Verificar Porte / NIP');
    const kpiIdx = dashHtml.indexOf('grid-cols-2 lg:grid-cols-4');
    expect(shortcutIdx).toBeGreaterThan(-1);
    expect(kpiIdx).toBeGreaterThan(shortcutIdx);
    expect(dashHtml).toContain('min-h-[44px]');
    expect(dashHtml).toContain('md:hidden');

    const modalHtml = renderToStaticMarkup(
      createElement(QuickVerifyModal, {
        open: true,
        onClose: () => {},
        actor,
        units: SAMPLE_UNITS,
        assets: [],
        personnel: [],
        canViewPii: caps.canViewPii,
        isOnline: false,
      })
    );
    expect(modalHtml).toContain('Consulta Rápida Offline');
    expect(modalHtml).toContain('SINCRA1');
  });
});

describe('SINCRA — Blindagem Transversal de PII, Fila Offline e Integridade CREATE/UPDATE', () => {
  it('bloqueia exportação CSV nominal/cargo/NIP quando canViewPii === false', () => {
    const asset: Asset = {
      id: 'bem-csv-1',
      numeroSerie: 'SN-CSV-001',
      categoria: 'Armamento',
      marca: 'Glock',
      modelo: '19',
      dataAquisicao: '2026-03-10',
      unidadeId: 'u_cg',
      responsavelAtualId: 'pers_99',
      responsavelAtualNome: 'Inspector João Muxima',
      estado: 'Atribuído',
      observacoes: 'Porte emitido NIP-99402-HUA na unidade',
      createdAt: '2026-03-10T00:00:00Z',
      updatedAt: '2026-03-10T00:00:00Z',
      syncMeta: CONFIRMED,
    };
    const movement: Movement = {
      id: 'mov-csv-1',
      tipo: 'Atribuição',
      dataHora: '2026-03-11T09:00:00Z',
      bemId: 'bem-csv-1',
      bemNumeroSerie: 'SN-CSV-001',
      unidadeOrigemId: 'u_cg',
      unidadeDestinoId: 'u_cg',
      responsavelRecebedorId: 'pers_99',
      responsavelRecebedorNome: 'Inspector João Muxima',
      responsavelRecebedorCargo: 'Comandante de Esquadra',
      registadoPorUid: 'usr_reg_1',
      registadoPorNome: 'Oficial Maria Civil',
      docReferencia: 'GUIA-NIP-99402-HUA',
      observacoes: 'Entrega sob NIP-99402-HUA',
      estadoBemResultante: 'Atribuído',
      createdAt: '2026-03-11T09:00:00Z',
      syncMeta: CONFIRMED,
    };
    const person: Personnel = {
      id: 'pers_99',
      nomeCompleto: 'Inspector João Muxima',
      numeroMatricula: 'NIP-99402-HUA',
      cargo: 'Comandante de Esquadra',
      unidadeId: 'u_cg',
      estado: 'Ativo',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      syncMeta: CONFIRMED,
    };

    const invCsv = buildInventoryCsv([asset], SAMPLE_UNITS, 'ADMIN_PROVINCIAL', false);
    expect(invCsv).not.toContain('João Muxima');
    expect(invCsv).not.toContain('NIP-99402-HUA');
    expect(invCsv).toContain(getPersonnelOperationalCodename('pers_99'));

    const movCsv = buildMovementsCsv([movement], SAMPLE_UNITS, 'ADMIN_PROVINCIAL', false);
    expect(movCsv).not.toContain('João Muxima');
    expect(movCsv).not.toContain('Maria Civil');
    expect(movCsv).not.toContain('Comandante de Esquadra');
    expect(movCsv).not.toContain('NIP-99402-HUA');
    expect(movCsv).toContain(getPersonnelOperationalCodename('pers_99'));
    expect(movCsv).toContain(getPersonnelOperationalCodename('usr_reg_1'));

    const persCsv = buildPersonnelCsv([person], SAMPLE_UNITS, 'ADMIN_PROVINCIAL', false);
    expect(persCsv).not.toContain('João Muxima');
    expect(persCsv).not.toContain('NIP-99402-HUA');
    expect(persCsv).not.toContain('Comandante de Esquadra');
  });

  it('sanitiza padrões explícitos de NIP na contingencyQueue offline', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
    try {
      const uid = 'op-offline-pii';
      const entry = enqueueContingencyEntry({
        id: 'cont-nip-1',
        uid,
        unidadeOrigem: 'u1',
        timestamp: '2026-04-06T09:00:00Z',
        status: 'PENDING_SYNC',
        motivoRejeicao: null,
        dedupKey: 'k-NIP-99402-HUA',
        payload: {
          kind: 'MOVEMENT',
          bemId: 'bem_1',
          bemNumeroSerie: 'SN-1',
          tipo: 'Manutenção',
          unidadeDestinoId: 'u1',
          responsavelRecebedorId: 'pers_1',
          docReferencia: 'GUIA-NIP-99402-HUA',
          observacoes: 'Verificar NIP-99402-HUA na saída',
          estadoBemResultante: 'Em Manutenção',
        },
      });
      expect(entry.payload.docReferencia).not.toContain('NIP-99402-HUA');
      expect(entry.payload.observacoes).not.toContain('NIP-99402-HUA');
      expect(entry.dedupKey).not.toContain('NIP-99402-HUA');

      markContingencyRejected(uid, entry.id, 'REJECTED_POLICY', 'Falha NIP-99402-HUA rejeitada');
      const queue = readContingencyQueue(uid);
      expect(JSON.stringify(queue)).not.toContain('NIP-99402-HUA');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('bloqueia CREATE com PII/NIP não autorizado e preserva identidade civil em UPDATE/movimento parcial quando canViewPii === false', async () => {
    resetDevSandboxData();
    const adminProvActor: ActorContext = {
      uid: 'dev_admin_prov_huambo',
      nome: 'Comissário Provincial Civil Real',
      email: 'admin.hua@sincra.dev',
      role: 'ADMIN_PROVINCIAL',
      rawRole: 'ADMIN_PROVINCIAL',
      isLegacyCompat: false,
      unidadeId: 'unit_cmd_prov_huambo',
      scopeType: 'PROVINCE',
      scopeMode: 'SUBTREE',
      scopeUnitId: 'unit_cmd_prov_huambo',
      provinceIds: ['huambo'],
    };

    const strictUnit: Unit = {
      id: 'unit_esq_1_caala',
      nome: '1.ª Esquadra da Caála',
      codigo: 'ESQ1-CAA',
      unitCode: 'HUA-CAA-ESQ01',
      provincia: 'Huambo',
      provinceId: 'huambo',
      tipoUnidade: 'ESQUADRA',
      branchType: 'PNA',
      municipalityId: 'huambo__caala',
      communeId: null,
      unidadeSuperiorId: 'unit_cmd_mun_caala',
      ancestorIds: ['unit_cmd_prov_huambo', 'unit_cmd_mun_caala'],
      coordenadas: null,
      estado: 'Ativa',
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
      syncMeta: CONFIRMED,
    };

    // CREATE com nome civil sem responsavelAtualId é rejeitado quando canViewPii === false
    await expect(
      devSandboxRepositories.inventory.create(
        {
          numeroSerie: 'AKM-BLOCK-01',
          categoria: 'Armamento',
          marca: 'Kalashnikov',
          modelo: 'AKM',
          dataAquisicao: '2026-04-01',
          unidadeId: strictUnit.id,
          responsavelAtualId: null,
          responsavelAtualNome: 'João Civil Não Autorizado',
          estado: 'Atribuído',
          observacoes: 'Sem referência operacional',
        },
        adminProvActor,
        strictUnit,
        { canViewPii: false }
      )
    ).rejects.toThrow(/OP-/i);

    // CREATE com padrão NIP em observações também é rejeitado quando canViewPii === false
    await expect(
      devSandboxRepositories.inventory.create(
        {
          numeroSerie: 'AKM-BLOCK-02',
          categoria: 'Armamento',
          marca: 'Kalashnikov',
          modelo: 'AKM',
          dataAquisicao: '2026-04-01',
          unidadeId: strictUnit.id,
          responsavelAtualId: 'pers_1',
          responsavelAtualNome: 'OP-PERS_1',
          estado: 'Atribuído',
          observacoes: 'Guia NIP-99402-HUA',
        },
        adminProvActor,
        strictUnit,
        { canViewPii: false }
      )
    ).rejects.toThrow(/NIP/i);

    // Subscreve inventário e PII para verificar preservação de identidade civil em UPDATE e movimento parcial
    let capturedAssets: Asset[] = [];
    let capturedPii: PiiRecord[] = [];
    const nacScope = {
      role: 'ADMIN_NACIONAL' as const,
      unidadeId: 'unit_cmd_geral',
      scopeType: 'NATIONAL' as const,
      scopeMode: 'NATIONAL' as const,
      scopeUnitId: null,
      provinceIds: [],
    };
    const unsubAssets = devSandboxRepositories.inventory.subscribe(nacScope, {
      onData: (rows) => {
        capturedAssets = rows;
      },
      onError: () => undefined,
    });
    const unsubPii = devSandboxRepositories.pii.subscribe(nacScope, {
      onData: (rows) => {
        capturedPii = rows;
      },
      onError: () => undefined,
    });

    const bem1Before = capturedAssets.find((a) => a.id === 'bem_1');
    const bem1PiiBefore = capturedPii.find((p) => p.entityId === 'bem_1');
    expect(bem1Before).toBeTruthy();
    expect(bem1Before?.responsavelAtualId).toBeTruthy();
    const originalRespId = bem1Before!.responsavelAtualId!;
    const originalCivilName = bem1PiiBefore?.responsavelNome ?? '';
    expect(originalCivilName.length).toBeGreaterThan(0);

    // UPDATE parcial omitindo responsavelAtualId em estado não-institucional preserva responsavelAtualId e nome civil em pii_records
    await devSandboxRepositories.inventory.update(
      {
        id: bem1Before!.id,
        numeroSerie: bem1Before!.numeroSerie,
        categoria: bem1Before!.categoria,
        marca: bem1Before!.marca,
        modelo: bem1Before!.modelo,
        dataAquisicao: bem1Before!.dataAquisicao,
        unidadeId: bem1Before!.unidadeId,
        responsavelAtualId: null,
        responsavelAtualNome: getPersonnelOperationalCodename(originalRespId),
        estado: 'Em Manutenção',
        observacoes: 'Manutenção preventiva sem troca de custodiante',
      },
      adminProvActor,
      strictUnit,
      { canViewPii: false }
    );

    const bem1AfterUpdate = capturedAssets.find((a) => a.id === 'bem_1');
    const bem1PiiAfterUpdate = capturedPii.find((p) => p.entityId === 'bem_1');
    expect(bem1AfterUpdate?.responsavelAtualId).toBe(originalRespId);
    expect(bem1PiiAfterUpdate?.responsavelNome).toBe(originalCivilName);

    // Movimento de Manutenção sem mudança de custodiante também preserva nome civil em pii_records do bem
    const hiddenPolicy = makePolicy({
      id: 'prov_huambo',
      targetType: 'PROVINCE',
      targetId: 'huambo',
      provinceId: 'huambo',
      level: 2,
      allowPiiView: false,
    });
    await devSandboxRepositories.movements.registerMovement(
      {
        bemId: bem1Before!.id,
        tipo: 'Manutenção',
        unidadeDestinoId: bem1Before!.unidadeId,
        responsavelRecebedorId: originalRespId,
        responsavelRecebedorNome: getPersonnelOperationalCodename(originalRespId),
        responsavelRecebedorCargo: '',
        docReferencia: 'ORDEM-MAN-01',
        observacoes: 'Oficina sem alteração de custódia',
      },
      bem1AfterUpdate!,
      adminProvActor,
      true,
      strictUnit,
      strictUnit,
      [hiddenPolicy]
    );

    const bem1PiiAfterMove = capturedPii.find((p) => p.entityId === 'bem_1');
    expect(bem1PiiAfterMove?.responsavelNome).toBe(originalCivilName);

    unsubAssets();
    unsubPii();
  });

  it('ADMIN_NACIONAL grava Nome Real + NIP apenas em /central_identity_directory mantendo /users sem PII e UsersPage pesquisa só por OP- quando canViewPii=false', async () => {
    resetDevSandboxData();
    const nacActor: ActorContext = {
      uid: 'dev_admin_nacional',
      nome: 'Comandante Nacional',
      email: 'nac@sincra.dev',
      role: 'ADMIN_NACIONAL',
      rawRole: 'ADMIN_NACIONAL',
      isLegacyCompat: false,
      unidadeId: 'unit_cmd_nac',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: null,
      provinceIds: [],
    };

    let capturedUsers: AppUser[] = [];
    let capturedLogs: AuditLog[] = [];
    const nacScope = {
      role: 'ADMIN_NACIONAL' as const,
      unidadeId: 'unit_cmd_nac',
      scopeType: 'NATIONAL' as const,
      scopeMode: 'NATIONAL' as const,
      scopeUnitId: null,
      provinceIds: [],
    };
    const unsubUsers = devSandboxRepositories.users.subscribeScoped(nacScope, {
      onData: (rows) => {
        capturedUsers = rows;
      },
      onError: () => undefined,
    });
    const unsubLogs = devSandboxRepositories.audit.subscribe(nacScope, {
      onData: (rows) => {
        capturedLogs = rows;
      },
      onError: () => undefined,
    });

    const createdUid = await devSandboxRepositories.users.provisionUser(
      {
        nome: 'Superintendente Ernesto Kiala',
        numeroNip: 'NIP-77881-LDA',
        email: 'ekiala@sincra.ao',
        password: 'Password123!',
        role: 'ADMIN_PROVINCIAL',
        unidadeId: 'unit_cmd_prov_hua',
        scopeType: 'PROVINCE',
        scopeMode: 'SUBTREE',
        scopeUnitId: 'unit_cmd_prov_hua',
        provinceIds: ['huambo'],
        estado: 'Ativo',
      },
      nacActor,
      { canViewPii: true }
    );

    const createdUserDoc = capturedUsers.find((u) => u.uid === createdUid);
    expect(createdUserDoc).toBeTruthy();
    expect(createdUserDoc?.nome).toBe(getPersonnelOperationalCodename(createdUid));
    expect(createdUserDoc?.nome).not.toContain('Ernesto Kiala');
    expect(JSON.stringify(createdUserDoc)).not.toContain('NIP-77881-LDA');

    const directoryResult = await devSandboxRepositories.zeroTrust.lookupCentralIdentity(
      createdUid,
      'Verificação administrativa do aprovisionamento central',
      nacActor
    );
    expect(directoryResult.entry?.nomeCivil).toBe('Superintendente Ernesto Kiala');
    expect(directoryResult.entry?.numeroNip).toBe('NIP-77881-LDA');

    const dirLogs = capturedLogs.filter((l) => l.acao === 'DIRECTORY_UPSERT' && l.entidadeId === createdUid);
    expect(dirLogs.length).toBeGreaterThanOrEqual(1);

    // UsersPage com canViewPii=false inclui pesquisa sem PII e contador neutro
    const provActor: ActorContext = {
      uid: 'dev_admin_prov_hua',
      nome: 'OP-OV_HUA',
      email: 'prov@sincra.dev',
      role: 'ADMIN_PROVINCIAL',
      rawRole: 'ADMIN_PROVINCIAL',
      isLegacyCompat: false,
      unidadeId: 'unit_cmd_prov_hua',
      scopeType: 'PROVINCE',
      scopeMode: 'SUBTREE',
      scopeUnitId: 'unit_cmd_prov_hua',
      provinceIds: ['huambo'],
    };
    const strictCaps = evaluateEffectiveCapabilities(
      provActor,
      { unitId: 'unit_cmd_prov_hua', provinceId: 'huambo' },
      [
        makePolicy({
          id: 'prov_huambo',
          targetType: 'PROVINCE',
          targetId: 'huambo',
          provinceId: 'huambo',
          level: 2,
          allowPiiView: false,
        }),
      ]
    );
    expect(strictCaps.canViewPii).toBe(false);
    const usersHtml = renderToStaticMarkup(
      createElement(UsersPage, {
        actor: provActor,
        users: [createdUserDoc!],
        units: SAMPLE_UNITS,
        capabilities: strictCaps,
        isOnline: true,
        onError: () => undefined,
      })
    );
    expect(usersHtml).toContain('Pesquisar por referência OP-..., perfil ou unidade');
    expect(usersHtml).not.toContain('Pesquisar por nome, email');
    expect(usersHtml).toContain('registo(s)');
    expect(usersHtml).not.toContain('Ernesto Kiala');
    expect(usersHtml).not.toContain('ekiala@sincra.ao');
    expect(usersHtml).not.toContain('NIP-77881-LDA');

    // Garantia estrutural em useSincraData e páginas operacionais
    const useSincraDataSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/hooks/useSincraData.ts'), 'utf8');
    expect(useSincraDataSrc).toContain('if (policiesLoaded && canViewPii)');
    expect(useSincraDataSrc).toContain('isAuditorRole(scope.role)');
    expect(useSincraDataSrc).toContain('projectPersonnelForActor');
    expect(useSincraDataSrc).toContain('projectUserForActor');

    const usersPageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/UsersPage.tsx'), 'utf8');
    expect(usersPageSrc).toContain('if (canViewPii)');
    expect(usersPageSrc).toContain('opCode.includes(q)');

    unsubUsers();
    unsubLogs();
  });
});

describe('SINCRA — Dashboard Institucional Desktop/Mobile e AppShell', () => {
  it('formatReadableSyncError traduz nomes internos de colecções para rótulos legíveis', () => {
    const errJson = JSON.stringify({
      error: 'Missing or insufficient permissions (permission-denied)',
      operationType: 'list',
      path: 'inventory/bem_1',
    });
    const readable = formatReadableSyncError(new Error(errJson));
    expect(readable).toContain('Inventário');
    expect(readable).not.toContain('inventory/bem_1');
  });

  it('AppShell protege identidade na sidebar com OP-... quando canViewPii=false e exibe Ver Detalhes accionável em erro real', () => {
    const actor = makeActor({ uid: 'usr_real_999', nome: 'Agente Civil Tavares' });
    const hiddenPolicy = makePolicy({
      id: 'unit_u_cg',
      targetType: 'UNIT',
      targetId: SAMPLE_UNITS[0].id,
      provinceId: SAMPLE_UNITS[0].provinceId,
      level: 2,
      allowPiiView: false,
    });
    const caps = evaluateEffectiveCapabilities(actor, SAMPLE_UNITS[0], [hiddenPolicy]);
    expect(caps.canViewPii).toBe(false);

    const shellHtml = renderToStaticMarkup(
      createElement(AppShell, {
        activeRoute: 'dashboard',
        onNavigate: () => {},
        actor,
        unitName: 'CG-01',
        capabilities: caps,
        openIncidentsCount: 2,
        networkSyncState: 'Online',
        pendingWritesCount: 0,
        syncError: 'Acesso restringido em "Inventário". Verifique o perfil, unidade atribuída e estado da conta.',
        onDismissError: () => {},
        onRequestCentralAccess: () => {},
        onReportIncident: () => {},
        onSignOut: () => {},
        children: null,
      })
    );

    expect(shellHtml).toContain(getPersonnelOperationalCodename('usr_real_999'));
    expect(shellHtml).not.toContain('Agente Civil Tavares');
    expect(shellHtml).toContain('Ver Detalhes');
    expect(shellHtml).toContain('role="alert"');
    expect(shellHtml).not.toContain('animate-pulse');
  });

  it('DashboardPage renderiza 4 KPIs reais, donut SVG de Distribuição por Unidade, 3 campos rápidos e Últimas Movimentações sem vazar PII/NIP', () => {
    const actor = makeActor({ role: 'ADMIN_PROVINCIAL', uid: 'usr_op_55' });
    const hiddenPolicy = makePolicy({
      id: 'unit_u_cg',
      targetType: 'UNIT',
      targetId: SAMPLE_UNITS[0].id,
      provinceId: SAMPLE_UNITS[0].provinceId,
      level: 2,
      allowPiiView: false,
    });
    const caps = evaluateEffectiveCapabilities(actor, SAMPLE_UNITS[0], [hiddenPolicy]);

    const assets: Asset[] = [
      {
        id: 'ast-1',
        numeroSerie: 'AKM-101',
        categoria: 'Armamento',
        marca: 'Kalashnikov',
        modelo: 'AKM',
        dataAquisicao: '2026-02-01',
        unidadeId: SAMPLE_UNITS[0].id,
        responsavelAtualId: 'pers_88',
        responsavelAtualNome: 'Chefe Joaquim Civil',
        estado: 'Atribuído',
        observacoes: '',
        createdAt: '2026-02-01T00:00:00Z',
        updatedAt: '2026-02-01T00:00:00Z',
        syncMeta: CONFIRMED,
      },
      {
        id: 'ast-2',
        numeroSerie: 'GLK-202',
        categoria: 'Armamento',
        marca: 'Glock',
        modelo: '19',
        dataAquisicao: '2026-02-02',
        unidadeId: SAMPLE_UNITS[0].id,
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: '2026-02-02T00:00:00Z',
        updatedAt: '2026-02-02T00:00:00Z',
        syncMeta: CONFIRMED,
      },
    ];

    const movements: Movement[] = [
      {
        id: 'mov-dash-1',
        tipo: 'Atribuição',
        dataHora: '2026-04-10T10:30:00Z',
        bemId: 'ast-1',
        bemNumeroSerie: 'AKM-101',
        unidadeOrigemId: SAMPLE_UNITS[0].id,
        unidadeDestinoId: SAMPLE_UNITS[0].id,
        responsavelRecebedorId: 'pers_88',
        responsavelRecebedorNome: 'Chefe Joaquim Civil',
        responsavelRecebedorCargo: 'Inspector',
        registadoPorUid: 'usr_op_55',
        registadoPorNome: 'Operador Civil',
        docReferencia: 'GUIA-01',
        observacoes: 'Entrega NIP-55120-LDA verificada',
        estadoBemResultante: 'Atribuído',
        createdAt: '2026-04-10T10:30:00Z',
        syncMeta: CONFIRMED,
      },
    ];

    const dashHtml = renderToStaticMarkup(
      createElement(DashboardPage, {
        actor,
        assets,
        movements,
        units: SAMPLE_UNITS,
        personnel: [],
        securityPolicies: [hiddenPolicy],
        capabilities: caps,
        isOnline: true,
        onError: () => {},
        onOpenMovements: () => {},
      })
    );

    expect(dashHtml).toContain('Total Inventário');
    expect(dashHtml).toContain('Em Arrecadação');
    expect(dashHtml).toContain('Atribuído');
    expect(dashHtml).toContain('Manutenção / Ocorrências');
    expect(dashHtml).toContain('Distribuição por Unidade');
    expect(dashHtml).toContain('Todo Inventário');
    expect(dashHtml).toContain('Ação Rápida — Registo de Movimento');
    expect(dashHtml).toContain('Nº Série / ID');
    expect(dashHtml).toContain('Destino / Responsável');
    expect(dashHtml).toContain('Últimas Movimentações');
    expect(dashHtml).toContain('Ver Todas');
    expect(dashHtml).toContain('<circle');
    expect(dashHtml).toContain(getPersonnelOperationalCodename('pers_88'));
    expect(dashHtml).not.toContain('Chefe Joaquim Civil');
    expect(dashHtml).not.toContain('NIP-55120-LDA');
  });

  it('useSincraData e useSincraAuth fazem latch e unsubscribe imediato em permission-denied sem retry loop nem re-subscrição por política', () => {
    const useSincraDataSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/hooks/useSincraData.ts'),
      'utf8'
    );
    const useSincraAuthSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/hooks/useSincraAuth.ts'),
      'utf8'
    );
    const incidentRepoSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/repositories/firestore/incidentRepository.ts'),
      'utf8'
    );

    expect(useSincraDataSrc).toContain('permissionDeniedLatchRef');
    expect(useSincraDataSrc).toContain('subscribeLatched');
    expect(useSincraDataSrc).toContain("if (mode === 'central')");
    expect(useSincraDataSrc).toContain('setPoliciesRestricted(true)');
    expect(useSincraAuthSrc).toContain('devicesDeniedForUidRef');
    expect(incidentRepoSrc).toContain('fatalEmitted');
  });

  it('AppShell separa Catálogo Local para sub-barra mobile (sem colidir com SINCRA) e protege identidade quando políticas ainda carregam ou estão restritas', () => {
    const actor = makeActor({ uid: 'usr_real_555', nome: 'Agente Civil Nuno' });
    const caps = evaluateEffectiveCapabilities(actor, SAMPLE_UNITS[0], []);

    const loadingShell = renderToStaticMarkup(
      createElement(AppShell, {
        activeRoute: 'dashboard',
        onNavigate: () => {},
        actor,
        unitName: '1.ª Esquadra da Caála',
        capabilities: caps,
        policiesLoaded: false,
        policiesRestricted: false,
        openIncidentsCount: 0,
        networkSyncState: 'Online',
        catalogStatus: buildTerritorialCatalogTelemetry({
          provinces: resolveCatalogResourceState({
            remoteItems: [{ ...OFFICIAL_PROVINCES_SEED[0], versao: TERRITORIAL_SEED_VERSION, syncMeta: CONFIRMED }],
            seedItems: OFFICIAL_PROVINCES_SEED,
            isOnline: true,
            error: null,
            expectedVersion: TERRITORIAL_SEED_VERSION,
          }).status,
          municipalities: resolveCatalogResourceState({
            remoteItems: [],
            seedItems: OFFICIAL_MUNICIPALITIES_SEED,
            isOnline: true,
            error: new Error('permission-denied'),
            expectedVersion: TERRITORIAL_SEED_VERSION,
          }).status,
          communes: resolveCatalogResourceState({
            remoteItems: [],
            seedItems: OFFICIAL_COMMUNES_SEED,
            isOnline: true,
            error: new Error('permission-denied'),
            expectedVersion: TERRITORIAL_SEED_VERSION,
          }).status,
        }),
        pendingWritesCount: 0,
        syncError: null,
        onDismissError: () => {},
        onRequestCentralAccess: () => {},
        onReportIncident: () => {},
        onSignOut: () => {},
        children: null,
      })
    );

    expect(loadingShell).toContain(getPersonnelOperationalCodename('usr_real_555'));
    expect(loadingShell).not.toContain('Agente Civil Nuno');
    expect(loadingShell).toContain('hidden md:inline-flex');
    expect(loadingShell).toContain('md:hidden bg-[#0B1830]');
    expect(loadingShell).toContain('Catálogo Local');

    const restrictedShell = renderToStaticMarkup(
      createElement(AppShell, {
        activeRoute: 'dashboard',
        onNavigate: () => {},
        actor,
        unitName: '1.ª Esquadra da Caála',
        capabilities: caps,
        policiesLoaded: true,
        policiesRestricted: true,
        openIncidentsCount: 0,
        networkSyncState: 'Online',
        pendingWritesCount: 0,
        syncError: null,
        onDismissError: () => {},
        onRequestCentralAccess: () => {},
        onReportIncident: () => {},
        onSignOut: () => {},
        children: null,
      })
    );

    expect(restrictedShell).toContain(getPersonnelOperationalCodename('usr_real_555'));
    expect(restrictedShell).not.toContain('Agente Civil Nuno');
  });

  it('seedDevSandboxDemo popula unidades, armas em todos os estados de KPI e movimentações em modo DEV', () => {
    expect(activateDevSandbox(DEV_SANDBOX_ACCESS_CODE, 'operational', 'OPERADOR')).toBe(true);
    const seeded = seedDevSandboxDemo();
    expect(seeded.units).toBeGreaterThanOrEqual(10);
    expect(seeded.assets).toBeGreaterThanOrEqual(8);
    expect(seeded.movements).toBeGreaterThanOrEqual(4);

    let capturedAssets: Asset[] = [];
    let capturedMovements: Movement[] = [];
    const opScope = {
      role: 'OPERADOR' as const,
      unidadeId: 'unit_esq_1_caala',
      scopeType: 'UNIT' as const,
      scopeMode: 'EXACT' as const,
      scopeUnitId: 'unit_esq_1_caala',
      provinceIds: ['huambo' as const],
    };

    const unsubA = devSandboxRepositories.inventory.subscribe(opScope, {
      onData: (items) => {
        capturedAssets = items;
      },
      onError: () => {},
    });
    const unsubM = devSandboxRepositories.movements.subscribe(opScope, {
      onData: (items) => {
        capturedMovements = items;
      },
      onError: () => {},
    });

    expect(capturedAssets.some((a) => a.estado === 'Atribuído')).toBe(true);
    expect(capturedAssets.some((a) => a.estado === 'Em Arrecadação')).toBe(true);
    expect(capturedAssets.some((a) => a.estado === 'Em Manutenção')).toBe(true);
    expect(capturedMovements.length).toBeGreaterThanOrEqual(3);

    unsubA();
    unsubM();
    deactivateDevSandbox();
  });
});

describe('SINCRA — Google Central Login, Codinome+PIN PBKDF2 e Bloqueio Zero-PII', () => {
  it('deriva chaves PBKDF2-SHA256 com salt e credenciais determinísticas por codinome', async () => {
    const h1 = await derivePbkdf2Hex('482915', 'salt-a', 1000, 256);
    const h2 = await derivePbkdf2Hex('482915', 'salt-b', 1000, 256);
    const h1Repeat = await derivePbkdf2Hex('482915', 'salt-a', 1000, 256);

    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).toBe(h1Repeat);
    expect(h1).not.toBe(h2);

    const codeCheck = validateCodenameFormat(' op lua 01 ');
    expect(codeCheck.valid).toBe(true);
    expect(codeCheck.canonical).toBe('OP-LUA-01');
    expect(normalizeCodenameSlug('OP-LUA-01')).toBe('op-lua-01');
    expect(codenameToAuthEmail('OP-LUA-01')).toBe('op-lua-01@auth.sincra.ao');
    expect(isCodenameAuthEmail('op-lua-01@auth.sincra.ao')).toBe(true);
    expect(isCodenameAuthEmail('admin@minint.gov.ao')).toBe(false);

    const p1 = await deriveCodenameAuthPassword('op-lua-01', '482915');
    const p2 = await deriveCodenameAuthPassword('OP-LUA-01', '482915');
    const p3 = await deriveCodenameAuthPassword('OP-LUA-01', '739104');
    expect(p1).toBe(p2);
    expect(p1).not.toBe(p3);
    expect(p1.length).toBeGreaterThanOrEqual(40);
  });

  it('persiste hash PBKDF2-SHA256 no terminal, bloqueia ao reabrir (shouldLockTerminalOnMount) e lista operadores sem PII', async () => {
    const storeData = new Map<string, string>();
    const storageMock = {
      get length() {
        return storeData.size;
      },
      key: (idx: number) => Array.from(storeData.keys())[idx] ?? null,
      getItem: (k: string) => storeData.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeData.set(k, v);
      },
      removeItem: (k: string) => {
        storeData.delete(k);
      },
    };

    const provPin = generateNonTrivialProvisionalPin6();
    expect(validateShiftPinFormat(provPin).valid).toBe(true);

    const rec = await configureAndLockSentinel('uid_op_9', provPin, false, storageMock, {
      codename: 'OP-LUA-09',
      roleLabel: 'Operador',
      unitLabel: '1.ª Esquadra da Caála',
    });
    expect(rec.kdf).toBe('PBKDF2-SHA256');
    expect(rec.iterations).toBe(100_000);
    expect(rec.locked).toBe(false);

    // Simula fecho e reabertura da app (runtime sem flag de desbloqueio)
    clearSentinelUnlockedInRuntime('uid_op_9');
    expect(shouldLockTerminalOnMount('uid_op_9', storageMock)).toBe(true);
    expect(readSentinelLockState('uid_op_9', storageMock)?.locked).toBe(true);

    const list = listTerminalSentinelOperators(storageMock);
    expect(list).toHaveLength(1);
    expect(list[0]).toEqual({
      uid: 'uid_op_9',
      codename: 'OP-LUA-09',
      roleLabel: 'Operador',
      unitLabel: '1.ª Esquadra da Caála',
    });

    const unlockRes = await verifySentinelPin('uid_op_9', provPin, storageMock);
    expect(unlockRes.ok).toBe(true);
    expect(shouldLockTerminalOnMount('uid_op_9', storageMock)).toBe(false);

    clearSentinelLockState('uid_op_9', storageMock);
  });

  it('renderiza SentinelLockOverlay apenas com Codinome · Perfil (zero nome civil, NIP ou email)', () => {
    const actor: ActorContext = {
      uid: 'uid_op_strict',
      nome: 'Agente Civil Privado',
      email: 'privado.confidencial@minint.gov.ao',
      sessionAlias: 'OP-HMB-77',
      role: 'OPERADOR',
      rawRole: 'OPERADOR',
      isLegacyCompat: false,
      unidadeId: 'unit_esq_1_caala',
      scopeType: 'UNIT',
      scopeMode: 'EXACT',
      scopeUnitId: 'unit_esq_1_caala',
      provinceIds: ['huambo'],
    };

    const html = renderToStaticMarkup(
      createElement(SentinelLockOverlay, {
        actor,
        profileCodename: 'OP-HMB-77',
        unitName: '1.ª Esquadra da Caála',
        networkSyncState: 'Online',
        pendingWritesCount: 0,
        onUnlock: () => {},
        onForceFullSignOut: () => {},
      })
    );

    expect(html).toContain('OP-HMB-77 · Operador');
    expect(html).toContain('Desbloquear Terminal');
    expect(html).toContain('Esqueceu o PIN?');
    expect(html).not.toContain('Agente Civil Privado');
    expect(html).not.toContain('privado.confidencial@minint.gov.ao');

    const modalHtml = renderToStaticMarkup(
      createElement(SentinelPinSetupModal, {
        open: true,
        mandatory: true,
        mustChangeAuthPin: true,
        actor,
        codename: 'OP-HMB-77',
        onCompletePinSetup: async () => {},
        onClose: () => {},
        onLocked: () => {},
      })
    );
    expect(modalHtml).toContain('Definir PIN Pessoal de 6 Dígitos');
    expect(modalHtml).toContain('OP-HMB-77 · Operador');
    expect(modalHtml).not.toContain('Agente Civil Privado');
  });

  it('renderiza LoginPage com separadores Operativo (Codinome + PIN) e Admin Central (Google)', () => {
    const html = renderToStaticMarkup(
      createElement(LoginPage, {
        phase: 'unauthenticated',
        authEmail: null,
        error: null,
        initialCodename: 'OP-LUA-01',
        onSignIn: async () => {},
        onSignInWithGoogle: async () => {},
        onSignInWithCodenamePin: async () => {},
        onSendPasswordReset: async () => {},
        onRegisterBootstrap: async () => {},
        onCompleteBootstrap: async () => {},
        onResendVerification: async () => {},
        onRecheckVerification: async () => {},
        onSignOut: async () => {},
      })
    );

    expect(html).toContain('Operativo (Codinome)');
    expect(html).toContain('Admin Central (Google)');
    expect(html).toContain('OP-LUA-01');
    expect(html).toContain('Entrar no Terminal');
  });

  it('provisiona operativo CODENAME_PIN no sandbox com mustChangePin: true e conclui troca de PIN', async () => {
    expect(activateDevSandbox(DEV_SANDBOX_ACCESS_CODE, 'central', 'ADMIN_NACIONAL')).toBe(true);
    const adminActor: ActorContext = {
      uid: 'dev_admin',
      nome: 'Admin Central',
      email: 'admin@minint.gov.ao',
      role: 'ADMIN_NACIONAL',
      rawRole: 'ADMIN_NACIONAL',
      isLegacyCompat: false,
      unidadeId: 'unit_comando_central',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: 'unit_comando_central',
      provinceIds: ['luanda'],
    };

    const createdUid = await devSandboxRepositories.users.provisionUser(
      {
        authMethod: 'CODENAME_PIN',
        codename: 'OP-TEST-44',
        provisionalPin6: '482915',
        nome: 'OP-TEST-44',
        email: codenameToAuthEmail('OP-TEST-44'),
        password: await deriveCodenameAuthPassword('OP-TEST-44', '482915'),
        role: 'OPERADOR',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit_esq_1_caala',
        unidadeId: 'unit_esq_1_caala',
        provinceIds: ['huambo'],
        estado: 'Ativo',
      },
      adminActor
    );

    const created = await devSandboxRepositories.users.getByUid(createdUid);
    expect(created?.authMethod).toBe('CODENAME_PIN');
    expect(created?.codename).toBe('OP-TEST-44');
    expect(created?.mustChangePin).toBe(true);

    await devSandboxRepositories.users.completeCodenamePinSetup(createdUid);
    const reloaded = await devSandboxRepositories.users.getByUid(createdUid);
    expect(reloaded?.mustChangePin).toBe(false);

    deactivateDevSandbox();
  });

  it('firestore.rules mantém Opção A estrita para administração e restringe CODENAME_PIN a perfis não-nacionais', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const rules = fs.readFileSync(rulesPath, 'utf8');

    expect(rules).toContain('function isNationalAdminAuth()');
    expect(rules).toContain('isVerifiedEmail()');
    expect(rules).toContain('function isCodenamePinProfileP(p)');
    expect(rules).toContain("p.role in ['OPERADOR', 'ADMIN_MUNICIPAL', 'ADMIN_PROVINCIAL', 'AUDITOR_PROVINCIAL']");
    expect(rules).toContain('match /codename_registry/{codenameSlug}');
    expect(rules).toContain('function allowSelfCompletePinSetup(userId, target, prev)');
  });
});







