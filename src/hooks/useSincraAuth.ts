import { useCallback, useEffect, useState } from 'react';
import { isFirebaseConfigured } from '../services/firebase/config';
import { formatReadableSyncError } from '../services/firebase/errors';
import { getRepositories } from '../services/repositories';
import type { ActorContext, AppUser, BootstrapAdminInput } from '../types';

export type AuthPhase =
  | 'loading'
  | 'unconfigured'
  | 'unauthenticated'
  | 'email_unverified'
  | 'needs_bootstrap'
  | 'blocked'
  | 'missing_profile'
  | 'authenticated';

export interface AuthState {
  phase: AuthPhase;
  authUid: string | null;
  authEmail: string | null;
  profile: AppUser | null;
  actor: ActorContext | null;
  bootstrapInitialized: boolean | null;
  error: string | null;
}

export function useSincraAuth() {
  const repos = getRepositories();
  const configured = isFirebaseConfigured();

  const [state, setState] = useState<AuthState>({
    phase: configured ? 'loading' : 'unconfigured',
    authUid: null,
    authEmail: null,
    profile: null,
    actor: null,
    bootstrapInitialized: null,
    error: null,
  });

  const resolveUserSession = useCallback(
    async (authUser: { uid: string; email: string | null; emailVerified: boolean } | null) => {
      if (!configured) {
        setState({
          phase: 'unconfigured',
          authUid: null,
          authEmail: null,
          profile: null,
          actor: null,
          bootstrapInitialized: null,
          error: null,
        });
        return;
      }

      if (!authUser) {
        setState({
          phase: 'unauthenticated',
          authUid: null,
          authEmail: null,
          profile: null,
          actor: null,
          bootstrapInitialized: null,
          error: null,
        });
        return;
      }

      if (!authUser.emailVerified) {
        setState({
          phase: 'email_unverified',
          authUid: authUser.uid,
          authEmail: authUser.email,
          profile: null,
          actor: null,
          bootstrapInitialized: null,
          error: null,
        });
        return;
      }

      try {
        const [profile, bootstrap] = await Promise.all([
          repos.users.getByUid(authUser.uid),
          repos.bootstrap.getBootstrapStatus(),
        ]);

        if (!profile) {
          if (!bootstrap.initialized) {
            setState({
              phase: 'needs_bootstrap',
              authUid: authUser.uid,
              authEmail: authUser.email,
              profile: null,
              actor: null,
              bootstrapInitialized: false,
              error: null,
            });
            return;
          }

          setState({
            phase: 'missing_profile',
            authUid: authUser.uid,
            authEmail: authUser.email,
            profile: null,
            actor: null,
            bootstrapInitialized: true,
            error: 'Perfil institucional não encontrado.',
          });
          return;
        }

        if (profile.estado === 'Bloqueado') {
          await repos.auth.signOut();
          setState({
            phase: 'blocked',
            authUid: null,
            authEmail: null,
            profile: null,
            actor: null,
            bootstrapInitialized: bootstrap.initialized,
            error: 'Conta bloqueada pelo Administrador.',
          });
          return;
        }

        setState({
          phase: 'authenticated',
          authUid: authUser.uid,
          authEmail: authUser.email,
          profile,
          actor: {
            uid: profile.uid,
            nome: profile.nome,
            email: profile.email,
            role: profile.role,
            unidadeId: profile.unidadeId,
          },
          bootstrapInitialized: bootstrap.initialized,
          error: null,
        });
      } catch (err) {
        setState((prev) => ({
          ...prev,
          phase: 'unauthenticated',
          error: formatReadableSyncError(err),
        }));
      }
    },
    [configured, repos]
  );

  useEffect(() => {
    if (!configured) return;
    const unsubscribe = repos.auth.onAuthStateChange((authUser) => {
      void resolveUserSession(authUser);
    });
    return unsubscribe;
  }, [configured, repos, resolveUserSession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setState((prev) => ({ ...prev, error: null }));
      try {
        const user = await repos.auth.signIn(email, password);
        await resolveUserSession(user);
      } catch (err) {
        setState((prev) => ({ ...prev, error: formatReadableSyncError(err) }));
        throw err;
      }
    },
    [repos, resolveUserSession]
  );

  const registerBootstrapAccount = useCallback(
    async (email: string, password: string) => {
      setState((prev) => ({ ...prev, error: null }));
      try {
        const user = await repos.auth.registerBootstrapAccount(email, password);
        await resolveUserSession(user);
      } catch (err) {
        setState((prev) => ({ ...prev, error: formatReadableSyncError(err) }));
        throw err;
      }
    },
    [repos, resolveUserSession]
  );

  const completeBootstrap = useCallback(
    async (input: Omit<BootstrapAdminInput, 'uid' | 'email'>) => {
      if (!state.authUid || !state.authEmail) {
        throw new Error('Sessão autenticada necessária.');
      }
      setState((prev) => ({ ...prev, error: null }));
      try {
        await repos.bootstrap.initializeFirstAdmin({
          ...input,
          uid: state.authUid,
          email: state.authEmail,
        });
        const user = await repos.auth.reloadCurrentUser();
        await resolveUserSession(user);
      } catch (err) {
        setState((prev) => ({ ...prev, error: formatReadableSyncError(err) }));
        throw err;
      }
    },
    [repos, resolveUserSession, state.authEmail, state.authUid]
  );

  const resendVerification = useCallback(async () => {
    await repos.auth.sendVerificationEmail();
  }, [repos]);

  const recheckVerification = useCallback(async () => {
    const user = await repos.auth.reloadCurrentUser();
    await resolveUserSession(user);
  }, [repos, resolveUserSession]);

  const signOut = useCallback(async () => {
    await repos.auth.signOut();
  }, [repos]);

  return {
    ...state,
    signIn,
    signOut,
    registerBootstrapAccount,
    completeBootstrap,
    resendVerification,
    recheckVerification,
  };
}
