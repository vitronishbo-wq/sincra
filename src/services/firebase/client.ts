import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  inMemoryPersistence,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getFirebaseEnvConfig, isFirebaseConfigured } from './config';

let primaryApp: FirebaseApp | null = null;
let primaryAuth: Auth | null = null;
let primaryDb: Firestore | null = null;
let emulatorsConnected = false;

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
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

export async function testFirestoreConnection(): Promise<'connected' | 'offline' | 'unconfigured'> {
  const services = getFirebaseServices();
  if (!services) return 'unconfigured';

  try {
    await getDocFromServer(doc(services.db, 'test', 'connection'));
    return 'connected';
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifique a configuração do Firebase ou a ligação de rede.');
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
