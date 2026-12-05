import type { SincraRepositories } from '../../types';
import { firestoreAuditRepository } from './firestore/auditRepository';
import { firestoreAuthService } from './firestore/authService';
import { firestoreBootstrapRepository } from './firestore/bootstrapRepository';
import { firestoreInventoryRepository } from './firestore/inventoryRepository';
import { firestoreMovementRepository } from './firestore/movementRepository';
import { firestorePersonnelRepository } from './firestore/personnelRepository';
import { firestoreUnitRepository } from './firestore/unitRepository';
import { firestoreUserRepository } from './firestore/userRepository';

const firestoreRepositories: SincraRepositories = {
  auth: firestoreAuthService,
  bootstrap: firestoreBootstrapRepository,
  units: firestoreUnitRepository,
  personnel: firestorePersonnelRepository,
  users: firestoreUserRepository,
  inventory: firestoreInventoryRepository,
  movements: firestoreMovementRepository,
  audit: firestoreAuditRepository,
};

export function getRepositories(): SincraRepositories {
  return firestoreRepositories;
}
