import type { UserRole } from '../types';

export const REDACTED_NAME = 'Oculto (Sigilo)';
export const REDACTED_ID = '—';

export function isAuditorRole(role: UserRole | null | undefined): boolean {
  return role === 'Auditor';
}

export function maskPersonName(name: string | null | undefined, role: UserRole | null | undefined): string {
  if (!name) return '—';
  if (isAuditorRole(role)) {
    return REDACTED_NAME;
  }
  return name;
}

export function maskMatricula(matricula: string | null | undefined, role: UserRole | null | undefined): string {
  if (!matricula) return '—';
  if (isAuditorRole(role)) {
    return REDACTED_ID;
  }
  return matricula;
}

export function maskEmail(email: string | null | undefined, role: UserRole | null | undefined): string {
  if (!email) return '—';
  if (isAuditorRole(role)) {
    return REDACTED_ID;
  }
  return email;
}
