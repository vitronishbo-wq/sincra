import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { normalizeProvinceId } from '../../../data/angolaGeography';
import type {
  ActorContext,
  AuditAction,
  ISecurityPolicyRepository,
  SecurityLevel,
  SecurityPolicy,
  SnapshotCallbacks,
  SyncMetadata,
  UpsertSecurityPolicyInput,
} from '../../../types';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import {
  appendAuditToBatch,
  buildUnitAncestorChain,
  extractSyncMetadata,
  fetchUnitSnapshot,
  timestampToIso,
} from './mappers';

export function mapPolicyDoc(
  id: string,
  data: DocumentData,
  syncMeta: SyncMetadata
): SecurityPolicy {
  const rawLevel = data.level;
  const levelValid =
    typeof rawLevel === 'number' &&
    Number.isInteger(rawLevel) &&
    (rawLevel === 1 || rawLevel === 2 || rawLevel === 3 || rawLevel === 4);
  const targetTypeValid = data.targetType === 'PROVINCE' || data.targetType === 'UNIT';
  const booleansValid =
    typeof data.lockdown === 'boolean' &&
    typeof data.allowOfflineMovements === 'boolean' &&
    typeof data.allowCrossUnitTransfers === 'boolean' &&
    typeof data.allowCsvExport === 'boolean' &&
    typeof data.allowPiiView === 'boolean' &&
    typeof data.requireDualCheckAbate === 'boolean';
  const dualCheckLevel4Valid = rawLevel !== 4 || data.requireDualCheckAbate === true;

  if (!levelValid || !targetTypeValid || !booleansValid || !dualCheckLevel4Valid) {
    const reasons: string[] = [];
    if (!levelValid) reasons.push(`nível inválido (${String(rawLevel)})`);
    if (!targetTypeValid) reasons.push(`âmbito inválido (${String(data.targetType)})`);
    if (!booleansValid) reasons.push('parâmetros booleanos em falta ou corrompidos');
    if (!dualCheckLevel4Valid) reasons.push('dupla verificação obrigatória desativada em Nível 4');

    return {
      id,
      targetType: data.targetType === 'PROVINCE' ? 'PROVINCE' : 'UNIT',
      targetId: String(data.targetId ?? id.replace(/^(prov_|unit_)/, '')),
      targetName: String(data.targetName ?? id),
      provinceId: normalizeProvinceId(String(data.provinceId ?? 'luanda')),
      level: 1,
      lockdown: Boolean(data.lockdown),
      lockdownReason: String(data.lockdownReason ?? ''),
      allowOfflineMovements: false,
      allowCrossUnitTransfers: false,
      allowCsvExport: false,
      allowPiiView: false,
      requireDualCheckAbate: true,
      maxAssignableRole: 'OPERADOR',
      updatedByUid: String(data.updatedByUid ?? ''),
      updatedByNome: String(data.updatedByNome ?? ''),
      lastAuditLogId: typeof data.lastAuditLogId === 'string' ? data.lastAuditLogId : undefined,
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
      syncMeta,
      invalidPolicy: true,
      invalidReason: `Política corrompida (${reasons.join('; ')}). Contenção fail-closed aplicada.`,
    };
  }

  const level = rawLevel as SecurityLevel;
  return {
    id,
    targetType: data.targetType,
    targetId: String(data.targetId ?? ''),
    targetName: String(data.targetName ?? ''),
    provinceId: normalizeProvinceId(String(data.provinceId ?? 'luanda')),
    level,
    lockdown: data.lockdown,
    lockdownReason: String(data.lockdownReason ?? ''),
    allowOfflineMovements: data.allowOfflineMovements,
    allowCrossUnitTransfers: data.allowCrossUnitTransfers,
    allowCsvExport: data.allowCsvExport,
    allowPiiView: data.allowPiiView,
    requireDualCheckAbate: data.requireDualCheckAbate,
    maxAssignableRole: data.maxAssignableRole ?? 'OPERADOR',
    updatedByUid: String(data.updatedByUid ?? ''),
    updatedByNome: String(data.updatedByNome ?? ''),
    lastAuditLogId: typeof data.lastAuditLogId === 'string' ? data.lastAuditLogId : undefined,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    syncMeta,
    invalidPolicy: false,
  };
}

