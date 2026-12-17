import {
  collection,
  doc,
  getDoc,
  getDocs,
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
  BranchType,
  CreateIncidentInput,
  IIncidentRepository,
  IncidentRouting,
  ProvinceId,
  RepositoryScope,
  SecurityIncident,
  SnapshotCallbacks,
  SyncMetadata,
  TechnicalKnowledgeStatus,
  Unit,
  UpdateIncidentInput,
} from '../../../types';
import { isAuditorRole } from '../../../utils/masking';
import { isUnitWithinScope } from '../../../utils/permissions';
import { inferDefaultBranchType } from '../../../utils/unitTopology';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import {
  appendAuditToBatch,
  buildUnitAncestorChain,
  extractSyncMetadata,
  fetchUnitSnapshot,
  generateDocId,
  mapUnitData,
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
    primaryDiligenceUnitId:
      typeof data.primaryDiligenceUnitId === 'string' && data.primaryDiligenceUnitId.length > 0
        ? data.primaryDiligenceUnitId
        : null,
    technicalKnowledgeUnitId:
      typeof data.technicalKnowledgeUnitId === 'string' && data.technicalKnowledgeUnitId.length > 0
        ? data.technicalKnowledgeUnitId
        : null,
    technicalKnowledgeStatus:
      typeof data.technicalKnowledgeStatus === 'string'
        ? (data.technicalKnowledgeStatus as TechnicalKnowledgeStatus)
        : undefined,
    unitBranchType:
      typeof data.unitBranchType === 'string' ? (data.unitBranchType as BranchType) : null,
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

function mapIncidentRoutingDoc(
  id: string,
  data: DocumentData,
  syncMeta: SyncMetadata
): IncidentRouting {
  return {
    id,
    incidentId: String(data.incidentId ?? id),
    categoria: data.categoria ?? 'EXTRAVIO',
    severidade: data.severidade ?? 'ALTA',
    estado: data.estado ?? 'ABERTO',
    sourceUnitId: String(data.sourceUnitId ?? ''),
    provinceId: normalizeProvinceId(String(data.provinceId ?? 'luanda')),
    branchType: (typeof data.branchType === 'string' ? data.branchType : 'OUTRO') as BranchType,
    primaryDiligenceUnitId: String(data.primaryDiligenceUnitId ?? ''),
    technicalKnowledgeUnitId:
      typeof data.technicalKnowledgeUnitId === 'string' && data.technicalKnowledgeUnitId.length > 0
        ? data.technicalKnowledgeUnitId
        : null,
    technicalKnowledgeStatus:
      (data.technicalKnowledgeStatus as TechnicalKnowledgeStatus) ?? 'PENDENTE_DIRECCAO',
    requiresCentralSupervision: Boolean(data.requiresCentralSupervision ?? true),
    createdByUid: String(data.createdByUid ?? ''),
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

  subscribeRoutings(scope: RepositoryScope, cb: SnapshotCallbacks<IncidentRouting>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'incident_routings');
    const anchorId = scope.scopeUnitId ?? scope.unidadeId;

    if (scope.scopeMode === 'NATIONAL') {
      return onSnapshot(
        query(colRef, orderBy('createdAt', 'desc')),
        { includeMetadataChanges: true },
        (snapshot) => {
          cb.onData(
            snapshot.docs.map((d) => mapIncidentRoutingDoc(d.id, d.data(), extractSyncMetadata(d)))
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'incident_routings', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    if (scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0) {
      return onSnapshot(
        query(
          colRef,
          where('provinceId', 'in', scope.provinceIds.slice(0, 10)),
          orderBy('createdAt', 'desc')
        ),
        { includeMetadataChanges: true },
        (snapshot) => {
          cb.onData(
            snapshot.docs.map((d) => mapIncidentRoutingDoc(d.id, d.data(), extractSyncMetadata(d)))
          );
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'incident_routings', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    if (!anchorId) {
      cb.onData([]);
      return () => {};
    }

    let disposed = false;
    let fatalEmitted = false;
    let bySource: IncidentRouting[] = [];
    let byPrimary: IncidentRouting[] = [];
    let byTech: IncidentRouting[] = [];
    let unsubSource = () => {};
    let unsubPrimary = () => {};
    let unsubTech = () => {};

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      unsubSource();
      unsubPrimary();
      unsubTech();
    };

    const emitMerged = () => {
      if (disposed) return;
      const merged = new Map<string, IncidentRouting>();
      for (const r of bySource) merged.set(r.id, r);
      for (const r of byPrimary) merged.set(r.id, r);
      for (const r of byTech) merged.set(r.id, r);
      cb.onData(Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    };

    const onErr = (error: unknown) => {
      if (disposed || fatalEmitted) return;
      fatalEmitted = true;
      cleanup();
      try {
        handleFirestoreError(error, OperationType.LIST, 'incident_routings', services.auth);
      } catch (wrapped) {
        cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    };

    unsubSource = onSnapshot(
      query(colRef, where('sourceUnitId', '==', anchorId), orderBy('createdAt', 'desc')),
      { includeMetadataChanges: true },
      (s) => {
        bySource = s.docs.map((d) => mapIncidentRoutingDoc(d.id, d.data(), extractSyncMetadata(d)));
        emitMerged();
      },
      onErr
    );
    unsubPrimary = onSnapshot(
      query(colRef, where('primaryDiligenceUnitId', '==', anchorId), orderBy('createdAt', 'desc')),
      { includeMetadataChanges: true },
      (s) => {
        byPrimary = s.docs.map((d) => mapIncidentRoutingDoc(d.id, d.data(), extractSyncMetadata(d)));
        emitMerged();
      },
      onErr
    );
    unsubTech = onSnapshot(
      query(
        colRef,
        where('technicalKnowledgeUnitId', '==', anchorId),
        orderBy('createdAt', 'desc')
      ),
      { includeMetadataChanges: true },
      (s) => {
        byTech = s.docs.map((d) => mapIncidentRoutingDoc(d.id, d.data(), extractSyncMetadata(d)));
        emitMerged();
      },
      onErr
    );

    return cleanup;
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
    const branchType = inferDefaultBranchType(resolvedUnit.tipoUnidade, resolvedUnit.branchType);
    const isLossOrTheft = input.categoria === 'EXTRAVIO' || input.categoria === 'ROUBO';

    // 1.ª Diligência Operacional: Delegação / Comando Municipal da área territorial
    const primaryDiligenceUnitId =
      resolvedUnit.delegacaoMunicipalId ??
      resolvedUnit.jurisdictionCommandId ??
      (resolvedUnit.tipoUnidade === 'COMANDO_MUNICIPAL'
        ? resolvedUnit.id
        : resolvedUnit.tipoUnidade === 'ESQUADRA' && resolvedUnit.unidadeSuperiorId
          ? resolvedUnit.unidadeSuperiorId
          : resolvedUnit.id);

    // Conhecimento Técnico (leitura): única Direcção Provincial activa do mesmo ramo na província
    let technicalKnowledgeUnitId: string | null = null;
    let technicalKnowledgeStatus: TechnicalKnowledgeStatus = 'NAO_APLICAVEL';

    if (isLossOrTheft) {
      const dirSnap = await getDocs(
        query(
          collection(services.db, 'units'),
          where('provinceId', '==', provinceId),
          where('tipoUnidade', '==', 'DIRECCAO_PROVINCIAL')
        )
      );
      const matchingDir = dirSnap.docs
        .map((d) => mapUnitData(d.id, d.data(), extractSyncMetadata(d)))
        .find((u) => u.estado === 'Ativa' && u.branchType === branchType);

      if (matchingDir) {
        technicalKnowledgeUnitId = matchingDir.id;
        technicalKnowledgeStatus = 'ENCAMINHADO';
      } else {
        technicalKnowledgeUnitId = null;
        technicalKnowledgeStatus = 'PENDENTE_DIRECCAO';
      }
    }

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
        primaryDiligenceUnitId: isLossOrTheft ? primaryDiligenceUnitId : null,
        technicalKnowledgeUnitId,
        technicalKnowledgeStatus,
        unitBranchType: branchType,
        reportedByUid: actor.uid,
        reportedByNome: actor.nome,
        resolvedByUid: null,
        resolvedByNome: null,
        resolucaoNotas: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (isLossOrTheft) {
        // ID determinístico = incidentId -> encaminhamento idempotente sem duplicações
        batch.set(doc(services.db, 'incident_routings', incidentId), {
          incidentId,
          categoria: input.categoria,
          severidade: input.severidade,
          estado: 'ABERTO',
          sourceUnitId: resolvedUnit.id,
          provinceId,
          branchType,
          primaryDiligenceUnitId,
          technicalKnowledgeUnitId,
          technicalKnowledgeStatus,
          requiresCentralSupervision: true,
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      appendAuditToBatch(services.db, batch, {
        acao: 'INCIDENT_CREATE',
        entidade: 'incidents',
        entidadeId: incidentId,
        unidadeId: resolvedUnit.id,
        provinceId,
        unidadeAncestorIds,
        actor,
        resumo: `Incidente [${input.categoria} · ${input.severidade}]: ${input.titulo.trim()}`,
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

    const routingRef = doc(services.db, 'incident_routings', input.id);
    const routingSnap = await getDoc(routingRef);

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

      if (routingSnap.exists()) {
        batch.update(routingRef, {
          estado: input.estado,
          severidade: input.severidade,
          updatedAt: serverTimestamp(),
        });
      }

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
