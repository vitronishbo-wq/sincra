import type {
  SessionIsolationOptions,
  SessionIsolationResult,
} from '../services/firebase/sessionIsolation';
import type {
  ActorContext,
  AppUser,
  Asset,
  AuditLog,
  BootstrapAdminInput,
  BootstrapStatus,
  CreateAssetInput,
  CreateMovementInput,
  CreatePersonnelInput,
  CreateUnitInput,
  Movement,
  Personnel,
  PiiRecord,
  ProvisionUserInput,
  Unit,
  UpdateAssetInput,
  UpdatePersonnelInput,
  UpdateUnitInput,
  UpdateUserInput,
} from './domain';
import type {
  Commune,
  CreateCommuneInput,
  CreateMunicipalityInput,
  CreateProvinceInput,
  Municipality,
  Province,
  TerritorialCatalogLog,
  UpdateCommuneInput,
  UpdateMunicipalityInput,
  UpdateProvinceInput,
} from './geography';
import type { ProvinceId } from './geography';
import type { RoleCode, ScopeMode, ScopeType } from './jurisdiction';
import type {
  CreateIncidentInput,
  IncidentRouting,
  SecurityIncident,
  SecurityPolicy,
  UpdateIncidentInput,
  UpsertSecurityPolicyInput,
} from './securityPolicy';
import type {
  ActivateAccountWithTokenInput,
  ActivationCodePreview,
  ActivationCodeRegistryItem,
  CentralIdentityLookupResult,
  CreateActivationCodeInput,
  CredentialPublicKeyRecord,
  IssuedActivationCodeResult,
  RegisterTrustedDeviceInput,
  RevocationConfig,
  RevocationListEntry,
  TrustedDevice,
  UpsertCentralIdentityInput,
} from './zeroTrust';

export type Unsubscribe = () => void;

export interface SnapshotCallbacks<T> {
  onData: (items: T[]) => void;
  onError: (error: Error) => void;
}

export interface RepositoryScope {
  role: RoleCode;
  unidadeId: string;
  scopeType: ScopeType;
  scopeMode: ScopeMode;
  scopeUnitId: string | null;
  provinceIds: ProvinceId[];
}

export interface IBootstrapRepository {
  getBootstrapStatus(): Promise<BootstrapStatus>;
  initializeFirstAdmin(input: BootstrapAdminInput): Promise<void>;
}

export interface ReparentUnitOptions {
  newJurisdictionCommandId?: string | null;
}

export interface IUnitRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Unit>): Unsubscribe;
  create(
    input: CreateUnitInput,
    actor: ActorContext,
    parentUnit?: Unit | null,
    jurisdictionCommandUnit?: Unit | null
  ): Promise<string>;
  update(
    input: UpdateUnitInput,
    actor: ActorContext,
    parentUnit?: Unit | null,
    jurisdictionCommandUnit?: Unit | null
  ): Promise<void>;
  reparentUnitSubtree(
    unitId: string,
    newParentId: string | null,
    actor: ActorContext,
    options?: ReparentUnitOptions
  ): Promise<{ updatedUnits: number }>;
  migrateLegacyUnits(units: Unit[], actor: ActorContext): Promise<number>;
}

export interface ITerritorialCatalogRepository {
  subscribeProvinces(cb: SnapshotCallbacks<Province>): Unsubscribe;
  subscribeMunicipalities(cb: SnapshotCallbacks<Municipality>): Unsubscribe;
  subscribeCommunes(cb: SnapshotCallbacks<Commune>): Unsubscribe;
  subscribeLogs(cb: SnapshotCallbacks<TerritorialCatalogLog>): Unsubscribe;
  createProvince(input: CreateProvinceInput, actor: ActorContext): Promise<string>;
  updateProvince(input: UpdateProvinceInput, actor: ActorContext): Promise<void>;
  createMunicipality(input: CreateMunicipalityInput, actor: ActorContext): Promise<string>;
  updateMunicipality(input: UpdateMunicipalityInput, actor: ActorContext): Promise<void>;
  createCommune(input: CreateCommuneInput, actor: ActorContext): Promise<string>;
  updateCommune(input: UpdateCommuneInput, actor: ActorContext): Promise<void>;
  seedOfficialCatalog(actor: ActorContext): Promise<{
    provinces: number;
    municipalities: number;
    communes: number;
  }>;
}

export interface ISecurityPolicyRepository {
  subscribeAll(cb: SnapshotCallbacks<SecurityPolicy>): Unsubscribe;
  upsertPolicy(input: UpsertSecurityPolicyInput, actor: ActorContext): Promise<string>;
}

export interface IIncidentRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<SecurityIncident>): Unsubscribe;
  subscribeRoutings(scope: RepositoryScope, cb: SnapshotCallbacks<IncidentRouting>): Unsubscribe;
  create(input: CreateIncidentInput, actor: ActorContext, unit?: Unit | null): Promise<string>;
  update(input: UpdateIncidentInput, actor: ActorContext, unit?: Unit | null): Promise<void>;
}

export interface IPiiRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<PiiRecord>): Unsubscribe;
}

export interface IPersonnelRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Personnel>): Unsubscribe;
  create(
    input: CreatePersonnelInput,
    actor: ActorContext,
    unit?: Unit | null,
    options?: { canViewPii?: boolean }
  ): Promise<string>;
  update(
    input: UpdatePersonnelInput,
    actor: ActorContext,
    unit?: Unit | null,
    options?: { canViewPii?: boolean }
  ): Promise<void>;
}

