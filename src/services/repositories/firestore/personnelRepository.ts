import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type {
  ActorContext,
  CreatePersonnelInput,
  IPersonnelRepository,
  Personnel,
  ProvinceId,
  RepositoryScope,
  SnapshotCallbacks,
  SyncMetadata,
  Unit,
  UpdatePersonnelInput,
} from '../../../types';
import { isAuditorRole } from '../../../utils/masking';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import {
  appendAuditToBatch,
  buildUnitAncestorChain,
  extractSyncMetadata,
  fetchUnitSnapshot,
  generateDocId,
  timestampToIso,
} from './mappers';

function mapPersonnelDoc(id: string, data: DocumentData, syncMeta: SyncMetadata): Personnel {
  return {
    id,
    nomeCompleto: String(data.nomeCompleto ?? ''),
    numeroMatricula: String(data.numeroMatricula ?? ''),
    cargo: String(data.cargo ?? ''),
    unidadeId: String(data.unidadeId ?? ''),
    provinceId: data.provinceId as ProvinceId | undefined,
    unidadeAncestorIds: Array.isArray(data.unidadeAncestorIds)
      ? data.unidadeAncestorIds.map(String)
      : undefined,
    estado: data.estado ?? 'Ativo',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    syncMeta,
  };
}

export const firestorePersonnelRepository: IPersonnelRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Personnel>) {
    const services = getFirebaseServices();
    if (!services || isAuditorRole(scope.role)) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'personnel');
    const anchorId = scope.scopeUnitId ?? scope.unidadeId;

    if (scope.scopeMode === 'NATIONAL') {
      const q = query(colRef, orderBy('nomeCompleto', 'asc'));
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => {
          cb.onData(
            snapshot.docs.map((d) => mapPersonnelDoc(d.id, d.data(), extractSyncMetadata(d)))
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'personnel', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    if (scope.scopeMode === 'EXACT' || !anchorId) {
      const q = query(colRef, where('unidadeId', '==', anchorId), orderBy('nomeCompleto', 'asc'));
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => {
          cb.onData(
            snapshot.docs.map((d) => mapPersonnelDoc(d.id, d.data(), extractSyncMetadata(d)))
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'personnel', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    let disposed = false;
    let fatalEmitted = false;
    let primaryItems: Personnel[] = [];
    let legacyAnchorItems: Personnel[] = [];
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
      const map = new Map<string, Personnel>();
      for (const item of legacyAnchorItems) map.set(item.id, item);
      for (const item of primaryItems) map.set(item.id, item);
      cb.onData(
        Array.from(map.values()).sort((a, b) => a.nomeCompleto.localeCompare(b.nomeCompleto, 'pt'))
      );
    };

    const onErr = (error: unknown) => {
      if (disposed || fatalEmitted) return;
      fatalEmitted = true;
      cleanup();
      try {
        handleFirestoreError(error, OperationType.LIST, 'personnel', services.auth);
      } catch (wrapped) {
        cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    };

    const primaryQuery =
      scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0
        ? query(
            colRef,
            where('provinceId', 'in', scope.provinceIds.slice(0, 10)),
            orderBy('nomeCompleto', 'asc')
          )
        : query(
            colRef,
            where('unidadeAncestorIds', 'array-contains', anchorId),
            orderBy('nomeCompleto', 'asc')
          );

    const legacyQuery = query(colRef, where('unidadeId', '==', anchorId), orderBy('nomeCompleto', 'asc'));

    unsubPrimary = onSnapshot(
      primaryQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        primaryItems = snapshot.docs.map((d) =>
          mapPersonnelDoc(d.id, d.data(), extractSyncMetadata(d))
        );
        emitMerged();
      },
      onErr
    );

    unsubLegacy = onSnapshot(
      legacyQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        legacyAnchorItems = snapshot.docs.map((d) =>
          mapPersonnelDoc(d.id, d.data(), extractSyncMetadata(d))
        );
        emitMerged();
      },
      onErr
    );

    return cleanup;
  },

  async create(
    input: CreatePersonnelInput,
    actor: ActorContext,
    unit?: Unit | null,
    options?: { canViewPii?: boolean }
  ): Promise<string> {
    if (isAuditorRole(actor.role) || options?.canViewPii === false) {
      throw new Error('Gestão nominal bloqueada pela política de sigilo PII deste sector.');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const resolvedUnit = unit ?? (await fetchUnitSnapshot(services.db, input.unidadeId));
    const provinceId: ProvinceId =
      resolvedUnit?.provinceId ?? actor.provinceIds[0] ?? 'luanda';
    const unidadeAncestorIds = resolvedUnit
      ? buildUnitAncestorChain(resolvedUnit)
      : [input.unidadeId];

    const personId = generateDocId('pers');
    const batch = writeBatch(services.db);

    try {
      batch.set(doc(services.db, 'personnel', personId), {
        nomeCompleto: input.nomeCompleto.trim(),
        numeroMatricula: input.numeroMatricula.trim().toUpperCase(),
        cargo: input.cargo.trim(),
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds,
        estado: input.estado,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'PERSONNEL_CREATE',
        entidade: 'personnel',
        entidadeId: personId,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds,
        actor,
        resumo: `Novo responsável: ${input.nomeCompleto.trim()} (${input.cargo.trim()})`,
      });

      await batch.commit();
      return personId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `personnel/${personId}`, services.auth);
    }
  },

  async update(
    input: UpdatePersonnelInput,
    actor: ActorContext,
    unit?: Unit | null,
    options?: { canViewPii?: boolean }
  ): Promise<void> {
    if (isAuditorRole(actor.role) || options?.canViewPii === false) {
      throw new Error('Gestão nominal bloqueada pela política de sigilo PII deste sector.');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const resolvedUnit = unit ?? (await fetchUnitSnapshot(services.db, input.unidadeId));
    const provinceId: ProvinceId =
      resolvedUnit?.provinceId ?? actor.provinceIds[0] ?? 'luanda';
    const unidadeAncestorIds = resolvedUnit
      ? buildUnitAncestorChain(resolvedUnit)
      : [input.unidadeId];

    const batch = writeBatch(services.db);

    try {
      batch.update(doc(services.db, 'personnel', input.id), {
        nomeCompleto: input.nomeCompleto.trim(),
        numeroMatricula: input.numeroMatricula.trim().toUpperCase(),
        cargo: input.cargo.trim(),
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds,
        estado: input.estado,
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'PERSONNEL_UPDATE',
        entidade: 'personnel',
        entidadeId: input.id,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds,
        actor,
        resumo: `Atualização de responsável: ${input.nomeCompleto.trim()} (${input.estado})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `personnel/${input.id}`, services.auth);
    }
  },
};
