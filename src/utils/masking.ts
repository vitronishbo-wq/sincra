import type { AnyUserRole, Asset, AuditLog, Movement, PiiRecord } from '../types';

export const REDACTED_NAME = 'Oculto (Sigilo)';
export const REDACTED_ID = '—';
export const PROTECTED_PII_PLACEHOLDER = 'Atribuído (Ref. Protegida)';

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
 * - Administradores/Operadores autorizados hidratam nome/cargo a partir de /pii_records (ou legado).
 */
export function projectAssetForActor(
  asset: Asset,
  role: AnyUserRole,
  piiByEntityKey: Map<string, PiiRecord>,
  canViewPii = true
): Asset {
  if (isAuditorRole(role) || !canViewPii) {
    return {
      ...asset,
      responsavelAtualId: null,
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
  if (isAuditorRole(role) || !canViewPii) {
    return {
      ...movement,
      responsavelRecebedorId: null,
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
