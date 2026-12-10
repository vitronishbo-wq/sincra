export const TAB_SESSION_KEY = 'sincra_tab_session_v1';
export const ISOLATION_LOCK_KEY = 'sincra_isolation_pending_v1';
export const BROADCAST_CHANNEL_NAME = 'sincra_session_bus_v1';

const TAB_HEARTBEAT_TTL_MS = 15_000;
const ISOLATION_LOCK_TTL_MS = 30_000;

export type IsolationAbortReason =
  | 'OFFLINE_PENDING_WRITES'
  | 'SYNC_FAILED_OR_TIMEOUT'
  | 'MULTI_TAB_PERSISTENCE_LOCKED';

export interface ActiveTabSessionState {
  uid: string | null;
  tabId: string;
  isolating: boolean;
  updatedAt: number;
}

export interface PendingCacheIsolationState {
  pendingUid: string;
  reason: IsolationAbortReason;
  updatedAt: number;
}

export type TabSessionEvent =
  | { type: 'SESSION_ACTIVE'; uid: string; tabId: string; at: number }
  | { type: 'ISOLATION_STARTED'; uid: string | null; tabId: string; at: number }
  | { type: 'ISOLATION_COMPLETED'; uid: string | null; tabId: string; cleared: boolean; at: number }
  | { type: 'SIGN_OUT'; uid: string | null; tabId: string; at: number };

export interface TabCoordinationDeps {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  now?: () => number;
  tabId?: string;
}

let cachedTabId: string | null = null;

export function getCurrentTabId(): string {
  if (!cachedTabId) {
    cachedTabId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }
  return cachedTabId;
}

function getStorage(deps?: TabCoordinationDeps): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  if (deps?.storage) return deps.storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function broadcastEvent(event: TabSessionEvent): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.postMessage(event);
    channel.close();
  } catch {
    // fallback via storage event
  }
}

