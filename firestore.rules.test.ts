import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, getDocs, collection, serverTimestamp, setDoc, updateDoc, writeBatch, query, where } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'sincra-rules-test';
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;

const describeIfEmulator = EMULATOR_HOST ? describe : describe.skip;

describeIfEmulator('SINCRA Firestore Security Rules — Red Team & RBAC Suite', () => {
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
        firstAdminUid: 'admin-1',
        firstUnitId: 'unit-a',
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'units', 'unit-a'), {
        nome: 'Unidade Central Luanda',
        codigo: 'UCL-01',
        provincia: 'Luanda',
        unidadeSuperiorId: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'units', 'unit-b'), {
        nome: '1ª Esquadra Benguela',
        codigo: 'EBG-01',
        provincia: 'Benguela',
        unidadeSuperiorId: 'unit-a',
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'users', 'admin-1'), {
        uid: 'admin-1',
        nome: 'Admin Principal',
        email: 'admin@sincra.ao',
        role: 'Administrador',
        unidadeId: 'unit-a',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'users', 'op-a'), {
        uid: 'op-a',
        nome: 'Operador A',
        email: 'opa@sincra.ao',
        role: 'Operador',
        unidadeId: 'unit-a',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'users', 'auditor-1'), {
        uid: 'auditor-1',
        nome: 'Auditor Geral',
        email: 'auditor@sincra.ao',
        role: 'Auditor',
        unidadeId: 'unit-a',
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'inventory', 'asset-a'), {
        numeroSerie: 'SN-001',
        categoria: 'Informática',
        marca: 'Dell',
        modelo: 'Latitude',
        dataAquisicao: '2025-01-10',
        unidadeId: 'unit-a',
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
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
        responsavelAtualId: null,
        responsavelAtualNome: 'Arrecadação',
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'movements', 'mov-1'), {
        tipo: 'Entrada',
        dataHora: '2025-01-10T10:00:00Z',
        bemId: 'asset-a',
        bemNumeroSerie: 'SN-001',
        unidadeOrigemId: 'unit-a',
        unidadeDestinoId: 'unit-a',
        unitScopeIds: ['unit-a'],
        responsavelRecebedorId: null,
        responsavelRecebedorNome: 'Arrecadação',
        responsavelRecebedorCargo: 'Gestor',
        registadoPorUid: 'admin-1',
        registadoPorNome: 'Admin Principal',
        docReferencia: 'DOC-1',
        observacoes: '',
        estadoBemResultante: 'Em Arrecadação',
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'audit_logs', 'log-1'), {
        acao: 'ASSET_CREATE',
        entidade: 'inventory',
        entidadeId: 'asset-a',
        unidadeId: 'unit-a',
        actorUid: 'admin-1',
        actorNome: 'Admin Principal',
        actorRole: 'Administrador',
        resumo: 'Registo inicial',
        dataHora: '2025-01-10T10:00:00Z',
        createdAt: serverTimestamp(),
      });
    });
  });

  it('bloqueia update e delete em movements para todos os perfis incluindo Administrador', async () => {
    const adminDb = testEnv.authenticatedContext('admin-1', { email_verified: true }).firestore();
    const opDb = testEnv.authenticatedContext('op-a', { email_verified: true }).firestore();
    const auditorDb = testEnv.authenticatedContext('auditor-1', { email_verified: true }).firestore();

    await assertFails(updateDoc(doc(adminDb, 'movements', 'mov-1'), { observacoes: 'Adulterado' }));
    await assertFails(deleteDoc(doc(adminDb, 'movements', 'mov-1')));
    await assertFails(updateDoc(doc(opDb, 'movements', 'mov-1'), { observacoes: 'Adulterado' }));
    await assertFails(deleteDoc(doc(auditorDb, 'movements', 'mov-1')));
  });

  it('bloqueia update e delete em audit_logs para todos os perfis', async () => {
    const adminDb = testEnv.authenticatedContext('admin-1', { email_verified: true }).firestore();
    await assertFails(updateDoc(doc(adminDb, 'audit_logs', 'log-1'), { resumo: 'Alterado' }));
    await assertFails(deleteDoc(doc(adminDb, 'audit_logs', 'log-1')));
  });

  it('bloqueia delete em inventory mesmo para Administrador', async () => {
    const adminDb = testEnv.authenticatedContext('admin-1', { email_verified: true }).firestore();
    await assertFails(deleteDoc(doc(adminDb, 'inventory', 'asset-a')));
  });

  it('isola Operador estritamente à sua unidade (bloqueia leitura/escrita em unidade B)', async () => {
    const opDb = testEnv.authenticatedContext('op-a', { email_verified: true }).firestore();

    await assertSucceeds(getDoc(doc(opDb, 'inventory', 'asset-a')));
    await assertFails(getDoc(doc(opDb, 'inventory', 'asset-b')));
    await assertFails(
      updateDoc(doc(opDb, 'inventory', 'asset-b'), {
        observacoes: 'Tentativa externa',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      getDocs(query(collection(opDb, 'inventory'), where('unidadeId', '==', 'unit-a')))
    );
  });

  it('permite escrita ao Operador na sua unidade via writeBatch', async () => {
    const opDb = testEnv.authenticatedContext('op-a', { email_verified: true }).firestore();
    const batch = writeBatch(opDb);
    batch.update(doc(opDb, 'inventory', 'asset-a'), {
      estado: 'Em Manutenção',
      observacoes: 'Revisão',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(opDb, 'movements', 'mov-2'), {
      tipo: 'Manutenção',
      dataHora: '2025-01-12T10:00:00Z',
      bemId: 'asset-a',
      bemNumeroSerie: 'SN-001',
      unidadeOrigemId: 'unit-a',
      unidadeDestinoId: 'unit-a',
      unitScopeIds: ['unit-a'],
      responsavelRecebedorId: null,
      responsavelRecebedorNome: 'Oficina',
      responsavelRecebedorCargo: 'Técnico',
      registadoPorUid: 'op-a',
      registadoPorNome: 'Operador A',
      docReferencia: 'MAN-01',
      observacoes: 'Revisão',
      estadoBemResultante: 'Em Manutenção',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(opDb, 'audit_logs', 'log-2'), {
      acao: 'MOVEMENT_REGISTER',
      entidade: 'movements',
      entidadeId: 'mov-2',
      unidadeId: 'unit-a',
      actorUid: 'op-a',
      actorNome: 'Operador A',
      actorRole: 'Operador',
      resumo: 'Manutenção SN-001',
      dataHora: '2025-01-12T10:00:00Z',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it('bloqueia qualquer escrita ou acesso PII pelo Auditor', async () => {
    const auditorDb = testEnv.authenticatedContext('auditor-1', { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(auditorDb, 'inventory', 'asset-b')));
    await assertFails(getDocs(collection(auditorDb, 'users')));
    await assertFails(getDocs(collection(auditorDb, 'personnel')));
    await assertFails(
      setDoc(doc(auditorDb, 'inventory', 'asset-x'), {
        numeroSerie: 'SN-999',
        categoria: 'Informática',
        marca: 'HP',
        modelo: 'Pro',
        dataAquisicao: '2025-01-12',
        unidadeId: 'unit-a',
        responsavelAtualId: null,
        responsavelAtualNome: '',
        estado: 'Em Arrecadação',
        observacoes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('impede auto-escalada de privilégios e auto-alteração de perfil do Admin', async () => {
    const opDb = testEnv.authenticatedContext('op-a', { email_verified: true }).firestore();
    const adminDb = testEnv.authenticatedContext('admin-1', { email_verified: true }).firestore();

    await assertFails(
      updateDoc(doc(opDb, 'users', 'op-a'), {
        role: 'Administrador',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(adminDb, 'users', 'admin-1'), {
        nome: 'Outro Nome',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(adminDb, 'system', 'bootstrap'), {
        initialized: true,
        firstAdminUid: 'admin-1',
        firstUnitId: 'unit-a',
        createdAt: serverTimestamp(),
      })
    );
  });
});
