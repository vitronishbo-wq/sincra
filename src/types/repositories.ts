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
  create(input: CreatePersonnelInput, actor: ActorContext, unit?: Unit | null): Promise<string>;
  update(input: UpdatePersonnelInput, actor: ActorContext, unit?: Unit | null): Promise<void>;
}

export interface IUserRepository {
  getByUid(uid: string, options?: { fromServer?: boolean }): Promise<AppUser | null>;
  subscribeScoped(scope: RepositoryScope, cb: SnapshotCallbacks<AppUser>): Unsubscribe;
  provisionUser(input: ProvisionUserInput, actor: ActorContext): Promise<string>;
  updateUser(input: UpdateUserInput, actor: ActorContext): Promise<void>;
}

export interface IInventoryRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Asset>): Unsubscribe;
  create(input: CreateAssetInput, actor: ActorContext, unit?: Unit | null): Promise<string>;
  update(input: UpdateAssetInput, actor: ActorContext, unit?: Unit | null): Promise<void>;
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

export interface IAuthService {
  onAuthStateChange(
    callback: (authUser: { uid: string; email: string | null; emailVerified: boolean } | null) => void
  ): Unsubscribe;
  signIn(
    email: string,
    password: string
  ): Promise<{ uid: string; email: string | null; emailVerified: boolean }>;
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
}