export function readActiveTabSession(deps?: TabCoordinationDeps): ActiveTabSessionState | null {
  const store = getStorage(deps);
  if (!store) return null;
  try {
    const raw = store.getItem(TAB_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ActiveTabSessionState;
  } catch {
    return null;
  }
}

export function readPendingCacheIsolation(deps?: TabCoordinationDeps): PendingCacheIsolationState | null {
  const store = getStorage(deps);
  if (!store) return null;
  try {
    const raw = store.getItem(ISOLATION_LOCK_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PendingCacheIsolationState;
  } catch {
    return null;
  }
}

export function canSwitchAccountInBrowser(
  nextUid: string,
  deps?: TabCoordinationDeps
): { allowed: boolean; reason?: string } {
  const now = deps?.now ? deps.now() : Date.now();
  const currentTabId = deps?.tabId ?? getCurrentTabId();

  const pendingIsolation = readPendingCacheIsolation(deps);
  if (pendingIsolation && pendingIsolation.pendingUid && pendingIsolation.pendingUid !== nextUid) {
    return {
      allowed: false,
      reason:
        'Troca de conta bloqueada: a cache local ou fila offline da sessão anterior ainda não foi isolada com segurança. Sincronize a sessão anterior online antes de iniciar outra conta.',
    };
  }

  const activeTab = readActiveTabSession(deps);
  if (activeTab && activeTab.tabId !== currentTabId) {
    const ageMs = now - activeTab.updatedAt;
    if (activeTab.isolating && ageMs < ISOLATION_LOCK_TTL_MS) {
      return {
        allowed: false,
        reason:
          'Outra aba encontra-se a isolar a sessão e cache anterior. Aguarde a conclusão antes de autenticar outra conta.',
      };
    }
    if (activeTab.uid && activeTab.uid !== nextUid && ageMs < TAB_HEARTBEAT_TTL_MS) {
      return {
        allowed: false,
        reason:
          'Existe outra aba aberta com sessão activa de outro utilizador. Termine a sessão nas restantes abas antes de trocar de conta.',
      };
    }
  }

  return { allowed: true };
}

export function markTabSessionActive(uid: string, deps?: TabCoordinationDeps): void {
  const store = getStorage(deps);
  const now = deps?.now ? deps.now() : Date.now();
  const tabId = deps?.tabId ?? getCurrentTabId();
  if (store) {
    try {
      const payload: ActiveTabSessionState = {
        uid,
        tabId,
        isolating: false,
        updatedAt: now,
      };
      store.setItem(TAB_SESSION_KEY, JSON.stringify(payload));
    } catch {
      // ignora erro de storage
    }
  }
  broadcastEvent({ type: 'SESSION_ACTIVE', uid, tabId, at: now });
}

export function markIsolationStarted(uid: string | null, deps?: TabCoordinationDeps): void {
  const store = getStorage(deps);
  const now = deps?.now ? deps.now() : Date.now();
  const tabId = deps?.tabId ?? getCurrentTabId();
  if (store) {
    try {
      const payload: ActiveTabSessionState = {
        uid,
        tabId,
        isolating: true,
        updatedAt: now,
      };
      store.setItem(TAB_SESSION_KEY, JSON.stringify(payload));
    } catch {
      // ignora erro de storage
    }
  }
  broadcastEvent({ type: 'ISOLATION_STARTED', uid, tabId, at: now });
}

export function markIsolationCompleted(
  clearedLocalPersistence: boolean,
  uid: string | null,
  abortedReason: IsolationAbortReason | null,
  deps?: TabCoordinationDeps
): void {
  const store = getStorage(deps);
  const now = deps?.now ? deps.now() : Date.now();
  const tabId = deps?.tabId ?? getCurrentTabId();
  if (store) {
    try {
      const active = readActiveTabSession(deps);
      if (!active || active.tabId === tabId) {
        store.removeItem(TAB_SESSION_KEY);
      }
      if (clearedLocalPersistence) {
        store.removeItem(ISOLATION_LOCK_KEY);
      } else if (uid && abortedReason) {
        const lockState: PendingCacheIsolationState = {
          pendingUid: uid,
          reason: abortedReason,
          updatedAt: now,
        };
        store.setItem(ISOLATION_LOCK_KEY, JSON.stringify(lockState));
      }
    } catch {
      // ignora erro de storage
    }
  }
  broadcastEvent({
    type: 'ISOLATION_COMPLETED',
    uid,
    tabId,
    cleared: clearedLocalPersistence,
    at: now,
  });
}

export function releaseTabSession(uid: string | null, deps?: TabCoordinationDeps): void {
  const store = getStorage(deps);
  const now = deps?.now ? deps.now() : Date.now();
  const tabId = deps?.tabId ?? getCurrentTabId();
  if (store) {
    try {
      const active = readActiveTabSession(deps);
      if (!active || active.tabId === tabId) {
        store.removeItem(TAB_SESSION_KEY);
      }
    } catch {
      // ignora erro
    }
  }
  broadcastEvent({ type: 'SIGN_OUT', uid, tabId, at: now });
}

export function subscribeTabSessionEvents(
  onEvent: (event: TabSessionEvent) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const ownTabId = getCurrentTabId();

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channel.onmessage = (msg: MessageEvent<TabSessionEvent>) => {
        if (msg.data && msg.data.tabId !== ownTabId) {
          onEvent(msg.data);
        }
      };
    } catch {
      channel = null;
    }
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== TAB_SESSION_KEY) return;
    if (!e.newValue) {
      onEvent({ type: 'SIGN_OUT', uid: null, tabId: 'external', at: Date.now() });
      return;
    }
    try {
      const parsed = JSON.parse(e.newValue) as ActiveTabSessionState;
      if (parsed.tabId === ownTabId) return;
      if (parsed.isolating) {
        onEvent({
          type: 'ISOLATION_STARTED',
          uid: parsed.uid,
          tabId: parsed.tabId,
          at: parsed.updatedAt,
        });
      } else if (parsed.uid) {
        onEvent({
          type: 'SESSION_ACTIVE',
          uid: parsed.uid,
          tabId: parsed.tabId,
          at: parsed.updatedAt,
        });
      }
    } catch {
      // ignora payload inválido
    }
  };

  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener('storage', handleStorage);
    if (channel) {
      try {
        channel.close();
      } catch {
        // ignora
      }
    }
  };
}
