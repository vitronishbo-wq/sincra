import { describe, expect, it } from 'vitest';
import {
  OFFICIAL_COMMUNES_SEED,
  OFFICIAL_MUNICIPALITIES_SEED,
  PROVINCES,
  TERRITORIAL_SEED_ORIGIN,
  TERRITORIAL_SEED_VERSION,
  assertValidOfficialCatalogSeed,
  normalizeProvinceId,
  provinceIdToLegacyName,
  validateOfficialCatalogSeed,
} from '../data/angolaGeography';
import { MOCK_TERRITORIAL_UNITS } from '../data/mockSincraData';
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
import {
  clearSentinelLockState,
  configureAndLockSentinel,
  readSentinelLockState,
  validateShiftPinFormat,
  verifySentinelPin,
} from '../services/auth/sentinelPin';
import {
  evaluateSafeSwapDecision,
  shouldTriggerChunkRecovery,
} from '../services/pwa/liveUpdater';
import {
  ANGOLA_PROVINCES,
  type ActorContext,
  type AppUser,
  type Asset,
  type AuditLog,
  type Movement,
  type Personnel,
  type PiiRecord,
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
  maskEmail,
  maskMatricula,
  maskPersonName,
  projectAssetForActor,
  projectAuditLogForActor,
  projectMovementForActor,
} from '../utils/masking';
import {
  canAdminModifyUser,
  canManageTerritorialCatalog,
  canManageUnits,
  canManageUsers,
  canRegisterMovement,
  canTransitionAssetStatus,
  canWriteInventory,
  computeUnitAncestorIds,
  evaluateEffectiveCapabilities,
  getAssignableRolesForCreator,
  isCriticalMovementBlockedOffline,
  isRoleWithinPolicyCeiling,
  isUnitWithinScope,
  resolveEffectiveSectorPolicy,
  resolveResultingAssetStatus,
  resolveTerritorialScope,
  validateUserScopeAssignment,
} from '../utils/permissions';
import {
  isValidAngolaCoordinates,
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

    expect(OFFICIAL_MUNICIPALITIES_SEED.length).toBeGreaterThanOrEqual(21);
    expect(OFFICIAL_COMMUNES_SEED.length).toBeGreaterThan(20);

    const audit = assertValidOfficialCatalogSeed();
    expect(audit.valid).toBe(true);
    expect(audit.stats.provinces).toBe(21);
    expect(audit.stats.municipalities).toBe(OFFICIAL_MUNICIPALITIES_SEED.length);
    expect(audit.stats.communes).toBe(OFFICIAL_COMMUNES_SEED.length);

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
    expect(invCsvAuditor).toContain('Unidade Central Luanda (UCL-01)');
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





