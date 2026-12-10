import { useCallback, useEffect, useRef, useState } from 'react';
import { getFirebaseServices } from '../services/firebase/client';
import { isFirebaseConfigured } from '../services/firebase/config';
import { formatReadableSyncError } from '../services/firebase/errors';
import {
  canSwitchAccountInBrowser,
  markTabSessionActive,
  releaseTabSession,
  subscribeTabSessionEvents,
} from '../services/firebase/tabCoordination';
import { hasPendingContingencyForUid } from '../services/offline/contingencyQueue';
import { clearSentinelLockState } from '../services/auth/sentinelPin';
import { getRepositories } from '../services/repositories';
import { fetchUnitSnapshot } from '../services/repositories/firestore/mappers';
import type { ActorContext, AppUser, BootstrapAdminInput, ProvinceId } from '../types';
import { resolveTerritorialScope } from '../utils/permissions';

export type AuthPhase =
  | 'loading'
  | 'unconfigured'
  | 'unauthenticated'
  | 'email_unverified'
  | 'needs_bootstrap'
  | 'blocked'
  | 'missing_profile'
  | 'authenticated'
  | 'central_reauth_required'
  | 'central_authenticated';

export type AuthProgressStage =
  | 'idle'
  | 'authenticating'
  | 'verifying_profile'
  | 'syncing_policy';

export interface AuthState {
  phase: AuthPhase;
  authStage: AuthProgressStage;
  authUid: string | null;
  authEmail: string | null;
  profile: AppUser | null;
  actor: ActorContext | null;
  bootstrapInitialized: boolean | null;
  error: string | null;
  centralTransitioning: boolean;
}

function buildActorFromProfile(profile: AppUser, unitProvinceFallback?: ProvinceId): ActorContext {
  const resolvedScope = resolveTerritorialScope(profile, unitProvinceFallback);
  return {
    uid: profile.uid,
    nome: profile.nome,
    email: profile.email,
    role: resolvedScope.role,
    rawRole: resolvedScope.rawRole,
    isLegacyCompat: resolvedScope.isLegacyCompat,
    unidadeId: profile.unidadeId,
    scopeType: resolvedScope.scopeType,
    scopeMode: resolvedScope.scopeMode,
    scopeUnitId: resolvedScope.scopeUnitId,
    provinceIds: resolvedScope.provinceIds,
  };
}

