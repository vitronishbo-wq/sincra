import type { ProvinceId } from './geography';

export const ROLE_CODES = [
  'ADMIN_NACIONAL',
  'ADMIN_PROVINCIAL',
  'ADMIN_MUNICIPAL',
  'OPERADOR',
  'AUDITOR_NACIONAL',
  'AUDITOR_PROVINCIAL',
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];

export type LegacyRoleCode = 'Administrador' | 'Operador' | 'Auditor';

export type AnyUserRole = RoleCode | LegacyRoleCode;

export const SCOPE_TYPES = ['NATIONAL', 'PROVINCE', 'UNIT'] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];

export const SCOPE_MODES = ['NATIONAL', 'SUBTREE', 'EXACT'] as const;
export type ScopeMode = (typeof SCOPE_MODES)[number];

export interface TerritorialScope {
  role: RoleCode;
  rawRole: AnyUserRole;
  isLegacyCompat: boolean;
  scopeType: ScopeType;
  scopeMode: ScopeMode;
  scopeUnitId: string | null;
  provinceIds: ProvinceId[];
}

export const ROLE_LABELS: Record<AnyUserRole, string> = {
  ADMIN_NACIONAL: 'Administrador Nacional',
  ADMIN_PROVINCIAL: 'Administrador Provincial',
  ADMIN_MUNICIPAL: 'Administrador Municipal',
  OPERADOR: 'Operador de Unidade',
  AUDITOR_NACIONAL: 'Auditor Nacional',
  AUDITOR_PROVINCIAL: 'Auditor Provincial',
  Administrador: 'Administrador (Legado)',
  Operador: 'Operador (Legado)',
  Auditor: 'Auditor (Legado)',
};

export const SCOPE_MODE_LABELS: Record<ScopeMode, string> = {
  NATIONAL: 'Âmbito Nacional',
  SUBTREE: 'Hierarquia / Sub-árvore',
  EXACT: 'Unidade Exacta',
};
