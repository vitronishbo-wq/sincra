import { CONTINGENCY_KEY_PREFIX } from '../offline/contingencyQueue';
import {
  ISOLATION_LOCK_KEY,
  TAB_SESSION_KEY,
  type IsolationAbortReason,
} from './tabCoordination';

export interface SessionIsolationDeps {
  isOnline: boolean;
  waitForPendingWrites: () => Promise<void>;
  signOutAuth: () => Promise<void>;
  terminateFirestore: () => Promise<void>;
  clearFirestorePersistence: () => Promise<void>;
  deleteFirebaseApp: () => Promise<void>;
  clearResidualBrowserCaches: () => void;
}

export interface SessionIsolationOptions {
  flushPendingOnline?: boolean;
  timeoutMs?: number;
  hasPendingWrites?: boolean;
  allowPurgeWithoutFlush?: boolean;
  abortBeforeSignOutOnSyncFailure?: boolean;
  onSyncPendingPreserved?: (reason: 'OFFLINE_PENDING_WRITES' | 'SYNC_FAILED_OR_TIMEOUT') => void;
}

export interface SessionIsolationResult {
  flushedPendingWrites: boolean;
  clearedLocalPersistence: boolean;
  abortedBeforeSignOut?: boolean;
  abortedReason: IsolationAbortReason | null;
}

const PRESERVED_STORAGE_KEYS = new Set<string>([
  ISOLATION_LOCK_KEY.toLowerCase(),
  TAB_SESSION_KEY.toLowerCase(),
]);

function isPreservedSincraKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (lower.startsWith(CONTINGENCY_KEY_PREFIX.toLowerCase())) return true;
  return PRESERVED_STORAGE_KEYS.has(lower);
}

/**
 * Pipeline explícito de isolamento entre sessões (Fail-Safe para dados offline):
 * 1. Tenta sincronizar escritas pendentes online (com timeout limitado).
 * 2. Se offline, houver timeout/erro no flush, ou escritas pendentes conhecidas:
 *    PROIBIDO apagar IndexedDB silenciosamente — preserva fila local e sinaliza abortedReason.
 *    Quando abortBeforeSignOutOnSyncFailure=true (ex.: Painel Central), bloqueia a transição antes do signOut.
 * 3. Quando seguro, termina Auth, encerra Firestore (terminate), limpa IndexedDB e recria instância limpa.
 */
export async function executeSessionIsolationPipeline(
  deps: SessionIsolationDeps,
  options?: SessionIsolationOptions
): Promise<SessionIsolationResult> {
  const flushPendingOnline = options?.flushPendingOnline ?? true;
  const timeoutMs = options?.timeoutMs ?? 2500;
  const hasKnownPending = Boolean(options?.hasPendingWrites);
  const allowPurgeWithoutFlush = Boolean(options?.allowPurgeWithoutFlush);
  const abortBeforeSignOut = Boolean(options?.abortBeforeSignOutOnSyncFailure);

  let flushedPendingWrites = false;
  let preserveReason: 'OFFLINE_PENDING_WRITES' | 'SYNC_FAILED_OR_TIMEOUT' | null = null;

  if (hasKnownPending && !deps.isOnline) {
    preserveReason = 'OFFLINE_PENDING_WRITES';
  } else if (flushPendingOnline) {
    if (!deps.isOnline) {
      preserveReason = 'OFFLINE_PENDING_WRITES';
    } else {
      try {
        await Promise.race([
          deps.waitForPendingWrites().then(() => {
            flushedPendingWrites = true;
          }),
          new Promise<void>((_, reject) =>
            setTimeout(() => reject(new Error('pending_writes_timeout')), timeoutMs)
          ),
        ]);
      } catch {
        flushedPendingWrites = false;
        preserveReason = 'SYNC_FAILED_OR_TIMEOUT';
      }
    }
  } else if (hasKnownPending) {
    preserveReason = 'OFFLINE_PENDING_WRITES';
  }

  if (preserveReason) {
    options?.onSyncPendingPreserved?.(preserveReason);
    if (abortBeforeSignOut) {
      return {
        flushedPendingWrites: false,
        clearedLocalPersistence: false,
        abortedBeforeSignOut: true,
        abortedReason: preserveReason,
      };
    }
  }

  try {
    await deps.signOutAuth();
  } catch {
    // prossegue com encerramento de sessão mesmo se signOut falhar offline
  }

  try {
    await deps.terminateFirestore();
  } catch {
    // garante encerramento de listeners Firestore
  }

  const canSafelyPurgeIndexedDb =
    !preserveReason &&
    !hasKnownPending &&
    (flushedPendingWrites || (allowPurgeWithoutFlush && deps.isOnline));

  let clearedLocalPersistence = false;
  let abortedReason: IsolationAbortReason | null = preserveReason;

  if (canSafelyPurgeIndexedDb) {
    try {
      await deps.clearFirestorePersistence();
      clearedLocalPersistence = true;
      abortedReason = null;
    } catch {
      clearedLocalPersistence = false;
      abortedReason = 'MULTI_TAB_PERSISTENCE_LOCKED';
    }
  }

  try {
    await deps.deleteFirebaseApp();
  } catch {
    // reinicialização seguinte criará nova instância
  }

  deps.clearResidualBrowserCaches();

  return {
    flushedPendingWrites,
    clearedLocalPersistence,
    abortedBeforeSignOut: false,
    abortedReason,
  };
}

export function clearSincraBrowserStorageCaches(): void {
  if (typeof window === 'undefined') return;
  try {
    const clearByPrefix = (storage: Storage | undefined) => {
      if (!storage) return;
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key && key.toLowerCase().startsWith('sincra_') && !isPreservedSincraKey(key)) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        storage.removeItem(k);
      }
    };
    clearByPrefix(window.localStorage);
    clearByPrefix(window.sessionStorage);
  } catch {
    // ambiente sem storage acessível
  }
}
