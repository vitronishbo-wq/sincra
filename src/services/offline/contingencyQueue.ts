import type { AssetStatus, Movement, MovementType } from '../../types';
import { stripExplicitNipPatterns } from '../../utils/masking';

export type ContingencyStatus =
  | 'PENDING_SYNC'
  | 'PRESERVED_UNSYNCED'
  | 'REJECTED_LOCKDOWN'
  | 'REJECTED_POLICY';

export interface ContingencyPayload {
  kind: 'MOVEMENT';
  tipo: MovementType;
  bemId: string;
  bemNumeroSerie: string;
  unidadeDestinoId: string;
  responsavelRecebedorId: string | null;
  docReferencia: string;
  observacoes: string;
  estadoBemResultante: AssetStatus;
}

export interface ContingencyEntry {
  id: string;
  dedupKey: string;
  uid: string;
  unidadeOrigem: string;
  timestamp: string;
  payload: ContingencyPayload;
  status: ContingencyStatus;
  motivoRejeicao: string | null;
  lockedForAutoReplay: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const CONTINGENCY_KEY_PREFIX = 'sincra_cq_v1:';
export const CONTINGENCY_UPDATED_EVENT = 'sincra:contingency-updated';

function sanitizeQueuePayload(payload: ContingencyPayload): ContingencyPayload {
  return {
    kind: payload.kind,
    tipo: payload.tipo,
    bemId: payload.bemId,
    bemNumeroSerie: payload.bemNumeroSerie,
    unidadeDestinoId: payload.unidadeDestinoId,
    responsavelRecebedorId: payload.responsavelRecebedorId || null,
    docReferencia: stripExplicitNipPatterns(payload.docReferencia).trim(),
    observacoes: stripExplicitNipPatterns(payload.observacoes).trim(),
    estadoBemResultante: payload.estadoBemResultante,
  };
}

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function buildContingencyStorageKey(uid: string): string {
  return `${CONTINGENCY_KEY_PREFIX}${uid}`;
}

export function buildMovementDedupKey(
  uid: string,
  unidadeOrigem: string,
  payload: Pick<ContingencyPayload, 'kind' | 'tipo' | 'bemId' | 'unidadeDestinoId' | 'docReferencia'>
): string {
  return [
    uid,
    payload.kind,
    payload.tipo,
    payload.bemId,
    unidadeOrigem,
    payload.unidadeDestinoId,
    payload.docReferencia.trim().toLowerCase(),
  ].join('::');
}

function emitContingencyUpdated(uid: string): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(new CustomEvent(CONTINGENCY_UPDATED_EVENT, { detail: { uid } }));
  } catch {
    // ambiente sem CustomEvent
  }
}

export function readContingencyQueue(uid: string, storage?: StorageLike): ContingencyEntry[] {
  if (!uid) return [];
  const store = resolveStorage(storage);
  if (!store) return [];

  try {
    const raw = store.getItem(buildContingencyStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ContingencyEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        item.uid === uid &&
        typeof item.id === 'string' &&
        typeof item.unidadeOrigem === 'string' &&
        typeof item.timestamp === 'string' &&
        Boolean(item.payload) &&
        typeof item.status === 'string'
    );
  } catch {
    return [];
  }
}

function writeContingencyQueue(uid: string, entries: ContingencyEntry[], storage?: StorageLike): void {
  const store = resolveStorage(storage);
  if (!store || !uid) return;
  const strictEntries = entries.filter((e) => e.uid === uid);
  try {
    if (strictEntries.length === 0) {
      store.removeItem(buildContingencyStorageKey(uid));
    } else {
      store.setItem(buildContingencyStorageKey(uid), JSON.stringify(strictEntries));
    }
    emitContingencyUpdated(uid);
  } catch {
    // quota ou storage indisponível
  }
}

export function enqueueContingencyEntry(
  input: Omit<ContingencyEntry, 'dedupKey' | 'lockedForAutoReplay'> & {
    dedupKey?: string;
    lockedForAutoReplay?: boolean;
  },
  storage?: StorageLike
): ContingencyEntry {
  const entries = readContingencyQueue(input.uid, storage);
  const safePayload = sanitizeQueuePayload(input.payload);
  const safeMotivo = input.motivoRejeicao ? stripExplicitNipPatterns(input.motivoRejeicao) : null;
  const dedupKey = input.dedupKey
    ? stripExplicitNipPatterns(input.dedupKey)
    : buildMovementDedupKey(input.uid, input.unidadeOrigem, safePayload);

  const isLockedStatus =
    input.status === 'REJECTED_LOCKDOWN' || input.status === 'REJECTED_POLICY';

  const existingIdx = entries.findIndex(
    (e) => e.id === input.id || (e.dedupKey === dedupKey && !e.lockedForAutoReplay)
  );

  if (existingIdx >= 0) {
    const current = entries[existingIdx];
    // Nunca rebaixar item bloqueado por Lockdown/Política para fila pendente de reexecução
    if (current.lockedForAutoReplay && !isLockedStatus) {
      return current;
    }
    const updated: ContingencyEntry = {
      ...current,
      timestamp: input.timestamp,
      status: input.status,
      motivoRejeicao: safeMotivo ?? current.motivoRejeicao,
      lockedForAutoReplay: Boolean(
        current.lockedForAutoReplay || input.lockedForAutoReplay || isLockedStatus
      ),
    };
    const next = [...entries];
    next[existingIdx] = updated;
    writeContingencyQueue(input.uid, next, storage);
    return updated;
  }

  const created: ContingencyEntry = {
    id: input.id,
    dedupKey,
    uid: input.uid,
    unidadeOrigem: input.unidadeOrigem,
    timestamp: input.timestamp,
    payload: safePayload,
    status: input.status,
    motivoRejeicao: safeMotivo,
    lockedForAutoReplay: Boolean(input.lockedForAutoReplay || isLockedStatus),
  };

  writeContingencyQueue(input.uid, [created, ...entries], storage);
  return created;
}

