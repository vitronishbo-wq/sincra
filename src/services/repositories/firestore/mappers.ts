import {
  Timestamp,
  doc,
  serverTimestamp,
  type DocumentData,
  type QueryDocumentSnapshot,
  type WriteBatch,
  type Firestore,
} from 'firebase/firestore';
import type { ActorContext, AuditAction, AuditLog, SyncMetadata } from '../../../types';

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

export function appendAuditToBatch(
  db: Firestore,
  batch: WriteBatch,
  params: {
    acao: AuditAction;
    entidade: AuditLog['entidade'];
    entidadeId: string;
    unidadeId: string;
    actor: ActorContext;
    resumo: string;
  }
): string {
  const logId = generateDocId('log');
  const nowIso = new Date().toISOString();
  batch.set(doc(db, 'audit_logs', logId), {
    acao: params.acao,
    entidade: params.entidade,
    entidadeId: params.entidadeId,
    unidadeId: params.unidadeId,
    actorUid: params.actor.uid,
    actorNome: params.actor.nome,
    actorRole: params.actor.role,
    resumo: params.resumo.slice(0, 300),
    dataHora: nowIso,
    createdAt: serverTimestamp(),
  });
  return logId;
}
