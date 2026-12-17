import {
  CRITICAL_OFFLINE_BLOCKED_MOVEMENTS,
  SECURITY_LEVEL_META,
  type ActorContext,
  type AnyUserRole,
  type AppUser,
  type AssetStatus,
  type MovementType,
  type ProvinceId,
  type RoleCode,
  type ScopeMode,
  type ScopeType,
  type SectorCapabilities,
  type SecurityLevel,
  type SecurityPolicy,
  type TerritorialScope,
  type Unit,
} from '../types';
import { isAuditorRole } from './masking';

export function isCriticalMovementBlockedOffline(type: MovementType, isOnline: boolean): boolean {
  if (isOnline) return false;
  return CRITICAL_OFFLINE_BLOCKED_MOVEMENTS.includes(type);
}

/**
 * Resolve o perfil e âmbito territorial a partir do documento /users/{uid}.
 * REGRA CRÍTICA (Segurança):
 * - Nunca atribui NATIONAL automaticamente a perfis legados ('Administrador' / 'Auditor').
 * - Nunca infere nem atribui automaticamente PROVINCE ou SUBTREE a contas legadas
 *   sem vínculo territorial explicitamente validado no documento; ficam restritas a
 *   EXACT na sua unidade original até atribuição explícita por ADMIN_NACIONAL.
 */
