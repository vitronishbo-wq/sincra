import {
  CRITICAL_OFFLINE_BLOCKED_MOVEMENTS,
  type ActorContext,
  type AnyUserRole,
  type AppUser,
  type AssetStatus,
  type MovementType,
  type ProvinceId,
  type RoleCode,
  type ScopeMode,
  type ScopeType,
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
  unit: Pick<Unit, 'id' | 'provinceId' | 'ancestorIds'>,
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
  // SUBTREE em UNIT
  return unit.id === anchorId || unit.ancestorIds.includes(anchorId);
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

export function canRegisterMovement(
  actorOrRole: ActorContext | AnyUserRole,
  movementType: MovementType,
  isOnline: boolean,
  assetUnitOrId: Unit | string,
  userUnitOrDest: Unit | string | null | undefined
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
