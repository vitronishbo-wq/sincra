import { collection, onSnapshot, orderBy, query, where, type QueryDocumentSnapshot, type DocumentData } from 'firebase/firestore';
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

function mapAuditDoc(d: QueryDocumentSnapshot<DocumentData>): AuditLog {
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
}

export const firestoreAuditRepository: IAuditRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<AuditLog>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'audit_logs');
    const anchorId = scope.scopeUnitId ?? scope.unidadeId;

    if (scope.scopeMode === 'NATIONAL') {
      const q = query(colRef, orderBy('createdAt', 'desc'));
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => cb.onData(snapshot.docs.map(mapAuditDoc)),
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'audit_logs', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    if (scope.scopeMode === 'EXACT' || !anchorId) {
      const q = query(colRef, where('unidadeId', '==', anchorId), orderBy('createdAt', 'desc'));
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => cb.onData(snapshot.docs.map(mapAuditDoc)),
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'audit_logs', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    let disposed = false;
    let fatalEmitted = false;
    let primaryItems: AuditLog[] = [];
    let legacyAnchorItems: AuditLog[] = [];
    let unsubPrimary = () => {};
    let unsubLegacy = () => {};

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      unsubPrimary();
      unsubLegacy();
    };

    const emitMerged = () => {
      if (disposed) return;
      const map = new Map<string, AuditLog>();
      for (const l of legacyAnchorItems) map.set(l.id, l);
      for (const l of primaryItems) map.set(l.id, l);
      cb.onData(Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    };

    const onErr = (error: unknown) => {
      if (disposed || fatalEmitted) return;
      fatalEmitted = true;
      cleanup();
      try {
        handleFirestoreError(error, OperationType.LIST, 'audit_logs', services.auth);
      } catch (wrapped) {
        cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    };

    const primaryQuery =
      scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0
        ? query(
            colRef,
            where('provinceId', 'in', scope.provinceIds.slice(0, 10)),
            orderBy('createdAt', 'desc')
          )
        : query(
            colRef,
            where('unidadeAncestorIds', 'array-contains', anchorId),
            orderBy('createdAt', 'desc')
          );

    const legacyQuery = query(colRef, where('unidadeId', '==', anchorId), orderBy('createdAt', 'desc'));

    unsubPrimary = onSnapshot(
      primaryQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        primaryItems = snapshot.docs.map(mapAuditDoc);
        emitMerged();
      },
      onErr
    );

    unsubLegacy = onSnapshot(
      legacyQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        legacyAnchorItems = snapshot.docs.map(mapAuditDoc);
        emitMerged();
      },
      onErr
    );

    return cleanup;
  },
};
