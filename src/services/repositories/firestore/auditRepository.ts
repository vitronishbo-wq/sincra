import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import type {
  AuditLog,
  IAuditRepository,
  ProvinceId,
  RepositoryScope,
  SnapshotCallbacks,
} from '../../../types';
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
    const anchorId = scope.scopeUnitId ?? scope.unidadeId;
    let q;

    if (scope.scopeMode === 'NATIONAL') {
      q = query(colRef, orderBy('createdAt', 'desc'));
    } else if (scope.scopeMode === 'EXACT' || !anchorId) {
      q = query(colRef, where('unidadeId', '==', anchorId), orderBy('createdAt', 'desc'));
    } else if (scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0) {
      q = query(
        colRef,
        where('provinceId', 'in', scope.provinceIds.slice(0, 10)),
        orderBy('createdAt', 'desc')
      );
    } else {
      q = query(
        colRef,
        where('unidadeAncestorIds', 'array-contains', anchorId),
        orderBy('createdAt', 'desc')
      );
    }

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
            provinceId: data.provinceId as ProvinceId | undefined,
            unidadeAncestorIds: Array.isArray(data.unidadeAncestorIds)
              ? data.unidadeAncestorIds.map(String)
              : undefined,
            actorUid: String(data.actorUid ?? ''),
            actorNome: String(data.actorNome ?? ''),
            actorRole: data.actorRole,
            piiProtected: Boolean(data.piiProtected),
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