export function resolveTerritorialScope(
  user: Pick<
    AppUser,
    'role' | 'unidadeId' | 'scopeType' | 'scopeMode' | 'scopeUnitId' | 'provinceIds'
  >,
  unitProvinceFallback?: ProvinceId
): TerritorialScope {
  const explicitProvs: ProvinceId[] =
    user.provinceIds && user.provinceIds.length > 0 ? user.provinceIds : [];
  const unitAnchor = user.scopeUnitId ?? user.unidadeId ?? null;
  const fallbackProvs: ProvinceId[] =
    explicitProvs.length > 0 ? explicitProvs : unitProvinceFallback ? [unitProvinceFallback] : [];

  const hasExplicitValidatedProvinceScope =
    user.scopeType === 'PROVINCE' &&
    user.scopeMode === 'SUBTREE' &&
    explicitProvs.length > 0;

  const hasExplicitValidatedUnitScope =
    user.scopeType === 'UNIT' &&
    (user.scopeMode === 'EXACT' || user.scopeMode === 'SUBTREE') &&
    Boolean(user.scopeUnitId);

  switch (user.role) {
    case 'ADMIN_NACIONAL': {
      if (user.scopeMode === 'NATIONAL' && user.scopeType === 'NATIONAL') {
        return {
          role: 'ADMIN_NACIONAL',
          rawRole: user.role,
          isLegacyCompat: false,
          scopeType: 'NATIONAL',
          scopeMode: 'NATIONAL',
          scopeUnitId: null,
          provinceIds: [],
        };
      }
      if (hasExplicitValidatedProvinceScope) {
        return {
          role: 'ADMIN_PROVINCIAL',
          rawRole: user.role,
          isLegacyCompat: false,
          scopeType: 'PROVINCE',
          scopeMode: 'SUBTREE',
          scopeUnitId: unitAnchor,
          provinceIds: explicitProvs,
        };
      }
      return {
        role: 'ADMIN_MUNICIPAL',
        rawRole: user.role,
        isLegacyCompat: false,
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: unitAnchor,
        provinceIds: fallbackProvs,
      };
    }

    case 'ADMIN_PROVINCIAL':
      if (explicitProvs.length === 0) {
        return {
          role: 'ADMIN_PROVINCIAL',
          rawRole: user.role,
          isLegacyCompat: false,
          scopeType: 'UNIT',
          scopeMode: 'EXACT',
          scopeUnitId: unitAnchor,
          provinceIds: fallbackProvs,
        };
      }
      return {
        role: 'ADMIN_PROVINCIAL',
        rawRole: user.role,
        isLegacyCompat: false,
        scopeType: 'PROVINCE',
        scopeMode: 'SUBTREE',
        scopeUnitId: unitAnchor,
        provinceIds: explicitProvs,
      };

    case 'ADMIN_MUNICIPAL':
      return {
        role: 'ADMIN_MUNICIPAL',
        rawRole: user.role,
        isLegacyCompat: false,
        scopeType: 'UNIT',
        scopeMode: user.scopeMode === 'EXACT' ? 'EXACT' : 'SUBTREE',
        scopeUnitId: unitAnchor,
        provinceIds: fallbackProvs,
      };

    case 'OPERADOR':
    case 'Operador':
      return {
        role: 'OPERADOR',
        rawRole: user.role,
        isLegacyCompat: user.role === 'Operador',
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: unitAnchor,
        provinceIds: fallbackProvs,
      };

    case 'AUDITOR_NACIONAL':
      if (user.scopeMode === 'NATIONAL' && user.scopeType === 'NATIONAL') {
        return {
          role: 'AUDITOR_NACIONAL',
          rawRole: user.role,
          isLegacyCompat: false,
          scopeType: 'NATIONAL',
          scopeMode: 'NATIONAL',
          scopeUnitId: null,
          provinceIds: [],
        };
      }
      if (hasExplicitValidatedProvinceScope) {
        return {
          role: 'AUDITOR_PROVINCIAL',
          rawRole: user.role,
          isLegacyCompat: false,
          scopeType: 'PROVINCE',
          scopeMode: 'SUBTREE',
          scopeUnitId: unitAnchor,
          provinceIds: explicitProvs,
        };
      }
      return {
        role: 'AUDITOR_PROVINCIAL',
        rawRole: user.role,
        isLegacyCompat: false,
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: unitAnchor,
        provinceIds: fallbackProvs,
      };

    case 'AUDITOR_PROVINCIAL':
      if (explicitProvs.length === 0) {
        return {
          role: 'AUDITOR_PROVINCIAL',
          rawRole: user.role,
          isLegacyCompat: false,
          scopeType: 'UNIT',
          scopeMode: 'EXACT',
          scopeUnitId: unitAnchor,
          provinceIds: fallbackProvs,
        };
      }
      return {
        role: 'AUDITOR_PROVINCIAL',
        rawRole: user.role,
        isLegacyCompat: false,
        scopeType: 'PROVINCE',
        scopeMode: 'SUBTREE',
        scopeUnitId: unitAnchor,
        provinceIds: explicitProvs,
      };

    // Auditor legado sem vínculo explícito validado -> restrito a EXACT na unidade original
    case 'Auditor':
      if (hasExplicitValidatedProvinceScope) {
        return {
          role: 'AUDITOR_PROVINCIAL',
          rawRole: user.role,
          isLegacyCompat: true,
          scopeType: 'PROVINCE',
          scopeMode: 'SUBTREE',
          scopeUnitId: unitAnchor,
          provinceIds: explicitProvs,
        };
      }
      if (hasExplicitValidatedUnitScope) {
        return {
          role: 'AUDITOR_PROVINCIAL',
          rawRole: user.role,
          isLegacyCompat: true,
          scopeType: 'UNIT',
          scopeMode: user.scopeMode as ScopeMode,
          scopeUnitId: unitAnchor,
          provinceIds: fallbackProvs,
        };
      }
      return {
        role: 'AUDITOR_PROVINCIAL',
        rawRole: user.role,
        isLegacyCompat: true,
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: user.unidadeId ?? unitAnchor,
        provinceIds: [],
      };

    // Administrador legado sem vínculo explícito validado -> restrito a EXACT na unidade original
    case 'Administrador':
    default:
      if (hasExplicitValidatedProvinceScope) {
        return {
          role: 'ADMIN_PROVINCIAL',
          rawRole: user.role,
          isLegacyCompat: true,
          scopeType: 'PROVINCE',
          scopeMode: 'SUBTREE',
          scopeUnitId: unitAnchor,
          provinceIds: explicitProvs,
        };
      }
      if (hasExplicitValidatedUnitScope) {
        return {
          role: 'ADMIN_MUNICIPAL',
          rawRole: user.role,
          isLegacyCompat: true,
          scopeType: 'UNIT',
          scopeMode: user.scopeMode as ScopeMode,
          scopeUnitId: unitAnchor,
          provinceIds: fallbackProvs,
        };
      }
      return {
        role: 'ADMIN_MUNICIPAL',
        rawRole: user.role,
        isLegacyCompat: true,
        scopeType: 'UNIT',
        scopeMode: 'EXACT',
        scopeUnitId: user.unidadeId ?? unitAnchor,
        provinceIds: [],
      };
  }
}

export function canWriteInventory(role: AnyUserRole): boolean {
  return !isAuditorRole(role);
}

export function canWritePersonnel(role: AnyUserRole): boolean {
  return !isAuditorRole(role);
}

