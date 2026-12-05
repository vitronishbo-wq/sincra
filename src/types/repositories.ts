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
  ProvisionUserInput,
  Unit,
  UpdateAssetInput,
  UpdatePersonnelInput,
  UpdateUnitInput,
  UpdateUserInput,
} from './domain';

export type Unsubscribe = () => void;

export interface SnapshotCallbacks<T> {
  onData: (items: T[]) => void;
  onError: (error: Error) => void;
}

export interface RepositoryScope {
  role: ActorContext['role'];
  unidadeId: string;
}

export interface IBootstrapRepository {
  getBootstrapStatus(): Promise<BootstrapStatus>;
  initializeFirstAdmin(input: BootstrapAdminInput): Promise<void>;
}

export interface IUnitRepository {
  subscribe(cb: SnapshotCallbacks<Unit>): Unsubscribe;
  create(input: CreateUnitInput, actor: ActorContext): Promise<string>;
  update(input: UpdateUnitInput, actor: ActorContext): Promise<void>;
}

export interface IPersonnelRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Personnel>): Unsubscribe;
  create(input: CreatePersonnelInput, actor: ActorContext): Promise<string>;
  update(input: UpdatePersonnelInput, actor: ActorContext): Promise<void>;
}

export interface IUserRepository {
  getByUid(uid: string): Promise<AppUser | null>;
  subscribeAll(cb: SnapshotCallbacks<AppUser>): Unsubscribe;
  provisionUser(input: ProvisionUserInput, actor: ActorContext): Promise<string>;
  updateUser(input: UpdateUserInput, actor: ActorContext): Promise<void>;
}

export interface IInventoryRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Asset>): Unsubscribe;
  create(input: CreateAssetInput, actor: ActorContext): Promise<string>;
  update(input: UpdateAssetInput, actor: ActorContext): Promise<void>;
  revalidateFromServer(assetId: string): Promise<Asset | null>;
}

export interface IMovementRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Movement>): Unsubscribe;
  registerMovement(
    input: CreateMovementInput,
    asset: Asset,
    actor: ActorContext,
    isOnline: boolean
  ): Promise<string>;
}

export interface IAuditRepository {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<AuditLog>): Unsubscribe;
}

export interface IAuthService {
  onAuthStateChange(
    callback: (authUser: { uid: string; email: string | null; emailVerified: boolean } | null) => void
  ): Unsubscribe;
  signIn(email: string, password: string): Promise<{ uid: string; email: string | null; emailVerified: boolean }>;
  signOut(): Promise<void>;
  sendVerificationEmail(): Promise<void>;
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
  personnel: IPersonnelRepository;
  users: IUserRepository;
  inventory: IInventoryRepository;
  movements: IMovementRepository;
  audit: IAuditRepository;
}
