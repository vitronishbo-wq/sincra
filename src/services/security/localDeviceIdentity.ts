import type {
  CredentialPublicKeyRecord,
  RevocationConfig,
  RevocationListEntry,
} from '../../types';
import {
  computePublicKeyFingerprint,
  exportPublicKeyJwk,
  generateEcdsaP256KeyPair,
  generateRotatingSessionAlias,
} from './webCrypto';

const DEVICE_META_KEY = 'sincra_zt_device_meta_v1';
const ZT_OFFLINE_CACHE_KEY = 'sincra_zt_offline_cache_v1';
const SESSION_ALIAS_PREFIX = 'sincra_zt_session_alias_v1:';
const CENTRAL_IDB_NAME = 'sincra_zero_trust_idb';
const CENTRAL_IDB_STORE = 'keys';

export interface LocalDeviceDescriptor {
  deviceId: string;
  label: string;
  publicKeyFingerprint: string;
  publicKeyJwk: JsonWebKey;
}

export interface OfflineZeroTrustCache {
  publicKeys: CredentialPublicKeyRecord[];
  revocations: RevocationListEntry[];
  lastRevocationSyncAt: string | null;
  config: RevocationConfig;
}

const DEFAULT_REVOCATION_CONFIG: RevocationConfig = {
  id: 'global',
  standardMaxAgeHours: 24,
  remoteMaxAgeHours: 72,
  updatedByUid: 'system',
  updatedAt: new Date(0).toISOString(),
};

const centralSigningKeysMemory = new Map<string, { keyVersion: string; privateKey: CryptoKey; jwk: JsonWebKey }>();

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Terminal SINCRA';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Terminal Móvel Android';
  if (/iPhone|iPad/i.test(ua)) return 'Terminal Móvel iOS';
  if (/Windows/i.test(ua)) return 'Estação Windows';
  if (/Linux/i.test(ua)) return 'Estação Linux';
  if (/Mac/i.test(ua)) return 'Estação macOS';
  return 'Navegador Institucional';
}

function generateLocalDeviceId(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return `dev_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
  }
  return `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

async function openZeroTrustIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CENTRAL_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CENTRAL_IDB_STORE)) {
          db.createObjectStore(CENTRAL_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbValue(key: string, value: unknown): Promise<void> {
  const db = await openZeroTrustIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CENTRAL_IDB_STORE, 'readwrite');
      tx.objectStore(CENTRAL_IDB_STORE).put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function readIdbValue<T>(key: string): Promise<T | null> {
  const db = await openZeroTrustIdb();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(CENTRAL_IDB_STORE, 'readonly');
      const req = tx.objectStore(CENTRAL_IDB_STORE).get(key);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as T) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function getOrCreateLocalDeviceIdentity(): Promise<LocalDeviceDescriptor> {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(DEVICE_META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LocalDeviceDescriptor>;
        if (
          typeof parsed.deviceId === 'string' &&
          parsed.deviceId.length > 0 &&
          typeof parsed.publicKeyFingerprint === 'string' &&
          parsed.publicKeyJwk
        ) {
          return {
            deviceId: parsed.deviceId,
            label: parsed.label || detectDeviceLabel(),
            publicKeyFingerprint: parsed.publicKeyFingerprint,
            publicKeyJwk: parsed.publicKeyJwk,
          };
        }
      }
    } catch {
      // fallback para regenerar
    }
  }

  const pair = await generateEcdsaP256KeyPair({ extractable: false });
  const jwk = await exportPublicKeyJwk(pair.publicKey);
  const fingerprint = await computePublicKeyFingerprint(jwk);
  const descriptor: LocalDeviceDescriptor = {
    deviceId: generateLocalDeviceId(),
    label: detectDeviceLabel(),
    publicKeyFingerprint: fingerprint,
    publicKeyJwk: jwk,
  };

  await writeIdbValue('device_private_key', pair.privateKey);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEVICE_META_KEY, JSON.stringify(descriptor));
    } catch {
      // storage indisponível
    }
  }

  return descriptor;
}

export function readLocalDeviceDescriptorSync(): LocalDeviceDescriptor | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DEVICE_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalDeviceDescriptor>;
    if (!parsed.deviceId || !parsed.publicKeyFingerprint || !parsed.publicKeyJwk) return null;
    return {
      deviceId: parsed.deviceId,
      label: parsed.label || detectDeviceLabel(),
      publicKeyFingerprint: parsed.publicKeyFingerprint,
      publicKeyJwk: parsed.publicKeyJwk,
    };
  } catch {
    return null;
  }
}