export function canManageUnits(role: AnyUserRole): boolean {
  return (
    role === 'ADMIN_NACIONAL' ||
    role === 'ADMIN_PROVINCIAL' ||
    role === 'ADMIN_MUNICIPAL' ||
    role === 'Administrador'
  );
}

export function canManageUsers(role: AnyUserRole): boolean {
  return canManageUnits(role);
}

export function isLegacyExactAdminActor(
  actor: Pick<ActorContext, 'rawRole' | 'scopeMode'>
): boolean {
  return actor.rawRole === 'Administrador' && actor.scopeMode !== 'SUBTREE';
}

export function canReadUsersScope(
  actor: Pick<ActorContext, 'role' | 'rawRole' | 'scopeMode'>
): boolean {
  return canManageUsers(actor.role) && !isLegacyExactAdminActor(actor);
}

export function isProfileActiveForRules(
  profile: Pick<
    AppUser,
    | 'estado'
    | 'status'
    | 'rawEstado'
    | 'rawStatus'
    | 'revoked'
    | 'suspended'
    | 'blocked'
    | 'disabled'
    | 'active'
  >
): boolean {
  if (
    profile.revoked === true ||
    profile.suspended === true ||
    profile.blocked === true ||
    profile.disabled === true ||
    profile.active === false
  ) {
    return false;
  }
  const estadoVal = profile.rawEstado !== undefined ? profile.rawEstado : (profile.estado ?? null);
  const statusVal = profile.rawStatus !== undefined ? profile.rawStatus : (profile.status ?? null);
  const hasExplicitActive = estadoVal === 'Ativo' || statusVal === 'Ativo';
  const estadoOk = estadoVal === null || estadoVal === undefined || estadoVal === 'Ativo';
  const statusOk = statusVal === null || statusVal === undefined || statusVal === 'Ativo';
  return hasExplicitActive && estadoOk && statusOk;
}

export function canManageTerritorialCatalog(
  actor: Pick<ActorContext, 'role' | 'scopeMode' | 'scopeType'>
): boolean {
  return (
    actor.role === 'ADMIN_NACIONAL' &&
    actor.scopeMode === 'NATIONAL' &&
    actor.scopeType === 'NATIONAL'
  );
}

export function getAllowedProvinceIds(
  actor: Pick<ActorContext, 'scopeMode' | 'provinceIds'>
): ProvinceId[] | 'ALL' {
  if (actor.scopeMode === 'NATIONAL') return 'ALL';
  return actor.provinceIds;
}

export function computeUnitAncestorIds(parentUnit: Unit | null | undefined): string[] {
  if (!parentUnit) return [];
  return Array.from(new Set([...parentUnit.ancestorIds, parentUnit.id]));
}

export function isUnitWithinScope(
  unit: Pick<
    Unit,
    'id' | 'provinceId' | 'ancestorIds' | 'jurisdictionCommandId' | 'delegacaoMunicipalId'
  >,
  actor: Pick<ActorContext, 'scopeMode' | 'scopeType' | 'scopeUnitId' | 'unidadeId' | 'provinceIds'>
): boolean {
  if (actor.scopeMode === 'NATIONAL') return true;
  const anchorId = actor.scopeUnitId ?? actor.unidadeId;
  if (actor.scopeMode === 'EXACT') {
    return unit.id === anchorId;
  }
  if (actor.scopeType === 'PROVINCE') {
    return actor.provinceIds.includes(unit.provinceId);
  }
  // SUBTREE em UNIT: inclui descendentes orgânicos e unidades de especialidade com âncora operacional no Comando Municipal
  return (
    unit.id === anchorId ||
    unit.ancestorIds.includes(anchorId) ||
    unit.jurisdictionCommandId === anchorId ||
    unit.delegacaoMunicipalId === anchorId
  );
}

export function getAssignableRolesForCreator(
  creator: Pick<ActorContext, 'role' | 'scopeMode' | 'isLegacyCompat'>
): RoleCode[] {
  if (creator.isLegacyCompat && creator.scopeMode === 'EXACT') {
    return [];
  }
  if (creator.role === 'ADMIN_NACIONAL' && creator.scopeMode === 'NATIONAL') {
    return [
      'ADMIN_NACIONAL',
      'ADMIN_PROVINCIAL',
      'ADMIN_MUNICIPAL',
      'OPERADOR',
      'AUDITOR_NACIONAL',
      'AUDITOR_PROVINCIAL',
    ];
  }
  if (creator.role === 'ADMIN_PROVINCIAL' && creator.scopeMode === 'SUBTREE') {
    return ['ADMIN_MUNICIPAL', 'OPERADOR', 'AUDITOR_PROVINCIAL'];
  }
  if (creator.role === 'ADMIN_MUNICIPAL' && creator.scopeMode === 'SUBTREE') {
    return ['OPERADOR'];
  }
  return [];
}

