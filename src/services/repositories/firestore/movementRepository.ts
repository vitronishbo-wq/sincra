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
  Asset,
  CreateMovementInput,
  IMovementRepository,
  Movement,
  ProvinceId,
  RepositoryScope,
  SecurityPolicy,
  SnapshotCallbacks,
  SyncMetadata,
  Unit,
} from '../../../types';
import {
  PROTECTED_PII_PLACEHOLDER,
  containsExplicitNipPattern,
  getPersonnelOperationalCodename,
  isAuditorRole,
  isSafeNonCivilCustodianLabel,
} from '../../../utils/masking';
import {
  canRegisterMovement,
  canTransitionAssetStatus,
  evaluateEffectiveCapabilities,
  resolveResultingAssetStatus,
} from '../../../utils/permissions';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import {
  enqueueContingencyEntry,
  markContingencyRejected,
  removeSyncedContingencyEntry,
} from '../../offline/contingencyQueue';
import {
  appendAuditToBatch,
  appendPiiRecordToBatch,
  buildUnitAncestorChain,
  extractSyncMetadata,
  fetchUnitSnapshot,
  generateDocId,
  timestampToIso,
} from './mappers';

function mapMovementDoc(id: string, data: DocumentData, syncMeta: SyncMetadata): Movement {
  return {
    id,
    tipo: data.tipo,
    dataHora: String(data.dataHora ?? ''),
    bemId: String(data.bemId ?? ''),
    bemNumeroSerie: String(data.bemNumeroSerie ?? ''),
    unidadeOrigemId: String(data.unidadeOrigemId ?? ''),
    unidadeDestinoId: String(data.unidadeDestinoId ?? ''),
    unitScopeIds: Array.isArray(data.unitScopeIds) ? data.unitScopeIds.map(String) : undefined,
    provinceScopeIds: Array.isArray(data.provinceScopeIds)
      ? (data.provinceScopeIds.map(String) as ProvinceId[])
      : undefined,
    ancestorScopeIds: Array.isArray(data.ancestorScopeIds)
      ? data.ancestorScopeIds.map(String)
      : undefined,
    responsavelRecebedorId: data.responsavelRecebedorId ?? null,
    responsavelRecebedorNome: String(data.responsavelRecebedorNome ?? ''),
    responsavelRecebedorCargo: String(data.responsavelRecebedorCargo ?? ''),
    registadoPorUid: String(data.registadoPorUid ?? ''),
    registadoPorNome: String(data.registadoPorNome ?? ''),
    piiProtected: Boolean(data.piiProtected),
    docReferencia: String(data.docReferencia ?? ''),
    observacoes: String(data.observacoes ?? ''),
    estadoBemResultante: data.estadoBemResultante,
    createdAt: timestampToIso(data.createdAt),
    syncMeta,
  };
}