export function markContingencyRejected(
  uid: string,
  id: string,
  status: 'REJECTED_LOCKDOWN' | 'REJECTED_POLICY',
  motivoRejeicao: string,
  storage?: StorageLike
): ContingencyEntry | null {
  const entries = readContingencyQueue(uid, storage);
  const idx = entries.findIndex((e) => e.id === id);
  if (idx < 0) return null;

  const updated: ContingencyEntry = {
    ...entries[idx],
    status,
    motivoRejeicao: stripExplicitNipPatterns(motivoRejeicao),
    lockedForAutoReplay: true,
    timestamp: new Date().toISOString(),
  };
  const next = [...entries];
  next[idx] = updated;
  writeContingencyQueue(uid, next, storage);
  return updated;
}

export function removeSyncedContingencyEntry(
  uid: string,
  id: string,
  storage?: StorageLike
): void {
  const entries = readContingencyQueue(uid, storage);
  const next = entries.filter((e) => e.id !== id || e.lockedForAutoReplay);
  if (next.length !== entries.length) {
    writeContingencyQueue(uid, next, storage);
  }
}

export function dismissAnalyzedContingencyEntry(
  uid: string,
  id: string,
  storage?: StorageLike
): void {
  const entries = readContingencyQueue(uid, storage);
  const target = entries.find((e) => e.id === id);
  if (!target) return;
  // Apenas permite descartar itens já analisados/rejeitados (nunca remover silenciosamente um item pendente de sync)
  if (!target.lockedForAutoReplay) return;
  const next = entries.filter((e) => e.id !== id);
  writeContingencyQueue(uid, next, storage);
}

export function preservePendingMovementsToContingency(
  uid: string,
  movements: Movement[],
  storage?: StorageLike
): ContingencyEntry[] {
  if (!uid) return [];
  const pending = movements.filter(
    (m) => m.registadoPorUid === uid && m.syncMeta?.hasPendingWrites
  );
  for (const m of pending) {
    enqueueContingencyEntry(
      {
        id: m.id,
        uid,
        unidadeOrigem: m.unidadeOrigemId,
        timestamp: m.dataHora || new Date().toISOString(),
        payload: {
          kind: 'MOVEMENT',
          tipo: m.tipo,
          bemId: m.bemId,
          bemNumeroSerie: m.bemNumeroSerie,
          unidadeDestinoId: m.unidadeDestinoId,
          responsavelRecebedorId: m.responsavelRecebedorId,
          docReferencia: m.docReferencia,
          observacoes: m.observacoes,
          estadoBemResultante: m.estadoBemResultante,
        },
        status: 'PRESERVED_UNSYNCED',
        motivoRejeicao: null,
      },
      storage
    );
  }
  return readContingencyQueue(uid, storage);
}

export function hasPendingContingencyForUid(uid: string | null | undefined, storage?: StorageLike): boolean {
  if (!uid) return false;
  return readContingencyQueue(uid, storage).some(
    (e) => e.status === 'PENDING_SYNC' || e.status === 'PRESERVED_UNSYNCED'
  );
}

/**
 * Resumo anónimo pré-login para sinalizar ao operador se o terminal contém registos
 * em contingência local, sem nunca expor UID, números de série, unidades ou PII.
 */
export function inspectTerminalContingencySummary(
  storage?: Pick<Storage, 'length' | 'key' | 'getItem'>
): {
  hasPending: boolean;
  pendingCount: number;
  lockedRejectedCount: number;
} {
  let store: Pick<Storage, 'length' | 'key' | 'getItem'> | null = storage ?? null;
  if (!store && typeof window !== 'undefined') {
    try {
      store = window.localStorage;
    } catch {
      store = null;
    }
  }
  if (!store) {
    return { hasPending: false, pendingCount: 0, lockedRejectedCount: 0 };
  }

  let pendingCount = 0;
  let lockedRejectedCount = 0;
  try {
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (!key || !key.startsWith(CONTINGENCY_KEY_PREFIX)) continue;
      const raw = store.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const status = (item as Partial<ContingencyEntry>).status;
        if (status === 'PENDING_SYNC' || status === 'PRESERVED_UNSYNCED') {
          pendingCount += 1;
        } else if (status === 'REJECTED_LOCKDOWN' || status === 'REJECTED_POLICY') {
          lockedRejectedCount += 1;
        }
      }
    }
  } catch {
    return { hasPending: false, pendingCount: 0, lockedRejectedCount: 0 };
  }

  return {
    hasPending: pendingCount > 0,
    pendingCount,
    lockedRejectedCount,
  };
}

