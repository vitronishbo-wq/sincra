import { describe, expect, it } from 'vitest';
import {
  ANGOLA_PROVINCES,
  type Asset,
  type AuditLog,
  type Movement,
  type Personnel,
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
import { maskEmail, maskMatricula, maskPersonName, REDACTED_ID, REDACTED_NAME } from '../utils/masking';
import {
  canAdminModifyUser,
  canManageUnits,
  canManageUsers,
  canRegisterMovement,
  canTransitionAssetStatus,
  canWriteInventory,
  isCriticalMovementBlockedOffline,
  resolveResultingAssetStatus,
} from '../utils/permissions';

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
    id: 'unit-luanda',
    nome: 'Unidade Central Luanda',
    codigo: 'UCL-01',
    provincia: 'Luanda',
    unidadeSuperiorId: null,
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
    unidadeSuperiorId: 'unit-luanda',
    estado: 'Ativa',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    syncMeta: CONFIRMED,
  },
];

describe('SINCRA — Províncias Oficiais de Angola (21)', () => {
  it('inclui exatamente as 21 províncias incluindo Icolo e Bengo, Moxico Leste, Cuando e Cubango', () => {
    expect(ANGOLA_PROVINCES).toHaveLength(21);
    expect(ANGOLA_PROVINCES).toContain('Icolo e Bengo');
    expect(ANGOLA_PROVINCES).toContain('Moxico Leste');
    expect(ANGOLA_PROVINCES).toContain('Cuando');
    expect(ANGOLA_PROVINCES).toContain('Cubango');
    expect(ANGOLA_PROVINCES).not.toContain('Cuando Cubango');
  });
});

describe('SINCRA — RBAC, Privilégios e Sigilo Auditor', () => {
  it('restringe gestão de unidades e utilizadores exclusivamente ao Administrador', () => {
    expect(canManageUnits('Administrador')).toBe(true);
    expect(canManageUnits('Operador')).toBe(false);
    expect(canManageUnits('Auditor')).toBe(false);

    expect(canManageUsers('Administrador')).toBe(true);
    expect(canManageUsers('Operador')).toBe(false);
    expect(canManageUsers('Auditor')).toBe(false);

    expect(canWriteInventory('Auditor')).toBe(false);
    expect(canWriteInventory('Operador')).toBe(true);
  });

  it('impede o Administrador de alterar o próprio perfil ou estado', () => {
    const selfEdit = canAdminModifyUser('admin-1', 'admin-1', 'Administrador');
    expect(selfEdit.allowed).toBe(false);

    const otherEdit = canAdminModifyUser('admin-1', 'op-1', 'Administrador');
    expect(otherEdit.allowed).toBe(true);

    const nonAdminEdit = canAdminModifyUser('op-1', 'op-2', 'Operador');
    expect(nonAdminEdit.allowed).toBe(false);
  });

  it('mascara dados pessoais (PII) para o perfil Auditor', () => {
    expect(maskPersonName('João Manuel', 'Auditor')).toBe(REDACTED_NAME);
    expect(maskMatricula('MAT-9901', 'Auditor')).toBe(REDACTED_ID);
    expect(maskEmail('joao@sincra.ao', 'Auditor')).toBe(REDACTED_ID);

    expect(maskPersonName('João Manuel', 'Administrador')).toBe('João Manuel');
    expect(maskPersonName('João Manuel', 'Operador')).toBe('João Manuel');
  });
});

