import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'sincra-rules-test';
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;

if (!EMULATOR_HOST) {
  throw new Error(
    'FIRESTORE_EMULATOR_HOST não definido. Execute com: firebase emulators:exec --only firestore "npm run test:rules"'
  );
}

describe('SINCRA Firestore Security Rules — Blindagem Pré-Deploy (Pontos 1 a 5)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const [host, portStr] = EMULATOR_HOST.split(':');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host,
        port: Number(portStr),
        rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'system', 'bootstrap'), {
        initialized: true,
        firstAdminUid: 'admin-nac',
        firstUnitId: 'unit-nac',
        createdAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'municipalities', 'luanda__ingombota'), {
        provinceId: 'luanda',
        name: 'Ingombota',
        isProvincialSeat: true,
        diplomaReferencia: 'Lei n.º 14/24',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.1',
        dataImportacao: '2025-01-01T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'units', 'unit-nac'), {
        nome: 'Comando Geral',
        codigo: 'CG-01',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'COMANDO_NACIONAL',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: null,
        ancestorIds: [],
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'units', 'unit-a'), {
        nome: 'Comando Provincial Luanda',
        codigo: 'CPL-01',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'COMANDO_PROVINCIAL',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-nac',
        ancestorIds: ['unit-nac'],
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'units', 'unit-a1'), {
        nome: '1ª Esquadra Ingombota',
        codigo: 'ESQ-01',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'ESQUADRA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-a',
        ancestorIds: ['unit-nac', 'unit-a'],
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'units', 'unit-b'), {
        nome: 'Comando Provincial Benguela',
        codigo: 'CPB-01',
        provincia: 'Benguela',
        provinceId: 'benguela',
        tipoUnidade: 'COMANDO_PROVINCIAL',
        municipalityId: null,
        communeId: null,
        unidadeSuperiorId: 'unit-nac',
        ancestorIds: ['unit-nac'],
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Utilizadores: 6 perfis + contas legadas + desactivados
      await setDoc(doc(db, 'users', 'admin-nac'), {
        uid: 'admin-nac',
        nome: 'Admin Nacional',
        email: 'nac@sincra.ao',
        role: 'ADMIN_NACIONAL',
        unidadeId: 'unit-nac',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        scopeUnitId: null,
        provinceIds: [],
        unidadeAncestorIds: ['unit-nac'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', 'admin-prov-luanda'), {
        uid: 'admin-prov-luanda',
        nome: 'Admin Provincial Luanda',
        email: 'prov.lda@sincra.ao',
        role: 'ADMIN_PROVINCIAL',
        unidadeId: 'unit-a',
        scopeType: 'PROVINCE',
        scopeMode: 'SUBTREE',
        scopeUnitId: 'unit-a',
        provinceIds: ['luanda'],
        unidadeAncestorIds: ['unit-nac', 'unit-a'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Conta legada SEM campos territoriais explícitos -> deve ficar presa a EXACT na unit-a
      await setDoc(doc(db, 'users', 'legacy-admin'), {
        uid: 'legacy-admin',
        nome: 'Admin Legado Luanda',
        email: 'leg.lda@sincra.ao',
        role: 'Administrador',
        unidadeId: 'unit-a',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', 'legacy-auditor'), {
        uid: 'legacy-auditor',
        nome: 'Auditor Legado Luanda',
        email: 'leg.aud@sincra.ao',
        role: 'Auditor',
        unidadeId: 'unit-a',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', 'op-a1'), {
        uid: 'op-a1',
        nome: 'Operador A1',
        email: 'opa1@sincra.ao',
        role: 'OPERADOR',
        unidadeId: 'unit-a1',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit-a1',
        provinceIds: ['luanda'],
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-a1'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', 'auditor-nac'), {
        uid: 'auditor-nac',
        nome: 'Auditor Nacional',
        email: 'aud.nac@sincra.ao',
        role: 'AUDITOR_NACIONAL',
        unidadeId: 'unit-nac',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        scopeUnitId: null,
        provinceIds: [],
        unidadeAncestorIds: ['unit-nac'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', 'auditor-prov-lda'), {
        uid: 'auditor-prov-lda',
        nome: 'Auditor Provincial Luanda',
        email: 'aud.lda@sincra.ao',
        role: 'AUDITOR_PROVINCIAL',
        unidadeId: 'unit-a',
        scopeType: 'PROVINCE',
        scopeMode: 'SUBTREE',
        scopeUnitId: 'unit-a',
        provinceIds: ['luanda'],
        unidadeAncestorIds: ['unit-nac', 'unit-a'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', 'user-blocked-estado'), {
        uid: 'user-blocked-estado',
        nome: 'Utilizador Bloqueado',
        email: 'bloq@sincra.ao',
        role: 'ADMIN_NACIONAL',
        unidadeId: 'unit-nac',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        scopeUnitId: null,
        provinceIds: [],
        unidadeAncestorIds: ['unit-nac'],
        estado: 'Bloqueado',
        status: 'Bloqueado',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', 'user-blocked-status'), {
        uid: 'user-blocked-status',
        nome: 'Utilizador Status Inativo',
        email: 'inativo@sincra.ao',
        role: 'OPERADOR',
        unidadeId: 'unit-a1',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit-a1',
        provinceIds: ['luanda'],
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-a1'],
        estado: 'Ativo',
        status: 'Inativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Inventário
      await setDoc(doc(db, 'inventory', 'asset-a'), {
        numeroSerie: 'SN-A00',
        categoria: 'Informática',
        marca: 'HP',
        modelo: 'EliteDesk',
        dataAquisicao: '2025-01-05',
        unidadeId: 'unit-a',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a'],
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'inventory', 'asset-a1'), {
        numeroSerie: 'SN-001',
        categoria: 'Informática',
        marca: 'Dell',
        modelo: 'Latitude',
        dataAquisicao: '2025-01-10',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-a1'],
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'inventory', 'asset-b'), {
        numeroSerie: 'SN-002',
        categoria: 'Viaturas',
        marca: 'Toyota',
        modelo: 'Hilux',
        dataAquisicao: '2025-01-11',
        unidadeId: 'unit-b',
        provinceId: 'benguela',
        unidadeAncestorIds: ['unit-nac', 'unit-b'],
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'pii_records', 'pii_inventory_asset-a1'), {
        entityType: 'inventory',
        entityId: 'asset-a1',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-a1'],
        responsavelNome: 'Agente João',
        responsavelCargo: 'Operacional',
        registadoPorNome: 'Operador A1',
        actorNome: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'movements', 'mov-1'), {
        tipo: 'Entrada',
        dataHora: '2025-01-10T10:00:00Z',
        bemId: 'asset-a1',
        bemNumeroSerie: 'SN-001',
        unidadeOrigemId: 'unit-a1',
        unidadeDestinoId: 'unit-a1',
        unitScopeIds: ['unit-a1'],
        provinceScopeIds: ['luanda'],
        ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-a1'],
        responsavelRecebedorId: null,
        responsavelRecebedorNome: 'Arrecadação',
        responsavelRecebedorCargo: '',
        registadoPorUid: 'admin-nac',
        registadoPorNome: 'Atribuído (Ref. Protegida)',
        piiProtected: true,
        docReferencia: 'DOC-1',
        observacoes: '',
        estadoBemResultante: 'Em Arrecadação',
        createdAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'audit_logs', 'log-1'), {
        acao: 'ASSET_CREATE',
        entidade: 'inventory',
        entidadeId: 'asset-a1',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-a1'],
        actorUid: 'admin-nac',
        actorNome: 'Atribuído (Ref. Protegida)',
        actorRole: 'ADMIN_NACIONAL',
        piiProtected: true,
        resumo: 'Registo inicial',
        dataHora: '2025-01-10T10:00:00Z',
        createdAt: serverTimestamp(),
      });
    });
  });

  it('Ponto 1a: bloqueia leitura de unidade e bem externo por OPERADOR', async () => {
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();

    await assertSucceeds(getDoc(doc(opDb, 'units', 'unit-a1')));
    await assertFails(getDoc(doc(opDb, 'units', 'unit-a')));
    await assertFails(getDoc(doc(opDb, 'units', 'unit-b')));

    await assertSucceeds(getDoc(doc(opDb, 'inventory', 'asset-a1')));
    await assertFails(getDoc(doc(opDb, 'inventory', 'asset-a')));
    await assertFails(getDoc(doc(opDb, 'inventory', 'asset-b')));
  });

  it('Ponto 1b: bloqueia gestão e leitura de província externa por ADMIN_PROVINCIAL', async () => {
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();

    await assertSucceeds(getDoc(doc(provDb, 'inventory', 'asset-a1')));
    await assertFails(getDoc(doc(provDb, 'inventory', 'asset-b')));
    await assertFails(getDoc(doc(provDb, 'units', 'unit-b')));

    // Criar unidade ou bem noutra província falha
    await assertFails(
      setDoc(doc(provDb, 'units', 'unit-ext-b'), {
        nome: 'Esquadra Benguela',
        codigo: 'EB-99',
        provincia: 'Benguela',
        provinceId: 'benguela',
        tipoUnidade: 'ESQUADRA',
        municipalityId: null,
        communeId: null,
        unidadeSuperiorId: 'unit-b',
        ancestorIds: ['unit-nac', 'unit-b'],
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(provDb, 'inventory', 'asset-ext-b'), {
        numeroSerie: 'SN-EXT-1',
        categoria: 'Comunicações',
        marca: 'Motorola',
        modelo: 'DP4800',
        dataAquisicao: '2025-02-01',
        unidadeId: 'unit-b',
        provinceId: 'benguela',
        unidadeAncestorIds: ['unit-nac', 'unit-b'],
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Ponto 1c: bloqueia escrita e leitura de PII pelos Auditores (Nacional, Provincial e legado)', async () => {
    const audNacDb = testEnv.authenticatedContext('auditor-nac', { email_verified: true }).firestore();
    const audProvDb = testEnv.authenticatedContext('auditor-prov-lda', { email_verified: true }).firestore();

    await assertSucceeds(getDoc(doc(audNacDb, 'inventory', 'asset-b')));
    await assertSucceeds(getDoc(doc(audProvDb, 'inventory', 'asset-a1')));
    await assertFails(getDoc(doc(audProvDb, 'inventory', 'asset-b')));

    // PII negada ao nível da BD
    await assertFails(getDoc(doc(audNacDb, 'pii_records', 'pii_inventory_asset-a1')));
    await assertFails(getDoc(doc(audProvDb, 'pii_records', 'pii_inventory_asset-a1')));
    await assertFails(getDocs(collection(audNacDb, 'personnel')));
    await assertFails(getDocs(collection(audNacDb, 'users')));

    // Escrita bloqueada em todas as colecções
    await assertFails(
      setDoc(doc(audNacDb, 'inventory', 'asset-aud'), {
        numeroSerie: 'SN-AUD',
        categoria: 'Informática',
        marca: 'HP',
        modelo: 'ProBook',
        dataAquisicao: '2025-02-01',
        unidadeId: 'unit-nac',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac'],
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(updateDoc(doc(audNacDb, 'inventory', 'asset-a1'), { observacoes: 'X', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(audProvDb, 'units', 'unit-a'), { nome: 'Alterado', updatedAt: serverTimestamp() }));
  });

  it('Ponto 1d & 1e: bloqueia auto-escalada de privilégios e acesso de utilizador desativado', async () => {
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();
    const blockedEstadoDb = testEnv.authenticatedContext('user-blocked-estado', { email_verified: true }).firestore();
    const blockedStatusDb = testEnv.authenticatedContext('user-blocked-status', { email_verified: true }).firestore();

    // Auto-alteração e auto-escalada bloqueadas
    await assertFails(
      updateDoc(doc(opDb, 'users', 'op-a1'), {
        role: 'ADMIN_NACIONAL',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(provDb, 'users', 'admin-prov-luanda'), {
        role: 'ADMIN_NACIONAL',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        updatedAt: serverTimestamp(),
      })
    );

    // Utilizadores desactivados bloqueados (estado != Ativo ou status != Ativo)
    await assertFails(getDoc(doc(blockedEstadoDb, 'inventory', 'asset-a1')));
    await assertFails(getDoc(doc(blockedEstadoDb, 'units', 'unit-nac')));
    await assertFails(getDoc(doc(blockedEstadoDb, 'audit_logs', 'log-1')));
    await assertFails(getDoc(doc(blockedStatusDb, 'inventory', 'asset-a1')));
    await assertFails(getDoc(doc(blockedStatusDb, 'movements', 'mov-1')));
    await assertFails(getDoc(doc(blockedStatusDb, 'municipalities', 'luanda__ingombota')));
  });

  it('Ponto 1f: bloqueia update e delete em movements, audit_logs e delete em inventory', async () => {
    const adminDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();

    await assertFails(updateDoc(doc(adminDb, 'movements', 'mov-1'), { observacoes: 'Adulterado' }));
    await assertFails(deleteDoc(doc(adminDb, 'movements', 'mov-1')));
    await assertFails(updateDoc(doc(adminDb, 'audit_logs', 'log-1'), { resumo: 'Alterado' }));
    await assertFails(deleteDoc(doc(adminDb, 'audit_logs', 'log-1')));
    await assertFails(deleteDoc(doc(adminDb, 'inventory', 'asset-a1')));
  });

  it('Ponto 2: contém contas legadas (Administrador / Auditor) sem vínculo explícito a EXACT na unidade original', async () => {
    const legacyAdminDb = testEnv.authenticatedContext('legacy-admin', { email_verified: true }).firestore();
    const legacyAudDb = testEnv.authenticatedContext('legacy-auditor', { email_verified: true }).firestore();

    // Pode aceder apenas à sua unidade exacta (unit-a), NUNCA descendentes (unit-a1) nem externas (unit-b)
    await assertSucceeds(getDoc(doc(legacyAdminDb, 'inventory', 'asset-a')));
    await assertFails(getDoc(doc(legacyAdminDb, 'inventory', 'asset-a1')));
    await assertFails(getDoc(doc(legacyAdminDb, 'inventory', 'asset-b')));

    // Legado não pode criar unidades nem gerir utilizadores noutras unidades
    await assertFails(
      setDoc(doc(legacyAdminDb, 'units', 'unit-leg-child'), {
        nome: 'Esquadra Criada por Legado',
        codigo: 'LEG-01',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'ESQUADRA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-a',
        ancestorIds: ['unit-nac', 'unit-a'],
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(getDoc(doc(legacyAudDb, 'inventory', 'asset-a')));
    await assertFails(getDoc(doc(legacyAudDb, 'inventory', 'asset-a1')));
    await assertFails(getDoc(doc(legacyAudDb, 'inventory', 'asset-b')));
    await assertFails(getDoc(doc(legacyAudDb, 'pii_records', 'pii_inventory_asset-a1')));
  });

  it('Ponto 3: blinda promoção a ADMIN_NACIONAL / NATIONAL exigindo ADMIN_NACIONAL activo e registo atómico em audit_logs', async () => {
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();
    const legacyAdminDb = testEnv.authenticatedContext('legacy-admin', { email_verified: true }).firestore();
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();

    // Admin provincial e legado nunca podem atribuir ADMIN_NACIONAL ou NATIONAL
    await assertFails(
      setDoc(doc(provDb, 'users', 'fake-nac'), {
        uid: 'fake-nac',
        nome: 'Fake Nacional',
        email: 'fake@sincra.ao',
        role: 'ADMIN_NACIONAL',
        unidadeId: 'unit-a',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        scopeUnitId: null,
        provinceIds: [],
        unidadeAncestorIds: ['unit-nac', 'unit-a'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(legacyAdminDb, 'users', 'fake-nac-2'), {
        uid: 'fake-nac-2',
        nome: 'Fake Nacional 2',
        email: 'fake2@sincra.ao',
        role: 'ADMIN_NACIONAL',
        unidadeId: 'unit-a',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        scopeUnitId: null,
        provinceIds: [],
        unidadeAncestorIds: ['unit-nac', 'unit-a'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Mesmo ADMIN_NACIONAL falha se tentar promover sem registo atómico em audit_logs
    await assertFails(
      updateDoc(doc(nacDb, 'users', 'admin-prov-luanda'), {
        role: 'ADMIN_NACIONAL',
        unidadeId: 'unit-nac',
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        scopeUnitId: null,
        provinceIds: [],
        unidadeAncestorIds: ['unit-nac'],
        updatedAt: serverTimestamp(),
      })
    );

    // Promoção válida por ADMIN_NACIONAL activo com audit_log imutável atómico no mesmo writeBatch
    const promoBatch = writeBatch(nacDb);
    promoBatch.set(doc(nacDb, 'audit_logs', 'log-promo-1'), {
      acao: 'USER_UPDATE',
      entidade: 'users',
      entidadeId: 'admin-prov-luanda',
      unidadeId: 'unit-nac',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac'],
      actorUid: 'admin-nac',
      actorNome: 'Atribuído (Ref. Protegida)',
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: true,
      resumo: 'Promoção explícita a ADMIN_NACIONAL',
      dataHora: '2025-02-01T10:00:00Z',
      createdAt: serverTimestamp(),
    });
    promoBatch.update(doc(nacDb, 'users', 'admin-prov-luanda'), {
      role: 'ADMIN_NACIONAL',
      unidadeId: 'unit-nac',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: null,
      provinceIds: [],
      unidadeAncestorIds: ['unit-nac'],
      lastAuditLogId: 'log-promo-1',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(promoBatch.commit());
  });

  it('Ponto 4: exige metadados de origem/versão/dataImportacao no catálogo e restringe escrita a ADMIN_NACIONAL', async () => {
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();

    await assertFails(
      setDoc(doc(provDb, 'municipalities', 'luanda__belas'), {
        provinceId: 'luanda',
        name: 'Belas',
        isProvincialSeat: false,
        diplomaReferencia: 'Lei n.º 14/24',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.1',
        dataImportacao: '2025-02-01T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Sem origem/versao/dataImportacao deve falhar mesmo para ADMIN_NACIONAL
    await assertFails(
      setDoc(doc(nacDb, 'municipalities', 'luanda__belas'), {
        provinceId: 'luanda',
        name: 'Belas',
        isProvincialSeat: false,
        diplomaReferencia: 'Lei n.º 14/24',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(nacDb, 'municipalities', 'luanda__belas'), {
        provinceId: 'luanda',
        name: 'Belas',
        isProvincialSeat: false,
        diplomaReferencia: 'Lei n.º 14/24',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.1',
        dataImportacao: '2025-02-01T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Ponto 5: preserva compatibilidade retroativa com registos legados e valida queries reais dos repositórios', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'units', 'unit-legacy'), {
        nome: 'Esquadra Antiga Rangel',
        codigo: 'EAR-01',
        provincia: 'Luanda',
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'inventory', 'asset-legacy'), {
        numeroSerie: 'SN-LEG-99',
        categoria: 'Informática',
        marca: 'Lenovo',
        modelo: 'ThinkCentre',
        dataAquisicao: '2022-05-01',
        unidadeId: 'unit-legacy',
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        estado: 'Em Arrecadação',
        observacoes: 'Registo antigo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'movements', 'mov-legacy'), {
        tipo: 'Transferência',
        dataHora: '2023-03-01T09:00:00Z',
        bemId: 'asset-legacy',
        bemNumeroSerie: 'SN-LEG-99',
        unidadeOrigemId: 'unit-legacy',
        unidadeDestinoId: 'unit-a',
        responsavelRecebedorId: null,
        responsavelRecebedorNome: 'Arrecadação',
        responsavelRecebedorCargo: '',
        registadoPorUid: 'admin-nac',
        registadoPorNome: 'Admin Antigo',
        docReferencia: 'GUIA-LEG-1',
        observacoes: '',
        estadoBemResultante: 'Em Arrecadação',
        createdAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'personnel', 'pers-legacy'), {
        nomeCompleto: 'Agente Antigo',
        numeroMatricula: 'MAT-001',
        cargo: 'Agente',
        unidadeId: 'unit-legacy',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'audit_logs', 'log-legacy'), {
        acao: 'ASSET_CREATE',
        entidade: 'inventory',
        entidadeId: 'asset-legacy',
        unidadeId: 'unit-legacy',
        actorUid: 'admin-nac',
        actorNome: 'Admin Antigo',
        actorRole: 'ADMIN_NACIONAL',
        resumo: 'Registo legado',
        dataHora: '2023-03-01T09:00:00Z',
        createdAt: serverTimestamp(),
      });
    });

    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();

    // Leitura directa de registos legados sem novos campos territoriais
    await assertSucceeds(getDoc(doc(provDb, 'units', 'unit-legacy')));
    await assertSucceeds(getDoc(doc(provDb, 'inventory', 'asset-legacy')));
    await assertSucceeds(getDoc(doc(provDb, 'movements', 'mov-legacy')));
    await assertSucceeds(getDoc(doc(provDb, 'personnel', 'pers-legacy')));
    await assertSucceeds(getDoc(doc(provDb, 'audit_logs', 'log-legacy')));

    // Queries reais dos repositórios
    await assertSucceeds(getDocs(query(collection(provDb, 'units'), where('provinceId', 'in', ['luanda']), orderBy('nome', 'asc'))));
    await assertSucceeds(getDocs(query(collection(provDb, 'units'), where('provincia', 'in', ['Luanda']))));
    await assertSucceeds(getDocs(query(collection(provDb, 'inventory'), where('provinceId', 'in', ['luanda']), orderBy('updatedAt', 'desc'))));
    await assertSucceeds(getDocs(query(collection(provDb, 'inventory'), where('unidadeId', '==', 'unit-a'), orderBy('updatedAt', 'desc'))));
    await assertSucceeds(getDocs(query(collection(provDb, 'movements'), where('provinceScopeIds', 'array-contains-any', ['luanda']), orderBy('createdAt', 'desc'))));
    await assertSucceeds(getDocs(query(collection(provDb, 'movements'), where('unidadeDestinoId', '==', 'unit-a'))));
    await assertSucceeds(getDocs(query(collection(provDb, 'users'), where('provinceIds', 'array-contains-any', ['luanda']), orderBy('nome', 'asc'))));
    await assertSucceeds(getDocs(query(collection(provDb, 'users'), where('unidadeId', '==', 'unit-a'), orderBy('nome', 'asc'))));

    await assertSucceeds(getDocs(query(collection(opDb, 'inventory'), where('unidadeId', '==', 'unit-a1'), orderBy('updatedAt', 'desc'))));
    await assertSucceeds(getDocs(query(collection(opDb, 'movements'), where('unitScopeIds', 'array-contains', 'unit-a1'), orderBy('createdAt', 'desc'))));
    await assertSucceeds(getDocs(query(collection(opDb, 'movements'), where('unidadeOrigemId', '==', 'unit-a1'))));

    // Migração compatível de unidade legada pelo ADMIN_NACIONAL
    await assertSucceeds(
      updateDoc(doc(nacDb, 'units', 'unit-legacy'), {
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'ESQUADRA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-a',
        ancestorIds: ['unit-nac', 'unit-a'],
        coordenadas: null,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('rejeita adulteração de ancestorIds em /units e valida competência em origem/destino de movimentações', async () => {
    const adminDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();

    await assertFails(
      setDoc(doc(adminDb, 'units', 'unit-forged'), {
        nome: 'Esquadra Forjada',
        codigo: 'FORJ-01',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'ESQUADRA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-a',
        ancestorIds: [],
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const batch = writeBatch(opDb);
    batch.update(doc(opDb, 'inventory', 'asset-a1'), {
      unidadeId: 'unit-b',
      provinceId: 'benguela',
      unidadeAncestorIds: ['unit-nac', 'unit-b'],
      estado: 'Atribuído',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(opDb, 'movements', 'mov-cross'), {
      tipo: 'Transferência',
      dataHora: '2025-01-12T10:00:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-b',
      unitScopeIds: ['unit-a1', 'unit-b'],
      provinceScopeIds: ['luanda', 'benguela'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-a1', 'unit-b'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Atribuído (Ref. Protegida)',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'op-a1',
      registadoPorNome: 'Atribuído (Ref. Protegida)',
      piiProtected: true,
      docReferencia: 'GUIA-CROSS',
      observacoes: '',
      estadoBemResultante: 'Atribuído',
      createdAt: serverTimestamp(),
    });
    await assertFails(batch.commit());

    // Operações válidas dentro do âmbito devem passar com folga (sem estourar limite de expressões)
    const nacDb = adminDb;
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();

    await assertSucceeds(
      setDoc(doc(provDb, 'units', 'unit-lda-ok'), {
        nome: 'Esquadra Maianga',
        codigo: 'EM-01',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'ESQUADRA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-a',
        ancestorIds: ['unit-nac', 'unit-a'],
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(provDb, 'users', 'op-prov-created'), {
        uid: 'op-prov-created',
        nome: 'Operador Maianga',
        email: 'opm@sincra.ao',
        role: 'OPERADOR',
        unidadeId: 'unit-a1',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit-a1',
        provinceIds: ['luanda'],
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-a1'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const validMovBatch = writeBatch(provDb);
    validMovBatch.update(doc(provDb, 'inventory', 'asset-a1'), {
      unidadeId: 'unit-a',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a'],
      responsavelAtualId: null,
      responsavelAtualNome: 'Arrecadação',
      piiProtected: true,
      estado: 'Atribuído',
      observacoes: 'Transferência interna Luanda',
      updatedAt: serverTimestamp(),
    });
    validMovBatch.set(doc(provDb, 'movements', 'mov-ok-lda'), {
      tipo: 'Transferência',
      dataHora: '2025-02-10T10:00:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a',
      unitScopeIds: ['unit-a1', 'unit-a'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Atribuído (Ref. Protegida)',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-prov-luanda',
      registadoPorNome: 'Atribuído (Ref. Protegida)',
      piiProtected: true,
      docReferencia: 'GUIA-OK-1',
      observacoes: '',
      estadoBemResultante: 'Atribuído',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(validMovBatch.commit());

    await assertSucceeds(
      setDoc(doc(nacDb, 'units', 'unit-valid-nac'), {
        nome: '2ª Esquadra Ingombota',
        codigo: 'ESQ-02',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'ESQUADRA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-a',
        ancestorIds: ['unit-nac', 'unit-a'],
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });
});
