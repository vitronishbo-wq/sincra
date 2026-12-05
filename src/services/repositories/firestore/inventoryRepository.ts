import {
  collection,
  doc,
  getDocFromServer,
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
  Asset,
  CreateAssetInput,
  IInventoryRepository,
  ProvinceId,
  RepositoryScope,
  SnapshotCallbacks,
  SyncMetadata,
  Unit,
  UpdateAssetInput,
} from '../../../types';
import { PROTECTED_PII_PLACEHOLDER } from '../../../utils/masking';
import { canManageUnits } from '../../../utils/permissions';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import {
  appendAuditToBatch,
  appendPiiRecordToBatch,
  buildUnitAncestorChain,
  extractSyncMetadata,
  fetchUnitSnapshot,
  generateDocId,
  timestampToIso,
} from './mappers';

function mapAssetDoc(id: string, data: DocumentData, syncMeta: SyncMetadata): Asset {
  return {
    id,
    numeroSerie: String(data.numeroSerie ?? ''),
    categoria: String(data.categoria ?? ''),
    marca: String(data.marca ?? ''),
    modelo: String(data.modelo ?? ''),
    dataAquisicao: String(data.dataAquisicao ?? ''),
    unidadeId: String(data.unidadeId ?? ''),
    provinceId: data.provinceId as ProvinceId | undefined,
    unidadeAncestorIds: Array.isArray(data.unidadeAncestorIds)
      ? data.unidadeAncestorIds.map(String)
      : undefined,
    responsavelAtualId: data.responsavelAtualId ?? null,
    responsavelAtualNome: String(data.responsavelAtualNome ?? ''),
    piiProtected: Boolean(data.piiProtected),
    estado: data.estado ?? 'Em Arrecadação',
    observacoes: String(data.observacoes ?? ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    syncMeta,
  };
}

export const firestoreInventoryRepository: IInventoryRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Asset>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'inventory');
    const anchorId = scope.scopeUnitId ?? scope.unidadeId;

    if (scope.scopeMode === 'NATIONAL') {
      const q = query(colRef, orderBy('updatedAt', 'desc'));
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => {
          cb.onData(snapshot.docs.map((d) => mapAssetDoc(d.id, d.data(), extractSyncMetadata(d))));
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'inventory', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    if (scope.scopeMode === 'EXACT' || !anchorId) {
      const q = query(colRef, where('unidadeId', '==', anchorId), orderBy('updatedAt', 'desc'));
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => {
          cb.onData(snapshot.docs.map((d) => mapAssetDoc(d.id, d.data(), extractSyncMetadata(d))));
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'inventory', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    let primaryItems: Asset[] = [];
    let legacyAnchorItems: Asset[] = [];

    const emitMerged = () => {
      const map = new Map<string, Asset>();
      for (const item of legacyAnchorItems) map.set(item.id, item);
      for (const item of primaryItems) map.set(item.id, item);
      cb.onData(
        Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      );
    };

    const primaryQuery =
      scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0
        ? query(
            colRef,
            where('provinceId', 'in', scope.provinceIds.slice(0, 10)),
            orderBy('updatedAt', 'desc')
          )
        : query(
            colRef,
            where('unidadeAncestorIds', 'array-contains', anchorId),
            orderBy('updatedAt', 'desc')
          );

    const legacyQuery = query(colRef, where('unidadeId', '==', anchorId), orderBy('updatedAt', 'desc'));

    const unsubPrimary = onSnapshot(
      primaryQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        primaryItems = snapshot.docs.map((d) => mapAssetDoc(d.id, d.data(), extractSyncMetadata(d)));
        emitMerged();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'inventory', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const unsubLegacy = onSnapshot(
      legacyQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        legacyAnchorItems = snapshot.docs.map((d) =>
          mapAssetDoc(d.id, d.data(), extractSyncMetadata(d))
        );
        emitMerged();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'inventory', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    return () => {
      unsubPrimary();
      unsubLegacy();
    };
  },

  async create(
    input: CreateAssetInput,
    actor: ActorContext,
    unit?: Unit | null
  ): Promise<string> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const resolvedUnit = unit ?? (await fetchUnitSnapshot(services.db, input.unidadeId));
    const provinceId: ProvinceId =
      resolvedUnit?.provinceId ?? actor.provinceIds[0] ?? 'luanda';
    const unidadeAncestorIds = resolvedUnit
      ? buildUnitAncestorChain(resolvedUnit)
      : [input.unidadeId];

    const rawResp = input.responsavelAtualNome.trim() || 'Arrecadação';
    const hasPersonalName =
      Boolean(input.responsavelAtualId) ||
      (rawResp !== 'Arrecadação' && rawResp !== 'Abatido');
    const publicResp = hasPersonalName ? PROTECTED_PII_PLACEHOLDER : rawResp;

    const assetId = generateDocId('bem');
    const batch = writeBatch(services.db);

    try {
      batch.set(doc(services.db, 'inventory', assetId), {
        numeroSerie: input.numeroSerie.trim().toUpperCase(),
        categoria: input.categoria.trim(),
        marca: input.marca.trim(),
        modelo: input.modelo.trim(),
        dataAquisicao: input.dataAquisicao,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds,
        responsavelAtualId: input.responsavelAtualId || null,
        responsavelAtualNome: publicResp,
        piiProtected: true,
        estado: input.estado,
        observacoes: input.observacoes.trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      appendPiiRecordToBatch(services.db, batch, {
        entityType: 'inventory',
        entityId: assetId,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds,
        responsavelNome: rawResp,
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'ASSET_CREATE',
        entidade: 'inventory',
        entidadeId: assetId,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds,
        actor,
        resumo: `Novo bem: ${input.numeroSerie.trim().toUpperCase()} (${input.categoria.trim()})`,
      });

      await batch.commit();
      return assetId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `inventory/${assetId}`, services.auth);
    }
  },

  async update(
    input: UpdateAssetInput,
    actor: ActorContext,
    unit?: Unit | null
  ): Promise<void> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const resolvedUnit = unit ?? (await fetchUnitSnapshot(services.db, input.unidadeId));
    const provinceId: ProvinceId =
      resolvedUnit?.provinceId ?? actor.provinceIds[0] ?? 'luanda';
    const unidadeAncestorIds = resolvedUnit
      ? buildUnitAncestorChain(resolvedUnit)
      : [input.unidadeId];

    const rawResp = input.responsavelAtualNome.trim() || 'Arrecadação';
    const hasPersonalName =
      Boolean(input.responsavelAtualId) ||
      (rawResp !== 'Arrecadação' && rawResp !== 'Abatido');
    const publicResp = hasPersonalName ? PROTECTED_PII_PLACEHOLDER : rawResp;

    const batch = writeBatch(services.db);

    try {
      const baseFields = {
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds,
        responsavelAtualId: input.responsavelAtualId || null,
        responsavelAtualNome: publicResp,
        piiProtected: true,
        estado: input.estado,
        observacoes: input.observacoes.trim(),
        updatedAt: serverTimestamp(),
      };

      const updatePayload = canManageUnits(actor.role)
        ? {
            ...baseFields,
            numeroSerie: input.numeroSerie.trim().toUpperCase(),
            categoria: input.categoria.trim(),
            marca: input.marca.trim(),
            modelo: input.modelo.trim(),
            dataAquisicao: input.dataAquisicao,
          }
        : baseFields;

      batch.update(doc(services.db, 'inventory', input.id), updatePayload);

      appendPiiRecordToBatch(services.db, batch, {
        entityType: 'inventory',
        entityId: input.id,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds,
        responsavelNome: rawResp,
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'ASSET_UPDATE',
        entidade: 'inventory',
        entidadeId: input.id,
        unidadeId: input.unidadeId,
        provinceId,
        unidadeAncestorIds,
        actor,
        resumo: `Edição de bem ${input.numeroSerie.trim().toUpperCase()} (${input.estado})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `inventory/${input.id}`, services.auth);
    }
  },

  async revalidateFromServer(assetId: string): Promise<Asset | null> {
    const services = getFirebaseServices();
    if (!services) return null;

    const path = `inventory/${assetId}`;
    try {
      const snap = await getDocFromServer(doc(services.db, 'inventory', assetId));
      if (!snap.exists()) return null;
      return mapAssetDoc(snap.id, snap.data(), {
        hasPendingWrites: false,
        fromCache: false,
        syncStatus: 'Confirmado',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path, services.auth);
    }
  },
};
