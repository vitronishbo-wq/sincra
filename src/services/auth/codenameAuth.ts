import { containsExplicitNipPattern } from '../../utils/masking';
import { derivePbkdf2Hex } from '../security/webCrypto';

export const CODENAME_AUTH_EMAIL_DOMAIN = 'auth.sincra.ao';
export const CODENAME_PBKDF2_ITERATIONS = 100_000;

const CODENAME_REGEX = /^[A-Z0-9][A-Z0-9._-]{2,31}$/;

export function normalizeCodename(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9._-]/g, '');
}

export function normalizeCodenameSlug(raw: string): string {
  return normalizeCodename(raw).toLowerCase();
}

export function validateCodenameFormat(raw: string): { valid: boolean; reason?: string; canonical: string } {
  const canonical = normalizeCodename(raw);
  if (containsExplicitNipPattern(canonical)) {
    return {
      valid: false,
      canonical,
      reason: 'O codinome operacional não pode conter NIP ou matrícula civil.',
    };
  }
  if (!CODENAME_REGEX.test(canonical)) {
    return {
      valid: false,
      canonical,
      reason: 'O codinome deve ter entre 3 e 32 caracteres (ex.: OP-LUA-01).',
    };
  }
  return { valid: true, canonical };
}

export function codenameToAuthEmail(codename: string): string {
  const slug = normalizeCodenameSlug(codename);
  if (!slug) {
    throw new Error('Codinome operacional inválido.');
  }
  return `${slug}@${CODENAME_AUTH_EMAIL_DOMAIN}`;
}

export function isCodenameAuthEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(`@${CODENAME_AUTH_EMAIL_DOMAIN}`);
}

export async function deriveCodenameAuthPassword(codename: string, pin6: string): Promise<string> {
  const canonical = normalizeCodename(codename);
  if (!CODENAME_REGEX.test(canonical)) {
    throw new Error('Codinome operacional inválido.');
  }
  if (!/^\d{6}$/.test(pin6)) {
    throw new Error('O PIN operacional deve conter exactamente 6 dígitos numéricos.');
  }
  const salt = `SINCRA-CODENAME-AUTH-V2:${canonical}`;
  const derivedHex = await derivePbkdf2Hex(pin6, salt, CODENAME_PBKDF2_ITERATIONS, 256);
  return `Sc!${derivedHex.slice(0, 44)}#9A`;
}

export function suggestOperationalCodename(provinceCode = 'OP'): string {
  const prefix = provinceCode
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4) || 'OP';
  const bytes = new Uint8Array(2);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    bytes[0] = Math.floor(Math.random() * 256);
    bytes[1] = Math.floor(Math.random() * 256);
  }
  const num = (((bytes[0] << 8) | bytes[1]) % 900 + 100).toString();
  return `OP-${prefix}-${num}`;
}
