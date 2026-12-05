import type { AnyUserRole, Asset, AuditLog, Movement, PiiRecord } from '../types';

export const REDACTED_NAME = 'Oculto (Sigilo)';
export const REDACTED_ID = '—';
export const PROTECTED_PII_PLACEHOLDER = 'Atribuído (Ref. Protegida)';

export function isAuditorRole(role: AnyUserRole | null | undefined): boolean {
  return role === 'Auditor' || role === 'AUDITOR_NACIONAL' || role === 'AUDITOR_PROVINCIAL';
}

export function maskPersonName(
  name: string | null | undefined,
  role: AnyUserRole | null | undefined
): string {
  if (!name) return '—';
  if (isAuditorRole(role)) {
    return REDACTED_NAME;
  }
  return name;
}

export function maskMatricula(
  matricula: string | null | undefined,
  role: AnyUserRole | null | undefined
): string {
  if (!matricula) return '—';
  if (isAuditorRole(role)) {
    return REDACTED_ID;
  }
  return matricula;
}

export function maskEmail(
  email: string | null | undefined,
  role: AnyUserRole | null | undefined
): string {
  if (!email) return '—';
  if (isAuditorRole(role)) {
    return REDACTED_ID;
  }
  return email;
}

/**
 * Projecção de serviço para separar PII do canal de auditoria:
 * - Auditores recebem apenas metadados institucionais (nunca hidratam /pii_records e limpam campos legados).
 * - Administradores/Operadores dentro do âmbito hidratam o nome/cargo a partir de /pii_records (ou legado).
 */
export function projectAssetForActor(
  asset: Asset,
  role: AnyUserRole,
  piiByEntityKey: Map<string, PiiRecord>
): Asset {
  if (isAuditorRole(role)) {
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
  piiByEntityKey: Map<string, PiiRecord>
): Movement {
  if (isAuditorRole(role)) {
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
  piiByEntityKey: Map<string, PiiRecord>
): AuditLog {
  if (isAuditorRole(role)) {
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