export function useSincraAuth() {
  const repos = getRepositories();
  const configured = isFirebaseConfigured();

  const [state, setState] = useState<AuthState>({
    phase: configured ? 'loading' : 'unconfigured',
    authStage: 'idle',
    authUid: null,
    authEmail: null,
    profile: null,
    actor: null,
    bootstrapInitialized: null,
    error: null,
    centralTransitioning: false,
  });

  const phaseRef = useRef<AuthPhase>(state.phase);
  const isIsolatingRef = useRef(false);

  const commitState = useCallback((updater: AuthState | ((prev: AuthState) => AuthState)) => {
    setState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      phaseRef.current = next.phase;
      return next;
    });
  }, []);

  const resolveUserSession = useCallback(
    async (authUser: { uid: string; email: string | null; emailVerified: boolean } | null) => {
      if (!configured) {
        commitState({
          phase: 'unconfigured',
          authStage: 'idle',
          authUid: null,
          authEmail: null,
          profile: null,
          actor: null,
          bootstrapInitialized: null,
          error: null,
          centralTransitioning: false,
        });
        return;
      }

      if (isIsolatingRef.current) {
        return;
      }

      if (!authUser) {
        if (
          phaseRef.current === 'central_reauth_required' ||
          phaseRef.current === 'blocked'
        ) {
          return;
        }
        commitState({
          phase: 'unauthenticated',
          authStage: 'idle',
          authUid: null,
          authEmail: null,
          profile: null,
          actor: null,
          bootstrapInitialized: null,
          error: null,
          centralTransitioning: false,
        });
        return;
      }

      if (phaseRef.current === 'central_reauth_required') {
        return;
      }

      if (!authUser.emailVerified) {
        commitState({
          phase: 'email_unverified',
          authStage: 'idle',
          authUid: authUser.uid,
          authEmail: authUser.email,
          profile: null,
          actor: null,
          bootstrapInitialized: null,
          error: null,
          centralTransitioning: false,
        });
        return;
      }

      commitState((prev) => ({ ...prev, authStage: 'verifying_profile' }));

      try {
        const [profile, bootstrap] = await Promise.all([
          repos.users.getByUid(authUser.uid),
          repos.bootstrap.getBootstrapStatus(),
        ]);

        if (!profile) {
          if (!bootstrap.initialized) {
            commitState({
              phase: 'needs_bootstrap',
              authStage: 'idle',
              authUid: authUser.uid,
              authEmail: authUser.email,
              profile: null,
              actor: null,
              bootstrapInitialized: false,
              error: null,
              centralTransitioning: false,
            });
            return;
          }

          commitState({
            phase: 'missing_profile',
            authStage: 'idle',
            authUid: authUser.uid,
            authEmail: authUser.email,
            profile: null,
            actor: null,
            bootstrapInitialized: true,
            error: 'Perfil institucional não encontrado.',
            centralTransitioning: false,
          });
          return;
        }

        const switchCheck = canSwitchAccountInBrowser(authUser.uid);
        if (!switchCheck.allowed) {
          isIsolatingRef.current = true;
          try {
            await repos.auth.signOut();
          } finally {
            isIsolatingRef.current = false;
          }
          commitState({
            phase: 'unauthenticated',
            authStage: 'idle',
            authUid: null,
            authEmail: null,
            profile: null,
            actor: null,
            bootstrapInitialized: bootstrap.initialized,
            error: switchCheck.reason ?? 'Troca de conta bloqueada até concluir isolamento anterior.',
            centralTransitioning: false,
          });
          return;
        }

        if (profile.estado === 'Bloqueado' || profile.status === 'Bloqueado') {
          const hasPending = hasPendingContingencyForUid(authUser.uid);
          isIsolatingRef.current = true;
          try {
            await repos.auth.isolateAndResetSession({
              flushPendingOnline: false,
              hasPendingWrites: hasPending,
              allowPurgeWithoutFlush: !hasPending,
            });
          } finally {
            isIsolatingRef.current = false;
          }
          commitState({
            phase: 'blocked',
            authStage: 'idle',
            authUid: null,
            authEmail: null,
            profile: null,
            actor: null,
            bootstrapInitialized: bootstrap.initialized,
            error: hasPending
              ? 'Conta bloqueada pelo Administrador. Registos offline locais preservados na fila de contingência.'
              : 'Conta bloqueada pelo Administrador.',
            centralTransitioning: false,
          });
          return;
        }

        commitState((prev) => ({ ...prev, authStage: 'syncing_policy' }));

        let unitProvinceFallback: ProvinceId | undefined;
        if ((!profile.provinceIds || profile.provinceIds.length === 0) && profile.unidadeId) {
          try {
            const services = getFirebaseServices();
            if (services) {
              const anchorUnit = await fetchUnitSnapshot(services.db, profile.unidadeId);
              unitProvinceFallback = anchorUnit?.provinceId;
            }
          } catch {
            unitProvinceFallback = undefined;
          }
        }

        const actor = buildActorFromProfile(profile, unitProvinceFallback);
        markTabSessionActive(authUser.uid);

        commitState({
          phase: phaseRef.current === 'central_authenticated' ? 'central_authenticated' : 'authenticated',
          authStage: 'idle',
          authUid: authUser.uid,
          authEmail: authUser.email,
          profile,
          actor,
          bootstrapInitialized: bootstrap.initialized,
          error: null,
          centralTransitioning: false,
        });
      } catch (err) {
        commitState((prev) => ({
          ...prev,
          phase: 'unauthenticated',
          authStage: 'idle',
          error: formatReadableSyncError(err),
          centralTransitioning: false,
        }));
      }
    },
    [commitState, configured, repos]
  );

  useEffect(() => {
    if (!configured) return;
    const unsubscribe = repos.auth.onAuthStateChange((authUser) => {
      void resolveUserSession(authUser);
    });
    const unsubTabs = subscribeTabSessionEvents((evt) => {
      if (
        evt.type === 'ISOLATION_STARTED' ||
        evt.type === 'SIGN_OUT' ||
        (evt.type === 'ISOLATION_COMPLETED' && evt.cleared)
      ) {
        if (
          phaseRef.current === 'authenticated' ||
          phaseRef.current === 'central_authenticated'
        ) {
          commitState((prev) => ({
            ...prev,
            phase: 'unauthenticated',
            authStage: 'idle',
            authUid: null,
            authEmail: null,
            profile: null,
            actor: null,
            error: 'Sessão encerrada noutra aba do navegador.',
            centralTransitioning: false,
          }));
        }
      }
    });
    const handleUnload = () => {
      releaseTabSession(state.authUid);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', handleUnload);
    }
    return () => {
      unsubscribe();
      unsubTabs();
      if (typeof window !== 'undefined') {
        window.removeEventListener('beforeunload', handleUnload);
      }
    };
  }, [commitState, configured, repos, resolveUserSession, state.authUid]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      commitState((prev) => ({ ...prev, error: null, authStage: 'authenticating' }));
      try {
        const user = await repos.auth.signIn(email, password);
        await resolveUserSession(user);
      } catch (err) {
        commitState((prev) => ({
          ...prev,
          authStage: 'idle',
          error: formatReadableSyncError(err),
        }));
        throw err;
      }
    },
    [commitState, repos, resolveUserSession]
  );

  /**
   * Troca explícita de sessão para entrada no Painel da Administração Central:
   * 1. Bloqueia imediatamente se houver escritas pendentes, offline ou falha/timeout de sincronização.
   * 2. Quando seguro, encerra Auth, termina Firestore, limpa IndexedDB e caches locais.
   * 3. Aguarda reautenticação fresca e validação estrita no servidor (/users/{uid}).
   */
  const requestCentralAccess = useCallback(
    async (knownPendingWrites = 0): Promise<boolean> => {
      const hasLocalPending =
        knownPendingWrites > 0 || hasPendingContingencyForUid(state.authUid);

      if (hasLocalPending) {
        commitState((prev) => ({
          ...prev,
          error:
            'Entrada no Painel Central bloqueada: existem registos offline ou escritas pendentes. Sincronize online antes de trocar de sessão.',
        }));
        return false;
      }

      isIsolatingRef.current = true;
      commitState((prev) => ({
        ...prev,
        error: null,
        centralTransitioning: true,
      }));

      try {
        const result = await repos.auth.isolateAndResetSession({
          flushPendingOnline: true,
          timeoutMs: 2500,
          hasPendingWrites: false,
          allowPurgeWithoutFlush: false,
          abortBeforeSignOutOnSyncFailure: true,
        });

        if (result.abortedBeforeSignOut || !result.clearedLocalPersistence) {
          commitState((prev) => ({
            ...prev,
            error:
              result.abortedReason === 'MULTI_TAB_PERSISTENCE_LOCKED'
                ? 'Entrada no Painel Central bloqueada: existem outras abas abertas a bloquear a limpeza da cache local.'
                : 'Entrada no Painel Central bloqueada: não foi possível concluir a sincronização segura com o servidor (offline ou timeout). Registos locais preservados.',
            centralTransitioning: false,
          }));
          return false;
        }

        commitState({
          phase: 'central_reauth_required',
          authStage: 'idle',
          authUid: null,
          authEmail: null,
          profile: null,
          actor: null,
          bootstrapInitialized: state.bootstrapInitialized,
          error: null,
          centralTransitioning: false,
        });
        return true;
      } catch (err) {
        commitState((prev) => ({
          ...prev,
          error: formatReadableSyncError(err),
          centralTransitioning: false,
        }));
        return false;
      } finally {
        isIsolatingRef.current = false;
      }
    },
    [commitState, repos, state.authUid, state.bootstrapInitialized]
  );

  const cancelCentralAccess = useCallback(async () => {
    isIsolatingRef.current = true;
    try {
      await repos.auth.isolateAndResetSession({
        flushPendingOnline: false,
        hasPendingWrites: false,
        allowPurgeWithoutFlush: true,
      });
    } finally {
      isIsolatingRef.current = false;
    }
    commitState({
      phase: 'unauthenticated',
      authStage: 'idle',
      authUid: null,
      authEmail: null,
      profile: null,
      actor: null,
      bootstrapInitialized: state.bootstrapInitialized,
      error: null,
      centralTransitioning: false,
    });
  }, [commitState, repos, state.bootstrapInitialized]);

  const authenticateForCentralPanel = useCallback(
    async (email: string, password: string) => {
      isIsolatingRef.current = true;
      commitState((prev) => ({
        ...prev,
        error: null,
        centralTransitioning: true,
      }));

      try {
        const authUser = await repos.auth.signIn(email, password);
        if (!authUser.emailVerified) {
          await repos.auth.isolateAndResetSession({
            flushPendingOnline: false,
            allowPurgeWithoutFlush: true,
          });
          throw new Error(
            'Acesso à Administração Central negado: email institucional ainda não verificado.'
          );
        }

        const switchCheck = canSwitchAccountInBrowser(authUser.uid);
        if (!switchCheck.allowed) {
          await repos.auth.signOut();
          throw new Error(
            switchCheck.reason ?? 'Troca para Painel Central bloqueada por cache anterior pendente.'
          );
        }

        // Leitura directa no servidor (nunca em cache offline)
        const [profile, bootstrap] = await Promise.all([
          repos.users.getByUid(authUser.uid, { fromServer: true }),
          repos.bootstrap.getBootstrapStatus(),
        ]);

        if (
          !profile ||
          profile.estado !== 'Ativo' ||
          profile.status !== 'Ativo' ||
          profile.role !== 'ADMIN_NACIONAL' ||
          profile.scopeType !== 'NATIONAL' ||
          profile.scopeMode !== 'NATIONAL'
        ) {
          await repos.auth.isolateAndResetSession({
            flushPendingOnline: false,
            allowPurgeWithoutFlush: true,
          });
          throw new Error(
            'Acesso exclusivo à Administração Central negado. Exige conta ADMIN_NACIONAL activa com âmbito NATIONAL.'
          );
        }

        const actor = buildActorFromProfile(profile);
        markTabSessionActive(authUser.uid);
        commitState({
          phase: 'central_authenticated',
          authStage: 'idle',
          authUid: authUser.uid,
          authEmail: authUser.email,
          profile,
          actor,
          bootstrapInitialized: bootstrap.initialized,
          error: null,
          centralTransitioning: false,
        });
      } catch (err) {
        const message = formatReadableSyncError(err);
        commitState((prev) => ({
          ...prev,
          phase: 'central_reauth_required',
          authUid: null,
          authEmail: null,
          profile: null,
          actor: null,
          error: message,
          centralTransitioning: false,
        }));
        throw err;
      } finally {
        isIsolatingRef.current = false;
      }
    },
    [commitState, repos]
  );

  const registerBootstrapAccount = useCallback(
    async (email: string, password: string) => {
      commitState((prev) => ({ ...prev, error: null }));
      try {
        const user = await repos.auth.registerBootstrapAccount(email, password);
        await resolveUserSession(user);
      } catch (err) {
        commitState((prev) => ({ ...prev, error: formatReadableSyncError(err) }));
        throw err;
      }
    },
    [commitState, repos, resolveUserSession]
  );

  const completeBootstrap = useCallback(
    async (input: Omit<BootstrapAdminInput, 'uid' | 'email'>) => {
      if (!state.authUid || !state.authEmail) {
        throw new Error('Sessão autenticada necessária.');
      }
      commitState((prev) => ({ ...prev, error: null }));
      try {
        await repos.bootstrap.initializeFirstAdmin({
          ...input,
          uid: state.authUid,
          email: state.authEmail,
        });
        const user = await repos.auth.reloadCurrentUser();
        await resolveUserSession(user);
      } catch (err) {
        commitState((prev) => ({ ...prev, error: formatReadableSyncError(err) }));
        throw err;
      }
    },
    [commitState, repos, resolveUserSession, state.authEmail, state.authUid]
  );

  const sendPasswordReset = useCallback(
    async (email: string) => {
      commitState((prev) => ({ ...prev, error: null }));
      try {
        await repos.auth.sendPasswordReset(email);
      } catch (err) {
        commitState((prev) => ({ ...prev, error: formatReadableSyncError(err) }));
        throw err;
      }
    },
    [commitState, repos]
  );

  const resendVerification = useCallback(async () => {
    await repos.auth.sendVerificationEmail();
  }, [repos]);

  const recheckVerification = useCallback(async () => {
    const user = await repos.auth.reloadCurrentUser();
    await resolveUserSession(user);
  }, [repos, resolveUserSession]);

  const signOut = useCallback(
    async (knownPendingWrites = 0) => {
      const currentUid = state.authUid;
      clearSentinelLockState(currentUid);
      const hasPending =
        knownPendingWrites > 0 || hasPendingContingencyForUid(currentUid);

      isIsolatingRef.current = true;
      let preservedAlert: string | null = null;
      try {
        const result = await repos.auth.isolateAndResetSession({
          flushPendingOnline: true,
          timeoutMs: 2000,
          hasPendingWrites: hasPending,
          allowPurgeWithoutFlush: false,
        });
        if (result.abortedReason || !result.clearedLocalPersistence) {
          preservedAlert =
            'Sessão encerrada com dados offline preservados na fila de contingência. Sincronize online com a mesma conta antes de permitir outro utilizador neste dispositivo.';
        }
      } finally {
        isIsolatingRef.current = false;
      }
      commitState({
        phase: 'unauthenticated',
        authStage: 'idle',
        authUid: null,
        authEmail: null,
        profile: null,
        actor: null,
        bootstrapInitialized: state.bootstrapInitialized,
        error: preservedAlert,
        centralTransitioning: false,
      });
    },
    [commitState, repos, state.authUid, state.bootstrapInitialized]
  );

  const clearError = useCallback(() => {
    commitState((prev) => ({ ...prev, error: null }));
  }, [commitState]);

  return {
    ...state,
    signIn,
    signOut,
    clearError,
    requestCentralAccess,
    cancelCentralAccess,
    authenticateForCentralPanel,
    registerBootstrapAccount,
    completeBootstrap,
    sendPasswordReset,
    resendVerification,
    recheckVerification,
  };
}