export function defaultScopeForRole(role: RoleCode): { scopeType: ScopeType; scopeMode: ScopeMode } {
  switch (role) {
    case 'ADMIN_NACIONAL':
    case 'AUDITOR_NACIONAL':
      return { scopeType: 'NATIONAL', scopeMode: 'NATIONAL' };
    case 'ADMIN_PROVINCIAL':
    case 'AUDITOR_PROVINCIAL':
      return { scopeType: 'PROVINCE', scopeMode: 'SUBTREE' };
    case 'ADMIN_MUNICIPAL':
      return { scopeType: 'UNIT', scopeMode: 'SUBTREE' };
    case 'OPERADOR':
      return { scopeType: 'UNIT', scopeMode: 'EXACT' };
  }
}

export function canAdminModifyUser(
  actorUid: string,
  targetUid: string,
  actorRole: AnyUserRole
): { allowed: boolean; reason?: string } {
  if (!canManageUsers(actorRole)) {
    return { allowed: false, reason: 'Apenas Administradores gerem utilizadores.' };
  }
  if (actorUid === targetUid) {
    return {
      allowed: false,
      reason: 'Administrador não pode alterar o próprio perfil ou estado.',
    };
  }
  return { allowed: true };
}

export function validateUserScopeAssignment(
  creator: ActorContext,
  targetRole: RoleCode,
  targetScopeType: ScopeType,
  targetScopeMode: ScopeMode,
  targetProvinceIds: ProvinceId[],
  targetUnit: Unit | null | undefined
): { allowed: boolean; reason?: string } {
  const assignable = getAssignableRolesForCreator(creator);
  if (!assignable.includes(targetRole)) {
    return {
      allowed: false,
      reason: `O seu perfil (${creator.role}) não pode atribuir o perfil ${targetRole}.`,
    };
  }

  if (
    (targetScopeMode === 'NATIONAL' || targetScopeType === 'NATIONAL') &&
    creator.scopeMode !== 'NATIONAL'
  ) {
    return {
      allowed: false,
      reason: 'Proibido atribuir âmbito nacional sem possuir competência nacional.',
    };
  }

  if (targetScopeMode !== 'NATIONAL') {
    if (!targetUnit) {
      return { allowed: false, reason: 'Selecione uma unidade de referência válida.' };
    }
    if (!isUnitWithinScope(targetUnit, creator)) {
      return {
        allowed: false,
        reason: 'A unidade atribuída está fora do seu âmbito territorial.',
      };
    }
    if (creator.scopeMode !== 'NATIONAL') {
      const invalidProvince = targetProvinceIds.find((p) => !creator.provinceIds.includes(p));
      if (invalidProvince) {
        return {
          allowed: false,
          reason: `Província ${invalidProvince} fora da competência territorial do criador.`,
        };
      }
    }
  }

  return { allowed: true };
}

const ROLE_ASSIGNMENT_RANK: Record<RoleCode, number> = {
  OPERADOR: 1,
  AUDITOR_PROVINCIAL: 2,
  ADMIN_MUNICIPAL: 3,
  ADMIN_PROVINCIAL: 4,
  AUDITOR_NACIONAL: 5,
  ADMIN_NACIONAL: 6,
};

export function isRoleWithinPolicyCeiling(role: RoleCode, maxRole: RoleCode): boolean {
  return ROLE_ASSIGNMENT_RANK[role] <= ROLE_ASSIGNMENT_RANK[maxRole];
}

export type SectorPolicyTarget =
  | {
      unitId?: string | null;
      provinceId?: ProvinceId | null;
      jurisdictionCommandId?: string | null;
      delegacaoMunicipalId?: string | null;
    }
  | Pick<Unit, 'id' | 'provinceId' | 'jurisdictionCommandId' | 'delegacaoMunicipalId'>
  | null
  | undefined;

