import type {
  CarryCredentialPayload,
  CredentialPublicKeyRecord,
  CredentialVerificationResult,
  RevocationListEntry,
  SignedCarryCredential,
} from '../../types';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function getCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API (crypto.subtle) indisponível neste ambiente.');
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const normalized = padded + '='.repeat(padLen);
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function utf8ToBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

export function normalizeActivationToken(rawToken: string): string {
  return rawToken.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function sha256Hex(input: string): Promise<string> {
  const cryptoApi = getCrypto();
  const data = new Uint8Array(utf8ToBytes(input));
  const digest = await cryptoApi.subtle.digest('SHA-256', data);
  const arr = new Uint8Array(digest);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function derivePbkdf2Hex(
  secret: string,
  salt: string | Uint8Array,
  iterations = 100_000,
  keyLengthBits = 256
): Promise<string> {
  const cryptoApi = getCrypto();
  const secretBytes = new Uint8Array(utf8ToBytes(secret));
  const saltBytes =
    typeof salt === 'string' ? new Uint8Array(utf8ToBytes(salt)) : new Uint8Array(salt);
  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    secretBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await cryptoApi.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    keyLengthBits
  );
  return Array.from(new Uint8Array(derivedBits), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Gera token aleatório de activação com 160 bits (>= 128 bits exigidos)
 * via crypto.getRandomValues e formatação Base32 agrupada.
 */
export function generateActivationToken(): { rawToken: string; canonicalToken: string } {
  const cryptoApi = getCrypto();
  const randomBytes = new Uint8Array(20); // 160 bits
  cryptoApi.getRandomValues(randomBytes);

  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of randomBytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  const groups = output.match(/.{1,4}/g) ?? [output];
  return {
    rawToken: groups.join('-'),
    canonicalToken: output,
  };
}

export function generateRotatingSessionAlias(): string {
  const cryptoApi = getCrypto();
  const bytes = new Uint8Array(4);
  cryptoApi.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
  return `OP-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

export async function buildOpaqueReference(prefix: string, rawSeed: string): Promise<string> {
  const digest = await sha256Hex(rawSeed.trim());
  return `${prefix}-${digest.slice(0, 12).toUpperCase()}`;
}

export async function generateEcdsaP256KeyPair(options?: {
  extractable?: boolean;
}): Promise<CryptoKeyPair> {
  const cryptoApi = getCrypto();
  return cryptoApi.subtle.generateKey(
    {
      name: 'ECDSA',
      namedCurve: 'P-256',
    },
    Boolean(options?.extractable),
    ['sign', 'verify']
  );
}

export async function exportPublicKeyJwk(publicKey: CryptoKey): Promise<JsonWebKey> {
  const cryptoApi = getCrypto();
  const jwk = await cryptoApi.subtle.exportKey('jwk', publicKey);
  return {
    kty: jwk.kty,
    crv: jwk.crv,
    x: jwk.x,
    y: jwk.y,
    ext: true,
    key_ops: ['verify'],
  };
}

export async function importEcdsaPublicKeyFromJwk(jwk: JsonWebKey): Promise<CryptoKey> {
  const cryptoApi = getCrypto();
  return cryptoApi.subtle.importKey(
    'jwk',
    {
      kty: jwk.kty ?? 'EC',
      crv: jwk.crv ?? 'P-256',
      x: jwk.x,
      y: jwk.y,
      ext: true,
    },
    {
      name: 'ECDSA',
      namedCurve: 'P-256',
    },
    true,
    ['verify']
  );
}

export async function computePublicKeyFingerprint(jwk: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({
    crv: jwk.crv ?? 'P-256',
    kty: jwk.kty ?? 'EC',
    x: jwk.x ?? '',
    y: jwk.y ?? '',
  });
  const hex = await sha256Hex(canonical);
  return hex.slice(0, 16).toUpperCase();
}

export async function signCarryCredential(
  payload: CarryCredentialPayload,
  privateKey: CryptoKey
): Promise<SignedCarryCredential> {
  const cryptoApi = getCrypto();
  const payloadBytes = new Uint8Array(utf8ToBytes(JSON.stringify(payload)));
  const payloadB64 = base64UrlEncode(payloadBytes);
  const signingInput = new Uint8Array(utf8ToBytes(payloadB64));
  const sigBuffer = await cryptoApi.subtle.sign(
    {
      name: 'ECDSA',
      hash: 'SHA-256',
    },
    privateKey,
    signingInput
  );
  const signature = base64UrlEncode(new Uint8Array(sigBuffer));
  return {
    payload,
    signature,
    compactToken: `SINCRA1.${payloadB64}.${signature}`,
  };
}

interface ParsedSignedParts {
  payload: CarryCredentialPayload;
  payloadB64: string;
  signature: string;
}

function isValidCarryPayloadShape(value: unknown): value is CarryCredentialPayload {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.credentialId === 'string' &&
    p.credentialId.length > 0 &&
    typeof p.weaponRef === 'string' &&
    p.weaponRef.length > 0 &&
    typeof p.holderRef === 'string' &&
    p.holderRef.length > 0 &&
    typeof p.unitId === 'string' &&
    p.unitId.length > 0 &&
    typeof p.issuedAt === 'string' &&
    typeof p.expiresAt === 'string' &&
    typeof p.keyVersion === 'string' &&
    p.keyVersion.length > 0 &&
    typeof p.purpose === 'string'
  );
}

export function parseSignedCarryCredentialInput(rawInput: string): ParsedSignedParts | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('SINCRA1.')) {
    const parts = trimmed.split('.');
    if (parts.length !== 3) return null;
    const [, payloadB64, signature] = parts;
    if (!payloadB64 || !signature) return null;
    try {
      const jsonStr = bytesToUtf8(base64UrlDecode(payloadB64));
      const payload = JSON.parse(jsonStr) as unknown;
      if (!isValidCarryPayloadShape(payload)) return null;
      return { payload, payloadB64, signature };
    } catch {
      return null;
    }
  }

  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (typeof parsed.compactToken === 'string') {
      return parseSignedCarryCredentialInput(parsed.compactToken);
    }
    if (isValidCarryPayloadShape(parsed.payload) && typeof parsed.signature === 'string') {
      const payloadB64 = base64UrlEncode(utf8ToBytes(JSON.stringify(parsed.payload)));
      return {
        payload: parsed.payload,
        payloadB64,
        signature: parsed.signature,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export interface VerifyCarryCredentialParams {
  rawInput: string;
  publicKeys: CredentialPublicKeyRecord[];
  revocations: RevocationListEntry[];
  lastRevocationSyncAt: string | null;
  nowMs?: number;
  isRemoteUnit?: boolean;
  standardMaxAgeHours?: number;
  remoteMaxAgeHours?: number;
}

export async function verifyCarryCredentialOffline(
  params: VerifyCarryCredentialParams
): Promise<CredentialVerificationResult> {
  const standardMaxAgeHours = params.standardMaxAgeHours ?? 24;
  const remoteMaxAgeHours = params.remoteMaxAgeHours ?? 72;
  const isRemoteUnitProfile = Boolean(params.isRemoteUnit);
  const thresholdHours = isRemoteUnitProfile ? remoteMaxAgeHours : standardMaxAgeHours;
  const nowMs = params.nowMs ?? Date.now();

  const lastSyncMs = params.lastRevocationSyncAt ? Date.parse(params.lastRevocationSyncAt) : NaN;
  const revocationAgeHours = Number.isFinite(lastSyncMs)
    ? Math.max(0, (nowMs - lastSyncMs) / 3_600_000)
    : null;

  const parsed = parseSignedCarryCredentialInput(params.rawInput);
  if (!parsed) {
    return {
      status: 'INVALID_SIGNATURE',
      payload: null,
      reason: 'Formato da credencial inválido ou corrompido.',
      revocationAgeHours,
      thresholdHours,
      isRemoteUnitProfile,
    };
  }

  const keyRecord = params.publicKeys.find((k) => k.keyVersion === parsed.payload.keyVersion);
  if (!keyRecord || !keyRecord.active) {
    return {
      status: 'INVALID_SIGNATURE',
      payload: parsed.payload,
      reason: `Chave pública "${parsed.payload.keyVersion}" inexistente ou desactivada.`,
      revocationAgeHours,
      thresholdHours,
      isRemoteUnitProfile,
    };
  }

  let signatureValid = false;
  try {
    const cryptoApi = getCrypto();
    const publicKey = await importEcdsaPublicKeyFromJwk(keyRecord.jwk);
    const sigBytes = new Uint8Array(base64UrlDecode(parsed.signature));
    const signedBytes = new Uint8Array(utf8ToBytes(parsed.payloadB64));
    signatureValid = await cryptoApi.subtle.verify(
      {
        name: 'ECDSA',
        hash: 'SHA-256',
      },
      publicKey,
      sigBytes,
      signedBytes
    );
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    return {
      status: 'INVALID_SIGNATURE',
      payload: parsed.payload,
      reason: 'Assinatura digital ECDSA P-256 inválida ou payload adulterado.',
      revocationAgeHours,
      thresholdHours,
      isRemoteUnitProfile,
    };
  }

  const revokedEntry = params.revocations.find(
    (entry) => entry.credentialId === parsed.payload.credentialId && entry.revoked
  );
  if (revokedEntry) {
    return {
      status: 'REVOKED',
      payload: parsed.payload,
      reason: `Credencial revogada (${revokedEntry.reason || 'ordem administrativa'}).`,
      revocationAgeHours,
      thresholdHours,
      isRemoteUnitProfile,
    };
  }

  const expiresMs = Date.parse(parsed.payload.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return {
      status: 'EXPIRED',
      payload: parsed.payload,
      reason: 'Credencial de porte expirada.',
      revocationAgeHours,
      thresholdHours,
      isRemoteUnitProfile,
    };
  }

  if (revocationAgeHours === null || revocationAgeHours > thresholdHours) {
    return {
      status: 'VALID_STALE_REVOCATIONS',
      payload: parsed.payload,
      reason:
        revocationAgeHours === null
          ? `Assinatura autêntica, mas sem lista local de revogações sincronizada (limite ${thresholdHours}h).`
          : `Assinatura autêntica, mas lista de revogações desactualizada há ${revocationAgeHours.toFixed(1)}h (limite ${thresholdHours}h).`,
      revocationAgeHours,
      thresholdHours,
      isRemoteUnitProfile,
    };
  }

  return {
    status: 'VALID_SYNCED',
    payload: parsed.payload,
    reason: `Assinatura ECDSA P-256 autêntica e lista de revogações sincronizada (${revocationAgeHours.toFixed(1)}h / máx. ${thresholdHours}h).`,
    revocationAgeHours,
    thresholdHours,
    isRemoteUnitProfile,
  };
}
