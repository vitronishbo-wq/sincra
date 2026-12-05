import { collection, onSnapshot, query, where } from 'firebase/firestore';
import type { IPiiRepository, PiiRecord, ProvinceId, RepositoryScope, SnapshotCallbacks } from '../../../types';
import { isAuditorRole } from '../../../utils/masking';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { timestampToIso } from './mappers';

export const firestorePiiRepository: IPiiRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<PiiRecord>) {
    const services = getFirebaseServices();
    // Separação rigorosa de serviço: Auditores nunca consultam /pii_records
    if (!services || isAuditorRole(scope.role)) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'pii_records');
    let q;
    if (scope.scopeMode === 'NATIONAL') {
      q = query(colRef);
    } else if (scope.scopeMode === 'EXACT' || !scope.scopeUnitId) {
      q = query(colRef, where('unidadeId', '==', scope.scopeUnitId ?? scope.unidadeId));
    } else if (scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0) {
      q = query(colRef, where('provinceId', 'in', scope.provinceIds.slice(0, 10)));
    } else {
      q = query(colRef, where('unidadeAncestorIds', 'array-contains', scope.scopeUnitId));
    }

    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: PiiRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            entityType: data.entityType,
            entityId: String(data.entityId ?? ''),
            unidadeId: String(data.unidadeId ?? ''),
            provinceId: (data.provinceId ?? 'luanda') as ProvinceId,
            unidadeAncestorIds: Array.isArray(data.unidadeAncestorIds)
              ? data.unidadeAncestorIds.map(String)
              : [],
            responsavelNome: data.responsavelNome ? String(data.responsavelNome) : undefined,
            responsavelCargo: data.responsavelCargo ? String(data.responsavelCargo) : undefined,
            registadoPorNome: data.registadoPorNome ? String(data.registadoPorNome) : undefined,
            actorNome: data.actorNome ? String(data.actorNome) : undefined,
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          };
        });
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'pii_records', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },
};
