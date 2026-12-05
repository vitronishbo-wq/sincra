import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  ActorContext,
  CreatePersonnelInput,
  IPersonnelRepository,
  Personnel,
  RepositoryScope,
  SnapshotCallbacks,
  UpdatePersonnelInput,
} from '../../../types';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { appendAuditToBatch, extractSyncMetadata, generateDocId, timestampToIso } from './mappers';

export const firestorePersonnelRepository: IPersonnelRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Personnel>) {
    const services = getFirebaseServices();
    if (!services || scope.role === 'Auditor') {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'personnel');
    const q =
      scope.role === 'Operador'
        ? query(colRef, where('unidadeId', '==', scope.unidadeId), orderBy('nomeCompleto', 'asc'))
        : query(colRef, orderBy('nomeCompleto', 'asc'));

    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: Personnel[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            nomeCompleto: String(data.nomeCompleto ?? ''),
            numeroMatricula: String(data.numeroMatricula ?? ''),
            cargo: String(data.cargo ?? ''),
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
          handleFirestoreError(error, OperationType.LIST, 'personnel', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async create(input: CreatePersonnelInput, actor: ActorContext): Promise<string> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const personId = generateDocId('pers');
    const batch = writeBatch(services.db);

    try {
      batch.set(doc(services.db, 'personnel', personId), {
        nomeCompleto: input.nomeCompleto.trim(),
        numeroMatricula: input.numeroMatricula.trim().toUpperCase(),
        cargo: input.cargo.trim(),
        unidadeId: input.unidadeId,
        estado: input.estado,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'PERSONNEL_CREATE',
        entidade: 'personnel',
        entidadeId: personId,
        unidadeId: input.unidadeId,
        actor,
        resumo: `Novo responsável: ${input.nomeCompleto.trim()} (${input.cargo.trim()})`,
      });

      await batch.commit();
      return personId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `personnel/${personId}`, services.auth);
    }
  },

  async update(input: UpdatePersonnelInput, actor: ActorContext): Promise<void> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const batch = writeBatch(services.db);

    try {
      batch.update(doc(services.db, 'personnel', input.id), {
        nomeCompleto: input.nomeCompleto.trim(),
        numeroMatricula: input.numeroMatricula.trim().toUpperCase(),
        cargo: input.cargo.trim(),
        unidadeId: input.unidadeId,
        estado: input.estado,
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'PERSONNEL_UPDATE',
        entidade: 'personnel',
        entidadeId: input.id,
        unidadeId: input.unidadeId,
        actor,
        resumo: `Atualização de responsável: ${input.nomeCompleto.trim()} (${input.estado})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `personnel/${input.id}`, services.auth);
    }
  },
};
