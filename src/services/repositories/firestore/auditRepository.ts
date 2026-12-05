import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import type { AuditLog, IAuditRepository, RepositoryScope, SnapshotCallbacks } from '../../../types';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { extractSyncMetadata, timestampToIso } from './mappers';

export const firestoreAuditRepository: IAuditRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<AuditLog>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'audit_logs');
    const q =
      scope.role === 'Operador'
        ? query(colRef, where('unidadeId', '==', scope.unidadeId), orderBy('createdAt', 'desc'))
        : query(colRef, orderBy('createdAt', 'desc'));

    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: AuditLog[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            acao: data.acao,
            entidade: data.entidade,
            entidadeId: String(data.entidadeId ?? ''),
            unidadeId: String(data.unidadeId ?? ''),
            actorUid: String(data.actorUid ?? ''),
            actorNome: String(data.actorNome ?? ''),
            actorRole: data.actorRole,
            resumo: String(data.resumo ?? ''),
            dataHora: String(data.dataHora ?? ''),
            createdAt: timestampToIso(data.createdAt),
            syncMeta: extractSyncMetadata(d),
          };
        });
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'audit_logs', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },
};
