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

const describeIfEmulator = EMULATOR_HOST ? describe : describe.skip;

describeIfEmulator('SINCRA Firestore Security Rules — Red Team, Hierarquia & Âmbito Territorial', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const [host, portStr] = (EMULATOR_HOST || '127.0.0.1:8080').split(':');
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

      // Utilizadores dos 6 perfis + legado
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

  it('bloqueia update e delete em movements, audit_logs e inventory', async () => {
    const adminDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();

    await assertFails(updateDoc(doc(adminDb, 'movements', 'mov-1'), { observacoes: 'Adulterado' }));
    await assertFails(deleteDoc(doc(adminDb, 'movements', 'mov-1')));
    await assertFails(updateDoc(opDb.app ? doc(opDb, 'audit_logs', 'log-1') : doc(adminDb, 'audit_logs', 'log-1'), { resumo: 'Alterado' }));
    await assertFails(deleteDoc(doc(adminDb, 'inventory', 'asset-a1')));
  });

  it('isola ADMIN_PROVINCIAL, legado Administrador e AUDITOR_PROVINCIAL à sua província', async () => {
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();
    const legacyDb = testEnv.authenticatedContext('legacy-admin', { email_verified: true }).firestore();
    const audProvDb = testEnv.authenticatedContext('auditor-prov-lda', { email_verified: true }).firestore();

    await assertSucceeds(getDoc(doc(provDb, 'inventory', 'asset-a1')));
    await assertFails(getDoc(doc(provDb, 'inventory', 'asset-b')));

    // Legado Administrador não obtém acesso nacional automático
    await assertSucceeds(getDoc(doc(legacyDb, 'inventory', 'asset-a1')));
    await assertFails(getDoc(doc(legacyDb, 'inventory', 'asset-b')));

    // Auditor provincial só lê Luanda
    await assertSucceeds(getDoc(doc(audProvDb, 'inventory', 'asset-a1')));
    await assertFails(getDoc(doc(audProvDb, 'inventory', 'asset-b')));
  });

  it('rejeita adulteração de ancestorIds e ciclos hierárquicos em /units', async () => {
    const adminDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();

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
        ancestorIds: [], // deveria ser ['unit-nac', 'unit-a']
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertSucceeds(
      setDoc(doc(adminDb, 'units', 'unit-valid'), {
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

  it('restringe gestão do catálogo /municipalities a ADMIN_NACIONAL', async () => {
    const nacDb = testEnv.authenticatedContext('admin-nac', { email_verified: true }).firestore();
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();

    await assertFails(
      setDoc(doc(provDb, 'municipalities', 'luanda__belas'), {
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
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('bloqueia qualquer leitura de /pii_records e /personnel aos Auditores (Nacional e Provincial)', async () => {
    const audNacDb = testEnv.authenticatedContext('auditor-nac', { email_verified: true }).firestore();
    const audProvDb = testEnv.authenticatedContext('auditor-prov-lda', { email_verified: true }).firestore();

    await assertSucceeds(getDoc(doc(audNacDb, 'inventory', 'asset-b')));
    await assertFails(getDoc(doc(audNacDb, 'pii_records', 'pii_inventory_asset-a1')));
    await assertFails(getDoc(doc(audProvDb, 'pii_records', 'pii_inventory_asset-a1')));
    await assertFails(getDocs(collection(audNacDb, 'personnel')));
    await assertFails(getDocs(collection(audNacDb, 'users')));
  });

  it('valida competência territorial em origem e destino de movimentações', async () => {
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();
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
  });

  it('impede escalada de privilégios em /users', async () => {
    const provDb = testEnv.authenticatedContext('admin-prov-luanda', { email_verified: true }).firestore();
    const opDb = testEnv.authenticatedContext('op-a1', { email_verified: true }).firestore();

    await assertFails(
      updateDoc(doc(opDb, 'users', 'op-a1'), {
        role: 'ADMIN_NACIONAL',
        updatedAt: serverTimestamp(),
      })
    );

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

    await assertSucceeds(
      getDocs(query(collection(opDb, 'inventory'), where('unidadeId', '==', 'unit-a1')))
    );
  });
});