export const firestoreMovementRepository: IMovementRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Movement>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'movements');
    const anchorId = scope.scopeUnitId ?? scope.unidadeId;

    if (scope.scopeMode === 'NATIONAL') {
      const q = query(colRef, orderBy('createdAt', 'desc'));
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => {
          cb.onData(
            snapshot.docs.map((d) => mapMovementDoc(d.id, d.data(), extractSyncMetadata(d)))
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'movements', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    let disposed = false;
    let fatalEmitted = false;
    let primaryItems: Movement[] = [];
    let legacyOriginItems: Movement[] = [];
    let legacyDestItems: Movement[] = [];
    let unsubPrimary = () => {};
    let unsubLegacyOrig = () => {};
    let unsubLegacyDest = () => {};

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      unsubPrimary();
      unsubLegacyOrig();
      unsubLegacyDest();
    };

    const emitMerged = () => {
      if (disposed) return;
      const map = new Map<string, Movement>();
      for (const m of legacyOriginItems) map.set(m.id, m);
      for (const m of legacyDestItems) map.set(m.id, m);
      for (const m of primaryItems) map.set(m.id, m);
      cb.onData(
        Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      );
    };

    const primaryQuery =
      scope.scopeMode === 'EXACT' || !anchorId
        ? query(
            colRef,
            where('unitScopeIds', 'array-contains', anchorId),
            orderBy('createdAt', 'desc')
          )
        : scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0
          ? query(
              colRef,
              where('provinceScopeIds', 'array-contains-any', scope.provinceIds.slice(0, 10)),
              orderBy('createdAt', 'desc')
            )
          : query(
              colRef,
              where('ancestorScopeIds', 'array-contains', anchorId),
              orderBy('createdAt', 'desc')
            );

    const onErr = (error: unknown) => {
      if (disposed || fatalEmitted) return;
      fatalEmitted = true;
      cleanup();
      try {
        handleFirestoreError(error, OperationType.LIST, 'movements', services.auth);
      } catch (wrapped) {
        cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    };

    unsubPrimary = onSnapshot(
      primaryQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        primaryItems = snapshot.docs.map((d) =>
          mapMovementDoc(d.id, d.data(), extractSyncMetadata(d))
        );
        emitMerged();
      },
      onErr
    );

    unsubLegacyOrig = anchorId
      ? onSnapshot(
          query(colRef, where('unidadeOrigemId', '==', anchorId)),
          { includeMetadataChanges: true },
          (snapshot) => {
            legacyOriginItems = snapshot.docs.map((d) =>
              mapMovementDoc(d.id, d.data(), extractSyncMetadata(d))
            );
            emitMerged();
          },
          onErr
        )
      : () => {};

    unsubLegacyDest = anchorId
      ? onSnapshot(
          query(colRef, where('unidadeDestinoId', '==', anchorId)),
          { includeMetadataChanges: true },
          (snapshot) => {
            legacyDestItems = snapshot.docs.map((d) =>
              mapMovementDoc(d.id, d.data(), extractSyncMetadata(d))
            );
            emitMerged();
          },
          onErr
        )
      : () => {};

    return cleanup;
  },

  async registerMovement(
    input: CreateMovementInput,
    asset: Asset,
    actor: ActorContext,
    isOnline: boolean,
    originUnit?: Unit | null,
    destUnit?: Unit | null,
    policies?: SecurityPolicy[]
  ): Promise<string> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const destinoUnitId = input.tipo === 'Transferência' ? input.unidadeDestinoId : asset.unidadeId;
    const resolvedOrigin = originUnit ?? (await fetchUnitSnapshot(services.db, asset.unidadeId));
    const resolvedDest =
      destinoUnitId === asset.unidadeId
        ? resolvedOrigin
        : destUnit ?? (await fetchUnitSnapshot(services.db, destinoUnitId));

    const perm = canRegisterMovement(
      actor,
      input.tipo,
      isOnline,
      resolvedOrigin ?? asset.unidadeId,
      resolvedDest ?? destinoUnitId,
      policies
    );
    if (!perm.allowed) {
      throw new Error(perm.reason ?? 'Movimento não autorizado.');
    }

    const resolvedPolicies = policies ?? [];
    const origCaps = evaluateEffectiveCapabilities(
      actor,
      resolvedOrigin ?? { unitId: asset.unidadeId, provinceId: asset.provinceId ?? null },
      resolvedPolicies
    );

    if (input.tipo === 'Abate') {
      if (origCaps.effectiveLevel < 4 || !origCaps.requireDualCheckAbate) {
        throw new Error(
          'Abate exige política explícita de Nível 4 com dupla verificação obrigatória no sector.'
        );
      }
      if (input.docReferencia.trim().length < 4) {
        throw new Error(
          'Abate exige documento/guia formal de autorização (mínimo 4 caracteres) pela política do sector.'
        );
      }
    }

    const trans = canTransitionAssetStatus(asset.estado, input.tipo);
    if (!trans.allowed) {
      throw new Error(trans.reason ?? 'Transição de estado inválida.');
    }

    const originProvince: ProvinceId =
      resolvedOrigin?.provinceId ?? asset.provinceId ?? actor.provinceIds[0] ?? 'luanda';
    const destProvince: ProvinceId = resolvedDest?.provinceId ?? originProvince;
    const originAncestors = resolvedOrigin
      ? buildUnitAncestorChain(resolvedOrigin)
      : [asset.unidadeId];
    const destAncestors = resolvedDest
      ? buildUnitAncestorChain(resolvedDest)
      : [destinoUnitId];

    const unitScopeIds = Array.from(new Set([asset.unidadeId, destinoUnitId]));
    const provinceScopeIds = Array.from(new Set([originProvince, destProvince]));
    const ancestorScopeIds = Array.from(new Set([...originAncestors, ...destAncestors]));

    const movementId = generateDocId('mov');
    const nowIso = new Date().toISOString();
    const resultingStatus = resolveResultingAssetStatus(input.tipo);

    const canHandlePii = origCaps.canViewPii && !isAuditorRole(actor.role);
    if (
      !canHandlePii &&
      (containsExplicitNipPattern(input.docReferencia) ||
        containsExplicitNipPattern(input.observacoes))
    ) {
      throw new Error(
        'Sigilo PII activo: guia ou observações não podem conter NIP ou matrícula civil.'
      );
    }
    if (
      !canHandlePii &&
      resultingStatus !== 'Em Arrecadação' &&
      resultingStatus !== 'Abatido' &&
      input.tipo !== 'Transferência' &&
      !input.responsavelRecebedorId &&
      !isSafeNonCivilCustodianLabel(input.responsavelRecebedorNome)
    ) {
      throw new Error(
        'Sigilo PII activo: seleccione uma referência operacional (OP-...) em vez de nome civil.'
      );
    }

    const nextResponsavelId =
      resultingStatus === 'Em Arrecadação' || resultingStatus === 'Abatido'
        ? null
        : input.responsavelRecebedorId || asset.responsavelAtualId || null;

    const realResponsavelNome =
      resultingStatus === 'Em Arrecadação'
        ? 'Arrecadação'
        : resultingStatus === 'Abatido'
          ? 'Abatido'
          : !canHandlePii
            ? nextResponsavelId
              ? getPersonnelOperationalCodename(nextResponsavelId)
              : 'Atribuído (OP-Sigilo)'
            : input.responsavelRecebedorNome.trim() || asset.responsavelAtualNome || 'Atribuído';

    const realResponsavelCargo = canHandlePii ? input.responsavelRecebedorCargo.trim() : '';
    const realActorNome = canHandlePii ? actor.nome : getPersonnelOperationalCodename(actor.uid);

    const publicResponsavelNome =
      resultingStatus === 'Em Arrecadação'
        ? 'Arrecadação'
        : resultingStatus === 'Abatido'
          ? 'Abatido'
          : PROTECTED_PII_PLACEHOLDER;

    const publicCargoLabel = realResponsavelCargo ? 'Cargo Protegido' : '';

    const batch = writeBatch(services.db);

    try {
      batch.update(doc(services.db, 'inventory', asset.id), {
        unidadeId: destinoUnitId,
        provinceId: destProvince,
        unidadeAncestorIds: destAncestors,
        responsavelAtualId: nextResponsavelId,
        responsavelAtualNome: publicResponsavelNome,
        piiProtected: true,
        estado: resultingStatus,
        observacoes: input.observacoes.trim() || asset.observacoes,
        updatedAt: serverTimestamp(),
      });

      const custodianChanged = Boolean(
        nextResponsavelId && nextResponsavelId !== asset.responsavelAtualId
      );
      const preserveAssetPii =
        resultingStatus !== 'Em Arrecadação' &&
        resultingStatus !== 'Abatido' &&
        Boolean(asset.piiProtected) &&
        !custodianChanged &&
        (!canHandlePii || isSafeNonCivilCustodianLabel(input.responsavelRecebedorNome));

      if (preserveAssetPii) {
        batch.update(doc(services.db, 'pii_records', `pii_inventory_${asset.id}`), {
          unidadeId: destinoUnitId,
          provinceId: destProvince,
          unidadeAncestorIds: destAncestors,
          updatedAt: serverTimestamp(),
        });
      } else {
        appendPiiRecordToBatch(services.db, batch, {
          entityType: 'inventory',
          entityId: asset.id,
          unidadeId: destinoUnitId,
          provinceId: destProvince,
          unidadeAncestorIds: destAncestors,
          responsavelNome: realResponsavelNome,
        });
      }

      batch.set(doc(services.db, 'movements', movementId), {
        tipo: input.tipo,
        dataHora: nowIso,
        bemId: asset.id,
        bemNumeroSerie: asset.numeroSerie,
        unidadeOrigemId: asset.unidadeId,
        unidadeDestinoId: destinoUnitId,
        unitScopeIds,
        provinceScopeIds,
        ancestorScopeIds,
        responsavelRecebedorId: nextResponsavelId,
        responsavelRecebedorNome: publicResponsavelNome,
        responsavelRecebedorCargo: publicCargoLabel,
        registadoPorUid: actor.uid,
        registadoPorNome: PROTECTED_PII_PLACEHOLDER,
        piiProtected: true,
        docReferencia: input.docReferencia.trim(),
        observacoes: input.observacoes.trim(),
        estadoBemResultante: resultingStatus,
        createdAt: serverTimestamp(),
      });

      appendPiiRecordToBatch(services.db, batch, {
        entityType: 'movements',
        entityId: movementId,
        unidadeId: asset.unidadeId,
        provinceId: originProvince,
        unidadeAncestorIds: ancestorScopeIds,
        responsavelNome: realResponsavelNome,
        responsavelCargo: realResponsavelCargo,
        registadoPorNome: realActorNome,
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'MOVEMENT_REGISTER',
        entidade: 'movements',
        entidadeId: movementId,
        unidadeId: asset.unidadeId,
        provinceId: originProvince,
        unidadeAncestorIds: ancestorScopeIds,
        actor,
        resumo: `${input.tipo} · ${asset.numeroSerie} -> ${resultingStatus}`,
      });

      enqueueContingencyEntry({
        id: movementId,
        uid: actor.uid,
        unidadeOrigem: asset.unidadeId,
        timestamp: nowIso,
        payload: {
          kind: 'MOVEMENT',
          tipo: input.tipo,
          bemId: asset.id,
          bemNumeroSerie: asset.numeroSerie,
          unidadeDestinoId: destinoUnitId,
          responsavelRecebedorId: nextResponsavelId,
          docReferencia: input.docReferencia.trim(),
          observacoes: input.observacoes.trim(),
          estadoBemResultante: resultingStatus,
        },
        status: isOnline ? 'PENDING_SYNC' : 'PRESERVED_UNSYNCED',
        motivoRejeicao: null,
      });

      const commitPromise = batch.commit();

      if (!isOnline) {
        void commitPromise
          .then(() => {
            removeSyncedContingencyEntry(actor.uid, movementId);
          })
          .catch((offlineErr) => {
            const msg = offlineErr instanceof Error ? offlineErr.message : String(offlineErr);
            const isPerm =
              msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions');
            if (isPerm) {
              markContingencyRejected(
                actor.uid,
                movementId,
                'REJECTED_LOCKDOWN',
                'Rejeitado pelo servidor após reconexão (Lockdown ou restrição de política).'
              );
            }
          });
        return movementId;
      }

      await commitPromise;
      removeSyncedContingencyEntry(actor.uid, movementId);
      return movementId;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        markContingencyRejected(
          actor.uid,
          movementId,
          origCaps.isLockdown ? 'REJECTED_LOCKDOWN' : 'REJECTED_POLICY',
          origCaps.isLockdown
            ? `Bloqueado por Lockdown: ${origCaps.lockdownReason}`
            : 'Operação rejeitada pelas regras de segurança ou política do sector.'
        );
      }
      handleFirestoreError(error, OperationType.WRITE, `movements/${movementId}`, services.auth);
    }
  },
};
