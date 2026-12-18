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
import {
  clearSentinelLockState,
  configureAndLockSentinel,
  markSentinelUnlockedInRuntime,
  readSentinelLockState,
  validateShiftPinFormat,
} from '../services/auth/sentinelPin';
import {
  codenameToAuthEmail,
  deriveCodenameAuthPassword,
  isCodenameAuthEmail,
  validateCodenameFormat,
} from '../services/auth/codenameAuth';
import {
  clearCentralSessionSigningKeys,
  clearSessionAlias,
  getOrCreateLocalDeviceIdentity,
  getOrRotateSessionAlias,
  readLocalDeviceDescriptorSync,
} from '../services/security/localDeviceIdentity';
import { getRepositories, isDevSandboxRepositoriesActive, subscribeDevSandboxRepositoryChanges } from '../services/repositories';
import { fetchUnitSnapshot } from '../services/repositories/firestore/mappers';
import {
  ROLE_LABELS,
  type ActivateAccountWithTokenInput,
  type ActivationCodePreview,
  type ActorContext,
  type AppUser,
  type BootstrapAdminInput,
  type ProvinceId,
  type RoleCode,
} from '../types';
import { getPersonnelOperationalCodename } from '../utils/masking';
import { isProfileActiveForRules, resolveTerritorialScope } from '../utils/permissions';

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
  needsPinSetup: boolean;
  mustChangeAuthPin: boolean;
  error: string | null;
  centralTransitioning: boolean;
}