describe('SINCRA — Movimentações, Transferências e Bloqueio Offline', () => {
  it('bloqueia Transferência e Abate em modo offline mas permite registos simples na unidade', () => {
    expect(isCriticalMovementBlockedOffline('Transferência', false)).toBe(true);
    expect(isCriticalMovementBlockedOffline('Abate', false)).toBe(true);
    expect(isCriticalMovementBlockedOffline('Atribuição', false)).toBe(false);
    expect(isCriticalMovementBlockedOffline('Devolução', false)).toBe(false);
    expect(isCriticalMovementBlockedOffline('Manutenção', false)).toBe(false);

    const transferOffline = canRegisterMovement(
      'Operador',
      'Transferência',
      false,
      'unit-luanda',
      'unit-luanda'
    );
    expect(transferOffline.allowed).toBe(false);

    const transferOnline = canRegisterMovement(
      'Operador',
      'Transferência',
      true,
      'unit-luanda',
      'unit-luanda'
    );
    expect(transferOnline.allowed).toBe(true);
  });

  it('isola o Operador contra movimentações em bens de outra unidade', () => {
    const crossUnit = canRegisterMovement(
      'Operador',
      'Atribuição',
      true,
      'unit-icb',
      'unit-luanda'
    );
    expect(crossUnit.allowed).toBe(false);

    const auditorWrite = canRegisterMovement(
      'Auditor',
      'Atribuição',
      true,
      'unit-luanda',
      'unit-luanda'
    );
    expect(auditorWrite.allowed).toBe(false);
  });

  it('bloqueia novas movimentações em bens Abatidos e resolve estado resultante', () => {
    expect(canTransitionAssetStatus('Abatido', 'Atribuição').allowed).toBe(false);
    expect(canTransitionAssetStatus('Em Arrecadação', 'Devolução').allowed).toBe(false);
    expect(canTransitionAssetStatus('Em Arrecadação', 'Atribuição').allowed).toBe(true);

    expect(resolveResultingAssetStatus('Entrada')).toBe('Em Arrecadação');
    expect(resolveResultingAssetStatus('Atribuição')).toBe('Atribuído');
    expect(resolveResultingAssetStatus('Transferência')).toBe('Atribuído');
    expect(resolveResultingAssetStatus('Manutenção')).toBe('Em Manutenção');
    expect(resolveResultingAssetStatus('Abate')).toBe('Abatido');
  });
});

describe('SINCRA — Exportação CSV Segura, Legível e Sem Injeção de Fórmulas', () => {
  it('neutraliza payloads de formula injection (=, +, -, @, tab, cr)', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(sanitizeCsvCell('-2+3')).toBe('"\'-2+3"');
    expect(sanitizeCsvCell('@SUM(A1)')).toBe('"\'@SUM(A1)"');
    expect(sanitizeCsvCell('Texto normal')).toBe('"Texto normal"');
  });

  it('resolve IDs de unidades para nomes legíveis e mascara PII para Auditor no CSV', () => {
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
        actorRole: 'Administrador',
        resumo: 'Transferência SN-100',
        dataHora: '2026-02-02T10:00:00Z',
        createdAt: '2026-02-02T10:00:00Z',
        syncMeta: CONFIRMED,
      },
    ];

    const invCsvAuditor = buildInventoryCsv(assets, SAMPLE_UNITS, 'Auditor');
    expect(invCsvAuditor).toContain('Unidade Central Luanda (UCL-01)');
    expect(invCsvAuditor).toContain('Pendente');
    expect(invCsvAuditor).toContain(REDACTED_NAME);
    expect(invCsvAuditor).not.toContain('Carlos António');
    expect(invCsvAuditor).toContain("'=1+1");

    const movCsvAdmin = buildMovementsCsv(movements, SAMPLE_UNITS, 'Administrador');
    expect(movCsvAdmin).toContain('Unidade Central Luanda (UCL-01)');
    expect(movCsvAdmin).toContain('Esquadra Catete (EC-02)');
    expect(movCsvAdmin).toContain('Carlos António');

    const movCsvAuditor = buildMovementsCsv(movements, SAMPLE_UNITS, 'Auditor');
    expect(movCsvAuditor).not.toContain('Carlos António');
    expect(movCsvAuditor).not.toContain('Admin Chefe');

    const persCsvAuditor = buildPersonnelCsv(personnel, SAMPLE_UNITS, 'Auditor');
    expect(persCsvAuditor).not.toContain('Carlos António');
    expect(persCsvAuditor).not.toContain('MAT-01');

    const auditCsvAuditor = buildAuditCsv(logs, SAMPLE_UNITS, 'Auditor');
    expect(auditCsvAuditor).not.toContain('Admin Chefe');
  });
});
