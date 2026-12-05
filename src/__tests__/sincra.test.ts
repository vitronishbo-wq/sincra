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
import {
  ANGOLA_PROVINCES,
  type ActorContext,
  type AppUser,
  type Asset,
  type AuditLog,
  type Movement,
  type Personnel,
  type PiiRecord,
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
  getAssignableRolesForCreator,
  isCriticalMovementBlockedOffline,
  isUnitWithinScope,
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

    // Transferência dentro de Luanda -> permitida
    expect(
      canRegisterMovement(provAdmin, 'Transferência', true, SAMPLE_UNITS[1], SAMPLE_UNITS[2]).allowed
    ).toBe(true);

    // Transferência de Luanda para Icolo e Bengo -> bloqueada para ADMIN_PROVINCIAL de Luanda
    expect(
      canRegisterMovement(provAdmin, 'Transferência', true, SAMPLE_UNITS[1], SAMPLE_UNITS[3]).allowed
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
