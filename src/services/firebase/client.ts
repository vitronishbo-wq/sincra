import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  waitForPendingWrites,
  type Firestore,
} from 'firebase/firestore';
import { getFirebaseEnvConfig, isFirebaseConfigured } from './config';
import {
  clearSincraBrowserStorageCaches,
  executeSessionIsolationPipeline,
  type SessionIsolationOptions,
  type SessionIsolationResult,
} from './sessionIsolation';
import {
  markIsolationCompleted,
  markIsolationStarted,
} from './tabCoordination';

let primaryApp: FirebaseApp | null = null;
let primaryAuth: Auth | null = null;
let primaryDb: Firestore | null = null;
let emulatorsConnected = false;
const sessionResetListeners = new Set<() => void>();

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

export function onFirebaseSessionReset(listener: () => void): () => void {
  sessionResetListeners.add(listener);
  return () => {
    sessionResetListeners.delete(listener);
  };
}

export function getFirebaseServices(): FirebaseServices | null {
  const config = getFirebaseEnvConfig();
  if (!isFirebaseConfigured(config)) {
    return null;
  }

  if (!primaryApp) {
    primaryApp = initializeApp({
      apiKey: config.apiKey || 'local-emulator-api-key',
      authDomain: config.authDomain || `${config.projectId}.firebaseapp.com`,
      projectId: config.projectId,
      storageBucket: config.storageBucket || `${config.projectId}.appspot.com`,
      messagingSenderId: config.messagingSenderId || '000000000000',
      appId: config.appId || '1:000000000000:web:local',
    });

    primaryAuth = getAuth(primaryApp);
    primaryDb = initializeFirestore(
      primaryApp,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      config.databaseId === '(default)' ? undefined : config.databaseId
    );

    if (config.useEmulator && !emulatorsConnected) {
      const [authHost, authPortStr] = config.authEmulatorHost.split(':');
      const [fsHost, fsPortStr] = config.firestoreEmulatorHost.split(':');
      connectAuthEmulator(primaryAuth, `http://${authHost}:${authPortStr || '9099'}`, {
        disableWarnings: true,
      });
      connectFirestoreEmulator(primaryDb, fsHost, Number(fsPortStr || '8080'));
      emulatorsConnected = true;
    }
  }

  return {
    app: primaryApp,
    auth: primaryAuth!,
    db: primaryDb!,
  };
}

export async function resetFirebaseSessionAndCache(
  options?: SessionIsolationOptions
): Promise<SessionIsolationResult> {
  const activeApp = primaryApp;
  const activeAuth = primaryAuth;
  const activeDb = primaryDb;

  if (!activeApp || !activeAuth || !activeDb) {
    clearSincraBrowserStorageCaches();
    return {
      flushedPendingWrites: false,
      clearedLocalPersistence: !options?.hasPendingWrites,
      abortedReason: options?.hasPendingWrites ? 'OFFLINE_PENDING_WRITES' : null,
    };
  }

  const activeUid = activeAuth.currentUser?.uid ?? null;
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

  if (!options?.abortBeforeSignOutOnSyncFailure) {
    markIsolationStarted(activeUid);
  }

  const result = await executeSessionIsolationPipeline(
    {
      isOnline,
      waitForPendingWrites: () => waitForPendingWrites(activeDb),
      signOutAuth: () => signOut(activeAuth),
      terminateFirestore: () => terminate(activeDb),
      clearFirestorePersistence: () => clearIndexedDbPersistence(activeDb),
      deleteFirebaseApp: () => deleteApp(activeApp),
      clearResidualBrowserCaches: clearSincraBrowserStorageCaches,
    },
    options
  );

  if (result.abortedBeforeSignOut) {
    return result;
  }

  markIsolationCompleted(result.clearedLocalPersistence, activeUid, result.abortedReason);

  primaryApp = null;
  primaryAuth = null;
  primaryDb = null;
  emulatorsConnected = false;

  // Re-inicializa uma instância limpa e re-vincula listeners de autenticação
  getFirebaseServices();
  sessionResetListeners.forEach((fn) => fn());

  return result;
}

export async function testFirestoreConnection(): Promise<'connected' | 'offline' | 'unconfigured'> {
  const services = getFirebaseServices();
  if (!services) return 'unconfigured';
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'offline';
  if (!services.auth.currentUser) return 'connected';

  try {
    await getDocFromServer(doc(services.db, 'system', 'bootstrap'));
    return 'connected';
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('offline') || msg.includes('unavailable')) {
      return 'offline';
    }
    return 'connected';
  }
}

export async function withProvisioningAuth<T>(
  fn: (secondaryAuth: Auth) => Promise<T>
): Promise<T> {
  const config = getFirebaseEnvConfig();
  if (!isFirebaseConfigured(config)) {
    throw new Error('Firebase não configurado nas variáveis de ambiente.');
  }
  const appName = `Provisioner_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const secondaryApp = initializeApp(
    {
      apiKey: config.apiKey || 'local-emulator-api-key',
      authDomain: config.authDomain || `${config.projectId}.firebaseapp.com`,
      projectId: config.projectId,
      storageBucket: config.storageBucket || `${config.projectId}.appspot.com`,
      messagingSenderId: config.messagingSenderId || '000000000000',
      appId: config.appId || '1:000000000000:web:local',
    },
    appName
  );

  try {
    const secondaryAuth = getAuth(secondaryApp);
    await setPersistence(secondaryAuth, inMemoryPersistence);
    if (config.useEmulator) {
      const [authHost, authPortStr] = config.authEmulatorHost.split(':');
      connectAuthEmulator(secondaryAuth, `http://${authHost}:${authPortStr || '9099'}`, {
        disableWarnings: true,
      });
    }
    return await fn(secondaryAuth);
  } finally {
    await deleteApp(secondaryApp);
  }
}
