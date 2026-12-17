import type { SincraRepositories } from '../../types';
import { firestoreAuditRepository } from './firestore/auditRepository';
import { firestoreAuthService } from './firestore/authService';
import { firestoreBootstrapRepository } from './firestore/bootstrapRepository';
import { firestoreIncidentRepository } from './firestore/incidentRepository';
import { firestoreInventoryRepository } from './firestore/inventoryRepository';
import { firestoreMovementRepository } from './firestore/movementRepository';
import { firestorePersonnelRepository } from './firestore/personnelRepository';
import { firestorePiiRepository } from './firestore/piiRepository';
import { firestoreSecurityPolicyRepository } from './firestore/securityPolicyRepository';
import { firestoreTerritorialCatalogRepository } from './firestore/territorialCatalogRepository';
import { firestoreUnitRepository } from './firestore/unitRepository';
import { firestoreUserRepository } from './firestore/userRepository';
import { firestoreZeroTrustRepository } from './firestore/zeroTrustRepository';

const firestoreRepositories: SincraRepositories = {
  auth: firestoreAuthService,
  bootstrap: firestoreBootstrapRepository,
  units: firestoreUnitRepository,
  catalog: firestoreTerritorialCatalogRepository,
  policies: firestoreSecurityPolicyRepository,
  incidents: firestoreIncidentRepository,
  pii: firestorePiiRepository,
  personnel: firestorePersonnelRepository,
  users: firestoreUserRepository,
  inventory: firestoreInventoryRepository,
  movements: firestoreMovementRepository,
  audit: firestoreAuditRepository,
  zeroTrust: firestoreZeroTrustRepository,
};

let sandboxRepositories: SincraRepositories | null = null;
const sandboxChangeListeners = new Set<() => void>();

export function setDevSandboxRepositories(repos: SincraRepositories | null): void {
  if (!import.meta.env.DEV) return;
  sandboxRepositories = repos;
  sandboxChangeListeners.forEach((fn) => fn());
}

export function isDevSandboxRepositoriesActive(): boolean {
  return import.meta.env.DEV && sandboxRepositories !== null;
}

export function subscribeDevSandboxRepositoryChanges(listener: () => void): () => void {
  if (!import.meta.env.DEV) return () => {};
  sandboxChangeListeners.add(listener);
  return () => {
    sandboxChangeListeners.delete(listener);
  };
}

export function getRepositories(): SincraRepositories {
  if (import.meta.env.DEV && sandboxRepositories) {
    return sandboxRepositories;
  }
  return firestoreRepositories;
}
