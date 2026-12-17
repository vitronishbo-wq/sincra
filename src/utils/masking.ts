import type { AnyUserRole, AppUser, Asset, AuditLog, Movement, Personnel, PiiRecord } from '../types';

export const REDACTED_NAME = 'Oculto (Sigilo)';
export const REDACTED_ID = '—';
export const PROTECTED_PII_PLACEHOLDER = 'Atribuído (Ref. Protegida)';
export const OPERATIONAL_SIGILO_LABEL = 'Atribuído (OP-Sigilo)';

const OPERATIONAL_CODENAME_RE = /^OP-[A-Z0-9_-]{2,24}$/i;
const EXPLICIT_NIP_PATTERN_RE = /\b(?:NIP|MATRICULA|MATRÍCULA)\s*[-:#]?\s*[A-Z0-9-]{3,}/gi;

export function getPersonnelOperationalCodename(personId: string): string {
  const clean = personId.trim();
  if (!clean) return 'OP-000000';
  return `OP-${clean.slice(-6).toUpperCase()}`;
}

export function isOperationalCodename(value: string | null | undefined): boolean {
  return Boolean(value && OPERATIONAL_CODENAME_RE.test(value.trim()));
}

export function isSafeNonCivilCustodianLabel(value: string | null | undefined): boolean {
  const clean = (value ?? '').trim();
  if (!clean) return true;
  if (
    clean === 'Arrecadação' ||
    clean === 'Arrecadação SPCB' ||
    clean === 'Abatido' ||
    clean === 'Atribuído' ||
    clean === PROTECTED_PII_PLACEHOLDER ||
    clean === OPERATIONAL_SIGILO_LABEL ||
    clean === REDACTED_NAME ||
    clean === REDACTED_ID ||
    isOperationalCodename(clean)
  ) {
    return true;
  }
  return false;
}

export function containsExplicitNipPattern(value: string | null | undefined): boolean {
  if (!value) return false;
  EXPLICIT_NIP_PATTERN_RE.lastIndex = 0;
  return EXPLICIT_NIP_PATTERN_RE.test(value);
}

export function stripExplicitNipPatterns(value: string | null | undefined): string {
  if (!value) return '';
  EXPLICIT_NIP_PATTERN_RE.lastIndex = 0;
  return value.replace(EXPLICIT_NIP_PATTERN_RE, '[NIP-PROTEGIDO]');
}

export function isAuditorRole(role: AnyUserRole | null | undefined): boolean {
  return role === 'Auditor' || role === 'AUDITOR_NACIONAL' || role === 'AUDITOR_PROVINCIAL';
}

export function maskPersonName(
  name: string | null | undefined,
  role: AnyUserRole | null | undefined,
  canViewPii = true
): string {
  if (!name) return '—';
  if (isAuditorRole(role) || !canViewPii) {
    return REDACTED_NAME;
  }
  return name;
}

export function formatOperationalCustodianLabel(
  name: string | null | undefined,
  personId: string | null | undefined,
  role: AnyUserRole | null | undefined,
  canViewPii = true
): string {
  const cleanName = (name ?? '').trim();
  if (cleanName === 'Arrecadação' || cleanName === 'Abatido') {
    if (!isAuditorRole(role)) return cleanName;
  }
  if (isAuditorRole(role)) {
    return REDACTED_NAME;
  }
  if (!canViewPii) {
    return personId
      ? `${REDACTED_NAME} · ${getPersonnelOperationalCodename(personId)}`
      : REDACTED_NAME;
  }
  return maskPersonName(name, role, canViewPii);
}

export function maskMatricula(
  matricula: string | null | undefined,
  role: AnyUserRole | null | undefined,
  canViewPii = true
): string {
  if (!matricula) return '—';
  if (isAuditorRole(role) || !canViewPii) {
    return REDACTED_ID;
  }
  return matricula;
}

export function maskEmail(
  email: string | null | undefined,
  role: AnyUserRole | null | undefined,
  canViewPii = true
): string {
  if (!email) return '—';
  if (isAuditorRole(role) || !canViewPii) {
    return REDACTED_ID;
  }
  return email;
}

/**
 * Projecção de serviço para separar PII do canal de auditoria:
 * - Auditores (ou sectores com allowPiiView=false / Nível 1 Contenção) recebem apenas metadados institucionais.
 * - Operadores sem PII mantêm apenas o ID opaco para referência OP-XXXXXX e integridade de UPDATE.
 * - Administradores/Operadores autorizados hidratam nome/cargo a partir de /pii_records (ou legado).
 */
export function projectAssetForActor(
  asset: Asset,
  role: AnyUserRole,
  piiByEntityKey: Map<string, PiiRecord>,
  canViewPii = true
): Asset {
  const auditor = isAuditorRole(role);
  if (auditor || !canViewPii) {
    return {
      ...asset,
      responsavelAtualId: auditor ? null : asset.responsavelAtualId,
      responsavelAtualNome:
        asset.estado === 'Em Arrecadação'
          ? 'Arrecadação'
          : asset.estado === 'Abatido'
            ? 'Abatido'
            : REDACTED_NAME,
    };
  }

  const pii = piiByEntityKey.get(`inventory:${asset.id}`);
  if (pii?.responsavelNome) {
    return {
      ...asset,
      responsavelAtualNome: pii.responsavelNome,
    };
  }
  return asset;
}

export function projectMovementForActor(
  movement: Movement,
  role: AnyUserRole,
  piiByEntityKey: Map<string, PiiRecord>,
  canViewPii = true
): Movement {
  const auditor = isAuditorRole(role);
  if (auditor || !canViewPii) {
    return {
      ...movement,
      responsavelRecebedorId: auditor ? null : movement.responsavelRecebedorId,
      responsavelRecebedorNome: REDACTED_NAME,
      responsavelRecebedorCargo: REDACTED_ID,
      registadoPorNome: REDACTED_NAME,
    };
  }

  const pii = piiByEntityKey.get(`movements:${movement.id}`);
  if (!pii) return movement;
  return {
    ...movement,
    responsavelRecebedorNome: pii.responsavelNome || movement.responsavelRecebedorNome,
    responsavelRecebedorCargo: pii.responsavelCargo || movement.responsavelRecebedorCargo,
    registadoPorNome: pii.registadoPorNome || movement.registadoPorNome,
  };
}

export function projectAuditLogForActor(
  log: AuditLog,
  role: AnyUserRole,
  piiByEntityKey: Map<string, PiiRecord>,
  canViewPii = true
): AuditLog {
  if (isAuditorRole(role) || !canViewPii) {
    return {
      ...log,
      actorNome: REDACTED_NAME,
    };
  }

  const pii = piiByEntityKey.get(`audit_logs:${log.id}`);
  if (pii?.actorNome) {
    return {
      ...log,
      actorNome: pii.actorNome,
    };
  }
  return log;
}

export function projectPersonnelForActor(
  person: Personnel,
  role: AnyUserRole,
  canViewPii = true
): Personnel {
  if (isAuditorRole(role) || !canViewPii) {
    return {
      ...person,
      nomeCompleto: getPersonnelOperationalCodename(person.id),
      numeroMatricula: REDACTED_ID,
      cargo: REDACTED_ID,
    };
  }
  return person;
}

export function projectUserForActor(
  user: AppUser,
  role: AnyUserRole,
  canViewPii = true
): AppUser {
  if (isAuditorRole(role) || !canViewPii) {
    return {
      ...user,
      nome: getPersonnelOperationalCodename(user.uid),
      email: REDACTED_ID,
    };
  }
  return user;
}