export const firestoreSecurityPolicyRepository: ISecurityPolicyRepository = {
  subscribeAll(cb: SnapshotCallbacks<SecurityPolicy>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const q = query(collection(services.db, 'security_policies'), orderBy('updatedAt', 'desc'));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        cb.onData(snapshot.docs.map((d) => mapPolicyDoc(d.id, d.data(), extractSyncMetadata(d))));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'security_policies', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async upsertPolicy(input: UpsertSecurityPolicyInput, actor: ActorContext): Promise<string> {
    if (actor.role !== 'ADMIN_NACIONAL' || actor.scopeMode !== 'NATIONAL') {
      throw new Error('Apenas o Administrador Nacional pode definir políticas de segurança.');
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Alteração de política de segurança ou lockdown requer ligação ativa.');
    }
    if (input.lockdown && input.lockdownReason.trim().length < 3) {
      throw new Error('Indique o motivo formal do lockdown (mínimo 3 caracteres).');
    }

    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const policyId =
      input.targetType === 'PROVINCE' ? `prov_${input.targetId}` : `unit_${input.targetId}`;
    const policyRef = doc(services.db, 'security_policies', policyId);

    const existingSnap = await getDoc(policyRef);
    const wasLocked = existingSnap.exists() ? Boolean(existingSnap.data().lockdown) : false;

    const acao: AuditAction =
      !wasLocked && input.lockdown
        ? 'SECTOR_LOCKDOWN'
        : wasLocked && !input.lockdown
          ? 'SECTOR_UNLOCK'
          : 'POLICY_UPDATE';

    let auditUnitId = actor.unidadeId;
    let auditProvinceId = input.provinceId;
    let auditAncestors = [actor.unidadeId];

    if (input.targetType === 'UNIT') {
      const targetUnit = await fetchUnitSnapshot(services.db, input.targetId);
      if (!targetUnit) {
        throw new Error('Unidade alvo não encontrada para aplicação da política.');
      }
      auditUnitId = targetUnit.id;
      auditProvinceId = targetUnit.provinceId;
      auditAncestors = buildUnitAncestorChain(targetUnit);
    }

    const batch = writeBatch(services.db);

    try {
      const statusLabel = input.lockdown
        ? `LOCKDOWN ATIVO (${input.lockdownReason.trim()})`
        : `Nível ${input.level}`;
      const auditLogId = appendAuditToBatch(services.db, batch, {
        acao,
        entidade: 'security_policies',
        entidadeId: policyId,
        unidadeId: auditUnitId,
        provinceId: auditProvinceId,
        unidadeAncestorIds: auditAncestors,
        actor,
        resumo: `${input.targetName} -> ${statusLabel}`,
      });

      const payload = {
        targetType: input.targetType,
        targetId: input.targetId,
        targetName: input.targetName.trim(),
        provinceId: auditProvinceId,
        level: input.level,
        lockdown: input.lockdown,
        lockdownReason: input.lockdownReason.trim(),
        allowOfflineMovements: input.lockdown ? false : input.allowOfflineMovements,
        allowCrossUnitTransfers: input.lockdown ? false : input.allowCrossUnitTransfers,
        allowCsvExport: input.lockdown ? false : input.allowCsvExport,
        allowPiiView: input.lockdown ? false : input.allowPiiView,
        requireDualCheckAbate: input.level >= 4 ? true : input.requireDualCheckAbate,
        maxAssignableRole: input.maxAssignableRole,
        updatedByUid: actor.uid,
        updatedByNome: actor.nome,
        lastAuditLogId: auditLogId,
        updatedAt: serverTimestamp(),
      };

      if (existingSnap.exists()) {
        batch.update(policyRef, payload);
      } else {
        batch.set(policyRef, {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      return policyId;
    } catch (error) {
      handleFirestoreError(
        error,
        existingSnap.exists() ? OperationType.UPDATE : OperationType.CREATE,
        `security_policies/${policyId}`,
        services.auth
      );
    }
  },
};