export function resolveEffectiveSectorPolicy(
  policies: SecurityPolicy[],
  target: SectorPolicyTarget
): {
  effectivePolicy: SecurityPolicy | null;
  unitPolicy: SecurityPolicy | null;
  jurisdictionPolicy: SecurityPolicy | null;
  provincePolicy: SecurityPolicy | null;
  isLockdown: boolean;
  lockdownReason: string;
  hasInvalidPolicy: boolean;
  invalidPolicyReason: string;
} {
  if (!policies || policies.length === 0) {
    return {
      effectivePolicy: null,
      unitPolicy: null,
      jurisdictionPolicy: null,
      provincePolicy: null,
      isLockdown: false,
      lockdownReason: '',
      hasInvalidPolicy: false,
      invalidPolicyReason: '',
    };
  }

  const unitId =
    target && 'id' in target
      ? target.id
      : target && 'unitId' in target
        ? target.unitId ?? null
        : null;
  const rawJurisdictionId = target?.jurisdictionCommandId ?? target?.delegacaoMunicipalId ?? null;
  const jurisdictionId =
    rawJurisdictionId && rawJurisdictionId !== unitId ? rawJurisdictionId : null;
  const provinceId = target?.provinceId ?? null;

  const unitPolicy = unitId
    ? policies.find((p) => p.targetType === 'UNIT' && p.targetId === unitId) ?? null
    : null;
  const jurisdictionPolicy = jurisdictionId
    ? policies.find((p) => p.targetType === 'UNIT' && p.targetId === jurisdictionId) ?? null
    : null;
  const provincePolicy = provinceId
    ? policies.find((p) => p.targetType === 'PROVINCE' && p.targetId === provinceId) ?? null
    : null;

  const effectivePolicy = unitPolicy ?? jurisdictionPolicy ?? provincePolicy ?? null;
  const isLockdown = Boolean(
    unitPolicy?.lockdown || jurisdictionPolicy?.lockdown || provincePolicy?.lockdown
  );
  const lockdownReason = unitPolicy?.lockdown
    ? unitPolicy.lockdownReason
    : jurisdictionPolicy?.lockdown
      ? jurisdictionPolicy.lockdownReason
      : provincePolicy?.lockdown
        ? provincePolicy.lockdownReason
        : '';
  const hasInvalidPolicy = Boolean(
    unitPolicy?.invalidPolicy || jurisdictionPolicy?.invalidPolicy || provincePolicy?.invalidPolicy
  );
  const invalidPolicyReason = unitPolicy?.invalidPolicy
    ? unitPolicy.invalidReason || 'Política da unidade inválida ou corrompida.'
    : jurisdictionPolicy?.invalidPolicy
      ? jurisdictionPolicy.invalidReason || 'Política do Comando Municipal de jurisdição inválida ou corrompida.'
      : provincePolicy?.invalidPolicy
        ? provincePolicy.invalidReason || 'Política provincial inválida ou corrompida.'
        : '';

  return {
    effectivePolicy,
    unitPolicy,
    jurisdictionPolicy,
    provincePolicy,
    isLockdown,
    lockdownReason,
    hasInvalidPolicy,
    invalidPolicyReason,
  };
}

/**
 * Fórmula institucional obrigatória:
 * Acesso efectivo = Perfil + Competência territorial + Política do sector + Estado da conta.
 * O nível de segurança NUNCA eleva nem substitui o perfil base do utilizador.
 */