function buildActorFromProfile(
  profile: AppUser,
  unitProvinceFallback?: ProvinceId,
  sessionAlias?: string
): ActorContext {
  const resolvedScope = resolveTerritorialScope(profile, unitProvinceFallback);
  return {
    uid: profile.uid,
    nome: profile.nome,
    email: profile.email,
    sessionAlias: sessionAlias ?? getOrRotateSessionAlias(profile.uid),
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
  const [, setSandboxEpoch] = useState(0);
  const sandboxActive = import.meta.env.DEV ? isDevSandboxRepositoriesActive() : false;
  const repos = getRepositories();
  const configured = isFirebaseConfigured() || sandboxActive;

  const [state, setState] = useState<AuthState>({
    phase: configured ? 'loading' : 'unconfigured',
    authStage: 'idle',
    authUid: null,
    authEmail: null,
    profile: null,
    actor: null,
    bootstrapInitialized: null,
    needsPinSetup: false,
    mustChangeAuthPin: false,
    error: null,
    centralTransitioning: false,
  });

  const phaseRef = useRef<AuthPhase>(state.phase);
  const authUidRef = useRef<string | null>(state.authUid);
  const bootstrapInitializedRef = useRef<boolean | null>(state.bootstrapInitialized);
  const isIsolatingRef = useRef(false);
  const inFlightResolveRef = useRef<{ key: string; promise: Promise<void> } | null>(null);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    return subscribeDevSandboxRepositoryChanges(() => {
      setSandboxEpoch((n) => n + 1);
    });
  }, []);

  const commitState = useCallback((updater: AuthState | ((prev: AuthState) => AuthState)) => {
    setState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      phaseRef.current = next.phase;
      authUidRef.current = next.authUid;
      bootstrapInitializedRef.current = next.bootstrapInitialized;
      return next;
    });
  }, []);

  const resolveUserSession = useCallback(
    async (
      authUser: { uid: string; email: string | null; emailVerified: boolean } | null,
      options?: { force?: boolean }
    ) => {
      const isSandbox = import.meta.env.DEV && isDevSandboxRepositoriesActive();
      const effectiveConfigured = isFirebaseConfigured() || isSandbox;
      const activeRepos = getRepositories();

      if (!effectiveConfigured) {
        commitState({
          phase: 'unconfigured',
          authStage: 'idle',
          authUid: null,
          authEmail: null,
          profile: null,
          actor: null,
          bootstrapInitialized: null,
          needsPinSetup: false,
          mustChangeAuthPin: false,
          error: null,
          centralTransitioning: false,
        });
        return;
      }

      if (isIsolatingRef.current) {
        return;
      }

      const resolveKey = authUser
        ? `${authUser.uid}:${authUser.emailVerified ? '1' : '0'}:${isSandbox ? 'sbx' : 'prod'}`
        : 'null';

      if (
        !options?.force &&
        authUser &&
        authUser.emailVerified &&
        !isSandbox &&
        authUidRef.current === authUser.uid &&
        (phaseRef.current === 'authenticated' || phaseRef.current === 'central_authenticated')
      ) {
        return;
      }

      if (!options?.force && inFlightResolveRef.current?.key === resolveKey) {
        return inFlightResolveRef.current.promise;
      }

      const run = (async () => {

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
          needsPinSetup: false,
          mustChangeAuthPin: false,
          error: null,
          centralTransitioning: false,
        });
        return;
      }

      if (phaseRef.current === 'central_reauth_required') {
        return;
      }

      const maybeCodenameAccount = !authUser.emailVerified && isCodenameAuthEmail(authUser.email);
      if (!authUser.emailVerified && !maybeCodenameAccount) {
        commitState({
          phase: 'email_unverified',
          authStage: 'idle',
          authUid: authUser.uid,
          authEmail: authUser.email,
          profile: null,
          actor: null,
          bootstrapInitialized: null,
          needsPinSetup: false,
          mustChangeAuthPin: false,
          error: null,
          centralTransitioning: false,
        });
        return;
      }

      commitState((prev) => ({ ...prev, authStage: 'verifying_profile' }));

      try {
        const [profile, bootstrap] = await Promise.all([
          activeRepos.users.getByUid(authUser.uid),
          activeRepos.bootstrap.getBootstrapStatus(),
        ]);

        if (!profile) {
          if (maybeCodenameAccount) {
            commitState({
              phase: 'missing_profile',
              authStage: 'idle',
              authUid: authUser.uid,
              authEmail: authUser.email,
              profile: null,
              actor: null,
              bootstrapInitialized: bootstrap.initialized,
              needsPinSetup: false,
              mustChangeAuthPin: false,
              error: 'Conta operacional sem perfil institucional válido.',
              centralTransitioning: false,
            });
            return;
          }
          if (!bootstrap.initialized) {
            commitState({
              phase: 'needs_bootstrap',
              authStage: 'idle',
              authUid: authUser.uid,
              authEmail: authUser.email,
              profile: null,
              actor: null,
              bootstrapInitialized: false,
              needsPinSetup: false,
              mustChangeAuthPin: false,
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
            needsPinSetup: false,
            mustChangeAuthPin: false,
            error: 'Perfil institucional não encontrado.',
            centralTransitioning: false,
          });
          return;
        }

        // Impede qualquer conta sem email verificado que não seja CODENAME_PIN não-nacional
        const validCodenameAuth =
          profile.authMethod === 'CODENAME_PIN' &&
          profile.role !== 'ADMIN_NACIONAL' &&
          profile.role !== 'AUDITOR_NACIONAL' &&
          profile.scopeMode !== 'NATIONAL';
        if (!authUser.emailVerified && !validCodenameAuth) {
          commitState({
            phase: 'email_unverified',
            authStage: 'idle',
            authUid: authUser.uid,
            authEmail: authUser.email,
            profile: null,
            actor: null,
            bootstrapInitialized: bootstrap.initialized,
            needsPinSetup: false,
            mustChangeAuthPin: false,
            error: null,
            centralTransitioning: false,
          });
          return;
        }

        if (!(import.meta.env.DEV && isSandbox)) {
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
              needsPinSetup: false,
              mustChangeAuthPin: false,
              error:
                switchCheck.reason ??
                'Troca de conta bloqueada até concluir isolamento anterior.',
              centralTransitioning: false,
            });
            return;
          }
        }

        if (!isProfileActiveForRules(profile)) {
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
            needsPinSetup: false,
            mustChangeAuthPin: false,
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

        const sessionAlias = getOrRotateSessionAlias(authUser.uid, false);
        const actor = buildActorFromProfile(profile, unitProvinceFallback, sessionAlias);

        // Registo / verificação de dispositivo confiável (se online) — nunca apaga contingencyQueue se revogado
        if (typeof navigator === 'undefined' || navigator.onLine) {
          try {
            const devDesc = await getOrCreateLocalDeviceIdentity();
            const devRecord = await activeRepos.zeroTrust.registerOrHeartbeatDevice(
              {
                deviceId: devDesc.deviceId,
                uid: authUser.uid,
                label: devDesc.label,
                publicKeyFingerprint: devDesc.publicKeyFingerprint,
                publicKeyJwk: devDesc.publicKeyJwk,
              },
              actor
            );
            if (devRecord.status === 'REVOKED') {
              const hasPending = hasPendingContingencyForUid(authUser.uid);
              isIsolatingRef.current = true;
              try {
                await activeRepos.auth.isolateAndResetSession({
                  flushPendingOnline: false,
                  hasPendingWrites: hasPending,
                  allowPurgeWithoutFlush: false,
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
                needsPinSetup: false,
                mustChangeAuthPin: false,
                error: hasPending
                  ? `Dispositivo revogado remotamente (${devRecord.revokedReason ?? 'bloqueio administrativo'}). Registos offline preservados na fila de contingência.`
                  : `Dispositivo revogado remotamente (${devRecord.revokedReason ?? 'bloqueio administrativo'}).`,
                centralTransitioning: false,
              });
              return;
            }
          } catch (deviceErr) {
            const msg = deviceErr instanceof Error ? deviceErr.message : String(deviceErr);
            if (msg.includes('Limite de dispositivos confiáveis')) {
              const hasPending = hasPendingContingencyForUid(authUser.uid);
              isIsolatingRef.current = true;
              try {
                await activeRepos.auth.signOut();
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
                needsPinSetup: false,
                mustChangeAuthPin: false,
                error: hasPending
                  ? `${msg} Registos offline locais preservados.`
                  : msg,
                centralTransitioning: false,
              });
              return;
            }
          }
        }

        let nextPhase: AuthPhase =
          phaseRef.current === 'central_authenticated' ? 'central_authenticated' : 'authenticated';

        if (import.meta.env.DEV && isSandbox) {
          const { getDevSandboxSessionSnapshot } = await import('../dev/devSandboxRepository');
          const snap = getDevSandboxSessionSnapshot();
          if (snap) {
            nextPhase = snap.panel === 'central' ? 'central_authenticated' : 'authenticated';
          }
        } else {
          markTabSessionActive(authUser.uid);
        }

        const hasLocalPin = Boolean(readSentinelLockState(authUser.uid));
        const mustChangeAuthPin =
          profile.authMethod === 'CODENAME_PIN' && profile.mustChangePin === true;
        const needsPinSetup = !isSandbox && (mustChangeAuthPin || !hasLocalPin);

        commitState({
          phase: nextPhase,
          authStage: 'idle',
          authUid: authUser.uid,
          authEmail: authUser.email,
          profile,
          actor,
          bootstrapInitialized: bootstrap.initialized,
          needsPinSetup,
          mustChangeAuthPin,
          error: null,
          centralTransitioning: false,
        });
      } catch (err) {
        commitState((prev) => ({
          ...prev,
          phase: 'unauthenticated',
          authStage: 'idle',
          needsPinSetup: false,
          mustChangeAuthPin: false,
          error: formatReadableSyncError(err),
          centralTransitioning: false,
        }));
      }
      })();

      inFlightResolveRef.current = { key: resolveKey, promise: run };
      try {
        await run;
      } finally {
        if (inFlightResolveRef.current?.promise === run) {
          inFlightResolveRef.current = null;
        }
      }
    },
    [commitState, repos]
  );

  useEffect(() => {
    if (!configured) {
      commitState((prev) =>
        prev.phase === 'unconfigured'
          ? prev
          : {
              phase: 'unconfigured',
              authStage: 'idle',
              authUid: null,
              authEmail: null,
              profile: null,
              actor: null,
              bootstrapInitialized: null,
              needsPinSetup: false,
              mustChangeAuthPin: false,
              error: null,
              centralTransitioning: false,
            }
      );
      return;
    }
    const unsubscribe = repos.auth.onAuthStateChange((authUser) => {
      void resolveUserSession(authUser);
    });
    const unsubTabs = sandboxActive
      ? () => {}
      : subscribeTabSessionEvents((evt) => {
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
                needsPinSetup: false,
                mustChangeAuthPin: false,
                error: 'Sessão encerrada noutra aba do navegador.',
                centralTransitioning: false,
              }));
            }
          }
        });
    const handleUnload = () => {
      releaseTabSession(authUidRef.current);
    };
    if (!sandboxActive && typeof window !== 'undefined') {
      window.addEventListener('beforeunload', handleUnload);
    }
    return () => {
      unsubscribe();
      unsubTabs();
      if (!sandboxActive && typeof window !== 'undefined') {
        window.removeEventListener('beforeunload', handleUnload);
      }
    };
  }, [commitState, configured, repos, resolveUserSession, sandboxActive]);

  const devicesDeniedForUidRef = useRef<string | null>(null);

  // Monitorização contínua de revogação remota do dispositivo actual (preserva contingencyQueue)
  useEffect(() => {
    const uid = state.authUid;
    if (!uid) return;
    if (state.phase !== 'authenticated' && state.phase !== 'central_authenticated') return;
    if (devicesDeniedForUidRef.current === uid) return;

    let disposed = false;
    let unsubDevices: (() => void) | null = null;
    let immediateDenied = false;

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      if (unsubDevices) {
        const fn = unsubDevices;
        unsubDevices = null;
        fn();
      }
    };

    unsubDevices = repos.zeroTrust.subscribeDevicesForUid(uid, {
      onData: (devices) => {
        if (disposed) return;
        const localDesc = readLocalDeviceDescriptorSync();
        if (!localDesc) return;
        const current = devices.find((d) => d.deviceId === localDesc.deviceId);
        if (current && current.status === 'REVOKED') {
          const hasPending = hasPendingContingencyForUid(uid);
          isIsolatingRef.current = true;
          clearSessionAlias(uid);
          clearCentralSessionSigningKeys();
          void repos.auth
            .isolateAndResetSession({
              flushPendingOnline: false,
              hasPendingWrites: hasPending,
              allowPurgeWithoutFlush: false,
            })
            .finally(() => {
              isIsolatingRef.current = false;
              commitState({
                phase: 'blocked',
                authStage: 'idle',
                authUid: null,
                authEmail: null,
                profile: null,
                actor: null,
                bootstrapInitialized: bootstrapInitializedRef.current,
                needsPinSetup: false,
                mustChangeAuthPin: false,
                error: hasPending
                  ? `Dispositivo revogado remotamente (${current.revokedReason ?? 'bloqueio administrativo'}). Registos offline preservados na fila de contingência.`
                  : `Dispositivo revogado remotamente (${current.revokedReason ?? 'bloqueio administrativo'}).`,
                centralTransitioning: false,
              });
            });
        }
      },
      onError: (err) => {
        const raw = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        if (raw.includes('permission-denied') || raw.includes('missing or insufficient permissions')) {
          devicesDeniedForUidRef.current = uid;
          immediateDenied = true;
          cleanup();
        }
      },
    });
    if (immediateDenied) {
      cleanup();
    }
    return cleanup;
  }, [commitState, repos, state.authUid, state.phase]);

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

  const signInWithGoogle = useCallback(async () => {
    commitState((prev) => ({ ...prev, error: null, authStage: 'authenticating' }));
    try {
      const user = await repos.auth.signInWithGoogle();
      await resolveUserSession(user, { force: true });
    } catch (err) {
      commitState((prev) => ({
        ...prev,
        authStage: 'idle',
        error: formatReadableSyncError(err),
      }));
      throw err;
    }
  }, [commitState, repos, resolveUserSession]);

  const signInWithCodenamePin = useCallback(
    async (rawCodename: string, pin6: string) => {
      const codeCheck = validateCodenameFormat(rawCodename);
      if (!codeCheck.valid) {
        const msg = codeCheck.reason ?? 'Codinome operacional inválido.';
        commitState((prev) => ({ ...prev, authStage: 'idle', error: msg }));
        throw new Error(msg);
      }
      if (!/^\d{6}$/.test(pin6)) {
        const msg = 'Introduza o PIN de 6 dígitos.';
        commitState((prev) => ({ ...prev, authStage: 'idle', error: msg }));
        throw new Error(msg);
      }

      commitState((prev) => ({ ...prev, error: null, authStage: 'authenticating' }));
      try {
        const email = codenameToAuthEmail(codeCheck.canonical);
        const derivedPassword = await deriveCodenameAuthPassword(codeCheck.canonical, pin6);
        const user = await repos.auth.signIn(email, derivedPassword);
        const profile = await repos.users.getByUid(user.uid);
        if (profile && profile.authMethod === 'CODENAME_PIN' && !profile.mustChangePin) {
          const scope = resolveTerritorialScope(profile);
          await configureAndLockSentinel(user.uid, pin6, false, undefined, {
            codename: profile.codename || codeCheck.canonical,
            roleLabel: ROLE_LABELS[scope.role],
            unitLabel: profile.unidadeId,
          });
          markSentinelUnlockedInRuntime(user.uid);
        }
        await resolveUserSession(user, { force: true });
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

  const completeInitialPinSetup = useCallback(
    async (newPin6: string) => {
      const check = validateShiftPinFormat(newPin6);
      if (!check.valid) {
        throw new Error(check.reason ?? 'PIN inválido.');
      }
      if (!state.authUid || !state.actor || !state.profile) {
        throw new Error('Sessão autenticada necessária para definir o PIN.');
      }
      const isCodenameFirstLogin =
        state.profile.authMethod === 'CODENAME_PIN' && state.profile.mustChangePin === true;

      if (isCodenameFirstLogin) {
        const canonical = state.profile.codename || state.actor.nome;
        const newAuthPassword = await deriveCodenameAuthPassword(canonical, newPin6);
        await repos.auth.updateCurrentUserPassword(newAuthPassword);
        await repos.users.completeCodenamePinSetup(state.authUid);
      }

      const safeCodename =
        state.profile.codename ||
        state.actor.sessionAlias ||
        getPersonnelOperationalCodename(state.actor.uid);

      await configureAndLockSentinel(state.actor.uid, newPin6, false, undefined, {
        codename: safeCodename,
        roleLabel: ROLE_LABELS[state.actor.role],
        unitLabel: state.actor.unidadeId,
      });
      markSentinelUnlockedInRuntime(state.actor.uid);

      commitState((prev) => ({
        ...prev,
        profile: prev.profile ? { ...prev.profile, mustChangePin: false } : null,
        needsPinSetup: false,
        mustChangeAuthPin: false,
        error: null,
      }));
    },
    [commitState, repos, state.actor, state.authUid, state.profile]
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
          needsPinSetup: false,
          mustChangeAuthPin: false,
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
    if (import.meta.env.DEV && isDevSandboxRepositoriesActive()) {
      const { deactivateDevSandbox } = await import('../dev/devSandboxRepository');
      deactivateDevSandbox();
      commitState({
        phase: isFirebaseConfigured() ? 'unauthenticated' : 'unconfigured',
        authStage: 'idle',
        authUid: null,
        authEmail: null,
        profile: null,
        actor: null,
        bootstrapInitialized: state.bootstrapInitialized,
        needsPinSetup: false,
        mustChangeAuthPin: false,
        error: null,
        centralTransitioning: false,
      });
      return;
    }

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
      needsPinSetup: false,
      mustChangeAuthPin: false,
      error: null,
      centralTransitioning: false,
    });
  }, [commitState, repos, state.bootstrapInitialized]);

  const validateAndEnterCentralSession = useCallback(
    async (authUser: { uid: string; email: string | null; emailVerified: boolean }) => {
      if (!authUser.emailVerified) {
        await repos.auth.isolateAndResetSession({
          flushPendingOnline: false,
          allowPurgeWithoutFlush: true,
        });
        throw new Error(
          'Acesso à Administração Central negado: conta institucional ainda não verificada.'
        );
      }

      const isSandbox = import.meta.env.DEV && isDevSandboxRepositoriesActive();
      if (!isSandbox) {
        const switchCheck = canSwitchAccountInBrowser(authUser.uid);
        if (!switchCheck.allowed) {
          await repos.auth.signOut();
          throw new Error(
            switchCheck.reason ?? 'Troca para Painel Central bloqueada por cache anterior pendente.'
          );
        }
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
      if (isSandbox) {
        const { switchDevSandboxPanel } = await import('../dev/devSandboxRepository');
        switchDevSandboxPanel('central');
      } else {
        markTabSessionActive(authUser.uid);
      }
      const needsPinSetup = !isSandbox && !readSentinelLockState(authUser.uid);
      commitState({
        phase: 'central_authenticated',
        authStage: 'idle',
        authUid: authUser.uid,
        authEmail: authUser.email,
        profile,
        actor,
        bootstrapInitialized: bootstrap.initialized,
        needsPinSetup,
        mustChangeAuthPin: false,
        error: null,
        centralTransitioning: false,
      });
    },
    [commitState, repos]
  );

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
        await validateAndEnterCentralSession(authUser);
      } catch (err) {
        const message = formatReadableSyncError(err);
        commitState((prev) => ({
          ...prev,
          phase: 'central_reauth_required',
          authUid: null,
          authEmail: null,
          profile: null,
          actor: null,
          needsPinSetup: false,
          mustChangeAuthPin: false,
          error: message,
          centralTransitioning: false,
        }));
        throw err;
      } finally {
        isIsolatingRef.current = false;
      }
    },
    [commitState, repos, validateAndEnterCentralSession]
  );

  const authenticateForCentralPanelWithGoogle = useCallback(async () => {
    isIsolatingRef.current = true;
    commitState((prev) => ({
      ...prev,
      error: null,
      centralTransitioning: true,
    }));

    try {
      const authUser = await repos.auth.signInWithGoogle();
      await validateAndEnterCentralSession(authUser);
    } catch (err) {
      const message = formatReadableSyncError(err);
      commitState((prev) => ({
        ...prev,
        phase: 'central_reauth_required',
        authUid: null,
        authEmail: null,
        profile: null,
        actor: null,
        needsPinSetup: false,
        mustChangeAuthPin: false,
        error: message,
        centralTransitioning: false,
      }));
      throw err;
    } finally {
      isIsolatingRef.current = false;
    }
  }, [commitState, repos, validateAndEnterCentralSession]);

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
        await resolveUserSession(user, { force: true });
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
    await resolveUserSession(user, { force: true });
  }, [repos, resolveUserSession]);

  const signOut = useCallback(
    async (knownPendingWrites = 0) => {
      if (import.meta.env.DEV && isDevSandboxRepositoriesActive()) {
        const { deactivateDevSandbox } = await import('../dev/devSandboxRepository');
        deactivateDevSandbox();
        commitState({
          phase: isFirebaseConfigured() ? 'unauthenticated' : 'unconfigured',
          authStage: 'idle',
          authUid: null,
          authEmail: null,
          profile: null,
          actor: null,
          bootstrapInitialized: null,
          needsPinSetup: false,
          mustChangeAuthPin: false,
          error: null,
          centralTransitioning: false,
        });
        return;
      }

      const currentUid = state.authUid;
      clearSentinelLockState(currentUid);
      clearSessionAlias(currentUid);
      clearCentralSessionSigningKeys();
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
        needsPinSetup: false,
        mustChangeAuthPin: false,
        error: preservedAlert,
        centralTransitioning: false,
      });
    },
    [commitState, repos, state.authUid, state.bootstrapInitialized]
  );

  const signInWithDevCode = useCallback(
    async (
      code: string,
      panel: 'central' | 'operational',
      role: RoleCode = 'ADMIN_NACIONAL'
    ): Promise<boolean> => {
      if (!import.meta.env.DEV) return false;
      const { activateDevSandbox } = await import('../dev/devSandboxRepository');
      const ok = activateDevSandbox(code, panel, role);
      if (!ok) {
        throw new Error('Código de acesso DEV inválido.');
      }
      return true;
    },
    []
  );

  const verifyActivationToken = useCallback(
    async (rawToken: string): Promise<ActivationCodePreview> => {
      try {
        return await repos.zeroTrust.verifyActivationTokenByRaw(rawToken);
      } catch (err) {
        const msg = formatReadableSyncError(err);
        commitState((prev) => ({ ...prev, error: msg }));
        throw err;
      }
    },
    [commitState, repos]
  );

  const activateWithToken = useCallback(
    async (input: ActivateAccountWithTokenInput) => {
      commitState((prev) => ({ ...prev, error: null, authStage: 'authenticating' }));
      try {
        const authUser = await repos.zeroTrust.activateAccountWithToken(input);
        await resolveUserSession(authUser);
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

  const clearError = useCallback(() => {
    commitState((prev) => ({ ...prev, error: null }));
  }, [commitState]);

  return {
    ...state,
    signIn,
    signInWithGoogle,
    signInWithCodenamePin,
    completeInitialPinSetup,
    signOut,
    clearError,
    requestCentralAccess,
    cancelCentralAccess,
    authenticateForCentralPanel,
    authenticateForCentralPanelWithGoogle,
    registerBootstrapAccount,
    completeBootstrap,
    verifyActivationToken,
    activateWithToken,
    sendPasswordReset,
    resendVerification,
    recheckVerification,
    signInWithDevCode: import.meta.env.DEV ? signInWithDevCode : undefined,
    isSandboxActive: sandboxActive,
  };
}
