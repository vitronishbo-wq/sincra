import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import type { BootstrapAdminInput, BootstrapStatus, IBootstrapRepository } from '../../../types';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { appendAuditToBatch, generateDocId } from './mappers';

export const firestoreBootstrapRepository: IBootstrapRepository = {
  async getBootstrapStatus(): Promise<BootstrapStatus> {
    const services = getFirebaseServices();
    if (!services) return { initialized: false };

    const path = 'system/bootstrap';
    try {
      const snap = await getDoc(doc(services.db, 'system', 'bootstrap'));
      if (!snap.exists()) {
        return { initialized: false };
      }
      const data = snap.data();
      return {
        initialized: Boolean(data.initialized),
        firstAdminUid: typeof data.firstAdminUid === 'string' ? data.firstAdminUid : undefined,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path, services.auth);
    }
  },

  async initializeFirstAdmin(input: BootstrapAdminInput): Promise<void> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const firstUnitId = generateDocId('unit');
    const batch = writeBatch(services.db);

    try {
      batch.set(doc(services.db, 'units', firstUnitId), {
        nome: input.unidadeNome.trim(),
        codigo: input.unidadeCodigo.trim().toUpperCase(),
        provincia: input.provincia,
        unidadeSuperiorId: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'users', input.uid), {
        uid: input.uid,
        nome: input.nome.trim(),
        email: input.email.trim().toLowerCase(),
        role: 'Administrador',
        unidadeId: firstUnitId,
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'system', 'bootstrap'), {
        initialized: true,
        firstAdminUid: input.uid,
        firstUnitId,
        createdAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'BOOTSTRAP_ADMIN',
        entidade: 'system',
        entidadeId: 'bootstrap',
        unidadeId: firstUnitId,
        actor: {
          uid: input.uid,
          nome: input.nome.trim(),
          email: input.email.trim().toLowerCase(),
          role: 'Administrador',
          unidadeId: firstUnitId,
        },
        resumo: `Configuração inicial: ${input.nome.trim()} (${input.unidadeNome.trim()})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'system/bootstrap', services.auth);
    }
  },
};