export function evaluateEffectiveCapabilities(
  actor: ActorContext | null,
  sectorTarget: SectorPolicyTarget,
  policies: SecurityPolicy[],
  options?: { centralCommandBypass?: boolean }
): SectorCapabilities {
  const resolvedTarget = sectorTarget ?? {
    unitId: actor?.scopeUnitId ?? actor?.unidadeId ?? null,
    provinceId: actor?.provinceIds?.[0] ?? null,
    jurisdictionCommandId: null,
    delegacaoMunicipalId: null,
  };

  const {
    effectivePolicy,
    isLockdown,
    lockdownReason,
    hasInvalidPolicy,
    invalidPolicyReason,
  } = resolveEffectiveSectorPolicy(policies, resolvedTarget);

  const effectiveLevel: SecurityLevel = hasInvalidPolicy ? 1 : (effectivePolicy?.level ?? 2);
  const defaultMeta = SECURITY_LEVEL_META[effectiveLevel];
  const isCentralBypass = Boolean(
    options?.centralCommandBypass &&
      actor?.role === 'ADMIN_NACIONAL' &&
      actor.scopeMode === 'NATIONAL'
  );

  if (!actor) {
    return {
      policy: effectivePolicy,
      isDefaultPolicy: !effectivePolicy,
      effectiveLevel,
      isLockdown,
      lockdownReason,
      hasInvalidPolicy,
      invalidPolicyWarning: hasInvalidPolicy ? invalidPolicyReason : undefined,
      canCreateAssets: false,
      canEditAssets: false,
      canManagePersonnel: false,
      canManageUnitsInSector: false,
      canManageUsersInSector: false,
      canUseOffline: false,
      canExportCsv: false,
      canViewPii: false,
      requireDualCheckAbate: true,
      maxAssignableRole: 'OPERADOR',
      canRegisterMovementTypes: {
        Entrada: false,
        Atribuição: false,
        Devolução: false,
        Transferência: false,
        Manutenção: false,
        Abate: false,
      },
    };
  }

  const isAuditor = isAuditorRole(actor.role);
  const isOperator = actor.role === 'OPERADOR';
  const isManager = canManageUnits(actor.role);
  const isLegacyExact = Boolean(actor.isLegacyCompat && actor.scopeMode === 'EXACT');

  if (isCentralBypass) {
    return {
      policy: effectivePolicy,
      isDefaultPolicy: !effectivePolicy,
      effectiveLevel,
      isLockdown,
      lockdownReason,
      hasInvalidPolicy,
      invalidPolicyWarning: hasInvalidPolicy ? invalidPolicyReason : undefined,
      canCreateAssets: true,
      canEditAssets: true,
      canManagePersonnel: true,
      canManageUnitsInSector: true,
      canManageUsersInSector: true,
      canUseOffline: true,
      canExportCsv: true,
      canViewPii: true,
      requireDualCheckAbate: true,
      maxAssignableRole: 'ADMIN_NACIONAL',
      canRegisterMovementTypes: {
        Entrada: true,
        Atribuição: true,
        Devolução: true,
        Transferência: true,
        Manutenção: true,
        Abate: true,
      },
    };
  }

  if (isLockdown) {
    return {
      policy: effectivePolicy,
      isDefaultPolicy: !effectivePolicy,
      effectiveLevel: 1,
      isLockdown: true,
      lockdownReason: lockdownReason || 'Sector sob bloqueio de emergência (Lockdown).',
      hasInvalidPolicy,
      invalidPolicyWarning: hasInvalidPolicy ? invalidPolicyReason : undefined,
      canCreateAssets: false,
      canEditAssets: false,
      canManagePersonnel: false,
      canManageUnitsInSector: false,
      canManageUsersInSector: false,
      canUseOffline: false,
      canExportCsv: false,
      canViewPii: false,
      requireDualCheckAbate: true,
      maxAssignableRole: 'OPERADOR',
      canRegisterMovementTypes: {
        Entrada: false,
        Atribuição: false,
        Devolução: false,
        Transferência: false,
        Manutenção: false,
        Abate: false,
      },
    };
  }

  if (hasInvalidPolicy) {
    return {
      policy: effectivePolicy,
      isDefaultPolicy: false,
      effectiveLevel: 1,
      isLockdown: false,
      lockdownReason: '',
      hasInvalidPolicy: true,
      invalidPolicyWarning:
        invalidPolicyReason ||
        'Política de segurança inválida ou corrompida. Operações críticas bloqueadas (fail-closed).',
      canCreateAssets: false,
      canEditAssets: false,
      canManagePersonnel: false,
      canManageUnitsInSector: false,
      canManageUsersInSector: false,
      canUseOffline: false,
      canExportCsv: false,
      canViewPii: false,
      requireDualCheckAbate: true,
      maxAssignableRole: 'OPERADOR',
      canRegisterMovementTypes: {
        Entrada: false,
        Atribuição: false,
        Devolução: false,
        Transferência: false,
        Manutenção: false,
        Abate: false,
      },
    };
  }

  const maxAssignableRole = effectivePolicy?.maxAssignableRole ?? 'ADMIN_MUNICIPAL';

  if (effectiveLevel === 1) {
    return {
      policy: effectivePolicy,
      isDefaultPolicy: !effectivePolicy,
      effectiveLevel: 1,
      isLockdown: false,
      lockdownReason: '',
      hasInvalidPolicy: false,
      canCreateAssets: false,
      canEditAssets: false,
      canManagePersonnel: false,
      canManageUnitsInSector: false,
      canManageUsersInSector: false,
      canUseOffline: false,
      canExportCsv: false,
      canViewPii: false,
      requireDualCheckAbate: true,
      maxAssignableRole: 'OPERADOR',
      canRegisterMovementTypes: {
        Entrada: false,
        Atribuição: false,
        Devolução: !isAuditor,
        Transferência: false,
        Manutenção: !isAuditor,
        Abate: false,
      },
    };
  }

  // Fail-closed quando não existe política explícita criada:
  // Permite apenas operações normais de Nível 2 (Entrada, Atribuição, Devolução, Manutenção),
  // bloqueando Transferências entre unidades, Abates e Exportação CSV.
  const allowCrossUnitTransfers = effectivePolicy
    ? effectivePolicy.level >= 2 && effectivePolicy.allowCrossUnitTransfers === true
    : false;
  const allowCsvExport = effectivePolicy ? effectivePolicy.allowCsvExport === true : false;
  const allowOffline = effectivePolicy
    ? effectivePolicy.allowOfflineMovements === true
    : defaultMeta.allowOfflineMovements;
  const allowPiiView = effectivePolicy ? effectivePolicy.allowPiiView === true : true;
  const allowAbateByPolicy = effectivePolicy
    ? effectivePolicy.level >= 4 && effectivePolicy.requireDualCheckAbate === true
    : false;

  return {
    policy: effectivePolicy,
    isDefaultPolicy: !effectivePolicy,
    effectiveLevel,
    isLockdown: false,
    lockdownReason: '',
    hasInvalidPolicy: false,
    canCreateAssets: !isAuditor,
    canEditAssets: !isAuditor,
    canManagePersonnel: !isAuditor,
    canManageUnitsInSector: isManager && !isLegacyExact,
    canManageUsersInSector: isManager && !isLegacyExact,
    canUseOffline: !isAuditor && allowOffline,
    canExportCsv: allowCsvExport,
    canViewPii: !isAuditor && allowPiiView,
    requireDualCheckAbate: true,
    maxAssignableRole,
    canRegisterMovementTypes: {
      Entrada: !isAuditor,
      Atribuição: !isAuditor,
      Devolução: !isAuditor,
      Transferência: !isAuditor && !isLegacyExact && allowCrossUnitTransfers,
      Manutenção: !isAuditor,
      Abate: !isAuditor && !isOperator && allowAbateByPolicy,
    },
  };
}

