import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
} from 'firebase/auth';
import type { IAuthService } from '../../../types';
import {
  getFirebaseServices,
  onFirebaseSessionReset,
  resetFirebaseSessionAndCache,
} from '../../firebase/client';

export const firestoreAuthService: IAuthService = {
  onAuthStateChange(callback) {
    let unsubAuth: (() => void) | null = null;

    const bindAuthListener = () => {
      if (unsubAuth) {
        unsubAuth();
        unsubAuth = null;
      }
      const services = getFirebaseServices();
      if (!services) {
        callback(null);
        return;
      }
      unsubAuth = onAuthStateChanged(services.auth, (user) => {
        if (!user) {
          callback(null);
          return;
        }
        callback({
          uid: user.uid,
          email: user.email,
          emailVerified: user.emailVerified,
        });
      });
    };

    bindAuthListener();
    const unsubReset = onFirebaseSessionReset(bindAuthListener);

    return () => {
      unsubReset();
      if (unsubAuth) {
        unsubAuth();
        unsubAuth = null;
      }
    };
  },

  async signIn(email, password) {
    const services = getFirebaseServices();
    if (!services) {
      throw new Error('Firebase não configurado.');
    }
    const cred = await signInWithEmailAndPassword(services.auth, email.trim(), password);
    return {
      uid: cred.user.uid,
      email: cred.user.email,
      emailVerified: cred.user.emailVerified,
    };
  },

  async signInWithGoogle() {
    const services = getFirebaseServices();
    if (!services) {
      throw new Error('Firebase não configurado.');
    }
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(services.auth, provider);
    return {
      uid: cred.user.uid,
      email: cred.user.email,
      emailVerified: cred.user.emailVerified,
    };
  },

  async updateCurrentUserPassword(newPassword) {
    const services = getFirebaseServices();
    if (!services?.auth.currentUser) {
      throw new Error('Nenhum utilizador autenticado para actualizar o PIN.');
    }
    await updatePassword(services.auth.currentUser, newPassword);
  },

  async signOut() {
    const services = getFirebaseServices();
    if (!services) return;
    await firebaseSignOut(services.auth);
  },

  async isolateAndResetSession(options) {
    return resetFirebaseSessionAndCache(options);
  },

  async sendVerificationEmail() {
    const services = getFirebaseServices();
    if (!services?.auth.currentUser) {
      throw new Error('Nenhum utilizador autenticado.');
    }
    await sendEmailVerification(services.auth.currentUser);
  },

  async sendPasswordReset(email) {
    const services = getFirebaseServices();
    if (!services) {
      throw new Error('Firebase não configurado.');
    }
    const normalized = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new Error('Introduza um endereço de email institucional válido.');
    }
    try {
      await sendPasswordResetEmail(services.auth, normalized);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Anti-enumeração: nunca revelar se o endereço existe ou não na base Auth
      if (msg.includes('auth/user-not-found')) {
        return;
      }
      throw err;
    }
  },

  async reloadCurrentUser() {
    const services = getFirebaseServices();
    if (!services?.auth.currentUser) return null;
    await reload(services.auth.currentUser);
    const u = services.auth.currentUser;
    return {
      uid: u.uid,
      email: u.email,
      emailVerified: u.emailVerified,
    };
  },

  async registerBootstrapAccount(email, password) {
    const services = getFirebaseServices();
    if (!services) {
      throw new Error('Firebase não configurado.');
    }
    const cred = await createUserWithEmailAndPassword(services.auth, email.trim(), password);
    await sendEmailVerification(cred.user);
    return {
      uid: cred.user.uid,
      email: cred.user.email,
      emailVerified: cred.user.emailVerified,
    };
  },
};
