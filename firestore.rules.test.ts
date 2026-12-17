import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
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

      await setDoc(doc(db, 'provinces', 'luanda'), {
        code: 'LDA',
        name: 'Luanda',
        legacyName: 'Luanda',
        capital: 'Ingombota',
        region: 'Litoral Norte',
        diplomaReferencia: 'Lei n.º 14/24 (Anexo V)',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
        dataImportacao: '2025-01-01T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'provinces', 'benguela'), {
        code: 'BGU',
        name: 'Benguela',
        legacyName: 'Benguela',
        capital: 'Benguela',
        region: 'Centro Litoral',
        diplomaReferencia: 'Lei n.º 14/24 (Anexo XII)',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
        dataImportacao: '2025-01-01T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'municipalities', 'luanda__ingombota'), {
        provinceId: 'luanda',
        name: 'Ingombota',
        isProvincialSeat: true,
        diplomaReferencia: 'Lei n.º 14/24',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
        dataImportacao: '2025-01-01T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'municipalities', 'luanda__cazenga'), {
        provinceId: 'luanda',
        name: 'Cazenga',
        isProvincialSeat: false,
        diplomaReferencia: 'Lei n.º 14/24',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
        dataImportacao: '2025-01-01T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'municipalities', 'benguela__benguela'), {
        provinceId: 'benguela',
        name: 'Benguela',
        isProvincialSeat: true,
        diplomaReferencia: 'Lei n.º 14/24',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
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

      await setDoc(doc(db, 'units', 'unit-mun-ingombota'), {
        nome: 'Comando Municipal da Ingombota',
        codigo: 'CMI-01',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'COMANDO_MUNICIPAL',
        branchType: 'DELEGACAO_MININT',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-a',
        ancestorIds: ['unit-nac', 'unit-a'],
        jurisdictionCommandId: null,
        delegacaoMunicipalId: null,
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
        branchType: 'PNA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-mun-ingombota',
        ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
        jurisdictionCommandId: 'unit-mun-ingombota',
        delegacaoMunicipalId: 'unit-mun-ingombota',
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'sector_esquadra_index', 'luanda__ingombota'), {
        municipalityId: 'luanda__ingombota',
        provinceId: 'luanda',
        activeEsquadraIds: ['unit-a1'],
        activeCount: 1,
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
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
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
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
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
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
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
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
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
        ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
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
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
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

    // Migração compatível de unidade legada pelo ADMIN_NACIONAL (com sincronia de sector_esquadra_index)
    const migrateBatch = writeBatch(nacDb);
    migrateBatch.update(doc(nacDb, 'units', 'unit-legacy'), {
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'ESQUADRA',
      branchType: 'PNA',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-mun-ingombota',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
      jurisdictionCommandId: 'unit-mun-ingombota',
      delegacaoMunicipalId: 'unit-mun-ingombota',
      coordenadas: null,
      updatedAt: serverTimestamp(),
    });
    migrateBatch.set(doc(nacDb, 'sector_esquadra_index', 'luanda__ingombota'), {
      municipalityId: 'luanda__ingombota',
      provinceId: 'luanda',
      activeEsquadraIds: ['unit-a1', 'unit-legacy'],
      activeCount: 2,
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(migrateBatch.commit());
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

    const createMaiangaBatch = writeBatch(provDb);
    createMaiangaBatch.set(doc(provDb, 'units', 'unit-lda-ok'), {
      nome: 'Esquadra Maianga',
      codigo: 'EM-01',
      unitCode: 'LDA-ING-ESQ02',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'ESQUADRA',
      branchType: 'PNA',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-mun-ingombota',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
      jurisdictionCommandId: 'unit-mun-ingombota',
      delegacaoMunicipalId: 'unit-mun-ingombota',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    createMaiangaBatch.set(doc(provDb, 'unit_code_registry', 'LDA-ING-ESQ02'), {
      unitCode: 'LDA-ING-ESQ02',
      unitId: 'unit-lda-ok',
      provinceId: 'luanda',
      createdByUid: 'admin-prov-luanda',
      createdAt: serverTimestamp(),
    });
    createMaiangaBatch.set(doc(provDb, 'sector_esquadra_index', 'luanda__ingombota'), {
      municipalityId: 'luanda__ingombota',
      provinceId: 'luanda',
      activeEsquadraIds: ['unit-a1', 'unit-lda-ok'],
      activeCount: 2,
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(createMaiangaBatch.commit());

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
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'security_policies', 'prov_luanda'), {
        targetType: 'PROVINCE',
        targetId: 'luanda',
        targetName: 'Luanda',
        provinceId: 'luanda',
        level: 3,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: true,
        allowCsvExport: true,
        allowPiiView: true,
        requireDualCheckAbate: true,
        maxAssignableRole: 'ADMIN_MUNICIPAL',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-p3-valid-mov',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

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
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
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

    const createValidNacBatch = writeBatch(nacDb);
    createValidNacBatch.set(doc(nacDb, 'units', 'unit-valid-nac'), {
      nome: '2ª Esquadra Ingombota',
      codigo: 'ESQ-02',
      unitCode: 'LDA-ING-ESQ03',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'ESQUADRA',
      branchType: 'PNA',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-mun-ingombota',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
      jurisdictionCommandId: 'unit-mun-ingombota',
      delegacaoMunicipalId: 'unit-mun-ingombota',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    createValidNacBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-ING-ESQ03'), {
      unitCode: 'LDA-ING-ESQ03',
      unitId: 'unit-valid-nac',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    createValidNacBatch.set(doc(nacDb, 'sector_esquadra_index', 'luanda__ingombota'), {
      municipalityId: 'luanda__ingombota',
      provinceId: 'luanda',
      activeEsquadraIds: ['unit-a1', 'unit-lda-ok', 'unit-valid-nac'],
      activeCount: 3,
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(createValidNacBatch.commit());
  });

  it('Ponto 6a: restringe escrita em /security_policies a ADMIN_NACIONAL com registo atómico em audit_logs', async () => {
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();

    // Admin provincial e operador nunca podem criar/alterar políticas
    await assertFails(
      setDoc(doc(provDb, 'security_policies', 'prov_luanda'), {
        targetType: 'PROVINCE',
        targetId: 'luanda',
        targetName: 'Luanda',
        provinceId: 'luanda',
        level: 3,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: true,
        allowCsvExport: true,
        allowPiiView: true,
        requireDualCheckAbate: true,
        maxAssignableRole: 'ADMIN_MUNICIPAL',
        updatedByUid: 'admin-prov-luanda',
        updatedByNome: 'Admin Provincial',
        lastAuditLogId: 'log-fake',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // ADMIN_NACIONAL sem audit_log atómico falha
    await assertFails(
      setDoc(doc(nacDb, 'security_policies', 'prov_luanda'), {
        targetType: 'PROVINCE',
        targetId: 'luanda',
        targetName: 'Luanda',
        provinceId: 'luanda',
        level: 3,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: true,
        allowCsvExport: true,
        allowPiiView: true,
        requireDualCheckAbate: true,
        maxAssignableRole: 'ADMIN_MUNICIPAL',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-inexistente',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // ADMIN_NACIONAL com batch atómico em audit_logs sucede e utilizadores operacionais lêem a política
    const batch = writeBatch(nacDb);
    batch.set(doc(nacDb, 'audit_logs', 'log-pol-1'), {
      acao: 'POLICY_UPDATE',
      entidade: 'security_policies',
      entidadeId: 'prov_luanda',
      unidadeId: 'unit-nac',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac'],
      actorUid: 'admin-nac',
      actorNome: 'Admin Nacional',
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: true,
      resumo: 'Política provincial Luanda -> Nível 3',
      dataHora: '2025-02-12T10:00:00Z',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(nacDb, 'security_policies', 'prov_luanda'), {
      targetType: 'PROVINCE',
      targetId: 'luanda',
      targetName: 'Luanda',
      provinceId: 'luanda',
      level: 3,
      lockdown: false,
      lockdownReason: '',
      allowOfflineMovements: false,
      allowCrossUnitTransfers: true,
      allowCsvExport: true,
      allowPiiView: true,
      requireDualCheckAbate: true,
      maxAssignableRole: 'ADMIN_MUNICIPAL',
      updatedByUid: 'admin-nac',
      updatedByNome: 'Admin Nacional',
      lastAuditLogId: 'log-pol-1',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());

    await assertSucceeds(getDoc(doc(opDb, 'security_policies', 'prov_luanda')));
    await assertFails(deleteDoc(doc(nacDb, 'security_policies', 'prov_luanda')));
  });

  it('Ponto 6b: Lockdown congela escritas operacionais mas permite reportar /incidents não-destrutivos e desbloqueio pelo ADMIN_NACIONAL', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'security_policies', 'unit_unit-a1'), {
        targetType: 'UNIT',
        targetId: 'unit-a1',
        targetName: '1ª Esquadra Ingombota',
        provinceId: 'luanda',
        level: 1,
        lockdown: true,
        lockdownReason: 'Auditoria forense e contenção imediata',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: false,
        allowCsvExport: false,
        allowPiiView: false,
        requireDualCheckAbate: true,
        maxAssignableRole: 'OPERADOR',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-lock-seed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();

    // Em Lockdown, até Devolução e criação de inventário/unidades/utilizadores são bloqueadas para operacionais
    await assertFails(
      setDoc(doc(opDb, 'inventory', 'asset-lock-1'), {
        numeroSerie: 'SN-LOCK',
        categoria: 'Informática',
        marca: 'HP',
        modelo: 'ProBook',
        dataAquisicao: '2025-02-12',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(provDb, 'users', 'op-in-lockdown'), {
        uid: 'op-in-lockdown',
        nome: 'Operador Bloqueado',
        email: 'oplock@sincra.ao',
        role: 'OPERADOR',
        unidadeId: 'unit-a1',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit-a1',
        provinceIds: ['luanda'],
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const lockedMovBatch = writeBatch(opDb);
    lockedMovBatch.update(doc(opDb, 'inventory', 'asset-a1'), {
      estado: 'Em Manutenção',
      updatedAt: serverTimestamp(),
    });
    lockedMovBatch.set(doc(opDb, 'movements', 'mov-lock-fail'), {
      tipo: 'Manutenção',
      dataHora: '2025-02-12T10:00:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Arrecadação',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'op-a1',
      registadoPorNome: 'Operador A1',
      piiProtected: true,
      docReferencia: 'MAN-01',
      observacoes: '',
      estadoBemResultante: 'Em Manutenção',
      createdAt: serverTimestamp(),
    });
    await assertFails(lockedMovBatch.commit());

    // Operador no âmbito pode reportar ocorrência (estado ABERTO e triggeredLockdown == false) mesmo em Lockdown
    await assertFails(
      setDoc(doc(opDb, 'incidents', 'inc-fake-lock'), {
        titulo: 'Tentativa triggeredLockdown',
        descricao: 'Operador não pode declarar triggeredLockdown=true',
        categoria: 'EXTRAVIO',
        severidade: 'ALTA',
        estado: 'ABERTO',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        assetId: 'asset-a1',
        triggeredLockdown: true,
        reportedByUid: 'op-a1',
        reportedByNome: 'Operador A1',
        resolvedByUid: null,
        resolvedByNome: null,
        resolucaoNotas: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const incBatch = writeBatch(opDb);
    incBatch.set(doc(opDb, 'incidents', 'inc-ok-1'), {
      titulo: 'Ocorrência durante contenção',
      descricao: 'Comunicação de divergência física no paiol',
      categoria: 'DIVERGENCIA_INVENTARIO',
      severidade: 'ALTA',
      estado: 'ABERTO',
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      assetId: 'asset-a1',
      triggeredLockdown: false,
      reportedByUid: 'op-a1',
      reportedByNome: 'Operador A1',
      resolvedByUid: null,
      resolvedByNome: null,
      resolucaoNotas: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    incBatch.set(doc(opDb, 'audit_logs', 'log-inc-1'), {
      acao: 'INCIDENT_CREATE',
      entidade: 'incidents',
      entidadeId: 'inc-ok-1',
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      actorUid: 'op-a1',
      actorNome: 'Operador A1',
      actorRole: 'OPERADOR',
      piiProtected: true,
      resumo: 'Ocorrência comunicada em Lockdown',
      dataHora: '2025-02-12T10:05:00Z',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(incBatch.commit());

    // Apenas ADMIN_NACIONAL pode actualizar/resolver incidente ou levantar lockdown
    await assertFails(
      updateDoc(doc(provDb, 'incidents', 'inc-ok-1'), {
        estado: 'RESOLVIDO',
        resolvedByUid: 'admin-prov-luanda',
        resolvedByNome: 'Admin Provincial',
        resolucaoNotas: 'Tentativa provincial',
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      updateDoc(doc(nacDb, 'incidents', 'inc-ok-1'), {
        estado: 'RESOLVIDO',
        resolvedByUid: 'admin-nac',
        resolvedByNome: 'Admin Nacional',
        resolucaoNotas: 'Verificado pelo Comando Central',
        updatedAt: serverTimestamp(),
      })
    );

    const unlockBatch = writeBatch(nacDb);
    unlockBatch.set(doc(nacDb, 'audit_logs', 'log-unlock-1'), {
      acao: 'SECTOR_UNLOCK',
      entidade: 'security_policies',
      entidadeId: 'unit_unit-a1',
      unidadeId: 'unit-nac',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac'],
      actorUid: 'admin-nac',
      actorNome: 'Admin Nacional',
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: true,
      resumo: 'Desbloqueio de emergência',
      dataHora: '2025-02-12T11:00:00Z',
      createdAt: serverTimestamp(),
    });
    unlockBatch.update(doc(nacDb, 'security_policies', 'unit_unit-a1'), {
      level: 2,
      lockdown: false,
      lockdownReason: '',
      updatedByUid: 'admin-nac',
      updatedByNome: 'Admin Nacional',
      lastAuditLogId: 'log-unlock-1',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(unlockBatch.commit());
  });

  it('Ponto 6c: aplica restrições de Nível 1 (Contenção), Nível 2/3 (Transferência) e Nível 4 (Abate c/ dupla verificação)', async () => {
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();

    // Configurar unit-a1 em Nível 1 (Contenção)
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'security_policies', 'unit_unit-a1'), {
        targetType: 'UNIT',
        targetId: 'unit-a1',
        targetName: '1ª Esquadra Ingombota',
        provinceId: 'luanda',
        level: 1,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: false,
        allowCsvExport: false,
        allowPiiView: false,
        requireDualCheckAbate: true,
        maxAssignableRole: 'OPERADOR',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-l1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    // Nível 1 bloqueia criação de novos bens e bloqueia Atribuição
    await assertFails(
      setDoc(doc(opDb, 'inventory', 'asset-l1-fail'), {
        numeroSerie: 'SN-L1',
        categoria: 'Informática',
        marca: 'Dell',
        modelo: 'Latitude',
        dataAquisicao: '2025-02-12',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const atribFailBatch = writeBatch(opDb);
    atribFailBatch.update(doc(opDb, 'inventory', 'asset-a1'), {
      estado: 'Atribuído',
      updatedAt: serverTimestamp(),
    });
    atribFailBatch.set(doc(opDb, 'movements', 'mov-l1-atrib'), {
      tipo: 'Atribuição',
      dataHora: '2025-02-12T10:00:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Agente A',
      responsavelRecebedorCargo: 'Agente',
      registadoPorUid: 'op-a1',
      registadoPorNome: 'Operador A1',
      piiProtected: true,
      docReferencia: 'GUIA-01',
      observacoes: '',
      estadoBemResultante: 'Atribuído',
      createdAt: serverTimestamp(),
    });
    await assertFails(atribFailBatch.commit());

    // Nível 1 permite Manutenção / Devolução dentro da unidade
    const maintOkBatch = writeBatch(opDb);
    maintOkBatch.update(doc(opDb, 'inventory', 'asset-a1'), {
      estado: 'Em Manutenção',
      observacoes: 'Enviado a manutenção em Nível 1',
      updatedAt: serverTimestamp(),
    });
    maintOkBatch.set(doc(opDb, 'movements', 'mov-l1-maint'), {
      tipo: 'Manutenção',
      dataHora: '2025-02-12T10:10:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Oficina',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'op-a1',
      registadoPorNome: 'Operador A1',
      piiProtected: true,
      docReferencia: 'MAN-L1',
      observacoes: '',
      estadoBemResultante: 'Em Manutenção',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(maintOkBatch.commit());

    // Subir para Nível 2 sem transferências nem Abate
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await updateDoc(doc(db, 'security_policies', 'unit_unit-a1'), {
        level: 2,
        allowCrossUnitTransfers: false,
        updatedAt: serverTimestamp(),
      });
    });

    const transferFailBatch = writeBatch(provDb);
    transferFailBatch.update(doc(provDb, 'inventory', 'asset-a1'), {
      unidadeId: 'unit-a',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a'],
      estado: 'Atribuído',
      updatedAt: serverTimestamp(),
    });
    transferFailBatch.set(doc(provDb, 'movements', 'mov-l2-transf-fail'), {
      tipo: 'Transferência',
      dataHora: '2025-02-12T10:20:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a',
      unitScopeIds: ['unit-a1', 'unit-a'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Arrecadação',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-prov-luanda',
      registadoPorNome: 'Admin Provincial',
      piiProtected: true,
      docReferencia: 'GUIA-L2',
      observacoes: '',
      estadoBemResultante: 'Atribuído',
      createdAt: serverTimestamp(),
    });
    await assertFails(transferFailBatch.commit());

    const abateL2FailBatch = writeBatch(provDb);
    abateL2FailBatch.update(doc(provDb, 'inventory', 'asset-a1'), {
      estado: 'Abatido',
      updatedAt: serverTimestamp(),
    });
    abateL2FailBatch.set(doc(provDb, 'movements', 'mov-l2-abate-fail'), {
      tipo: 'Abate',
      dataHora: '2025-02-12T10:25:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Comissão Abate',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-prov-luanda',
      registadoPorNome: 'Admin Provincial',
      piiProtected: true,
      docReferencia: 'DESPACHO-2025',
      observacoes: '',
      estadoBemResultante: 'Abatido',
      createdAt: serverTimestamp(),
    });
    await assertFails(abateL2FailBatch.commit());

    // Subir para Nível 4 com allowCrossUnitTransfers=true e requireDualCheckAbate=true
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await updateDoc(doc(db, 'security_policies', 'unit_unit-a1'), {
        level: 4,
        allowCrossUnitTransfers: true,
        requireDualCheckAbate: true,
        updatedAt: serverTimestamp(),
      });
    });

    // Abate sem despacho (docReferencia < 4 caracteres) deve falhar em Nível 4
    const abateShortDocBatch = writeBatch(provDb);
    abateShortDocBatch.update(doc(provDb, 'inventory', 'asset-a1'), {
      estado: 'Abatido',
      updatedAt: serverTimestamp(),
    });
    abateShortDocBatch.set(doc(provDb, 'movements', 'mov-l4-abate-short'), {
      tipo: 'Abate',
      dataHora: '2025-02-12T10:30:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Comissão',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-prov-luanda',
      registadoPorNome: 'Admin Provincial',
      piiProtected: true,
      docReferencia: 'AB',
      observacoes: '',
      estadoBemResultante: 'Abatido',
      createdAt: serverTimestamp(),
    });
    await assertFails(abateShortDocBatch.commit());

    // Abate com despacho válido >= 4 caracteres sucede em Nível 4
    const abateOkBatch = writeBatch(provDb);
    abateOkBatch.update(doc(provDb, 'inventory', 'asset-a1'), {
      estado: 'Abatido',
      updatedAt: serverTimestamp(),
    });
    abateOkBatch.set(doc(provDb, 'movements', 'mov-l4-abate-ok'), {
      tipo: 'Abate',
      dataHora: '2025-02-12T10:35:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Comissão Abate',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-prov-luanda',
      registadoPorNome: 'Admin Provincial',
      piiProtected: true,
      docReferencia: 'DESPACHO-04/2025',
      observacoes: 'Abate autorizado em Nível 4',
      estadoBemResultante: 'Abatido',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(abateOkBatch.commit());

    // Transferência entre unidades com allowCrossUnitTransfers=true sucede quando origem E destino >= Nível 2 com transferências activas
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'security_policies', 'prov_luanda'), {
        targetType: 'PROVINCE',
        targetId: 'luanda',
        targetName: 'Luanda',
        provinceId: 'luanda',
        level: 3,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: true,
        allowCsvExport: true,
        allowPiiView: true,
        requireDualCheckAbate: true,
        maxAssignableRole: 'ADMIN_MUNICIPAL',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-p3-ok',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const transferOkBatch = writeBatch(provDb);
    transferOkBatch.update(doc(provDb, 'inventory', 'asset-a'), {
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      estado: 'Atribuído',
      updatedAt: serverTimestamp(),
    });
    transferOkBatch.set(doc(provDb, 'movements', 'mov-l4-transf-ok'), {
      tipo: 'Transferência',
      dataHora: '2025-02-12T10:40:00Z',
      bemId: 'asset-a',
      bemNumeroSerie: 'SN-A00',
      unidadeOrigemId: 'unit-a',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a', 'unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Arrecadação A1',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-prov-luanda',
      registadoPorNome: 'Admin Provincial',
      piiProtected: true,
      docReferencia: 'GUIA-OK-L4',
      observacoes: '',
      estadoBemResultante: 'Atribuído',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(transferOkBatch.commit());
  });

  it('Auditoria 3: Lockdown vs Fila Offline (movimento preparado em Nível 2 é rejeitado após Lockdown sem corromper histórico)', async () => {
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();

    // 1. Sector inicia em Nível 2 com offline autorizado
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'security_policies', 'unit_unit-a1'), {
        targetType: 'UNIT',
        targetId: 'unit-a1',
        targetName: '1ª Esquadra Ingombota',
        provinceId: 'luanda',
        level: 2,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: true,
        allowCrossUnitTransfers: false,
        allowCsvExport: false,
        allowPiiView: true,
        requireDualCheckAbate: true,
        maxAssignableRole: 'OPERADOR',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-init-l2',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    // 2. Administração Central activa Lockdown no servidor antes da reconexão do operador
    const lockBatch = writeBatch(nacDb);
    lockBatch.set(doc(nacDb, 'audit_logs', 'log-lock-emg'), {
      acao: 'SECTOR_LOCKDOWN',
      entidade: 'security_policies',
      entidadeId: 'unit_unit-a1',
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      actorUid: 'admin-nac',
      actorNome: 'Atribuído (Ref. Protegida)',
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: true,
      resumo: 'Lockdown activado durante operação offline',
      dataHora: '2025-02-15T10:00:00Z',
      createdAt: serverTimestamp(),
    });
    lockBatch.update(doc(nacDb, 'security_policies', 'unit_unit-a1'), {
      level: 1,
      lockdown: true,
      lockdownReason: 'Auditoria de emergência em curso',
      allowOfflineMovements: false,
      allowCrossUnitTransfers: false,
      allowCsvExport: false,
      allowPiiView: false,
      updatedByUid: 'admin-nac',
      updatedByNome: 'Admin Nacional',
      lastAuditLogId: 'log-lock-emg',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(lockBatch.commit());

    // 3. Operador reconecta e SDK tenta sincronizar batch de Atribuição preparado em fila offline -> REJEITADO
    const queuedOfflineBatch = writeBatch(opDb);
    queuedOfflineBatch.update(doc(opDb, 'inventory', 'asset-a1'), {
      responsavelAtualId: null,
      responsavelAtualNome: 'Atribuído (Ref. Protegida)',
      piiProtected: true,
      estado: 'Atribuído',
      observacoes: 'Registo offline antes do lockdown',
      updatedAt: serverTimestamp(),
    });
    queuedOfflineBatch.set(doc(opDb, 'movements', 'mov-offline-replayed'), {
      tipo: 'Atribuição',
      dataHora: '2025-02-15T09:50:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Atribuído (Ref. Protegida)',
      responsavelRecebedorCargo: 'Cargo Protegido',
      registadoPorUid: 'op-a1',
      registadoPorNome: 'Atribuído (Ref. Protegida)',
      piiProtected: true,
      docReferencia: 'GUIA-OFF-1',
      observacoes: '',
      estadoBemResultante: 'Atribuído',
      createdAt: serverTimestamp(),
    });
    queuedOfflineBatch.set(doc(opDb, 'audit_logs', 'log-offline-replayed'), {
      acao: 'MOVEMENT_REGISTER',
      entidade: 'movements',
      entidadeId: 'mov-offline-replayed',
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      actorUid: 'op-a1',
      actorNome: 'Atribuído (Ref. Protegida)',
      actorRole: 'OPERADOR',
      piiProtected: true,
      resumo: 'Atribuição offline',
      dataHora: '2025-02-15T09:50:00Z',
      createdAt: serverTimestamp(),
    });
    await assertFails(queuedOfflineBatch.commit());

    // 4. Confirma que o servidor preservou estado íntegro sem movimento nem alteração do bem
    const assetSnap = await getDoc(doc(nacDb, 'inventory', 'asset-a1'));
    if (assetSnap.data()?.estado !== 'Em Arrecadação') {
      throw new Error('Inventário corrompido após tentativa de sync em Lockdown.');
    }
    const ghostMovSnap = await getDoc(doc(nacDb, 'movements', 'mov-offline-replayed'));
    if (ghostMovSnap.exists()) {
      throw new Error('Movimento rejeitado não deveria existir no servidor.');
    }
  });

  it('Auditoria 4: valida precedência Unidade > Província, transferências assimétricas, política corrompida vs ausente e anti-elevação SDK', async () => {
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();
    const audNacDb = testEnv.authenticatedContext('auditor-nac', { email_verified: true }).firestore();
    const unverifiedOpDb = testEnv.authenticatedContext('op-a1', { email_verified: false }).firestore();

    // 4a. Email não verificado falha sempre
    await assertFails(getDoc(doc(unverifiedOpDb, 'inventory', 'asset-a1')));

    // 4b. Província Nível 3 + Unidade Nível 1 -> Unidade sobrepõe Província (bloqueia Atribuição)
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'security_policies', 'prov_luanda'), {
        targetType: 'PROVINCE',
        targetId: 'luanda',
        targetName: 'Luanda',
        provinceId: 'luanda',
        level: 3,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: true,
        allowCsvExport: true,
        allowPiiView: true,
        requireDualCheckAbate: true,
        maxAssignableRole: 'ADMIN_MUNICIPAL',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-p3',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'security_policies', 'unit_unit-a1'), {
        targetType: 'UNIT',
        targetId: 'unit-a1',
        targetName: '1ª Esquadra',
        provinceId: 'luanda',
        level: 1,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: false,
        allowCsvExport: false,
        allowPiiView: false,
        requireDualCheckAbate: true,
        maxAssignableRole: 'OPERADOR',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-u1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    // Transferência de unit-a (herda Província Nível 3) para unit-a1 (Unidade Nível 1) -> BLOQUEADA no destino
    const asymTransferBatch = writeBatch(provDb);
    asymTransferBatch.update(doc(provDb, 'inventory', 'asset-a'), {
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      estado: 'Atribuído',
      updatedAt: serverTimestamp(),
    });
    asymTransferBatch.set(doc(provDb, 'movements', 'mov-asym-fail'), {
      tipo: 'Transferência',
      dataHora: '2025-02-15T11:00:00Z',
      bemId: 'asset-a',
      bemNumeroSerie: 'SN-A00',
      unidadeOrigemId: 'unit-a',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a', 'unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Atribuído (Ref. Protegida)',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-prov-luanda',
      registadoPorNome: 'Atribuído (Ref. Protegida)',
      piiProtected: true,
      docReferencia: 'GUIA-ASYM',
      observacoes: '',
      estadoBemResultante: 'Atribuído',
      createdAt: serverTimestamp(),
    });
    await assertFails(asymTransferBatch.commit());

    // 4c. Lockdown na Província bloqueia Unidade mesmo que unit_unit-a1 tenha lockdown=false e level=4
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await updateDoc(doc(db, 'security_policies', 'unit_unit-a1'), {
        level: 4,
        lockdown: false,
        allowCrossUnitTransfers: true,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'security_policies', 'prov_luanda'), {
        level: 1,
        lockdown: true,
        lockdownReason: 'Lockdown Provincial',
        updatedAt: serverTimestamp(),
      });
    });

    const provLockBatch = writeBatch(opDb);
    provLockBatch.update(doc(opDb, 'inventory', 'asset-a1'), {
      estado: 'Em Manutenção',
      updatedAt: serverTimestamp(),
    });
    provLockBatch.set(doc(opDb, 'movements', 'mov-prov-lock-fail'), {
      tipo: 'Manutenção',
      dataHora: '2025-02-15T11:10:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Oficina',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'op-a1',
      registadoPorNome: 'Atribuído (Ref. Protegida)',
      piiProtected: true,
      docReferencia: 'MAN-PLOCK',
      observacoes: '',
      estadoBemResultante: 'Em Manutenção',
      createdAt: serverTimestamp(),
    });
    await assertFails(provLockBatch.commit());

    // 4d. Nível 4 nunca eleva privilégios de OPERADOR nem de AUDITOR via SDK directo
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await updateDoc(doc(db, 'security_policies', 'prov_luanda'), {
        level: 4,
        lockdown: false,
        lockdownReason: '',
        allowCrossUnitTransfers: true,
        updatedAt: serverTimestamp(),
      });
    });

    // OPERADOR continua bloqueado de criar unidades e ler PII de Auditor continua bloqueado
    await assertFails(getDoc(doc(audNacDb, 'pii_records', 'pii_inventory_asset-a1')));
    await assertFails(
      setDoc(doc(opDb, 'units', 'unit-op-esc'), {
        nome: 'Unidade Ilegal Operador',
        codigo: 'OP-99',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'ESQUADRA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-a1',
        ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 4e. Política existente corrompida/inválida (ex.: level: 'INVALIDO') falha fechado para escritas
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await updateDoc(doc(db, 'security_policies', 'unit_unit-a1'), {
        level: 'INVALIDO',
        updatedAt: serverTimestamp(),
      });
    });
    await assertFails(
      setDoc(doc(opDb, 'inventory', 'asset-corrupt-pol'), {
        numeroSerie: 'SN-CORR',
        categoria: 'Informática',
        marca: 'HP',
        modelo: 'ProBook',
        dataAquisicao: '2025-02-15',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 4f. Política ausente (nem unit_ nem prov_ existem): comportamento FAIL-CLOSED nas regras (bloqueia Abate e Transferência)
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await deleteDoc(doc(db, 'security_policies', 'unit_unit-a1'));
      await deleteDoc(doc(db, 'security_policies', 'prov_luanda'));
    });

    // Abate com política ausente bloqueado mesmo para ADMIN_NACIONAL
    const absentPolicyAbateBatch = writeBatch(nacDb);
    absentPolicyAbateBatch.update(doc(nacDb, 'inventory', 'asset-a1'), {
      estado: 'Abatido',
      updatedAt: serverTimestamp(),
    });
    absentPolicyAbateBatch.set(doc(nacDb, 'movements', 'mov-absent-pol-abate'), {
      tipo: 'Abate',
      dataHora: '2025-02-15T12:00:00Z',
      bemId: 'asset-a1',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a1',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Comissão de Abate',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-nac',
      registadoPorNome: 'Atribuído (Ref. Protegida)',
      piiProtected: true,
      docReferencia: 'DESPACHO-01/2026',
      observacoes: 'Registo sem política sectorial',
      estadoBemResultante: 'Abatido',
      createdAt: serverTimestamp(),
    });
    await assertFails(absentPolicyAbateBatch.commit());

    // Transferência com política ausente bloqueada
    const absentPolicyTransferBatch = writeBatch(provDb);
    absentPolicyTransferBatch.update(doc(provDb, 'inventory', 'asset-a'), {
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      estado: 'Atribuído',
      updatedAt: serverTimestamp(),
    });
    absentPolicyTransferBatch.set(doc(provDb, 'movements', 'mov-absent-pol-transf'), {
      tipo: 'Transferência',
      dataHora: '2025-02-15T12:05:00Z',
      bemId: 'asset-a',
      bemNumeroSerie: 'SN-A00',
      unidadeOrigemId: 'unit-a',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a', 'unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Atribuído (Ref. Protegida)',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-prov-luanda',
      registadoPorNome: 'Atribuído (Ref. Protegida)',
      piiProtected: true,
      docReferencia: 'GUIA-ABSENT',
      observacoes: '',
      estadoBemResultante: 'Atribuído',
      createdAt: serverTimestamp(),
    });
    await assertFails(absentPolicyTransferBatch.commit());

    // 4g. Política Nível 4 com requireDualCheckAbate=false rejeitada na escrita por ADMIN_NACIONAL e bloqueada em Abate
    const badLevel4Batch = writeBatch(nacDb);
    badLevel4Batch.set(doc(nacDb, 'audit_logs', 'log-bad-l4'), {
      acao: 'POLICY_UPDATE',
      entidade: 'security_policies',
      entidadeId: 'unit_unit-a1',
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      actorUid: 'admin-nac',
      actorNome: 'Atribuído (Ref. Protegida)',
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: true,
      resumo: 'Tentativa Nível 4 sem dupla verificação',
      dataHora: '2025-02-15T12:10:00Z',
      createdAt: serverTimestamp(),
    });
    badLevel4Batch.set(doc(nacDb, 'security_policies', 'unit_unit-a1'), {
      targetType: 'UNIT',
      targetId: 'unit-a1',
      targetName: '1ª Esquadra',
      provinceId: 'luanda',
      level: 4,
      lockdown: false,
      lockdownReason: '',
      allowOfflineMovements: false,
      allowCrossUnitTransfers: true,
      allowCsvExport: true,
      allowPiiView: true,
      requireDualCheckAbate: false,
      maxAssignableRole: 'ADMIN_MUNICIPAL',
      updatedByUid: 'admin-nac',
      updatedByNome: 'Admin Nacional',
      lastAuditLogId: 'log-bad-l4',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertFails(badLevel4Batch.commit());

    // 4h. Origem Nível 3 + Destino Nível 3 com allowCrossUnitTransfers=false -> Transferência bloqueada no destino
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'security_policies', 'prov_luanda'), {
        targetType: 'PROVINCE',
        targetId: 'luanda',
        targetName: 'Luanda',
        provinceId: 'luanda',
        level: 3,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: true,
        allowCsvExport: true,
        allowPiiView: true,
        requireDualCheckAbate: true,
        maxAssignableRole: 'ADMIN_MUNICIPAL',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-p3-sym',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'security_policies', 'unit_unit-a1'), {
        targetType: 'UNIT',
        targetId: 'unit-a1',
        targetName: '1ª Esquadra',
        provinceId: 'luanda',
        level: 3,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: false,
        allowCsvExport: true,
        allowPiiView: true,
        requireDualCheckAbate: true,
        maxAssignableRole: 'ADMIN_MUNICIPAL',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-u3-no-trf',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const destNoTrfBatch = writeBatch(provDb);
    destNoTrfBatch.update(doc(provDb, 'inventory', 'asset-a'), {
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      estado: 'Atribuído',
      updatedAt: serverTimestamp(),
    });
    destNoTrfBatch.set(doc(provDb, 'movements', 'mov-dest-notrf'), {
      tipo: 'Transferência',
      dataHora: '2025-02-15T12:15:00Z',
      bemId: 'asset-a',
      bemNumeroSerie: 'SN-A00',
      unidadeOrigemId: 'unit-a',
      unidadeDestinoId: 'unit-a1',
      unitScopeIds: ['unit-a', 'unit-a1'],
      provinceScopeIds: ['luanda'],
      ancestorScopeIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Atribuído (Ref. Protegida)',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-prov-luanda',
      registadoPorNome: 'Atribuído (Ref. Protegida)',
      piiProtected: true,
      docReferencia: 'GUIA-DEST-BLOCK',
      observacoes: '',
      estadoBemResultante: 'Atribuído',
      createdAt: serverTimestamp(),
    });
    await assertFails(destNoTrfBatch.commit());

    // 4i. Bypass directo em /inventory (mudar unidadeId ou estado='Abatido' sem movimento válido) é bloqueado
    await assertFails(
      updateDoc(doc(nacDb, 'inventory', 'asset-a1'), {
        estado: 'Abatido',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(provDb, 'inventory', 'asset-a'), {
        unidadeId: 'unit-a1',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Ponto 7: valida catálogo dinâmico /provinces, excepção de Posto, Dupla Ancoragem, Lockdown municipal, reparent atómico e incident_routings', async () => {
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();

    // -------------------------------------------------------------------------
    // 7a. Catálogo dinâmico /provinces (somente ADMIN_NACIONAL escreve; delete proibido)
    // -------------------------------------------------------------------------
    await assertFails(
      setDoc(doc(provDb, 'provinces', 'huambo'), {
        code: 'HBO',
        name: 'Huambo',
        legacyName: 'Huambo',
        capital: 'Huambo',
        region: 'Planalto Central',
        diplomaReferencia: 'Lei n.º 14/24 (Anexo XIII)',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
        dataImportacao: '2025-02-20T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(nacDb, 'provinces', 'huambo'), {
        code: 'HBO',
        name: 'Huambo',
        legacyName: 'Huambo',
        capital: 'Huambo',
        region: 'Planalto Central',
        diplomaReferencia: 'Lei n.º 14/24 (Anexo XIII)',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
        dataImportacao: '2025-02-20T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(deleteDoc(doc(nacDb, 'provinces', 'huambo')));

    // Descontinuação suave (Inativo) impede criação de município filho até reactivação
    await assertSucceeds(
      updateDoc(doc(nacDb, 'provinces', 'huambo'), {
        estado: 'Inativo',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(nacDb, 'municipalities', 'huambo__caala'), {
        provinceId: 'huambo',
        name: 'Caála',
        isProvincialSeat: false,
        diplomaReferencia: 'Lei n.º 14/24',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
        dataImportacao: '2025-02-20T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(nacDb, 'provinces', 'huambo'), {
        estado: 'Ativo',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(nacDb, 'municipalities', 'huambo__caala'), {
        provinceId: 'huambo',
        name: 'Caála',
        isProvincialSeat: false,
        diplomaReferencia: 'Lei n.º 14/24',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
        dataImportacao: '2025-02-20T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // -------------------------------------------------------------------------
    // 7b. POSTO_POLICIAL sob COMANDO_MUNICIPAL (negado com Esquadra activa; permitido sem Esquadras)
    // -------------------------------------------------------------------------
    await assertFails(
      setDoc(doc(nacDb, 'units', 'posto-ing-direto-fail'), {
        nome: 'Posto Policial Directo Ingombota',
        codigo: 'PP-ING-F',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'POSTO_POLICIAL',
        branchType: 'PNA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-mun-ingombota',
        ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
        jurisdictionCommandId: 'unit-mun-ingombota',
        delegacaoMunicipalId: 'unit-mun-ingombota',
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const postoA1Batch = writeBatch(nacDb);
    postoA1Batch.set(doc(nacDb, 'units', 'unit-posto-a1'), {
      nome: 'Posto Policial Ilha do Cabo',
      codigo: 'PP-ING-01',
      unitCode: 'LDA-ING-PST01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'POSTO_POLICIAL',
      branchType: 'PNA',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-a1',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
      jurisdictionCommandId: 'unit-mun-ingombota',
      delegacaoMunicipalId: 'unit-mun-ingombota',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    postoA1Batch.set(doc(nacDb, 'unit_code_registry', 'LDA-ING-PST01'), {
      unitCode: 'LDA-ING-PST01',
      unitId: 'unit-posto-a1',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(postoA1Batch.commit());

    const munCazengaBatch = writeBatch(nacDb);
    munCazengaBatch.set(doc(nacDb, 'units', 'unit-mun-cazenga'), {
      nome: 'Comando Municipal do Cazenga',
      codigo: 'CMC-01',
      unitCode: 'LDA-CAZ-CMD01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'COMANDO_MUNICIPAL',
      branchType: 'DELEGACAO_MININT',
      municipalityId: 'luanda__cazenga',
      communeId: null,
      unidadeSuperiorId: 'unit-a',
      ancestorIds: ['unit-nac', 'unit-a'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    munCazengaBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-CAZ-CMD01'), {
      unitCode: 'LDA-CAZ-CMD01',
      unitId: 'unit-mun-cazenga',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(munCazengaBatch.commit());

    // Cazenga tem 0 Esquadras activas -> Posto Policial directo sob Comando Municipal é PERMITIDO
    const postoCazengaBatch = writeBatch(nacDb);
    postoCazengaBatch.set(doc(nacDb, 'units', 'unit-posto-cazenga-ok'), {
      nome: 'Posto Policial Tala Hady',
      codigo: 'PP-CAZ-01',
      unitCode: 'LDA-CAZ-PST01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'POSTO_POLICIAL',
      branchType: 'PNA',
      municipalityId: 'luanda__cazenga',
      communeId: null,
      unidadeSuperiorId: 'unit-mun-cazenga',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-cazenga'],
      jurisdictionCommandId: 'unit-mun-cazenga',
      delegacaoMunicipalId: 'unit-mun-cazenga',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    postoCazengaBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-CAZ-PST01'), {
      unitCode: 'LDA-CAZ-PST01',
      unitId: 'unit-posto-cazenga-ok',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(postoCazengaBatch.commit());

    // -------------------------------------------------------------------------
    // 7c. Dupla Ancoragem (SPCB e Segurança Privada), branchType != permissão e Lockdown municipal
    // -------------------------------------------------------------------------
    const dirSpcbBatch = writeBatch(nacDb);
    dirSpcbBatch.set(doc(nacDb, 'units', 'dir-spcb-lda'), {
      nome: 'Direcção Provincial SPCB Luanda',
      codigo: 'DP-SPCB-LDA',
      unitCode: 'LDA-ING-DIR01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'DIRECCAO_PROVINCIAL',
      branchType: 'SPCB',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-a',
      ancestorIds: ['unit-nac', 'unit-a'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    dirSpcbBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-ING-DIR01'), {
      unitCode: 'LDA-ING-DIR01',
      unitId: 'dir-spcb-lda',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(dirSpcbBatch.commit());

    const dirSicBatch = writeBatch(nacDb);
    dirSicBatch.set(doc(nacDb, 'units', 'dir-sic-lda'), {
      nome: 'Direcção Provincial SIC Luanda',
      codigo: 'DP-SIC-LDA',
      unitCode: 'LDA-ING-DIR02',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'DIRECCAO_PROVINCIAL',
      branchType: 'SIC',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-a',
      ancestorIds: ['unit-nac', 'unit-a'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    dirSicBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-ING-DIR02'), {
      unitCode: 'LDA-ING-DIR02',
      unitId: 'dir-sic-lda',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(dirSicBatch.commit());

    // Sem jurisdictionCommandId ou com especialidade divergente -> REJEITADO
    await assertFails(
      setDoc(doc(nacDb, 'units', 'unit-spcb-no-jur'), {
        nome: 'SPCB Sem Jurisdição',
        codigo: 'SPCB-FAIL-1',
        unitCode: 'LDA-ING-PCB98',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'PROTECCAO_CIVIL',
        branchType: 'SPCB',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'dir-spcb-lda',
        ancestorIds: ['unit-nac', 'unit-a', 'dir-spcb-lda'],
        jurisdictionCommandId: null,
        delegacaoMunicipalId: null,
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(nacDb, 'units', 'unit-spcb-wrong-branch'), {
        nome: 'SPCB Sob SIC',
        codigo: 'SPCB-FAIL-2',
        unitCode: 'LDA-ING-PCB99',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'PROTECCAO_CIVIL',
        branchType: 'SPCB',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'dir-sic-lda',
        ancestorIds: ['unit-nac', 'unit-a', 'dir-sic-lda'],
        jurisdictionCommandId: 'unit-mun-ingombota',
        delegacaoMunicipalId: 'unit-mun-ingombota',
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Dupla Ancoragem válida para SPCB e Segurança Privada
    const spcbIngBatch = writeBatch(nacDb);
    spcbIngBatch.set(doc(nacDb, 'units', 'unit-spcb-ing'), {
      nome: 'Quartel SPCB Ingombota',
      codigo: 'SPCB-ING-01',
      unitCode: 'LDA-ING-PCB01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'PROTECCAO_CIVIL',
      branchType: 'SPCB',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'dir-spcb-lda',
      ancestorIds: ['unit-nac', 'unit-a', 'dir-spcb-lda'],
      jurisdictionCommandId: 'unit-mun-ingombota',
      delegacaoMunicipalId: 'unit-mun-ingombota',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    spcbIngBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-ING-PCB01'), {
      unitCode: 'LDA-ING-PCB01',
      unitId: 'unit-spcb-ing',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(spcbIngBatch.commit());

    const segPrivBatch = writeBatch(nacDb);
    segPrivBatch.set(doc(nacDb, 'units', 'unit-segpriv-ing'), {
      nome: 'Núcleo Segurança Privada Ingombota',
      codigo: 'SEG-ING-01',
      unitCode: 'LDA-ING-EXE01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'UNIDADE_EXECUTIVA',
      branchType: 'SEGURANCA_PRIVADA',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-mun-ingombota',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
      jurisdictionCommandId: 'unit-mun-ingombota',
      delegacaoMunicipalId: 'unit-mun-ingombota',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    segPrivBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-ING-EXE01'), {
      unitCode: 'LDA-ING-EXE01',
      unitId: 'unit-segpriv-ing',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(segPrivBatch.commit());

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'admin-dir-spcb'), {
        uid: 'admin-dir-spcb',
        nome: 'Chefe SPCB Luanda',
        email: 'spcb.lda@sincra.ao',
        role: 'ADMIN_MUNICIPAL',
        unidadeId: 'dir-spcb-lda',
        scopeType: 'UNIT',
        scopeMode: 'SUBTREE',
        scopeUnitId: 'dir-spcb-lda',
        provinceIds: ['luanda'],
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'dir-spcb-lda'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', 'op-spcb-ing'), {
        uid: 'op-spcb-ing',
        nome: 'Operador SPCB Ingombota',
        email: 'op.spcb@sincra.ao',
        role: 'OPERADOR',
        unidadeId: 'unit-spcb-ing',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit-spcb-ing',
        provinceIds: ['luanda'],
        unidadeAncestorIds: [
          'unit-nac',
          'unit-a',
          'dir-spcb-lda',
          'unit-spcb-ing',
          'unit-mun-ingombota',
        ],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'inventory', 'asset-spcb-1'), {
        numeroSerie: 'SN-SPCB-01',
        categoria: 'Protecção Civil',
        marca: 'Magirus',
        modelo: 'Motobomba M40',
        dataAquisicao: '2025-02-20',
        unidadeId: 'unit-spcb-ing',
        provinceId: 'luanda',
        unidadeAncestorIds: [
          'unit-nac',
          'unit-a',
          'dir-spcb-lda',
          'unit-spcb-ing',
          'unit-mun-ingombota',
        ],
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação SPCB',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Lockdown aplicado no Comando Municipal da Ingombota
      await setDoc(doc(db, 'security_policies', 'unit_unit-mun-ingombota'), {
        targetType: 'UNIT',
        targetId: 'unit-mun-ingombota',
        targetName: 'Comando Municipal da Ingombota',
        provinceId: 'luanda',
        level: 1,
        lockdown: true,
        lockdownReason: 'Contenção territorial na Ingombota',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: false,
        allowCsvExport: false,
        allowPiiView: false,
        requireDualCheckAbate: true,
        maxAssignableRole: 'OPERADOR',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-mun-lock',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const dirSpcbDb = testEnv.authenticatedContext('admin-dir-spcb', { email_verified: true }).firestore();
    const opSpcbDb = testEnv.authenticatedContext('op-spcb-ing', { email_verified: true }).firestore();

    // Direcção SPCB lê a sua subunidade SPCB, mas NÃO lê Esquadra PNA nem Segurança Privada
    await assertSucceeds(getDoc(doc(dirSpcbDb, 'units', 'unit-spcb-ing')));
    await assertFails(getDoc(doc(dirSpcbDb, 'units', 'unit-a1')));
    await assertFails(getDoc(doc(dirSpcbDb, 'units', 'unit-segpriv-ing')));

    // Lockdown no Comando Municipal da Ingombota congela escritas no Quartel SPCB ancorado a esse Comando
    await assertFails(
      setDoc(doc(opSpcbDb, 'inventory', 'asset-spcb-blocked'), {
        numeroSerie: 'SN-SPCB-BLK',
        categoria: 'Protecção Civil',
        marca: 'Rosenbauer',
        modelo: 'Fox 4',
        dataAquisicao: '2025-02-20',
        unidadeId: 'unit-spcb-ing',
        provinceId: 'luanda',
        unidadeAncestorIds: [
          'unit-nac',
          'unit-a',
          'dir-spcb-lda',
          'unit-spcb-ing',
          'unit-mun-ingombota',
        ],
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação SPCB',
        piiProtected: true,
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // -------------------------------------------------------------------------
    // 7d. Transferência interprovincial em unidades Dupla Ancoragem dentro do limite de leituras
    // -------------------------------------------------------------------------
    const munB1Batch = writeBatch(nacDb);
    munB1Batch.set(doc(nacDb, 'units', 'unit-mun-b1'), {
      nome: 'Comando Municipal de Benguela',
      codigo: 'CMB-01',
      unitCode: 'BGU-BEN-CMD01',
      provincia: 'Benguela',
      provinceId: 'benguela',
      tipoUnidade: 'COMANDO_MUNICIPAL',
      branchType: 'DELEGACAO_MININT',
      municipalityId: 'benguela__benguela',
      communeId: null,
      unidadeSuperiorId: 'unit-b',
      ancestorIds: ['unit-nac', 'unit-b'],
      jurisdictionCommandId: null,
      delegacaoMunicipalId: null,
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    munB1Batch.set(doc(nacDb, 'unit_code_registry', 'BGU-BEN-CMD01'), {
      unitCode: 'BGU-BEN-CMD01',
      unitId: 'unit-mun-b1',
      provinceId: 'benguela',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(munB1Batch.commit());

    const spcbB1Batch = writeBatch(nacDb);
    spcbB1Batch.set(doc(nacDb, 'units', 'unit-spcb-b1'), {
      nome: 'Quartel SPCB Benguela',
      codigo: 'SPCB-BGU-01',
      unitCode: 'BGU-BEN-PCB01',
      provincia: 'Benguela',
      provinceId: 'benguela',
      tipoUnidade: 'PROTECCAO_CIVIL',
      branchType: 'SPCB',
      municipalityId: 'benguela__benguela',
      communeId: null,
      unidadeSuperiorId: 'unit-mun-b1',
      ancestorIds: ['unit-nac', 'unit-b', 'unit-mun-b1'],
      jurisdictionCommandId: 'unit-mun-b1',
      delegacaoMunicipalId: 'unit-mun-b1',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    spcbB1Batch.set(doc(nacDb, 'unit_code_registry', 'BGU-BEN-PCB01'), {
      unitCode: 'BGU-BEN-PCB01',
      unitId: 'unit-spcb-b1',
      provinceId: 'benguela',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(spcbB1Batch.commit());

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await deleteDoc(doc(db, 'security_policies', 'unit_unit-mun-ingombota'));
      await setDoc(doc(db, 'security_policies', 'prov_luanda'), {
        targetType: 'PROVINCE',
        targetId: 'luanda',
        targetName: 'Luanda',
        provinceId: 'luanda',
        level: 3,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: true,
        allowCsvExport: true,
        allowPiiView: true,
        requireDualCheckAbate: true,
        maxAssignableRole: 'ADMIN_MUNICIPAL',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-p3-lda',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'security_policies', 'prov_benguela'), {
        targetType: 'PROVINCE',
        targetId: 'benguela',
        targetName: 'Benguela',
        provinceId: 'benguela',
        level: 3,
        lockdown: false,
        lockdownReason: '',
        allowOfflineMovements: false,
        allowCrossUnitTransfers: true,
        allowCsvExport: true,
        allowPiiView: true,
        requireDualCheckAbate: true,
        maxAssignableRole: 'ADMIN_MUNICIPAL',
        updatedByUid: 'admin-nac',
        updatedByNome: 'Admin Nacional',
        lastAuditLogId: 'log-p3-bgu',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const crossSpcbBatch = writeBatch(nacDb);
    crossSpcbBatch.update(doc(nacDb, 'inventory', 'asset-spcb-1'), {
      unidadeId: 'unit-spcb-b1',
      provinceId: 'benguela',
      unidadeAncestorIds: ['unit-nac', 'unit-b', 'unit-mun-b1', 'unit-spcb-b1'],
      estado: 'Atribuído',
      updatedAt: serverTimestamp(),
    });
    crossSpcbBatch.set(doc(nacDb, 'movements', 'mov-spcb-cross'), {
      tipo: 'Transferência',
      dataHora: '2025-02-20T12:00:00Z',
      bemId: 'asset-spcb-1',
      bemNumeroSerie: 'SN-SPCB-01',
      unidadeOrigemId: 'unit-spcb-ing',
      unidadeDestinoId: 'unit-spcb-b1',
      unitScopeIds: ['unit-spcb-ing', 'unit-spcb-b1'],
      provinceScopeIds: ['luanda', 'benguela'],
      ancestorScopeIds: [
        'unit-nac',
        'unit-a',
        'dir-spcb-lda',
        'unit-spcb-ing',
        'unit-mun-ingombota',
        'unit-b',
        'unit-mun-b1',
        'unit-spcb-b1',
      ],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Atribuído (Ref. Protegida)',
      responsavelRecebedorCargo: '',
      registadoPorUid: 'admin-nac',
      registadoPorNome: 'Atribuído (Ref. Protegida)',
      piiProtected: true,
      docReferencia: 'GUIA-SPCB-01',
      observacoes: 'Transferência interprovincial SPCB',
      estadoBemResultante: 'Atribuído',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(crossSpcbBatch.commit());

    // -------------------------------------------------------------------------
    // 7e. Reorganização atómica de subárvore (UNIT_REPARENT) vs falsificação de ancestorIds
    // -------------------------------------------------------------------------
    await assertFails(
      updateDoc(doc(nacDb, 'units', 'unit-a1'), {
        unidadeSuperiorId: 'unit-mun-cazenga',
        ancestorIds: [],
        municipalityId: 'luanda__cazenga',
        jurisdictionCommandId: 'unit-mun-cazenga',
        delegacaoMunicipalId: 'unit-mun-cazenga',
        updatedAt: serverTimestamp(),
      })
    );

    const reparentBatch = writeBatch(nacDb);
    reparentBatch.update(doc(nacDb, 'units', 'unit-a1'), {
      unidadeSuperiorId: 'unit-mun-cazenga',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-cazenga'],
      municipalityId: 'luanda__cazenga',
      jurisdictionCommandId: 'unit-mun-cazenga',
      delegacaoMunicipalId: 'unit-mun-cazenga',
      updatedAt: serverTimestamp(),
    });
    reparentBatch.update(doc(nacDb, 'units', 'unit-posto-a1'), {
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-cazenga', 'unit-a1'],
      municipalityId: 'luanda__cazenga',
      jurisdictionCommandId: 'unit-mun-cazenga',
      delegacaoMunicipalId: 'unit-mun-cazenga',
      updatedAt: serverTimestamp(),
    });
    reparentBatch.set(doc(nacDb, 'sector_esquadra_index', 'luanda__ingombota'), {
      municipalityId: 'luanda__ingombota',
      provinceId: 'luanda',
      activeEsquadraIds: [],
      activeCount: 0,
      updatedAt: serverTimestamp(),
    });
    reparentBatch.set(doc(nacDb, 'sector_esquadra_index', 'luanda__cazenga'), {
      municipalityId: 'luanda__cazenga',
      provinceId: 'luanda',
      activeEsquadraIds: ['unit-a1'],
      activeCount: 1,
      updatedAt: serverTimestamp(),
    });
    reparentBatch.set(doc(nacDb, 'audit_logs', 'log-reparent-1'), {
      acao: 'UNIT_REPARENT',
      entidade: 'units',
      entidadeId: 'unit-a1',
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-cazenga', 'unit-a1'],
      actorUid: 'admin-nac',
      actorNome: 'Atribuído (Ref. Protegida)',
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: true,
      resumo: 'Reorganização atómica para Cazenga',
      dataHora: '2025-02-20T12:10:00Z',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(reparentBatch.commit());

    // -------------------------------------------------------------------------
    // 7f. Encaminhamento idempotente /incident_routings/{incidentId} (EXTRAVIO / ROUBO)
    // -------------------------------------------------------------------------
    const spcbIncBatch = writeBatch(opSpcbDb);
    spcbIncBatch.set(doc(opSpcbDb, 'incidents', 'inc-spcb-loss-1'), {
      titulo: 'Extravio de Rádio Portátil SPCB',
      descricao: 'Comunicação automática de extravio para 1ª diligência municipal e conhecimento técnico.',
      categoria: 'EXTRAVIO',
      severidade: 'ALTA',
      estado: 'ABERTO',
      unidadeId: 'unit-spcb-ing',
      provinceId: 'luanda',
      unidadeAncestorIds: [
        'unit-nac',
        'unit-a',
        'dir-spcb-lda',
        'unit-spcb-ing',
        'unit-mun-ingombota',
      ],
      assetId: 'asset-spcb-1',
      triggeredLockdown: false,
      primaryDiligenceUnitId: 'unit-mun-ingombota',
      technicalKnowledgeUnitId: 'dir-spcb-lda',
      technicalKnowledgeStatus: 'ENCAMINHADO',
      unitBranchType: 'SPCB',
      reportedByUid: 'op-spcb-ing',
      reportedByNome: 'Operador SPCB Ingombota',
      resolvedByUid: null,
      resolvedByNome: null,
      resolucaoNotas: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    spcbIncBatch.set(doc(opSpcbDb, 'incident_routings', 'inc-spcb-loss-1'), {
      incidentId: 'inc-spcb-loss-1',
      categoria: 'EXTRAVIO',
      severidade: 'ALTA',
      estado: 'ABERTO',
      sourceUnitId: 'unit-spcb-ing',
      provinceId: 'luanda',
      branchType: 'SPCB',
      primaryDiligenceUnitId: 'unit-mun-ingombota',
      technicalKnowledgeUnitId: 'dir-spcb-lda',
      technicalKnowledgeStatus: 'ENCAMINHADO',
      requiresCentralSupervision: true,
      createdByUid: 'op-spcb-ing',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    spcbIncBatch.set(doc(opSpcbDb, 'audit_logs', 'log-spcb-inc-1'), {
      acao: 'INCIDENT_CREATE',
      entidade: 'incidents',
      entidadeId: 'inc-spcb-loss-1',
      unidadeId: 'unit-spcb-ing',
      provinceId: 'luanda',
      unidadeAncestorIds: [
        'unit-nac',
        'unit-a',
        'dir-spcb-lda',
        'unit-spcb-ing',
        'unit-mun-ingombota',
      ],
      actorUid: 'op-spcb-ing',
      actorNome: 'Operador SPCB Ingombota',
      actorRole: 'OPERADOR',
      piiProtected: true,
      resumo: 'Extravio SPCB encaminhado',
      dataHora: '2025-02-20T12:20:00Z',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(spcbIncBatch.commit());

    // Direcção Provincial técnica lê o encaminhamento; não-ADMIN_NACIONAL não altera nem apaga
    await assertSucceeds(getDoc(doc(dirSpcbDb, 'incident_routings', 'inc-spcb-loss-1')));
    await assertFails(
      updateDoc(doc(provDb, 'incident_routings', 'inc-spcb-loss-1'), {
        estado: 'RESOLVIDO',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(deleteDoc(doc(nacDb, 'incident_routings', 'inc-spcb-loss-1')));

    // -------------------------------------------------------------------------
    // 7g. Blindagem topológica/territorial (auto-subordinação, ciclos, referências cruzadas, OUTRA_UNIDADE e legados)
    // -------------------------------------------------------------------------
    // Auto-subordinação e ciclo em ancestorIds falham
    await assertFails(
      updateDoc(doc(nacDb, 'units', 'unit-mun-ingombota'), {
        unidadeSuperiorId: 'unit-mun-ingombota',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(nacDb, 'units', 'unit-mun-ingombota'), {
        ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
        updatedAt: serverTimestamp(),
      })
    );

    // Localização cruzada (município de Benguela num Comando Municipal de Luanda) e referência inexistente falham
    await assertFails(
      setDoc(doc(nacDb, 'units', 'unit-cross-mun'), {
        nome: 'Comando Cruzado',
        codigo: 'CM-CRZ',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'COMANDO_MUNICIPAL',
        branchType: 'DELEGACAO_MININT',
        municipalityId: 'benguela__benguela',
        communeId: null,
        unidadeSuperiorId: 'unit-a',
        ancestorIds: ['unit-nac', 'unit-a'],
        jurisdictionCommandId: null,
        delegacaoMunicipalId: null,
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(nacDb, 'units', 'unit-missing-parent'), {
        nome: 'Esquadra Órfã',
        codigo: 'EO-01',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'ESQUADRA',
        branchType: 'PNA',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-nao-existe',
        ancestorIds: ['unit-nac', 'unit-a', 'unit-nao-existe'],
        jurisdictionCommandId: 'unit-nao-existe',
        delegacaoMunicipalId: 'unit-nao-existe',
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Mudança de provinceId sem actualizar municipalityId falha
    await assertFails(
      updateDoc(doc(nacDb, 'units', 'unit-b'), {
        provinceId: 'luanda',
        provincia: 'Luanda',
        municipalityId: 'benguela__benguela',
        updatedAt: serverTimestamp(),
      })
    );

    // OUTRA_UNIDADE sob Comando Municipal exige herança provincial/municipal e âncora coincidente
    await assertFails(
      setDoc(doc(nacDb, 'units', 'unit-outra-bad'), {
        nome: 'Brigada Especial Errada',
        codigo: 'BE-ERR',
        provincia: 'Benguela',
        provinceId: 'benguela',
        tipoUnidade: 'OUTRA_UNIDADE',
        branchType: 'DELEGACAO_MININT',
        municipalityId: 'benguela__benguela',
        communeId: null,
        unidadeSuperiorId: 'unit-mun-ingombota',
        ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
        jurisdictionCommandId: 'unit-mun-ingombota',
        delegacaoMunicipalId: 'unit-mun-ingombota',
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const outraOkBatch = writeBatch(nacDb);
    outraOkBatch.set(doc(nacDb, 'units', 'unit-outra-ok'), {
      nome: 'Brigada Especial Ingombota',
      codigo: 'BE-OK',
      unitCode: 'LDA-ING-UND01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'OUTRA_UNIDADE',
      branchType: 'DELEGACAO_MININT',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-mun-ingombota',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
      jurisdictionCommandId: 'unit-mun-ingombota',
      delegacaoMunicipalId: 'unit-mun-ingombota',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    outraOkBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-ING-UND01'), {
      unitCode: 'LDA-ING-UND01',
      unitId: 'unit-outra-ok',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(outraOkBatch.commit());

    // ADMIN_MUNICIPAL não pode desanexar unidade subordinada para fora da sua âncora municipal
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'admin-mun-ing'), {
        uid: 'admin-mun-ing',
        nome: 'Admin Municipal Ingombota',
        email: 'mun.ing@sincra.ao',
        role: 'ADMIN_MUNICIPAL',
        unidadeId: 'unit-mun-ingombota',
        scopeType: 'UNIT',
        scopeMode: 'SUBTREE',
        scopeUnitId: 'unit-mun-ingombota',
        provinceIds: ['luanda'],
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'units', 'unit-legacy-compat'), {
        nome: 'Posto Legado',
        codigo: 'PL-00',
        provincia: 'Luanda',
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const munIngDb = testEnv.authenticatedContext('admin-mun-ing', { email_verified: true }).firestore();
    await assertFails(
      updateDoc(doc(munIngDb, 'units', 'unit-outra-ok'), {
        unidadeSuperiorId: 'unit-mun-cazenga',
        ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-cazenga'],
        municipalityId: 'luanda__cazenga',
        jurisdictionCommandId: 'unit-mun-cazenga',
        delegacaoMunicipalId: 'unit-mun-cazenga',
        updatedAt: serverTimestamp(),
      })
    );

    // Edição não-estrutural de unidade legada pelo ADMIN_NACIONAL é preservada
    await assertSucceeds(
      updateDoc(doc(nacDb, 'units', 'unit-legacy-compat'), {
        nome: 'Posto Legado Renovado',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Ponto 8 (Zero Trust): protege /activation_codes, /central_identity_directory, chaves/revogações e /trusted_devices', async () => {
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();
    const newSignupDb = testEnv.authenticatedContext('new-zt-user', { email_verified: false }).firestore();

    const tokenHashValid = 'a'.repeat(64);
    const tokenHashExpired = 'b'.repeat(64);
    const futureExp = Timestamp.fromMillis(Date.now() + 3600 * 1000);
    const pastExp = Timestamp.fromMillis(Date.now() - 3600 * 1000);

    // 1. Emissão por ADMIN_NACIONAL (rejeita não-ADMIN_NACIONAL)
    await assertFails(
      setDoc(doc(provDb, 'activation_codes', tokenHashValid), {
        tokenHash: tokenHashValid,
        unidadeId: 'unit-a1',
        role: 'OPERADOR',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit-a1',
        provinceIds: ['luanda'],
        expiraEm: futureExp,
        revoked: false,
        used: false,
        usedByUid: null,
        createdByUid: 'admin-prov-luanda',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(nacDb, 'activation_codes', tokenHashValid), {
        tokenHash: tokenHashValid,
        unidadeId: 'unit-a1',
        role: 'OPERADOR',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit-a1',
        provinceIds: ['luanda'],
        expiraEm: futureExp,
        revoked: false,
        used: false,
        usedByUid: null,
        createdByUid: 'admin-nac',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'activation_codes', tokenHashExpired), {
        tokenHash: tokenHashExpired,
        unidadeId: 'unit-a1',
        role: 'OPERADOR',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit-a1',
        provinceIds: ['luanda'],
        expiraEm: pastExp,
        revoked: false,
        used: false,
        usedByUid: null,
        createdByUid: 'admin-nac',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    // Varredura (list) em /activation_codes sempre bloqueada e token expirado negado para utilizador comum
    await assertFails(getDocs(collection(nacDb, 'activation_codes')));
    await assertFails(getDoc(doc(newSignupDb, 'activation_codes', tokenHashExpired)));
    await assertSucceeds(getDoc(doc(newSignupDb, 'activation_codes', tokenHashValid)));

    // Escalonamento de privilégio (tentar criar ADMIN_NACIONAL com token OPERADOR) bloqueado
    const badConsume = writeBatch(newSignupDb);
    badConsume.set(doc(newSignupDb, 'users', 'new-zt-user'), {
      uid: 'new-zt-user',
      nome: 'Escalado',
      email: 'new.zt@sincra.ao',
      role: 'ADMIN_NACIONAL',
      unidadeId: 'unit-a1',
      scopeType: 'NATIONAL',
      scopeMode: 'NATIONAL',
      scopeUnitId: null,
      provinceIds: [],
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-a1'],
      estado: 'Ativo',
      status: 'Ativo',
      activationTokenHash: tokenHashValid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    badConsume.update(doc(newSignupDb, 'activation_codes', tokenHashValid), {
      used: true,
      usedByUid: 'new-zt-user',
      updatedAt: serverTimestamp(),
    });
    await assertFails(badConsume.commit());

    // Consumo atómico válido (user + token) passa
    const okConsume = writeBatch(newSignupDb);
    okConsume.set(doc(newSignupDb, 'users', 'new-zt-user'), {
      uid: 'new-zt-user',
      nome: 'Agente Activado',
      email: 'new.zt@sincra.ao',
      role: 'OPERADOR',
      unidadeId: 'unit-a1',
      scopeType: 'UNIT',
      scopeMode: 'EXACT',
      scopeUnitId: 'unit-a1',
      provinceIds: ['luanda'],
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-a1'],
      estado: 'Ativo',
      status: 'Ativo',
      activationTokenHash: tokenHashValid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    okConsume.update(doc(newSignupDb, 'activation_codes', tokenHashValid), {
      used: true,
      usedByUid: 'new-zt-user',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(okConsume.commit());

    // 2. Dicionário Central (/central_identity_directory): list negado mesmo para ADMIN_NACIONAL, write exige audit_log
    await assertFails(getDocs(collection(nacDb, 'central_identity_directory')));
    await assertFails(getDoc(doc(provDb, 'central_identity_directory', 'op-a1')));

    const dirBatch = writeBatch(nacDb);
    dirBatch.set(doc(nacDb, 'audit_logs', 'log-dir-upsert-1'), {
      acao: 'DIRECTORY_UPSERT',
      entidade: 'central_identity_directory',
      entidadeId: 'op-a1',
      unidadeId: 'unit-a1',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-a1'],
      actorUid: 'admin-nac',
      actorNome: 'Cmdt. Nacional',
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: false,
      resumo: 'Registo no Dicionário Central com auditoria',
      dataHora: '2026-06-15T12:00:00Z',
      createdAt: serverTimestamp(),
    });
    dirBatch.set(doc(nacDb, 'central_identity_directory', 'op-a1'), {
      uid: 'op-a1',
      nomeCivil: 'Inspector Civil Op',
      numeroNip: 'NIP-9001',
      unidadeId: 'unit-a1',
      role: 'OPERADOR',
      sessionAlias: 'OP-1122-3344',
      updatedByUid: 'admin-nac',
      lastAuditLogId: 'log-dir-upsert-1',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(dirBatch.commit());
    await assertSucceeds(getDoc(doc(nacDb, 'central_identity_directory', 'op-a1')));

    // 3. Chaves públicas e Lista de Revogações
    const keyBatch = writeBatch(nacDb);
    keyBatch.set(doc(nacDb, 'audit_logs', 'log-key-pub-1'), {
      acao: 'CREDENTIAL_KEY_PUBLISH',
      entidade: 'credential_keys',
      entidadeId: 'v2026-rules',
      unidadeId: 'unit-nac',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac'],
      actorUid: 'admin-nac',
      actorNome: 'Cmdt. Nacional',
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: false,
      resumo: 'Chave pública publicada',
      dataHora: '2026-06-15T12:05:00Z',
      createdAt: serverTimestamp(),
    });
    keyBatch.set(doc(nacDb, 'credential_keys', 'v2026-rules'), {
      keyVersion: 'v2026-rules',
      algorithm: 'ECDSA_P256_SHA256',
      jwk: { kty: 'EC', crv: 'P-256', x: 'abc', y: 'def' },
      active: true,
      createdByUid: 'admin-nac',
      lastAuditLogId: 'log-key-pub-1',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(keyBatch.commit());
    await assertSucceeds(getDocs(collection(opDb, 'credential_keys')));

    // Chave privada ('d' no JWK) deve ser bloqueada nas rules
    const badKeyBatch = writeBatch(nacDb);
    badKeyBatch.set(doc(nacDb, 'audit_logs', 'log-key-pub-bad'), {
      acao: 'CREDENTIAL_KEY_PUBLISH',
      entidade: 'credential_keys',
      entidadeId: 'v2026-bad',
      unidadeId: 'unit-nac',
      provinceId: 'luanda',
      unidadeAncestorIds: ['unit-nac'],
      actorUid: 'admin-nac',
      actorNome: 'Cmdt. Nacional',
      actorRole: 'ADMIN_NACIONAL',
      piiProtected: false,
      resumo: 'Tentativa chave privada',
      dataHora: '2026-06-15T12:06:00Z',
      createdAt: serverTimestamp(),
    });
    badKeyBatch.set(doc(nacDb, 'credential_keys', 'v2026-bad'), {
      keyVersion: 'v2026-bad',
      algorithm: 'ECDSA_P256_SHA256',
      jwk: { kty: 'EC', crv: 'P-256', x: 'abc', y: 'def', d: 'secret' },
      active: true,
      createdByUid: 'admin-nac',
      lastAuditLogId: 'log-key-pub-bad',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertFails(badKeyBatch.commit());

    // 4. Dispositivos confiáveis (/trusted_devices)
    await assertSucceeds(
      setDoc(doc(opDb, 'trusted_devices', 'dev-op-1'), {
        deviceId: 'dev-op-1',
        uid: 'op-a1',
        label: 'Android Operacional',
        publicKeyFingerprint: 'ABCDEF0123456789',
        publicKeyJwk: { kty: 'EC', crv: 'P-256', x: 'abc', y: 'def' },
        status: 'ACTIVE',
        revokedReason: null,
        lastSeen: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // ADMIN_NACIONAL revoga remotamente e operador não pode auto-reactivar para ACTIVE
    await assertSucceeds(
      updateDoc(doc(nacDb, 'trusted_devices', 'dev-op-1'), {
        status: 'REVOKED',
        revokedReason: 'Terminal comprometido',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(opDb, 'trusted_devices', 'dev-op-1'), {
        status: 'ACTIVE',
        revokedReason: null,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Ponto 9 (Códigos Orgânicos & Unicidade Atómica): bloqueia colisões, mutação após activação e valida migração legada', async () => {
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();

    // 1. Criar unidade SEM /unit_code_registry no mesmo batch falha (hasAtomicUnitCodeClaim)
    await assertFails(
      setDoc(doc(nacDb, 'units', 'unit-no-reg-fail'), {
        nome: 'Unidade Sem Registo Atómico',
        codigo: 'NR-01',
        unitCode: 'LDA-ING-UND08',
        provincia: 'Luanda',
        provinceId: 'luanda',
        tipoUnidade: 'OUTRA_UNIDADE',
        branchType: 'DELEGACAO_MININT',
        municipalityId: 'luanda__ingombota',
        communeId: null,
        unidadeSuperiorId: 'unit-mun-ingombota',
        ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
        jurisdictionCommandId: 'unit-mun-ingombota',
        delegacaoMunicipalId: 'unit-mun-ingombota',
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 2. Criar unidade com unitCode inválido falha mesmo com registo
    const invalidCodeBatch = writeBatch(nacDb);
    invalidCodeBatch.set(doc(nacDb, 'units', 'unit-bad-code'), {
      nome: 'Unidade Código Inválido',
      codigo: 'BAD',
      unitCode: 'bad_code',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'OUTRA_UNIDADE',
      branchType: 'DELEGACAO_MININT',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-mun-ingombota',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
      jurisdictionCommandId: 'unit-mun-ingombota',
      delegacaoMunicipalId: 'unit-mun-ingombota',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    invalidCodeBatch.set(doc(nacDb, 'unit_code_registry', 'bad_code'), {
      unitCode: 'bad_code',
      unitId: 'unit-bad-code',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertFails(invalidCodeBatch.commit());

    // 3. Batch atómico válido passa e bloqueia duplicados posteriores
    const validBatch = writeBatch(nacDb);
    validBatch.set(doc(nacDb, 'units', 'unit-atomic-ok'), {
      nome: 'Armazém Central Ingombota',
      codigo: 'ARM-ING-01',
      unitCode: 'LDA-ING-ARM01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'OUTRA_UNIDADE',
      branchType: 'DELEGACAO_MININT',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-mun-ingombota',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
      jurisdictionCommandId: 'unit-mun-ingombota',
      delegacaoMunicipalId: 'unit-mun-ingombota',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    validBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-ING-ARM01'), {
      unitCode: 'LDA-ING-ARM01',
      unitId: 'unit-atomic-ok',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(validBatch.commit());

    const dupBatch = writeBatch(nacDb);
    dupBatch.set(doc(nacDb, 'units', 'unit-atomic-dup'), {
      nome: 'Armazém Duplicado',
      codigo: 'ARM-ING-02',
      unitCode: 'LDA-ING-ARM01',
      provincia: 'Luanda',
      provinceId: 'luanda',
      tipoUnidade: 'OUTRA_UNIDADE',
      branchType: 'DELEGACAO_MININT',
      municipalityId: 'luanda__ingombota',
      communeId: null,
      unidadeSuperiorId: 'unit-mun-ingombota',
      ancestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota'],
      jurisdictionCommandId: 'unit-mun-ingombota',
      delegacaoMunicipalId: 'unit-mun-ingombota',
      coordenadas: null,
      estado: 'Ativa',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    dupBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-ING-ARM01'), {
      unitCode: 'LDA-ING-ARM01',
      unitId: 'unit-atomic-dup',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertFails(dupBatch.commit());

    // 4. Direct update/delete em /unit_code_registry e mutação de unitCode em /units falham
    await assertFails(
      updateDoc(doc(nacDb, 'unit_code_registry', 'LDA-ING-ARM01'), {
        unitId: 'unit-a1',
      })
    );
    await assertFails(deleteDoc(doc(nacDb, 'unit_code_registry', 'LDA-ING-ARM01')));
    await assertFails(
      updateDoc(doc(nacDb, 'units', 'unit-atomic-ok'), {
        unitCode: 'LDA-ING-ARM99',
        updatedAt: serverTimestamp(),
      })
    );

    // 5. Migração legada idempotente: unidade sem unitCode aceita atribuição com registo atómico e trava depois
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'units', 'unit-legacy-migrate'), {
        nome: 'Posto Legado Sem Código',
        codigo: 'PL-MIG',
        provincia: 'Luanda',
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    // Tentar atribuir unitCode sem /unit_code_registry falha
    await assertFails(
      updateDoc(doc(nacDb, 'units', 'unit-legacy-migrate'), {
        unitCode: 'LDA-ING-PST09',
        updatedAt: serverTimestamp(),
      })
    );

    const migrateBatch = writeBatch(nacDb);
    migrateBatch.update(doc(nacDb, 'units', 'unit-legacy-migrate'), {
      unitCode: 'LDA-ING-PST09',
      updatedAt: serverTimestamp(),
    });
    migrateBatch.set(doc(nacDb, 'unit_code_registry', 'LDA-ING-PST09'), {
      unitCode: 'LDA-ING-PST09',
      unitId: 'unit-legacy-migrate',
      provinceId: 'luanda',
      createdByUid: 'admin-nac',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(migrateBatch.commit());

    // Depois de atribuído, não pode ser sobrescrito
    await assertFails(
      updateDoc(doc(nacDb, 'units', 'unit-legacy-migrate'), {
        unitCode: 'LDA-ING-PST10',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Ponto 10 (Catálogo Territorial & Precedência de Revogação): bloqueia status SUSPENSO com estado Ativo, contas novas sem email_verified e escrita não-ADMIN_NACIONAL', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'communes', 'luanda__ingombota__ingombota'), {
        provinceId: 'luanda',
        municipalityId: 'luanda__ingombota',
        name: 'Ingombota',
        diplomaReferencia: 'Lei n.º 14/24',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
        dataImportacao: '2025-01-01T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', 'user-suspenso-legacy-ativo'), {
        uid: 'user-suspenso-legacy-ativo',
        nome: 'Utilizador Suspenso com Estado Ativo',
        email: 'suspenso@sincra.ao',
        role: 'OPERADOR',
        unidadeId: 'unit-a1',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: 'unit-a1',
        provinceIds: ['luanda'],
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        estado: 'Ativo',
        status: 'SUSPENSO',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', 'legacy-admin-suspenso'), {
        uid: 'legacy-admin-suspenso',
        nome: 'Admin Legado Suspenso',
        email: 'leg.susp@sincra.ao',
        role: 'Administrador',
        unidadeId: 'unit-a',
        estado: 'Ativo',
        status: 'SUSPENSO',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const suspendedDb = testEnv
      .authenticatedContext('user-suspenso-legacy-ativo', { email_verified: true })
      .firestore();
    const legacySuspendedDb = testEnv
      .authenticatedContext('legacy-admin-suspenso', { email_verified: false })
      .firestore();
    const unverifiedNewOpDb = testEnv
      .authenticatedContext('op-a1', { email_verified: false })
      .firestore();
    const unverifiedLegacyDb = testEnv
      .authenticatedContext('legacy-admin', { email_verified: false })
      .firestore();
    const verifiedLegacyDb = testEnv
      .authenticatedContext('legacy-admin', { email_verified: true })
      .firestore();
    const verifiedOpDb = testEnv
      .authenticatedContext('op-a1', { email_verified: true })
      .firestore();
    const nacDb = testEnv
      .authenticatedContext('admin-nac', { email_verified: true })
      .firestore();
    const provDb = testEnv
      .authenticatedContext('admin-prov-luanda', { email_verified: true })
      .firestore();

    // 1. Utilizador com estado: 'Ativo' + status: 'SUSPENSO' é imediatamente bloqueado
    await assertFails(getDoc(doc(suspendedDb, 'provinces', 'luanda')));
    await assertFails(getDocs(collection(suspendedDb, 'municipalities')));
    await assertFails(getDocs(collection(suspendedDb, 'communes')));
    await assertFails(getDoc(doc(suspendedDb, 'units', 'unit-a1')));
    await assertFails(getDoc(doc(suspendedDb, 'inventory', 'asset-a1')));
    await assertFails(getDocs(collection(legacySuspendedDb, 'communes')));

    // 2. Opção A: qualquer conta com email_verified: false (incluindo conta legada) é bloqueada
    await assertFails(getDoc(doc(unverifiedNewOpDb, 'provinces', 'luanda')));
    await assertFails(getDocs(collection(unverifiedNewOpDb, 'municipalities')));
    await assertFails(getDocs(collection(unverifiedNewOpDb, 'communes')));
    await assertFails(getDocs(collection(unverifiedLegacyDb, 'communes')));
    await assertFails(getDocs(collection(unverifiedLegacyDb, 'security_policies')));

    // 3. Conta legada válida com email_verified: true lê catálogo, políticas e unidade própria, mas continua bloqueada em /users
    await assertSucceeds(getDocs(collection(verifiedLegacyDb, 'communes')));
    await assertSucceeds(getDocs(collection(verifiedLegacyDb, 'security_policies')));
    await assertSucceeds(getDoc(doc(verifiedLegacyDb, 'units', 'unit-a')));
    await assertFails(getDocs(collection(verifiedLegacyDb, 'users')));
    await assertSucceeds(getDocs(collection(verifiedOpDb, 'provinces')));
    await assertSucceeds(getDocs(collection(verifiedOpDb, 'municipalities')));
    await assertSucceeds(getDocs(collection(verifiedOpDb, 'communes')));
    await assertSucceeds(getDocs(collection(verifiedOpDb, 'security_policies')));
    await assertSucceeds(getDocs(collection(nacDb, 'territorial_catalog_logs')));
    await assertFails(getDocs(collection(provDb, 'territorial_catalog_logs')));

    // 4. Escrita no catálogo territorial continua restrita a ADMIN_NACIONAL
    await assertFails(
      setDoc(doc(provDb, 'communes', 'luanda__ingombota__nova'), {
        provinceId: 'luanda',
        municipalityId: 'luanda__ingombota',
        name: 'Nova Comuna',
        diplomaReferencia: 'Lei n.º 14/24',
        origem: 'Lei n.º 14/24 (D.R. I Série)',
        versao: '2024.14.2',
        dataImportacao: '2025-01-01T00:00:00Z',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('Ponto 11 (Estabilização Listeners/Rules): normaliza scopeUnitId vazio em pAnchorId e permite listagem de catálogos e unit_code_registry sem regex em list', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'op-empty-scope-unit'), {
        uid: 'op-empty-scope-unit',
        nome: 'Operador ScopeUnit Vazio',
        email: 'op.empty@sincra.ao',
        role: 'OPERADOR',
        unidadeId: 'unit-a1',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: '',
        provinceIds: ['luanda'],
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'unit_code_registry', 'LDA-ING-ESQ01'), {
        unitCode: 'LDA-ING-ESQ01',
        unitId: 'unit-a1',
        provinceId: 'luanda',
        createdByUid: 'admin-nac',
        createdAt: serverTimestamp(),
      });
    });

    const emptyScopeOpDb = testEnv
      .authenticatedContext('op-empty-scope-unit', { email_verified: true })
      .firestore();

    await assertSucceeds(getDoc(doc(emptyScopeOpDb, 'units', 'unit-a1')));
    await assertSucceeds(
      getDocs(query(collection(emptyScopeOpDb, 'inventory'), where('unidadeId', '==', 'unit-a1')))
    );
    await assertSucceeds(getDocs(collection(emptyScopeOpDb, 'unit_code_registry')));
    await assertSucceeds(getDocs(collection(emptyScopeOpDb, 'security_policies')));
  });

  it('Ponto 12 (Blindagem PII & Integridade UPDATE): bloqueia nome civil em /inventory, impede apagar responsavelAtualId por omissão, protege PII civil em /pii_records e /users e isola /central_identity_directory', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'personnel', 'pers-1'), {
        nomeCompleto: 'Agente Civil Testemunha',
        numeroMatricula: 'NIP-11223-LDA',
        cargo: 'Agente',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'inventory', 'asset-pii-upd'), {
        numeroSerie: 'AKM-RULE-01',
        categoria: 'Armamento',
        marca: 'Kalashnikov',
        modelo: 'AKM',
        dataAquisicao: '2026-04-01',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        responsavelAtualId: 'pers-1',
        responsavelAtualNome: 'Atribuído (Ref. Protegida)',
        piiProtected: true,
        estado: 'Atribuído',
        observacoes: 'Inicial',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'pii_records', 'pii_inventory_asset-pii-upd'), {
        entityType: 'inventory',
        entityId: 'asset-pii-upd',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        responsavelNome: 'Agente Civil Testemunha',
        responsavelCargo: 'Agente',
        actorNome: 'Admin Provincial Luanda',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'pii_records', 'pii_audit_imm-1'), {
        entityType: 'audit_logs',
        entityId: 'imm-1',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        responsavelNome: '',
        responsavelCargo: '',
        actorNome: 'Agente Civil Testemunha',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();

    // 1. Bloqueia nome civil escrito directamente em /inventory.responsavelAtualNome
    await assertFails(
      setDoc(doc(provDb, 'inventory', 'asset-civil-leak'), {
        numeroSerie: 'AKM-LEAK-01',
        categoria: 'Armamento',
        marca: 'Kalashnikov',
        modelo: 'AKM',
        dataAquisicao: '2026-04-01',
        unidadeId: 'unit-a1',
        provinceId: 'luanda',
        unidadeAncestorIds: ['unit-nac', 'unit-a', 'unit-mun-ingombota', 'unit-a1'],
        responsavelAtualId: 'pers-1',
        responsavelAtualNome: 'Agente Civil Testemunha',
        piiProtected: true,
        estado: 'Atribuído',
        observacoes: 'Leak',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 2. Bloqueia UPDATE em /inventory que apague responsavelAtualId (null) mantendo estado não-institucional
    await assertFails(
      updateDoc(doc(provDb, 'inventory', 'asset-pii-upd'), {
        responsavelAtualId: null,
        estado: 'Em Manutenção',
        updatedAt: serverTimestamp(),
      })
    );

    // 3. Bloqueia sobrescrita de responsavelNome civil por máscara OP-... sem alteração de responsavelAtualId
    await assertFails(
      updateDoc(doc(provDb, 'pii_records', 'pii_inventory_asset-pii-upd'), {
        responsavelNome: 'OP-PERS-1',
        updatedAt: serverTimestamp(),
      })
    );

    // 4. Permite UPDATE parcial em /pii_records preservando responsavelNome civil
    await assertSucceeds(
      updateDoc(doc(provDb, 'pii_records', 'pii_inventory_asset-pii-upd'), {
        updatedAt: serverTimestamp(),
      })
    );

    // 5. Bloqueia qualquer UPDATE em /pii_records com entityType == 'audit_logs'
    await assertFails(
      updateDoc(doc(provDb, 'pii_records', 'pii_audit_imm-1'), {
        actorNome: 'OP-MASKED',
        updatedAt: serverTimestamp(),
      })
    );

    // 6. Bloqueia sobrescrita de /users/{uid}.nome civil com máscara OP-...
    await assertFails(
      updateDoc(doc(provDb, 'users', 'op-a1'), {
        nome: 'OP-OP-A1',
        updatedAt: serverTimestamp(),
      })
    );

    // 7. Operacionais e Provinciais nunca acedem a /central_identity_directory; apenas ADMIN_NACIONAL auditado
    await assertFails(getDoc(doc(opDb, 'central_identity_directory', 'op-a1')));
    await assertFails(getDoc(doc(provDb, 'central_identity_directory', 'op-a1')));
    await assertFails(getDocs(collection(nacDb, 'central_identity_directory')));
  });
});

