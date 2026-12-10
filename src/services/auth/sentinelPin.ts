export const SENTINEL_STORAGE_PREFIX = 'sincra_sentinel_v1:';
export const SENTINEL_MAX_ATTEMPTS = 3;

export interface SentinelLockRecord {
  uid: string;
  saltHex: string;
  pinHashHex: string;
  locked: boolean;
  failedAttempts: number;
  updatedAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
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

function resolveSessionStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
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
      reason: 'O PIN de turno deve conter exactamente 6 dígitos numéricos.',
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

function generateSaltHex(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2, 14)}`;
}

async function deriveSaltedHashHex(uid: string, saltHex: string, pin: string): Promise<string> {
  const material = `sincra-sentinel-v1:${uid}:${saltHex}:${pin}`;
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const encoded = new TextEncoder().encode(material);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback determinístico caso WebCrypto não esteja disponível em contexto de teste HTTP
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
  const store = resolveSessionStorage(storage);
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
      locked: Boolean(parsed.locked),
      failedAttempts: typeof parsed.failedAttempts === 'number' ? parsed.failedAttempts : 0,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export async function configureAndLockSentinel(
  uid: string,
  pin: string,
  locked = true,
  storage?: StorageLike
): Promise<SentinelLockRecord> {
  const format = validateShiftPinFormat(pin);
  if (!format.valid) {
    throw new Error(format.reason ?? 'PIN inválido.');
  }
  const saltHex = generateSaltHex();
  const pinHashHex = await deriveSaltedHashHex(uid, saltHex, pin);
  const record: SentinelLockRecord = {
    uid,
    saltHex,
    pinHashHex,
    locked,
    failedAttempts: 0,
    updatedAt: Date.now(),
  };
  const store = resolveSessionStorage(storage);
  if (store) {
    store.setItem(buildSentinelStorageKey(uid), JSON.stringify(record));
  }
  return record;
}

export function setSentinelLockedFlag(
  uid: string,
  locked: boolean,
  storage?: StorageLike
): SentinelLockRecord | null {
  const current = readSentinelLockState(uid, storage);
  if (!current) return null;
  const updated: SentinelLockRecord = {
    ...current,
    locked,
    failedAttempts: locked ? 0 : current.failedAttempts,
    updatedAt: Date.now(),
  };
  const store = resolveSessionStorage(storage);
  if (store) {
    store.setItem(buildSentinelStorageKey(uid), JSON.stringify(updated));
  }
  return updated;
}

export function clearSentinelLockState(uid: string | null | undefined, storage?: StorageLike): void {
  if (!uid) return;
  const store = resolveSessionStorage(storage);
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
      reason: 'Sessão de bloqueio expirada. Autentique novamente com a palavra-passe.',
    };
  }

  if (!/^\d{6}$/.test(pin)) {
    return {
      ok: false,
      lockedOut: false,
      attemptsRemaining: Math.max(0, SENTINEL_MAX_ATTEMPTS - current.failedAttempts),
      reason: 'Introduza os 6 dígitos do PIN de turno.',
    };
  }

  const candidateHash = await deriveSaltedHashHex(uid, current.saltHex, pin);
  const store = resolveSessionStorage(storage);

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