export function canReportIncident(actor: Pick<ActorContext, 'role'> | null | undefined): boolean {
  if (!actor) return false;
  return !isAuditorRole(actor.role);
}

export function canRegisterMovement(
  actorOrRole: ActorContext | AnyUserRole,
  movementType: MovementType,
  isOnline: boolean,
  assetUnitOrId: Unit | string,
  userUnitOrDest: Unit | string | null | undefined,
  policies?: SecurityPolicy[]
): { allowed: boolean; reason?: string } {
  const role: AnyUserRole = typeof actorOrRole === 'string' ? actorOrRole : actorOrRole.role;

  if (isAuditorRole(role)) {
    return { allowed: false, reason: 'Perfil Auditor apenas permite leitura.' };
  }

  if (isCriticalMovementBlockedOffline(movementType, isOnline)) {
    return {
      allowed: false,
      reason: `Operação "${movementType}" bloqueada em modo offline.`,
    };
  }

  if (typeof actorOrRole === 'string') {
    const assetUnitId = typeof assetUnitOrId === 'string' ? assetUnitOrId : assetUnitOrId.id;
    const userUnitId = typeof userUnitOrDest === 'string' ? userUnitOrDest : userUnitOrDest?.id;
    if ((role === 'Operador' || role === 'OPERADOR') && assetUnitId !== userUnitId) {
      return {
        allowed: false,
        reason: 'Operador apenas pode movimentar bens da sua unidade.',
      };
    }
    return { allowed: true };
  }

  // Validação territorial completa para ActorContext (origem e destino)
  if (typeof assetUnitOrId !== 'string') {
    if (!isUnitWithinScope(assetUnitOrId, actorOrRole)) {
      return {
        allowed: false,
        reason: 'Unidade de origem do bem fora do seu âmbito territorial.',
      };
    }
  }

  if (movementType === 'Transferência' && userUnitOrDest && typeof userUnitOrDest !== 'string') {
    if (!isUnitWithinScope(userUnitOrDest, actorOrRole)) {
      return {
        allowed: false,
        reason: 'Unidade de destino da transferência fora do seu âmbito territorial.',
      };
    }
  }

  // Validação dinâmica de política de segurança do sector (Fail-Closed: avaliada mesmo quando policies = [])
  const resolvedPolicies = policies ?? [];
  const originTarget: SectorPolicyTarget =
    typeof assetUnitOrId === 'string'
      ? { unitId: assetUnitOrId, provinceId: actorOrRole.provinceIds?.[0] ?? null }
      : {
          unitId: assetUnitOrId.id,
          provinceId: assetUnitOrId.provinceId,
          jurisdictionCommandId: assetUnitOrId.jurisdictionCommandId ?? null,
          delegacaoMunicipalId: assetUnitOrId.delegacaoMunicipalId ?? null,
        };
  const origCaps = evaluateEffectiveCapabilities(actorOrRole, originTarget, resolvedPolicies);

  const enforceSectorPolicy =
    actorOrRole.role !== 'ADMIN_NACIONAL' ||
    movementType === 'Abate' ||
    movementType === 'Transferência';

  if (enforceSectorPolicy) {
    if (origCaps.hasInvalidPolicy) {
      return {
        allowed: false,
        reason: origCaps.invalidPolicyWarning ?? 'Política de segurança do sector inválida (fail-closed).',
      };
    }

    if (!isOnline && !origCaps.canUseOffline) {
      return {
        allowed: false,
        reason: 'Política de segurança do sector proíbe registos offline (Nível 1 / Lockdown).',
      };
    }

    if (origCaps.isLockdown) {
      return {
        allowed: false,
        reason: `Sector de origem em Lockdown: ${origCaps.lockdownReason}`,
      };
    }

    if (!origCaps.canRegisterMovementTypes[movementType]) {
      return {
        allowed: false,
        reason: origCaps.isDefaultPolicy
          ? `Política explícita ausente no sector: "${movementType}" exige configuração aprovada.`
          : `Política do sector (Nível ${origCaps.effectiveLevel}) não autoriza "${movementType}".`,
      };
    }

    if (movementType === 'Transferência') {
      if (!userUnitOrDest) {
        return {
          allowed: false,
          reason: 'Unidade de destino obrigatória para transferência.',
        };
      }
      const destTarget: SectorPolicyTarget =
        typeof userUnitOrDest === 'string'
          ? { unitId: userUnitOrDest, provinceId: actorOrRole.provinceIds?.[0] ?? null }
          : {
              unitId: userUnitOrDest.id,
              provinceId: userUnitOrDest.provinceId,
              jurisdictionCommandId: userUnitOrDest.jurisdictionCommandId ?? null,
              delegacaoMunicipalId: userUnitOrDest.delegacaoMunicipalId ?? null,
            };
      const destCaps = evaluateEffectiveCapabilities(actorOrRole, destTarget, resolvedPolicies);
      if (destCaps.hasInvalidPolicy) {
        return {
          allowed: false,
          reason:
            destCaps.invalidPolicyWarning ??
            'Política de segurança da unidade de destino inválida (fail-closed).',
        };
      }
      if (destCaps.isLockdown) {
        return {
          allowed: false,
          reason: `Unidade de destino em Lockdown: ${destCaps.lockdownReason}`,
        };
      }
      if (destCaps.effectiveLevel < 2 || !destCaps.canRegisterMovementTypes.Transferência) {
        return {
          allowed: false,
          reason: destCaps.isDefaultPolicy
            ? 'Unidade de destino sem política explícita que autorize transferências.'
            : 'Unidade de destino não autoriza recepção de transferências pela política activa.',
        };
      }
    }
  }

  return { allowed: true };
}

export function resolveResultingAssetStatus(type: MovementType): AssetStatus {
  switch (type) {
    case 'Entrada':
    case 'Devolução':
      return 'Em Arrecadação';
    case 'Atribuição':
    case 'Transferência':
      return 'Atribuído';
    case 'Manutenção':
      return 'Em Manutenção';
    case 'Abate':
      return 'Abatido';
  }
}

export function canTransitionAssetStatus(
  currentStatus: AssetStatus,
  movementType: MovementType
): { allowed: boolean; reason?: string } {
  if (currentStatus === 'Abatido') {
    return { allowed: false, reason: 'Bem abatido não admite novas movimentações.' };
  }
  if (movementType === 'Devolução' && currentStatus === 'Em Arrecadação') {
    return { allowed: false, reason: 'Bem já se encontra em arrecadação.' };
  }
  return { allowed: true };
}
