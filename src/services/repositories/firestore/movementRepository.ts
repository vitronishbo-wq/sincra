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
  Asset,
  CreateMovementInput,
  IMovementRepository,
  Movement,
  RepositoryScope,
  SnapshotCallbacks,
} from '../../../types';
import {
  canRegisterMovement,
  canTransitionAssetStatus,
  resolveResultingAssetStatus,
} from '../../../utils/permissions';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { appendAuditToBatch, extractSyncMetadata, generateDocId, timestampToIso } from './mappers';

export const firestoreMovementRepository: IMovementRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Movement>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'movements');
    const q =
      scope.role === 'Operador'
        ? query(colRef, where('unitScopeIds', 'array-contains', scope.unidadeId), orderBy('createdAt', 'desc'))
        : query(colRef, orderBy('createdAt', 'desc'));

    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: Movement[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            tipo: data.tipo,
            dataHora: String(data.dataHora ?? ''),
            bemId: String(data.bemId ?? ''),
            bemNumeroSerie: String(data.bemNumeroSerie ?? ''),
            unidadeOrigemId: String(data.unidadeOrigemId ?? ''),
            unidadeDestinoId: String(data.unidadeDestinoId ?? ''),
            responsavelRecebedorId: data.responsavelRecebedorId ?? null,
            responsavelRecebedorNome: String(data.responsavelRecebedorNome ?? ''),
            responsavelRecebedorCargo: String(data.responsavelRecebedorCargo ?? ''),
            registadoPorUid: String(data.registadoPorUid ?? ''),
            registadoPorNome: String(data.registadoPorNome ?? ''),
            docReferencia: String(data.docReferencia ?? ''),
            observacoes: String(data.observacoes ?? ''),
            estadoBemResultante: data.estadoBemResultante,
            createdAt: timestampToIso(data.createdAt),
            syncMeta: extractSyncMetadata(d),
          };
        });
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'movements', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async registerMovement(
    input: CreateMovementInput,
    asset: Asset,
    actor: ActorContext,
    isOnline: boolean
  ): Promise<string> {
    const perm = canRegisterMovement(actor.role, input.tipo, isOnline, asset.unidadeId, actor.unidadeId);
    if (!perm.allowed) {
      throw new Error(perm.reason ?? 'Movimento não autorizado.');
    }

    const trans = canTransitionAssetStatus(asset.estado, input.tipo);
    if (!trans.allowed) {
      throw new Error(trans.reason ?? 'Transição de estado inválida.');
    }

    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const movementId = generateDocId('mov');
    const nowIso = new Date().toISOString();
    const resultingStatus = resolveResultingAssetStatus(input.tipo);
    const destinoUnitId = input.tipo === 'Transferência' ? input.unidadeDestinoId : asset.unidadeId;
    const unitScopeIds = Array.from(new Set([asset.unidadeId, destinoUnitId]));

    const nextResponsavelId =
      resultingStatus === 'Em Arrecadação' || resultingStatus === 'Abatido'
        ? null
        : input.responsavelRecebedorId;

    const nextResponsavelNome =
      resultingStatus === 'Em Arrecadação'
        ? 'Arrecadação'
        : resultingStatus === 'Abatido'
          ? 'Abatido'
          : input.responsavelRecebedorNome.trim() || asset.responsavelAtualNome || 'Atribuído';

    const batch = writeBatch(services.db);

    try {
      batch.update(doc(services.db, 'inventory', asset.id), {
        unidadeId: destinoUnitId,
        responsavelAtualId: nextResponsavelId,
        responsavelAtualNome: nextResponsavelNome,
        estado: resultingStatus,
        observacoes: input.observacoes.trim() || asset.observacoes,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'movements', movementId), {
        tipo: input.tipo,
        dataHora: nowIso,
        bemId: asset.id,
        bemNumeroSerie: asset.numeroSerie,
        unidadeOrigemId: asset.unidadeId,
        unidadeDestinoId: destinoUnitId,
        unitScopeIds,
        responsavelRecebedorId: input.responsavelRecebedorId || null,
        responsavelRecebedorNome: nextResponsavelNome,
        responsavelRecebedorCargo: input.responsavelRecebedorCargo.trim(),
        registadoPorUid: actor.uid,
        registadoPorNome: actor.nome,
        docReferencia: input.docReferencia.trim(),
        observacoes: input.observacoes.trim(),
        estadoBemResultante: resultingStatus,
        createdAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'MOVEMENT_REGISTER',
        entidade: 'movements',
        entidadeId: movementId,
        unidadeId: asset.unidadeId,
        actor,
        resumo: `${input.tipo} · ${asset.numeroSerie} -> ${resultingStatus}`,
      });

      await batch.commit();
      return movementId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `movements/${movementId}`, services.auth);
    }
  },
};