export interface IUserRepository {
  getByUid(uid: string, options?: { fromServer?: boolean }): Promise<AppUser | null>;
  subscribeScoped(scope: RepositoryScope, cb: SnapshotCallbacks<AppUser>): Unsubscribe;
  provisionUser(
    input: ProvisionUserInput,
    actor: ActorContext,
    options?: { canViewPii?: boolean }
  ): Promise<string>;
  updateUser(
    input: UpdateUserInput,
    actor: ActorContext,
    options?: { canViewPii?: boolean }
  ): Promise<void>;
  completeCodenamePinSetup(uid: string): Promise<void>;
}

export interface IInventoryRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Asset>): Unsubscribe;
  create(
    input: CreateAssetInput,
    actor: ActorContext,
    unit?: Unit | null,
    options?: { canViewPii?: boolean }
  ): Promise<string>;
  update(
    input: UpdateAssetInput,
    actor: ActorContext,
    unit?: Unit | null,
    options?: { canViewPii?: boolean }
  ): Promise<void>;
  revalidateFromServer(assetId: string): Promise<Asset | null>;
}

export interface IMovementRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Movement>): Unsubscribe;
  registerMovement(
    input: CreateMovementInput,
    asset: Asset,
    actor: ActorContext,
    isOnline: boolean,
    originUnit?: Unit | null,
    destUnit?: Unit | null,
    policies?: SecurityPolicy[]
  ): Promise<string>;
}

export interface IAuditRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<AuditLog>): Unsubscribe;
}

export interface IZeroTrustRepository {
  // 1. Provisionamento por Token Único
  subscribeActivationRegistry(
    cb: SnapshotCallbacks<ActivationCodeRegistryItem>
  ): Unsubscribe;
  issueActivationCode(
    input: CreateActivationCodeInput,
    actor: ActorContext
  ): Promise<IssuedActivationCodeResult>;
  revokeActivationCode(tokenHash: string, actor: ActorContext): Promise<void>;
  verifyActivationTokenByRaw(rawToken: string): Promise<ActivationCodePreview>;
  activateAccountWithToken(
    input: ActivateAccountWithTokenInput
  ): Promise<{ uid: string; email: string | null; emailVerified: boolean }>;

  // 2. Pseudonimização & Dicionário Central (/central_identity_directory)
  lookupCentralIdentity(
    targetUid: string,
    motivo: string,
    actor: ActorContext
  ): Promise<CentralIdentityLookupResult>;
  upsertCentralIdentity(
    input: UpsertCentralIdentityInput,
    actor: ActorContext
  ): Promise<void>;

  // 3. Credenciais Offline (Chaves Públicas + Lista de Revogação + Limiares 24h/72h)
  subscribePublicKeys(cb: SnapshotCallbacks<CredentialPublicKeyRecord>): Unsubscribe;
  publishCredentialPublicKey(
    record: Omit<CredentialPublicKeyRecord, 'createdAt' | 'updatedAt' | 'syncMeta'>,
    actor: ActorContext
  ): Promise<void>;
  subscribeRevocations(cb: SnapshotCallbacks<RevocationListEntry>): Unsubscribe;
  revokeCredential(
    input: { credentialId: string; reason: string; unitId: string },
    actor: ActorContext
  ): Promise<void>;
  getRevocationConfig(): Promise<RevocationConfig>;
  subscribeRevocationConfig(cb: (config: RevocationConfig) => void): Unsubscribe;
  updateRevocationConfig(
    input: { standardMaxAgeHours: number; remoteMaxAgeHours: number },
    actor: ActorContext
  ): Promise<void>;

  // 4. Dispositivos Confiáveis (/trusted_devices)
  subscribeDevicesForUid(uid: string, cb: SnapshotCallbacks<TrustedDevice>): Unsubscribe;
  subscribeAllDevices(cb: SnapshotCallbacks<TrustedDevice>): Unsubscribe;
  registerOrHeartbeatDevice(
    input: RegisterTrustedDeviceInput,
    actor?: ActorContext
  ): Promise<TrustedDevice>;
  revokeDevice(
    deviceId: string,
    reason: string,
    actor: ActorContext
  ): Promise<void>;
}

export interface IAuthService {
  onAuthStateChange(
    callback: (authUser: { uid: string; email: string | null; emailVerified: boolean } | null) => void
  ): Unsubscribe;
  signIn(
    email: string,
    password: string
  ): Promise<{ uid: string; email: string | null; emailVerified: boolean }>;
  signInWithGoogle(): Promise<{ uid: string; email: string | null; emailVerified: boolean }>;
  updateCurrentUserPassword(newPassword: string): Promise<void>;
  signOut(): Promise<void>;
  isolateAndResetSession(options?: SessionIsolationOptions): Promise<SessionIsolationResult>;
  sendVerificationEmail(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  reloadCurrentUser(): Promise<{ uid: string; email: string | null; emailVerified: boolean } | null>;
  registerBootstrapAccount(
    email: string,
    password: string
  ): Promise<{ uid: string; email: string | null; emailVerified: boolean }>;
}

export interface SincraRepositories {
  auth: IAuthService;
  bootstrap: IBootstrapRepository;
  units: IUnitRepository;
  catalog: ITerritorialCatalogRepository;
  policies: ISecurityPolicyRepository;
  incidents: IIncidentRepository;
  pii: IPiiRepository;
  personnel: IPersonnelRepository;
  users: IUserRepository;
  inventory: IInventoryRepository;
  movements: IMovementRepository;
  audit: IAuditRepository;
  zeroTrust: IZeroTrustRepository;
}
