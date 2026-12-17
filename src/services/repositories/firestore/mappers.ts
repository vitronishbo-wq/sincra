import {
  Timestamp,
  doc,
  getDoc,
  serverTimestamp,
  type DocumentData,
  type Firestore,
  type QueryDocumentSnapshot,
  type WriteBatch,
} from 'firebase/firestore';
import { normalizeProvinceId, provinceIdToLegacyName } from '../../../data/angolaGeography';
import type {
  ActorContext,
  AuditAction,
  AuditLog,
  BranchType,
  ProvinceId,
  SyncMetadata,
  Unit,
} from '../../../types';
import {
  PROTECTED_PII_PLACEHOLDER,
  getPersonnelOperationalCodename,
  isAuditorRole,
} from '../../../utils/masking';
import { normalizeUnitCode } from '../../../utils/unitCode';
import {
  buildExtendedAncestorIdsForUnit,
  inferDefaultBranchType,
} from '../../../utils/unitTopology';

export function extractSyncMetadata(snap: QueryDocumentSnapshot<DocumentData>): SyncMetadata {
  const hasPendingWrites = snap.metadata.hasPendingWrites;
  const fromCache = snap.metadata.fromCache;
  return {
    hasPendingWrites,
    fromCache,
    syncStatus: hasPendingWrites ? 'Pendente' : 'Confirmado',
  };
}

export function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return new Date().toISOString();
}

export function generateDocId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function mapUnitData(
  id: string,
  data: DocumentData,
  syncMeta: SyncMetadata = { hasPendingWrites: false, fromCache: false, syncStatus: 'Confirmado' }
): Unit {
  const provinceId = normalizeProvinceId(
    typeof data.provinceId === 'string' ? data.provinceId : String(data.provincia ?? 'luanda')
  );
  const rawCoords = data.coordenadas as Record<string, unknown> | null | undefined;
  const coordenadas =
    rawCoords &&
    typeof rawCoords.latitude === 'number' &&
    typeof rawCoords.longitude === 'number'
      ? {
          latitude: rawCoords.latitude,
          longitude: rawCoords.longitude,
          verification:
            rawCoords.verification === 'VERIFIED'
              ? ('VERIFIED' as const)
              : ('PROVISIONAL' as const),
        }
      : null;

  const unidadeSuperiorId =
    typeof data.unidadeSuperiorId === 'string' && data.unidadeSuperiorId.length > 0
      ? data.unidadeSuperiorId
      : null;

  const tipoUnidade =
    data.tipoUnidade ?? (unidadeSuperiorId ? 'ESQUADRA' : 'COMANDO_PROVINCIAL');
  const branchType = inferDefaultBranchType(
    tipoUnidade,
    typeof data.branchType === 'string' ? (data.branchType as BranchType) : null
  );

  const rawJurisdiction =
    typeof data.jurisdictionCommandId === 'string' && data.jurisdictionCommandId.length > 0
      ? data.jurisdictionCommandId
      : typeof data.delegacaoMunicipalId === 'string' && data.delegacaoMunicipalId.length > 0
        ? data.delegacaoMunicipalId
        : tipoUnidade === 'ESQUADRA' && unidadeSuperiorId
          ? unidadeSuperiorId
          : null;

  const delegacaoMunicipalId =
    typeof data.delegacaoMunicipalId === 'string' && data.delegacaoMunicipalId.length > 0
      ? data.delegacaoMunicipalId
      : rawJurisdiction;

  const unitCode =
    typeof data.unitCode === 'string' && data.unitCode.trim().length > 0
      ? normalizeUnitCode(data.unitCode)
      : undefined;

  const needsTerritorialMigration =
    !unitCode ||
    !data.provinceId ||
    !data.tipoUnidade ||
    !Array.isArray(data.ancestorIds) ||
    (Boolean(unidadeSuperiorId) && (!Array.isArray(data.ancestorIds) || data.ancestorIds.length === 0));

  return {
    id,
    nome: String(data.nome ?? ''),
    codigo: String(data.codigo ?? ''),
    unitCode,
    provincia: provinceIdToLegacyName(provinceId),
    provinceId,
    tipoUnidade,
    branchType,
    municipalityId:
      typeof data.municipalityId === 'string' && data.municipalityId.length > 0
        ? data.municipalityId
        : null,
    communeId:
      typeof data.communeId === 'string' && data.communeId.length > 0
        ? data.communeId
        : null,
    unidadeSuperiorId,
    ancestorIds: Array.isArray(data.ancestorIds) ? data.ancestorIds.map(String) : [],
    jurisdictionCommandId: rawJurisdiction,
    delegacaoMunicipalId,
    coordenadas,
    estado: data.estado === 'Inativa' ? 'Inativa' : 'Ativa',
    needsTerritorialMigration,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    syncMeta,
  };
}

