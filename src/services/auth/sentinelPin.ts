import { derivePbkdf2Hex } from '../security/webCrypto';

export const SENTINEL_STORAGE_PREFIX = 'sincra_sentinel_v1:';
export const SENTINEL_MAX_ATTEMPTS = 3;
export const SENTINEL_PBKDF2_ITERATIONS = 100_000;

export interface SentinelOperatorMeta {
  uid: string;
  codename: string;
  roleLabel: string;
  unitLabel?: string;
}

export interface SentinelLockRecord {
  uid: string;
  saltHex: string;
  pinHashHex: string;
  kdf?: 'PBKDF2-SHA256' | 'SHA256-LEGACY';
  iterations?: number;
  locked: boolean;
  failedAttempts: number;
  updatedAt: number;
  codename?: string;
  roleLabel?: string;
  unitLabel?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  length?: number;
  key?: (index: number) => string | null;
}

const TRIVIAL_PINS = new Set([
  '000000',
  '111111',
  '222222',
  '333333',
  '444444',
  '555555',
  '666666',
  '777777',
  '888888',
  '999999',
  '123456',
  '654321',
  '012345',
  '543210',
  '112233',
  '121212',
]);

// Controla se este runtime/aba já desbloqueou explicitamente o PIN após o arranque
const unlockedInCurrentRuntime = new Set<string>();

export function markSentinelUnlockedInRuntime(uid: string | null | undefined): void {
  if (!uid) return;
  unlockedInCurrentRuntime.add(uid);
}

export function clearSentinelUnlockedInRuntime(uid: string | null | undefined): void {
  if (!uid) return;
  unlockedInCurrentRuntime.delete(uid);
}

export function isSentinelUnlockedInRuntime(uid: string | null | undefined): boolean {
  if (!uid) return false;
  return unlockedInCurrentRuntime.has(uid);
}

function resolveTerminalStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function buildSentinelStorageKey(uid: string): string {
  return `${SENTINEL_STORAGE_PREFIX}${uid}`;
}

export function validateShiftPinFormat(pin: string): { valid: boolean; reason?: string } {
  if (!/^\d{6}$/.test(pin)) {
    return {
      valid: false,
      reason: 'O PIN de terminal deve conter exactamente 6 dígitos numéricos.',
    };
  }
  if (TRIVIAL_PINS.has(pin) || new Set(pin.split('')).size <= 2) {
    return {
      valid: false,
      reason: 'Escolha uma combinação menos previsível (evite repetições ou sequências simples).',
    };
  }
  return { valid: true };
}

export function generateNonTrivialProvisionalPin6(): string {
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const bytes = new Uint8Array(4);
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      bytes[0] = Math.floor(Math.random() * 256);
      bytes[1] = Math.floor(Math.random() * 256);
      bytes[2] = Math.floor(Math.random() * 256);
      bytes[3] = Math.floor(Math.random() * 256);
    }
    const raw =
      ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    const candidate = String(100000 + (raw % 900000));
    if (validateShiftPinFormat(candidate).valid) {
      return candidate;
    }
  }
  return '482915';
}

