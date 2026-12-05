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
} from 'firebase/firestore';
import type {
  ActorContext,
  Asset,
  CreateAssetInput,
  IInventoryRepository,
  RepositoryScope,
  SnapshotCallbacks,
  UpdateAssetInput,
} from '../../../types';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { appendAuditToBatch, extractSyncMetadata, generateDocId, timestampToIso } from './mappers';

export const firestoreInventoryRepository: IInventoryRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Asset>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'inventory');
    const q =
      scope.role === 'Operador'
        ? query(colRef, where('unidadeId', '==', scope.unidadeId), orderBy('updatedAt', 'desc'))
        : query(colRef, orderBy('updatedAt', 'desc'));

    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: Asset[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            numeroSerie: String(data.numeroSerie ?? ''),
            categoria: String(data.categoria ?? ''),
            marca: String(data.marca ?? ''),
            modelo: String(data.modelo ?? ''),
            dataAquisicao: String(data.dataAquisicao ?? ''),
            unidadeId: String(data.unidadeId ?? ''),
            responsavelAtualId: data.responsavelAtualId ?? null,
            responsavelAtualNome: String(data.responsavelAtualNome ?? ''),
            estado: data.estado ?? 'Em Arrecadação',
            observacoes: String(data.observacoes ?? ''),
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
            syncMeta: extractSyncMetadata(d),
          };
        });
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'inventory', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async create(input: CreateAssetInput, actor: ActorContext): Promise<string> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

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
        responsavelAtualId: input.responsavelAtualId || null,
        responsavelAtualNome: input.responsavelAtualNome.trim() || 'Arrecadação',
        estado: input.estado,
        observacoes: input.observacoes.trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'ASSET_CREATE',
        entidade: 'inventory',
        entidadeId: assetId,
        unidadeId: input.unidadeId,
        actor,
        resumo: `Novo bem: ${input.numeroSerie.trim().toUpperCase()} (${input.categoria.trim()})`,
      });

      await batch.commit();
      return assetId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `inventory/${assetId}`, services.auth);
    }
  },

  async update(input: UpdateAssetInput, actor: ActorContext): Promise<void> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const batch = writeBatch(services.db);

    try {
      const baseFields = {
        unidadeId: input.unidadeId,
        responsavelAtualId: input.responsavelAtualId || null,
        responsavelAtualNome: input.responsavelAtualNome.trim() || 'Arrecadação',
        estado: input.estado,
        observacoes: input.observacoes.trim(),
        updatedAt: serverTimestamp(),
      };

      const updatePayload =
        actor.role === 'Administrador'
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

      appendAuditToBatch(services.db, batch, {
        acao: 'ASSET_UPDATE',
        entidade: 'inventory',
        entidadeId: input.id,
        unidadeId: input.unidadeId,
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
      const data = snap.data();
      return {
        id: snap.id,
        numeroSerie: String(data.numeroSerie ?? ''),
        categoria: String(data.categoria ?? ''),
        marca: String(data.marca ?? ''),
        modelo: String(data.modelo ?? ''),
        dataAquisicao: String(data.dataAquisicao ?? ''),
        unidadeId: String(data.unidadeId ?? ''),
        responsavelAtualId: data.responsavelAtualId ?? null,
        responsavelAtualNome: String(data.responsavelAtualNome ?? ''),
        estado: data.estado ?? 'Em Arrecadação',
        observacoes: String(data.observacoes ?? ''),
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
        syncMeta: {
          hasPendingWrites: false,
          fromCache: false,
          syncStatus: 'Confirmado',
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path, services.auth);
    }
  },
};
