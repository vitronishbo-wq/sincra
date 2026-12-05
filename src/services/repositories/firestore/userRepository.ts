import { createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import type {
  ActorContext,
  AppUser,
  IUserRepository,
  ProvisionUserInput,
  SnapshotCallbacks,
  UpdateUserInput,
} from '../../../types';
import { canAdminModifyUser } from '../../../utils/permissions';
import { getFirebaseServices, withProvisioningAuth } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { appendAuditToBatch, extractSyncMetadata, timestampToIso } from './mappers';

export const firestoreUserRepository: IUserRepository = {
  async getByUid(uid: string): Promise<AppUser | null> {
    const services = getFirebaseServices();
    if (!services) return null;

    const path = `users/${uid}`;
    try {
      const snap = await getDoc(doc(services.db, 'users', uid));
      if (!snap.exists()) return null;
      const data = snap.data();
      return {
        uid: snap.id,
        nome: String(data.nome ?? ''),
        email: String(data.email ?? ''),
        role: data.role,
        unidadeId: String(data.unidadeId ?? ''),
        estado: data.estado ?? 'Ativo',
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
        syncMeta: {
          hasPendingWrites: snap.metadata.hasPendingWrites,
          fromCache: snap.metadata.fromCache,
          syncStatus: snap.metadata.hasPendingWrites ? 'Pendente' : 'Confirmado',
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path, services.auth);
    }
  },

  subscribeAll(cb: SnapshotCallbacks<AppUser>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const q = query(collection(services.db, 'users'), orderBy('nome', 'asc'));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: AppUser[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            uid: d.id,
            nome: String(data.nome ?? ''),
            email: String(data.email ?? ''),
            role: data.role,
            unidadeId: String(data.unidadeId ?? ''),
            estado: data.estado ?? 'Ativo',
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
            syncMeta: extractSyncMetadata(d),
          };
        });
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'users', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async provisionUser(input: ProvisionUserInput, actor: ActorContext): Promise<string> {
    if (actor.role !== 'Administrador') {
      throw new Error('Apenas Administradores podem provisionar utilizadores.');
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Provisionamento de utilizadores requer ligação ativa ao servidor.');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const createdUid = await withProvisioningAuth(async (secondaryAuth) => {
      const cred = await createUserWithEmailAndPassword(
        secondaryAuth,
        input.email.trim().toLowerCase(),
        input.password
      );
      await sendEmailVerification(cred.user);
      const uid = cred.user.uid;
      await signOut(secondaryAuth);
      return uid;
    });

    const batch = writeBatch(services.db);
    try {
      batch.set(doc(services.db, 'users', createdUid), {
        uid: createdUid,
        nome: input.nome.trim(),
        email: input.email.trim().toLowerCase(),
        role: input.role,
        unidadeId: input.unidadeId,
        estado: input.estado,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'USER_PROVISION',
        entidade: 'users',
        entidadeId: createdUid,
        unidadeId: input.unidadeId,
        actor,
        resumo: `Provisionado: ${input.nome.trim()} (${input.role})`,
      });

      await batch.commit();
      return createdUid;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${createdUid}`, services.auth);
    }
  },

  async updateUser(input: UpdateUserInput, actor: ActorContext): Promise<void> {
    const check = canAdminModifyUser(actor.uid, input.uid, actor.role);
    if (!check.allowed) {
      throw new Error(check.reason ?? 'Operação não autorizada.');
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Alteração de privilégios requer ligação ativa ao servidor.');
    }

    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const batch = writeBatch(services.db);
    try {
      batch.update(doc(services.db, 'users', input.uid), {
        nome: input.nome.trim(),
        role: input.role,
        unidadeId: input.unidadeId,
        estado: input.estado,
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'USER_UPDATE',
        entidade: 'users',
        entidadeId: input.uid,
        unidadeId: input.unidadeId,
        actor,
        resumo: `Atualização de utilizador: ${input.nome.trim()} -> ${input.role} (${input.estado})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${input.uid}`, services.auth);
    }
  },
};
