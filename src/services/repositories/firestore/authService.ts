import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import type { IAuthService } from '../../../types';
import { getFirebaseServices } from '../../firebase/client';

export const firestoreAuthService: IAuthService = {
  onAuthStateChange(callback) {
    const services = getFirebaseServices();
    if (!services) {
      callback(null);
      return () => {};
    }
    return onAuthStateChanged(services.auth, (user) => {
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

  async signOut() {
    const services = getFirebaseServices();
    if (!services) return;
    await firebaseSignOut(services.auth);
  },

  async sendVerificationEmail() {
    const services = getFirebaseServices();
    if (!services?.auth.currentUser) {
      throw new Error('Nenhum utilizador autenticado.');
    }
    await sendEmailVerification(services.auth.currentUser);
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