function generateSaltHex(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2, 14)}`;
}

async function deriveSaltedPbkdf2Hex(
  uid: string,
  saltHex: string,
  pin: string,
  iterations = SENTINEL_PBKDF2_ITERATIONS
): Promise<string> {
  const domainSalt = `sincra-sentinel-pbkdf2-v2:${uid}:${saltHex}`;
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    return derivePbkdf2Hex(pin, domainSalt, iterations, 256);
  }
  // Fallback determinístico caso WebCrypto não esteja disponível em contexto HTTP antigo
  const material = `${domainSalt}:${pin}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < material.length; i += 1) {
    const code = material.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function readSentinelLockState(
  uid: string | null | undefined,
  storage?: StorageLike
): SentinelLockRecord | null {
  if (!uid) return null;
  const store = resolveTerminalStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(buildSentinelStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SentinelLockRecord>;
    if (
      parsed.uid !== uid ||
      typeof parsed.saltHex !== 'string' ||
      typeof parsed.pinHashHex !== 'string'
    ) {
      return null;
    }
    return {
      uid: parsed.uid,
      saltHex: parsed.saltHex,
      pinHashHex: parsed.pinHashHex,
      kdf: parsed.kdf ?? 'PBKDF2-SHA256',
      iterations: typeof parsed.iterations === 'number' ? parsed.iterations : SENTINEL_PBKDF2_ITERATIONS,
      locked: Boolean(parsed.locked),
      failedAttempts: typeof parsed.failedAttempts === 'number' ? parsed.failedAttempts : 0,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      codename: typeof parsed.codename === 'string' ? parsed.codename : undefined,
      roleLabel: typeof parsed.roleLabel === 'string' ? parsed.roleLabel : undefined,
      unitLabel: typeof parsed.unitLabel === 'string' ? parsed.unitLabel : undefined,
    };
  } catch {
    return null;
  }
}

export function listTerminalSentinelOperators(storage?: StorageLike): SentinelOperatorMeta[] {
  const store = resolveTerminalStorage(storage);
  if (!store || typeof store.length !== 'number' || typeof store.key !== 'function') {
    return [];
  }
  const items: SentinelOperatorMeta[] = [];
  for (let i = 0; i < store.length; i += 1) {
    const k = store.key(i);
    if (!k || !k.startsWith(SENTINEL_STORAGE_PREFIX)) continue;
    const uid = k.slice(SENTINEL_STORAGE_PREFIX.length);
    const rec = readSentinelLockState(uid, store);
    if (!rec) continue;
    items.push({
      uid: rec.uid,
      codename: rec.codename || `OP-${rec.uid.slice(-6).toUpperCase()}`,
      roleLabel: rec.roleLabel || 'Operador',
      unitLabel: rec.unitLabel,
    });
  }
  return items;
}

/**
 * Determina se o terminal deve arrancar bloqueado para o UID autenticado:
 * - Se existe registo de PIN local e ainda não foi desbloqueado nesta sessão de runtime,
 *   força o estado bloqueado (ecrã de bloqueio ao reabrir a app).
 */
export function shouldLockTerminalOnMount(
  uid: string | null | undefined,
  storage?: StorageLike
): boolean {
  const rec = readSentinelLockState(uid, storage);
  if (!rec) return false;
  if (rec.locked) return true;
  if (!isSentinelUnlockedInRuntime(uid)) {
    setSentinelLockedFlag(uid!, true, storage);
    return true;
  }
  return false;
}

export async function configureAndLockSentinel(
  uid: string,
  pin: string,
  locked = true,
  storage?: StorageLike,
  meta?: Partial<Omit<SentinelOperatorMeta, 'uid'>>
): Promise<SentinelLockRecord> {
  const format = validateShiftPinFormat(pin);
  if (!format.valid) {
    throw new Error(format.reason ?? 'PIN inválido.');
  }
  const existing = readSentinelLockState(uid, storage);
  const saltHex = generateSaltHex();
  const pinHashHex = await deriveSaltedPbkdf2Hex(uid, saltHex, pin, SENTINEL_PBKDF2_ITERATIONS);
  const record: SentinelLockRecord = {
    uid,
    saltHex,
    pinHashHex,
    kdf: 'PBKDF2-SHA256',
    iterations: SENTINEL_PBKDF2_ITERATIONS,
    locked,
    failedAttempts: 0,
    updatedAt: Date.now(),
    codename: meta?.codename ?? existing?.codename,
    roleLabel: meta?.roleLabel ?? existing?.roleLabel,
    unitLabel: meta?.unitLabel ?? existing?.unitLabel,
  };
  const store = resolveTerminalStorage(storage);
  if (store) {
    store.setItem(buildSentinelStorageKey(uid), JSON.stringify(record));
  }
  if (locked) {
    clearSentinelUnlockedInRuntime(uid);
  } else {
    markSentinelUnlockedInRuntime(uid);
  }
  return record;
}

export function setSentinelLockedFlag(
  uid: string,
  locked: boolean,
  storage?: StorageLike,
  meta?: Partial<Omit<SentinelOperatorMeta, 'uid'>>
): SentinelLockRecord | null {
  const current = readSentinelLockState(uid, storage);
  if (!current) return null;
  const updated: SentinelLockRecord = {
    ...current,
    locked,
    failedAttempts: locked ? 0 : current.failedAttempts,
    updatedAt: Date.now(),
    codename: meta?.codename ?? current.codename,
    roleLabel: meta?.roleLabel ?? current.roleLabel,
    unitLabel: meta?.unitLabel ?? current.unitLabel,
  };
  const store = resolveTerminalStorage(storage);
  if (store) {
    store.setItem(buildSentinelStorageKey(uid), JSON.stringify(updated));
  }
  if (locked) {
    clearSentinelUnlockedInRuntime(uid);
  } else {
    markSentinelUnlockedInRuntime(uid);
  }
  return updated;
}

export function clearSentinelLockState(uid: string | null | undefined, storage?: StorageLike): void {
  if (!uid) return;
  clearSentinelUnlockedInRuntime(uid);
  const store = resolveTerminalStorage(storage);
  if (!store) return;
  try {
    store.removeItem(buildSentinelStorageKey(uid));
  } catch {
    // ignora falha de storage
  }
}

export async function verifySentinelPin(
  uid: string,
  pin: string,
  storage?: StorageLike
): Promise<{
  ok: boolean;
  lockedOut: boolean;
  attemptsRemaining: number;
  reason?: string;
}> {
  const current = readSentinelLockState(uid, storage);
  if (!current) {
    return {
      ok: false,
      lockedOut: true,
      attemptsRemaining: 0,
      reason: 'Sessão de bloqueio expirada. Autentique novamente.',
    };
  }

  if (!/^\d{6}$/.test(pin)) {
    return {
      ok: false,
      lockedOut: false,
      attemptsRemaining: Math.max(0, SENTINEL_MAX_ATTEMPTS - current.failedAttempts),
      reason: 'Introduza os 6 dígitos do PIN do terminal.',
    };
  }

  const candidateHash = await deriveSaltedPbkdf2Hex(
    uid,
    current.saltHex,
    pin,
    current.iterations ?? SENTINEL_PBKDF2_ITERATIONS
  );
  const store = resolveTerminalStorage(storage);

  if (candidateHash === current.pinHashHex) {
    const unlocked: SentinelLockRecord = {
      ...current,
      locked: false,
      failedAttempts: 0,
      updatedAt: Date.now(),
    };
    if (store) {
      store.setItem(buildSentinelStorageKey(uid), JSON.stringify(unlocked));
    }
    markSentinelUnlockedInRuntime(uid);
    return {
      ok: true,
      lockedOut: false,
      attemptsRemaining: SENTINEL_MAX_ATTEMPTS,
    };
  }

  const nextFailures = current.failedAttempts + 1;
  const remaining = Math.max(0, SENTINEL_MAX_ATTEMPTS - nextFailures);

  if (nextFailures >= SENTINEL_MAX_ATTEMPTS) {
    clearSentinelLockState(uid, storage);
    return {
      ok: false,
      lockedOut: true,
      attemptsRemaining: 0,
      reason:
        'Limite de 3 tentativas excedido. Por segurança, o terminal exige reautenticação completa.',
    };
  }

  if (store) {
    store.setItem(
      buildSentinelStorageKey(uid),
      JSON.stringify({
        ...current,
        failedAttempts: nextFailures,
        updatedAt: Date.now(),
      } satisfies SentinelLockRecord)
    );
  }

  return {
    ok: false,
    lockedOut: false,
    attemptsRemaining: remaining,
    reason: `PIN incorrecto. Restam ${remaining} tentativa(s) antes do bloqueio de sessão.`,
  };
}