export async function fetchUnitSnapshot(db: Firestore, unitId: string): Promise<Unit | null> {
  const snap = await getDoc(doc(db, 'units', unitId));
  if (!snap.exists()) return null;
  return mapUnitData(snap.id, snap.data(), {
    hasPendingWrites: snap.metadata.hasPendingWrites,
    fromCache: snap.metadata.fromCache,
    syncStatus: snap.metadata.hasPendingWrites ? 'Pendente' : 'Confirmado',
  });
}

export function buildUnitAncestorChain(
  unit:
    | Pick<Unit, 'id' | 'ancestorIds' | 'jurisdictionCommandId' | 'delegacaoMunicipalId'>
    | null
    | undefined
): string[] {
  return buildExtendedAncestorIdsForUnit(unit);
}

export function appendPiiRecordToBatch(
  db: Firestore,
  batch: WriteBatch,
  params: {
    entityType: 'inventory' | 'movements' | 'audit_logs';
    entityId: string;
    unidadeId: string;
    provinceId: ProvinceId;
    unidadeAncestorIds: string[];
    responsavelNome?: string;
    responsavelCargo?: string;
    registadoPorNome?: string;
    actorNome?: string;
  }
): string {
  const piiId = `pii_${params.entityType}_${params.entityId}`;
  batch.set(doc(db, 'pii_records', piiId), {
    entityType: params.entityType,
    entityId: params.entityId,
    unidadeId: params.unidadeId,
    provinceId: params.provinceId,
    unidadeAncestorIds: params.unidadeAncestorIds,
    responsavelNome: params.responsavelNome ?? '',
    responsavelCargo: params.responsavelCargo ?? '',
    registadoPorNome: params.registadoPorNome ?? '',
    actorNome: params.actorNome ?? '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return piiId;
}

export function appendAuditToBatch(
  db: Firestore,
  batch: WriteBatch,
  params: {
    acao: AuditAction;
    entidade: AuditLog['entidade'];
    entidadeId: string;
    unidadeId: string;
    provinceId?: ProvinceId;
    unidadeAncestorIds?: string[];
    actor: ActorContext;
    resumo: string;
    canViewPii?: boolean;
  }
): string {
  const logId = generateDocId('log');
  const nowIso = new Date().toISOString();
  const provinceId: ProvinceId =
    params.provinceId ?? params.actor.provinceIds[0] ?? 'luanda';
  const unidadeAncestorIds = Array.from(
    new Set([...(params.unidadeAncestorIds ?? []), params.unidadeId])
  );
  const canStoreActorPii = params.canViewPii !== false && !isAuditorRole(params.actor.role);

  // Separação documental de PII: audit_logs guarda apenas referência institucional;
  // o nome real do utilizador fica isolado em /pii_records (negado aos Auditores).
  batch.set(doc(db, 'audit_logs', logId), {
    acao: params.acao,
    entidade: params.entidade,
    entidadeId: params.entidadeId,
    unidadeId: params.unidadeId,
    provinceId,
    unidadeAncestorIds,
    actorUid: params.actor.uid,
    actorNome: PROTECTED_PII_PLACEHOLDER,
    actorRole: params.actor.role,
    piiProtected: true,
    resumo: params.resumo.slice(0, 300),
    dataHora: nowIso,
    createdAt: serverTimestamp(),
  });

  appendPiiRecordToBatch(db, batch, {
    entityType: 'audit_logs',
    entityId: logId,
    unidadeId: params.unidadeId,
    provinceId,
    unidadeAncestorIds,
    actorNome: canStoreActorPii
      ? params.actor.nome
      : getPersonnelOperationalCodename(params.actor.uid),
  });

  return logId;
}
