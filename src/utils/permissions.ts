import {
  CRITICAL_OFFLINE_BLOCKED_MOVEMENTS,
  type AssetStatus,
  type MovementType,
  type UserRole,
} from '../types';

export function isCriticalMovementBlockedOffline(type: MovementType, isOnline: boolean): boolean {
  if (isOnline) return false;
  return CRITICAL_OFFLINE_BLOCKED_MOVEMENTS.includes(type);
}

export function canWriteInventory(role: UserRole): boolean {
  return role === 'Administrador' || role === 'Operador';
}

export function canWritePersonnel(role: UserRole): boolean {
  return role === 'Administrador' || role === 'Operador';
}

export function canManageUnits(role: UserRole): boolean {
  return role === 'Administrador';
}

export function canManageUsers(role: UserRole): boolean {
  return role === 'Administrador';
}

export function canRegisterMovement(
  role: UserRole,
  movementType: MovementType,
  isOnline: boolean,
  assetUnitId: string,
  userUnitId: string
): { allowed: boolean; reason?: string } {
  if (role === 'Auditor') {
    return { allowed: false, reason: 'Perfil Auditor apenas permite leitura.' };
  }

  if (isCriticalMovementBlockedOffline(movementType, isOnline)) {
    return {
      allowed: false,
      reason: `Operação "${movementType}" bloqueada em modo offline.`,
    };
  }

  if (role === 'Operador' && assetUnitId !== userUnitId) {
    return {
      allowed: false,
      reason: 'Operador apenas pode movimentar bens da sua unidade.',
    };
  }

  return { allowed: true };
}

export function canAdminModifyUser(
  actorUid: string,
  targetUid: string,
  actorRole: UserRole
): { allowed: boolean; reason?: string } {
  if (actorRole !== 'Administrador') {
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
