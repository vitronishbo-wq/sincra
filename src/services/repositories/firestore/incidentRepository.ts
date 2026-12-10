import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { normalizeProvinceId } from '../../../data/angolaGeography';
import type {
  ActorContext,
  CreateIncidentInput,
  IIncidentRepository,
  ProvinceId,
  RepositoryScope,
  SecurityIncident,
  SnapshotCallbacks,
  SyncMetadata,
  Unit,
  UpdateIncidentInput,
} from '../../../types';
import { isAuditorRole } from '../../../utils/masking';
import { isUnitWithinScope } from '../../../utils/permissions';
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

function mapIncidentDoc(id: string, data: DocumentData, syncMeta: SyncMetadata): SecurityIncident {
  return {
    id,
    titulo: String(data.titulo ?? ''),
    descricao: String(data.descricao ?? ''),
    categoria: data.categoria ?? 'OUTRO',
    severidade: data.severidade ?? 'MEDIA',
    estado: data.estado ?? 'ABERTO',
    unidadeId: String(data.unidadeId ?? ''),
    provinceId: normalizeProvinceId(String(data.provinceId ?? 'luanda')),
    unidadeAncestorIds: Array.isArray(data.unidadeAncestorIds)
      ? data.unidadeAncestorIds.map(String)
      : [String(data.unidadeId ?? '')],
    assetId: typeof data.assetId === 'string' && data.assetId.length > 0 ? data.assetId : null,
    triggeredLockdown: Boolean(data.triggeredLockdown),
    reportedByUid: String(data.reportedByUid ?? ''),
    reportedByNome: String(data.reportedByNome ?? ''),
    resolvedByUid:
      typeof data.resolvedByUid === 'string' && data.resolvedByUid.length > 0
        ? data.resolvedByUid
        : null,
    resolvedByNome:
      typeof data.resolvedByNome === 'string' && data.resolvedByNome.length > 0
        ? data.resolvedByNome
        : null,
    resolucaoNotas: String(data.resolucaoNotas ?? ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    syncMeta,
  };
}

export const firestoreIncidentRepository: IIncidentRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<SecurityIncident>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'incidents');
    const anchorId = scope.scopeUnitId ?? scope.unidadeId;

    const q =
      scope.scopeMode === 'NATIONAL'
        ? query(colRef, orderBy('createdAt', 'desc'))
        : scope.scopeMode === 'EXACT' || !anchorId
          ? query(colRef, where('unidadeId', '==', anchorId), orderBy('createdAt', 'desc'))
          : scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0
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

    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        cb.onData(snapshot.docs.map((d) => mapIncidentDoc(d.id, d.data(), extractSyncMetadata(d))));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'incidents', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async create(
    input: CreateIncidentInput,
    actor: ActorContext,
    unit?: Unit | null
  ): Promise<string> {
    if (isAuditorRole(actor.role)) {
      throw new Error('Perfil Auditor apenas permite consulta.');
    }

    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const resolvedUnit = unit ?? (await fetchUnitSnapshot(services.db, input.unidadeId));
    if (!resolvedUnit) {
      throw new Error('Unidade inválida para registo de incidente.');
    }
    if (!isUnitWithinScope(resolvedUnit, actor)) {
      throw new Error('A unidade seleccionada está fora da sua competência territorial.');
    }

    const isCentral = actor.role === 'ADMIN_NACIONAL' && actor.scopeMode === 'NATIONAL';
    const provinceId: ProvinceId = resolvedUnit.provinceId;
    const unidadeAncestorIds = buildUnitAncestorChain(resolvedUnit);
    const incidentId = generateDocId('inc');
    const batch = writeBatch(services.db);

    try {
      batch.set(doc(services.db, 'incidents', incidentId), {
        titulo: input.titulo.trim(),
        descricao: input.descricao.trim(),
        categoria: input.categoria,
        severidade: input.severidade,
        estado: 'ABERTO',
        unidadeId: resolvedUnit.id,
        provinceId,
        unidadeAncestorIds,
        assetId: input.assetId ?? null,
        triggeredLockdown: isCentral ? Boolean(input.triggeredLockdown) : false,
        reportedByUid: actor.uid,
        reportedByNome: actor.nome,
        resolvedByUid: null,
        resolvedByNome: null,
        resolucaoNotas: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'INCIDENT_CREATE',
        entidade: 'incidents',
        entidadeId: incidentId,
        unidadeId: resolvedUnit.id,
        provinceId,
        unidadeAncestorIds,
        actor,
        resumo: `Incidente [${input.severidade}]: ${input.titulo.trim()}`,
      });

      await batch.commit();
      return incidentId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `incidents/${incidentId}`, services.auth);
    }
  },

  async update(
    input: UpdateIncidentInput,
    actor: ActorContext,
    unit?: Unit | null
  ): Promise<void> {
    if (actor.role !== 'ADMIN_NACIONAL' || actor.scopeMode !== 'NATIONAL') {
      throw new Error('Apenas a Administração Central pode tratar ou encerrar incidentes.');
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Resolução de incidentes requer ligação ativa ao servidor.');
    }

    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const incRef = doc(services.db, 'incidents', input.id);
    const incSnap = await getDoc(incRef);
    if (!incSnap.exists()) {
      throw new Error('Incidente não encontrado.');
    }
    const existing = incSnap.data();
    const resolvedUnit =
      unit ?? (await fetchUnitSnapshot(services.db, String(existing.unidadeId ?? actor.unidadeId)));
    const provinceId: ProvinceId =
      resolvedUnit?.provinceId ?? normalizeProvinceId(String(existing.provinceId ?? 'luanda'));
    const unidadeAncestorIds = resolvedUnit
      ? buildUnitAncestorChain(resolvedUnit)
      : Array.isArray(existing.unidadeAncestorIds)
        ? existing.unidadeAncestorIds.map(String)
        : [String(existing.unidadeId)];

    const batch = writeBatch(services.db);

    try {
      batch.update(incRef, {
        estado: input.estado,
        severidade: input.severidade,
        triggeredLockdown: input.triggeredLockdown,
        resolvedByUid: input.estado === 'RESOLVIDO' ? actor.uid : null,
        resolvedByNome: input.estado === 'RESOLVIDO' ? actor.nome : null,
        resolucaoNotas: input.resolucaoNotas.trim(),
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'INCIDENT_UPDATE',
        entidade: 'incidents',
        entidadeId: input.id,
        unidadeId: String(existing.unidadeId ?? actor.unidadeId),
        provinceId,
        unidadeAncestorIds,
        actor,
        resumo: `Incidente ${input.id} -> ${input.estado} (${input.severidade})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `incidents/${input.id}`, services.auth);
    }
  },
};