/**
 * Pseudónimo rotativo por sessão (nunca expõe nome civil ou NIP nos logs/UI operacional).
 */
export function getOrRotateSessionAlias(uid: string, forceRotate = false): string {
  if (!uid) return generateRotatingSessionAlias();
  if (typeof window === 'undefined') return generateRotatingSessionAlias();
  const key = `${SESSION_ALIAS_PREFIX}${uid}`;
  try {
    if (!forceRotate) {
      const existing = window.sessionStorage.getItem(key);
      if (existing) return existing;
    }
    const alias = generateRotatingSessionAlias();
    window.sessionStorage.setItem(key, alias);
    return alias;
  } catch {
    return generateRotatingSessionAlias();
  }
}

export function clearSessionAlias(uid: string | null | undefined): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(`${SESSION_ALIAS_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

export function readOfflineZeroTrustCache(): OfflineZeroTrustCache {
  if (typeof window === 'undefined') {
    return {
      publicKeys: [],
      revocations: [],
      lastRevocationSyncAt: null,
      config: DEFAULT_REVOCATION_CONFIG,
    };
  }
  try {
    const raw = window.localStorage.getItem(ZT_OFFLINE_CACHE_KEY);
    if (!raw) {
      return {
        publicKeys: [],
        revocations: [],
        lastRevocationSyncAt: null,
        config: DEFAULT_REVOCATION_CONFIG,
      };
    }
    const parsed = JSON.parse(raw) as Partial<OfflineZeroTrustCache>;
    return {
      publicKeys: Array.isArray(parsed.publicKeys) ? parsed.publicKeys : [],
      revocations: Array.isArray(parsed.revocations) ? parsed.revocations : [],
      lastRevocationSyncAt:
        typeof parsed.lastRevocationSyncAt === 'string' ? parsed.lastRevocationSyncAt : null,
      config: parsed.config?.id === 'global' ? parsed.config : DEFAULT_REVOCATION_CONFIG,
    };
  } catch {
    return {
      publicKeys: [],
      revocations: [],
      lastRevocationSyncAt: null,
      config: DEFAULT_REVOCATION_CONFIG,
    };
  }
}

export function writeOfflineZeroTrustCache(patch: Partial<OfflineZeroTrustCache>): OfflineZeroTrustCache {
  const current = readOfflineZeroTrustCache();
  const next: OfflineZeroTrustCache = {
    publicKeys: patch.publicKeys ?? current.publicKeys,
    revocations: patch.revocations ?? current.revocations,
    lastRevocationSyncAt:
      patch.lastRevocationSyncAt !== undefined
        ? patch.lastRevocationSyncAt
        : current.lastRevocationSyncAt,
    config: patch.config ?? current.config,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ZT_OFFLINE_CACHE_KEY, JSON.stringify(next));
    } catch {
      // quota excedida
    }
  }
  return next;
}

/**
 * Armazena a chave privada de assinatura exclusivamente na sessão do ADMIN_NACIONAL
 * (em memória + CryptoKey não-extraível em IndexedDB). Nunca persiste na colecção pública.
 */
export async function storeCentralSessionSigningKey(
  keyVersion: string,
  privateKey: CryptoKey,
  publicKeyJwk: JsonWebKey
): Promise<void> {
  centralSigningKeysMemory.set(keyVersion, { keyVersion, privateKey, jwk: publicKeyJwk });
  await writeIdbValue(`central_sign_${keyVersion}`, {
    keyVersion,
    privateKey,
    jwk: publicKeyJwk,
  });
}

export async function getCentralSessionSigningKey(
  keyVersion: string
): Promise<{ keyVersion: string; privateKey: CryptoKey; jwk: JsonWebKey } | null> {
  const mem = centralSigningKeysMemory.get(keyVersion);
  if (mem) return mem;
  const fromIdb = await readIdbValue<{ keyVersion: string; privateKey: CryptoKey; jwk: JsonWebKey }>(
    `central_sign_${keyVersion}`
  );
  if (fromIdb?.privateKey) {
    centralSigningKeysMemory.set(keyVersion, fromIdb);
    return fromIdb;
  }
  return null;
}

export async function listCentralSessionSigningKeyVersions(): Promise<string[]> {
  return Array.from(centralSigningKeysMemory.keys());
}

export function clearCentralSessionSigningKeys(): void {
  centralSigningKeysMemory.clear();
}
