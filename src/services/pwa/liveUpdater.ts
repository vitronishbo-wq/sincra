import { registerSW } from 'virtual:pwa-register';
import { inspectTerminalContingencySummary } from '../offline/contingencyQueue';

declare const __SINCRA_BUILD_VERSION__: string | undefined;

export interface SafeSwapContext {
  isOnline: boolean;
  hasPendingWrites: boolean;
  isIdleSurface: boolean;
  isUserEditing: boolean;
  hasOpenDialog: boolean;
  withinBootGrace: boolean;
  resumedAfterIdle?: boolean;
}

export type SwapDecision =
  | 'APPLY_NOW'
  | 'WAIT_OFFLINE'
  | 'WAIT_PENDING_WRITES'
  | 'DEFER_ACTIVE_WORK';

export function evaluateSafeSwapDecision(ctx: SafeSwapContext): SwapDecision {
  if (!ctx.isOnline) {
    return 'WAIT_OFFLINE';
  }
  if (ctx.hasPendingWrites) {
    return 'WAIT_PENDING_WRITES';
  }
  if (ctx.isUserEditing || ctx.hasOpenDialog) {
    return 'DEFER_ACTIVE_WORK';
  }
  if (ctx.isIdleSurface || ctx.withinBootGrace || ctx.resumedAfterIdle) {
    return 'APPLY_NOW';
  }
  return 'DEFER_ACTIVE_WORK';
}

export function shouldTriggerChunkRecovery(input: {
  message: string;
  isOnline: boolean;
  hasPendingWrites: boolean;
  lastReloadAt: number | null;
  now: number;
  cooldownMs?: number;
}): boolean {
  if (!input.isOnline || input.hasPendingWrites) return false;
  const msg = input.message || '';
  const isChunkFailure =
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('Loading chunk') ||
    msg.includes('ChunkLoadError');
  if (!isChunkFailure) return false;
  const cooldown = input.cooldownMs ?? 30_000;
  if (input.lastReloadAt !== null && input.now - input.lastReloadAt < cooldown) {
    return false;
  }
  return true;
}

export interface LiveUpdateSafetyProvider {
  hasPendingWrites: () => boolean;
  isIdleSurface: () => boolean;
}

const BOOT_GRACE_MS = 6_000;
const RESUME_IDLE_MS = 60_000;
const CHECK_THROTTLE_MS = 30_000;
const PERIODIC_CHECK_MS = 5 * 60_000;
const CHUNK_RELOAD_STORAGE_KEY = 'sincra_chunk_reload_at';

let initialized = false;
let updatePending = false;
let applyingUpdate = false;
let lastCheckAt = 0;
let hiddenAt: number | null = null;
let resumedAfterIdleUntil = 0;
let swRegistration: ServiceWorkerRegistration | null = null;
let triggerSwReload: ((reloadPage?: boolean) => Promise<void>) | null = null;
let safetyProvider: LiveUpdateSafetyProvider = {
  hasPendingWrites: () => inspectTerminalContingencySummary().hasPending,
  isIdleSurface: () => true,
};
const bootTimestamp = Date.now();

function getBuildVersion(): string {
  return typeof __SINCRA_BUILD_VERSION__ === 'string' ? __SINCRA_BUILD_VERSION__ : '';
}

function isUserCurrentlyEditingDom(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  const tag = active.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
    return true;
  }
  return false;
}

function hasOpenModalInDom(): boolean {
  if (typeof document === 'undefined') return false;
  return document.querySelector('[role="dialog"][aria-modal="true"]') !== null;
}

function computeCurrentSafetyContext(): SafeSwapContext {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const contingency = inspectTerminalContingencySummary();
  const now = Date.now();
  return {
    isOnline,
    hasPendingWrites: safetyProvider.hasPendingWrites() || contingency.hasPending,
    isIdleSurface: safetyProvider.isIdleSurface(),
    isUserEditing: isUserCurrentlyEditingDom(),
    hasOpenDialog: hasOpenModalInDom(),
    withinBootGrace: now - bootTimestamp < BOOT_GRACE_MS,
    resumedAfterIdle: now < resumedAfterIdleUntil,
  };
}

export function setLiveUpdateSafetyProvider(provider: LiveUpdateSafetyProvider): void {
  safetyProvider = provider;
}

export function notifySafeUpdateWindow(): void {
  if (!updatePending || applyingUpdate || !triggerSwReload) return;
  const decision = evaluateSafeSwapDecision(computeCurrentSafetyContext());
  if (decision === 'APPLY_NOW') {
    applyingUpdate = true;
    void triggerSwReload(true).catch(() => {
      applyingUpdate = false;
    });
  }
}

async function checkRemoteVersionAndSw(force = false): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const now = Date.now();
  if (!force && now - lastCheckAt < CHECK_THROTTLE_MS) return;
  lastCheckAt = now;

  try {
    if (swRegistration) {
      await swRegistration.update();
    }
  } catch {
    // rede instável — ignora silenciosamente sem afectar fluxo offline
  }

  const localVersion = getBuildVersion();
  if (!localVersion || typeof fetch !== 'function') return;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 1800) : null;
  try {
    const res = await fetch(`/version.json?t=${now}`, {
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!res.ok) return;
    const data = (await res.json()) as { version?: string };
    if (data?.version && data.version !== localVersion) {
      if (swRegistration) {
        await swRegistration.update();
      }
      if (updatePending) {
        notifySafeUpdateWindow();
      }
    }
  } catch {
    // offline ou timeout curto — sem impacto
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function readLastChunkReloadAt(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (!raw) return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  } catch {
    return null;
  }
}

function handlePotentialChunkFailure(rawMessage: string): void {
  const ctx = computeCurrentSafetyContext();
  const shouldReload = shouldTriggerChunkRecovery({
    message: rawMessage,
    isOnline: ctx.isOnline,
    hasPendingWrites: ctx.hasPendingWrites,
    lastReloadAt: readLastChunkReloadAt(),
    now: Date.now(),
  });
  if (!shouldReload || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(Date.now()));
  } catch {
    // ignora erro de storage
  }
  if (triggerSwReload) {
    void triggerSwReload(true);
  } else {
    window.location.reload();
  }
}

export function initLiveUpdater(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  triggerSwReload = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        swRegistration = registration;
        void checkRemoteVersionAndSw(true);
      }
    },
    onNeedRefresh() {
      updatePending = true;
      notifySafeUpdateWindow();
    },
    onRegisterError() {
      // ambiente offline ou sandbox restrito — falha silenciosa sem erro de consola
    },
  });

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    if (document.visibilityState === 'visible') {
      if (hiddenAt !== null && Date.now() - hiddenAt >= RESUME_IDLE_MS) {
        resumedAfterIdleUntil = Date.now() + 4_000;
      }
      hiddenAt = null;
      void checkRemoteVersionAndSw(false).then(() => notifySafeUpdateWindow());
    }
  };

  const onOnline = () => {
    void checkRemoteVersionAndSw(true).then(() => notifySafeUpdateWindow());
  };

  const onError = (event: ErrorEvent) => {
    handlePotentialChunkFailure(event.message || '');
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason =
      event.reason instanceof Error ? event.reason.message : String(event.reason ?? '');
    handlePotentialChunkFailure(reason);
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('online', onOnline);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  window.setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void checkRemoteVersionAndSw(false);
    }
  }, PERIODIC_CHECK_MS);
}
