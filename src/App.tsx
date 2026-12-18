import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { AppShell, type NavRoute } from './components/AppShell';
import { CentralAdminShell, type CentralNavRoute } from './components/CentralAdminShell';
import { CentralLoginGateModal } from './components/CentralLoginGateModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ReportIncidentModal } from './components/ReportIncidentModal';
import { SentinelLockOverlay, SentinelPinSetupModal } from './components/SentinelLockOverlay';
import { useSincraAuth } from './hooks/useSincraAuth';
import { useSincraData } from './hooks/useSincraData';
import {
  readSentinelLockState,
  setSentinelLockedFlag,
  shouldLockTerminalOnMount,
} from './services/auth/sentinelPin';
import {
  notifySafeUpdateWindow,
  setLiveUpdateSafetyProvider,
} from './services/pwa/liveUpdater';
import { writeTacticalCacheMeta } from './services/security/tacticalLookupService';
import { AuditPage } from './pages/AuditPage';
import { CredentialsPage } from './pages/CredentialsPage';
import { DashboardPage } from './pages/DashboardPage';
import { InventoryPage } from './pages/InventoryPage';
import { LoginPage } from './pages/LoginPage';
import { MovementsPage } from './pages/MovementsPage';
import { PersonnelPage } from './pages/PersonnelPage';
import { UnitsPage } from './pages/UnitsPage';
import { UsersPage } from './pages/UsersPage';
import { CentralCommandPage } from './pages/central/CentralCommandPage';
import { CentralIncidentsPage } from './pages/central/CentralIncidentsPage';
import { CentralTerritoryPage } from './pages/central/CentralTerritoryPage';
import { CentralZeroTrustPage } from './pages/central/CentralZeroTrustPage';
import { SecurityPoliciesPage } from './pages/central/SecurityPoliciesPage';
import { ROLE_LABELS, type ActorContext } from './types';
import { getPersonnelOperationalCodename } from './utils/masking';
import { formatUnitOptionLabel } from './utils/unitCode';

const SENTINEL_IDLE_TIMEOUT_MS = 10 * 60 * 1000;

const LazyDevSandboxSwitcher = import.meta.env.DEV
  ? lazy(() =>
      import('./dev/DevSandboxSwitcher').then((m) => ({ default: m.DevSandboxSwitcher }))
    )
  : null;

function OperationalWorkspace({
  actor,
  profileCodename,
  needsPinSetup,
  authError,
  onClearAuthError,
  onRequestCentralAccess,
  onSwitchOperator,
  onSignOut,
}: {
  actor: ActorContext;
  profileCodename?: string;
  needsPinSetup: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onRequestCentralAccess: (pendingWritesCount: number) => void;
  onSwitchOperator: (codename: string, pendingWritesCount: number) => void;
  onSignOut: (pendingWritesCount: number) => void;
}) {
  const data = useSincraData(actor, 'operational');
  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [incidentModalOpen, setIncidentModalOpen] = useState(false);
  const [incidentNotice, setIncidentNotice] = useState<string | null>(null);
  const [sentinelSetupOpen, setSentinelSetupOpen] = useState(false);
  const [sentinelLocked, setSentinelLocked] = useState<boolean>(() =>
    !needsPinSetup && shouldLockTerminalOnMount(actor.uid)
  );

  const unitName = useMemo(() => {
    const found = data.units.find((u) => u.id === actor.unidadeId);
    return found ? formatUnitOptionLabel(found) : actor.unidadeId;
  }, [actor.unidadeId, data.units]);

  const safeCodename = useMemo(
    () =>
      profileCodename?.trim() ||
      actor.sessionAlias ||
      getPersonnelOperationalCodename(actor.uid),
    [actor.sessionAlias, actor.uid, profileCodename]
  );

  const openIncidentsCount = useMemo(
    () => data.incidents.filter((i) => i.estado !== 'RESOLVIDO').length,
    [data.incidents]
  );

  useEffect(() => {
    if (needsPinSetup) {
      setSentinelLocked(false);
      return;
    }
    setSentinelLocked(shouldLockTerminalOnMount(actor.uid));
  }, [actor.uid, needsPinSetup]);

  useEffect(() => {
    setLiveUpdateSafetyProvider({
      hasPendingWrites: () => data.pendingWritesCount > 0,
      isIdleSurface: () => sentinelLocked,
    });
    if (sentinelLocked && data.pendingWritesCount === 0) {
      notifySafeUpdateWindow();
    }
  }, [data.pendingWritesCount, sentinelLocked]);

  useEffect(() => {
    notifySafeUpdateWindow();
  }, [activeRoute]);

  useEffect(() => {
    if (!data.loading && data.isOnline) {
      writeTacticalCacheMeta(actor, data.units.length);
    }
  }, [actor, data.isOnline, data.loading, data.units.length]);

  useEffect(() => {
    if (sentinelLocked || needsPinSetup) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const resetIdleTimer = () => {
      if (timer) clearTimeout(timer);
      const existing = readSentinelLockState(actor.uid);
      if (!existing) return;
      timer = setTimeout(() => {
        if (readSentinelLockState(actor.uid)) {
          setSentinelLockedFlag(actor.uid, true, undefined, {
            codename: safeCodename,
            roleLabel: ROLE_LABELS[actor.role],
            unitLabel: unitName,
          });
          setSentinelLocked(true);
        }
      }, SENTINEL_IDLE_TIMEOUT_MS);
    };

    resetIdleTimer();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, resetIdleTimer, { passive: true }));
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((evt) => window.removeEventListener(evt, resetIdleTimer));
    };
  }, [actor.role, actor.uid, needsPinSetup, safeCodename, sentinelLocked, unitName]);

  const handleLockTerminal = () => {
    const existing = readSentinelLockState(actor.uid);
    if (existing) {
      setSentinelLockedFlag(actor.uid, true, undefined, {
        codename: safeCodename,
        roleLabel: ROLE_LABELS[actor.role],
        unitLabel: unitName,
      });
      setSentinelLocked(true);
    } else {
      setSentinelSetupOpen(true);
    }
  };

  if (sentinelLocked && !needsPinSetup) {
    return (
      <SentinelLockOverlay
        actor={actor}
        profileCodename={profileCodename}
        unitName={unitName}
        networkSyncState={data.networkSyncState}
        pendingWritesCount={data.pendingWritesCount}
        capabilities={data.sectorCapabilities}
        onUnlock={() => setSentinelLocked(false)}
        onSwitchOperator={onSwitchOperator}
        onForceFullSignOut={() => onSignOut(data.pendingWritesCount)}
      />
    );
  }

  return (
    <>
      <AppShell
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        actor={actor}
        unitName={unitName}
        capabilities={data.sectorCapabilities}
        policiesLoaded={data.policiesLoaded}
        policiesRestricted={data.policiesRestricted}
        openIncidentsCount={openIncidentsCount}
        networkSyncState={data.networkSyncState}
        catalogStatus={data.catalogStatus}
        pendingWritesCount={data.pendingWritesCount}
        syncError={data.syncError}
        authError={authError}
        onDismissError={data.clearSyncError}
        onDismissAuthError={onClearAuthError}
        contingencyEntries={data.contingencyEntries}
        onDismissContingencyEntry={data.dismissContingencyEntry}
        onRequestCentralAccess={() => onRequestCentralAccess(data.pendingWritesCount)}
        onReportIncident={() => setIncidentModalOpen(true)}
        onLockTerminal={handleLockTerminal}
        onSignOut={() => onSignOut(data.pendingWritesCount)}
      >
        {incidentNotice && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between gap-2">
            <span>{incidentNotice}</span>
            <button
              type="button"
              onClick={() => setIncidentNotice(null)}
              className="text-emerald-800 font-semibold hover:underline"
            >
              Dispensar
            </button>
          </div>
        )}

        {data.loading ? (
          <div className="space-y-4" aria-label="A carregar painel operacional">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
              {[1, 2, 3, 4].map((k) => (
                <div key={k} className="h-24 md:h-28 rounded-xl border border-slate-200 bg-white animate-pulse" />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="hidden md:block h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
              <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
            </div>
            <div className="h-56 rounded-xl border border-slate-200 bg-white animate-pulse" />
          </div>
        ) : (
          <>
            {activeRoute === 'dashboard' && (
              <DashboardPage
                actor={actor}
                assets={data.assets}
                movements={data.movements}
                units={data.units}
                provinces={data.provinces}
                municipalities={data.municipalities}
                personnel={data.personnel}
                securityPolicies={data.securityPolicies}
                capabilities={data.sectorCapabilities}
                credentialPublicKeys={data.credentialPublicKeys}
                revocationList={data.revocationList}
                revocationConfig={data.revocationConfig}
                isOnline={data.isOnline}
                onError={data.reportError}
                onOpenMovements={() => setActiveRoute('movements')}
              />
            )}
            {activeRoute === 'inventory' && (
              <InventoryPage
                actor={actor}
                assets={data.assets}
                units={data.units}
                municipalities={data.municipalities}
                personnel={data.personnel}
                capabilities={data.sectorCapabilities}
                isOnline={data.isOnline}
                onError={data.reportError}
              />
            )}
            {activeRoute === 'movements' && (
              <MovementsPage
                actor={actor}
                movements={data.movements}
                assets={data.assets}
                units={data.units}
                municipalities={data.municipalities}
                personnel={data.personnel}
                securityPolicies={data.securityPolicies}
                capabilities={data.sectorCapabilities}
                isOnline={data.isOnline}
                onError={data.reportError}
              />
            )}
            {activeRoute === 'personnel' && (
              <PersonnelPage
                actor={actor}
                personnel={data.personnel}
                units={data.units}
                capabilities={data.sectorCapabilities}
                onError={data.reportError}
              />
            )}
            {activeRoute === 'units' && (
              <UnitsPage
                actor={actor}
                units={data.units}
                provinces={data.provinces}
                municipalities={data.municipalities}
                communes={data.communes}
                capabilities={data.sectorCapabilities}
                onError={data.reportError}
              />
            )}
            {activeRoute === 'credentials' && (
              <CredentialsPage
                actor={actor}
                units={data.units}
                assets={data.assets}
                personnel={data.personnel}
                canViewPii={data.sectorCapabilities.canViewPii}
                credentialPublicKeys={data.credentialPublicKeys}
                revocationList={data.revocationList}
                revocationConfig={data.revocationConfig}
                isOnline={data.isOnline}
                onError={data.reportError}
              />
            )}
            {activeRoute === 'users' && (
              <UsersPage
                actor={actor}
                users={data.users}
                units={data.units}
                provinces={data.provinces}
                municipalities={data.municipalities}
                capabilities={data.sectorCapabilities}
                isOnline={data.isOnline}
                onError={data.reportError}
              />
            )}
            {activeRoute === 'audit' && (
              <AuditPage
                actor={actor}
                auditLogs={data.auditLogs}
                units={data.units}
                capabilities={data.sectorCapabilities}
              />
            )}
          </>
        )}
      </AppShell>

      <ReportIncidentModal
        open={incidentModalOpen}
        actor={actor}
        units={data.units}
        assets={data.assets}
        onClose={() => setIncidentModalOpen(false)}
        onSuccess={() =>
          setIncidentNotice(
            'Ocorrência crítica encaminhada com sucesso à Sala de Situação da Administração Central.'
          )
        }
        onError={data.reportError}
      />

      <SentinelPinSetupModal
        open={sentinelSetupOpen}
        actor={actor}
        codename={profileCodename}
        unitName={unitName}
        onClose={() => setSentinelSetupOpen(false)}
        onLocked={() => {
          setSentinelSetupOpen(false);
          setSentinelLocked(true);
        }}
      />
    </>
  );
}

function CentralWorkspace({
  actor,
  profileCodename,
  needsPinSetup,
  onSwitchOperator,
  onSignOut,
}: {
  actor: ActorContext;
  profileCodename?: string;
  needsPinSetup: boolean;
  onSwitchOperator: (codename: string, pendingWritesCount: number) => void;
  onSignOut: (pendingWritesCount: number) => void;
}) {
  const data = useSincraData(actor, 'central');
  const [activeRoute, setActiveRoute] = useState<CentralNavRoute>('command');
  const [sentinelSetupOpen, setSentinelSetupOpen] = useState(false);
  const [sentinelLocked, setSentinelLocked] = useState<boolean>(() =>
    !needsPinSetup && shouldLockTerminalOnMount(actor.uid)
  );

  const safeCodename = useMemo(
    () =>
      profileCodename?.trim() ||
      actor.sessionAlias ||
      getPersonnelOperationalCodename(actor.uid),
    [actor.sessionAlias, actor.uid, profileCodename]
  );

  const lockdownCount = useMemo(
    () => data.securityPolicies.filter((p) => p.lockdown).length,
    [data.securityPolicies]
  );
  const openIncidentsCount = useMemo(
    () => data.incidents.filter((i) => i.estado !== 'RESOLVIDO').length,
    [data.incidents]
  );

  useEffect(() => {
    if (needsPinSetup) {
      setSentinelLocked(false);
      return;
    }
    setSentinelLocked(shouldLockTerminalOnMount(actor.uid));
  }, [actor.uid, needsPinSetup]);

  useEffect(() => {
    if (sentinelLocked || needsPinSetup) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const resetIdleTimer = () => {
      if (timer) clearTimeout(timer);
      const existing = readSentinelLockState(actor.uid);
      if (!existing) return;
      timer = setTimeout(() => {
        if (readSentinelLockState(actor.uid)) {
          setSentinelLockedFlag(actor.uid, true, undefined, {
            codename: safeCodename,
            roleLabel: ROLE_LABELS[actor.role],
            unitLabel: 'Administração Central',
          });
          setSentinelLocked(true);
        }
      }, SENTINEL_IDLE_TIMEOUT_MS);
    };

    resetIdleTimer();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, resetIdleTimer, { passive: true }));
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((evt) => window.removeEventListener(evt, resetIdleTimer));
    };
  }, [actor.role, actor.uid, needsPinSetup, safeCodename, sentinelLocked]);

  const handleLockTerminal = () => {
    const existing = readSentinelLockState(actor.uid);
    if (existing) {
      setSentinelLockedFlag(actor.uid, true, undefined, {
        codename: safeCodename,
        roleLabel: ROLE_LABELS[actor.role],
        unitLabel: 'Administração Central',
      });
      setSentinelLocked(true);
    } else {
      setSentinelSetupOpen(true);
    }
  };

  if (sentinelLocked && !needsPinSetup) {
    return (
      <SentinelLockOverlay
        actor={actor}
        profileCodename={profileCodename}
        unitName="Administração Central"
        networkSyncState={data.networkSyncState}
        pendingWritesCount={data.pendingWritesCount}
        capabilities={data.sectorCapabilities}
        onUnlock={() => setSentinelLocked(false)}
        onSwitchOperator={onSwitchOperator}
        onForceFullSignOut={() => onSignOut(data.pendingWritesCount)}
      />
    );
  }

  return (
    <>
    <CentralAdminShell
      activeRoute={activeRoute}
      onNavigate={setActiveRoute}
      actor={actor}
      provincesCount={data.provinces.length}
      networkSyncState={data.networkSyncState}
      catalogStatus={data.catalogStatus}
      pendingWritesCount={data.pendingWritesCount}
      lockdownCount={lockdownCount}
      openIncidentsCount={openIncidentsCount}
      syncError={data.syncError}
      onDismissError={data.clearSyncError}
      onLockTerminal={handleLockTerminal}
      onSignOut={() => onSignOut(data.pendingWritesCount)}
    >
      {data.loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((k) => (
              <div key={k} className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse" />
            ))}
          </div>
          <div className="h-72 rounded-xl border border-slate-200 bg-white animate-pulse" />
        </div>
      ) : (
        <>
          {activeRoute === 'command' && (
            <CentralCommandPage
              actor={actor}
              units={data.units}
              provinces={data.provinces}
              assets={data.assets}
              securityPolicies={data.securityPolicies}
              incidents={data.incidents}
              auditLogs={data.auditLogs}
              onNavigate={setActiveRoute}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'territory' && (
            <CentralTerritoryPage
              actor={actor}
              units={data.units}
              provinces={data.provinces}
              municipalities={data.municipalities}
              communes={data.communes}
              catalogLogs={data.catalogLogs}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'policies' && (
            <SecurityPoliciesPage
              actor={actor}
              units={data.units}
              provinces={data.provinces}
              securityPolicies={data.securityPolicies}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'incidents' && (
            <CentralIncidentsPage
              actor={actor}
              units={data.units}
              provinces={data.provinces}
              assets={data.assets}
              incidents={data.incidents}
              incidentRoutings={data.incidentRoutings}
              securityPolicies={data.securityPolicies}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'zero_trust' && (
            <CentralZeroTrustPage
              actor={actor}
              units={data.units}
              provinces={data.provinces}
              municipalities={data.municipalities}
              assets={data.assets}
              credentialPublicKeys={data.credentialPublicKeys}
              revocationList={data.revocationList}
              revocationConfig={data.revocationConfig}
              isOnline={data.isOnline}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'users' && (
            <UsersPage
              actor={actor}
              users={data.users}
              units={data.units}
              provinces={data.provinces}
              municipalities={data.municipalities}
              allowCentralDirectoryPrebind
              isOnline={data.isOnline}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'audit' && (
            <AuditPage actor={actor} auditLogs={data.auditLogs} units={data.units} />
          )}
        </>
      )}
      </CentralAdminShell>
      <SentinelPinSetupModal
        open={sentinelSetupOpen}
        actor={actor}
        codename={profileCodename}
        unitName="Administração Central"
        onClose={() => setSentinelSetupOpen(false)}
        onLocked={() => {
          setSentinelSetupOpen(false);
          setSentinelLocked(true);
        }}
      />
    </>
  );
}

function SincraRouter() {
  const auth = useSincraAuth();
  const [pendingOperatorCodename, setPendingOperatorCodename] = useState<string | null>(null);

  useEffect(() => {
    if (auth.phase === 'authenticated' || auth.phase === 'central_authenticated') {
      setPendingOperatorCodename(null);
    }
  }, [auth.phase]);

  const handleSwitchOperator = (codename: string, pendingWritesCount: number) => {
    setPendingOperatorCodename(codename);
    void auth.signOut(pendingWritesCount);
  };

  useEffect(() => {
    if (
      auth.phase === 'unauthenticated' ||
      auth.phase === 'blocked' ||
      auth.phase === 'central_reauth_required'
    ) {
      setLiveUpdateSafetyProvider({
        hasPendingWrites: () => false,
        isIdleSurface: () => true,
      });
      notifySafeUpdateWindow();
    } else if (auth.phase === 'central_authenticated') {
      setLiveUpdateSafetyProvider({
        hasPendingWrites: () => false,
        isIdleSurface: () => false,
      });
    }
  }, [auth.phase]);

  const mainView = (() => {
    if (auth.phase === 'central_reauth_required') {
      return (
        <CentralLoginGateModal
          error={auth.error}
          transitioning={auth.centralTransitioning}
          onAuthenticate={auth.authenticateForCentralPanel}
          onAuthenticateWithGoogle={auth.authenticateForCentralPanelWithGoogle}
          onCancel={auth.cancelCentralAccess}
        />
      );
    }

    if (auth.phase === 'central_authenticated' && auth.actor) {
      return (
        <CentralWorkspace
          actor={auth.actor}
          profileCodename={auth.profile?.codename}
          needsPinSetup={auth.needsPinSetup}
          onSwitchOperator={handleSwitchOperator}
          onSignOut={(pending) => void auth.signOut(pending)}
        />
      );
    }

    if (auth.phase === 'authenticated' && auth.actor) {
      return (
        <OperationalWorkspace
          actor={auth.actor}
          profileCodename={auth.profile?.codename}
          needsPinSetup={auth.needsPinSetup}
          authError={auth.error}
          onClearAuthError={auth.clearError}
          onRequestCentralAccess={(pending) => void auth.requestCentralAccess(pending)}
          onSwitchOperator={handleSwitchOperator}
          onSignOut={(pending) => void auth.signOut(pending)}
        />
      );
    }

    return (
      <LoginPage
        phase={auth.phase}
        authStage={auth.authStage}
        authEmail={auth.authEmail}
        error={auth.error}
        initialCodename={pendingOperatorCodename}
        onSignIn={auth.signIn}
        onSignInWithGoogle={auth.signInWithGoogle}
        onSignInWithCodenamePin={auth.signInWithCodenamePin}
        onSendPasswordReset={auth.sendPasswordReset}
        onRegisterBootstrap={auth.registerBootstrapAccount}
        onCompleteBootstrap={auth.completeBootstrap}
        onResendVerification={auth.resendVerification}
        onRecheckVerification={auth.recheckVerification}
        onSignOut={auth.signOut}
        onVerifyActivationToken={auth.verifyActivationToken}
        onActivateWithToken={auth.activateWithToken}
        onDevQuickLogin={import.meta.env.DEV ? auth.signInWithDevCode : undefined}
      />
    );
  })();

  return (
    <>
      {mainView}
      {(auth.phase === 'authenticated' || auth.phase === 'central_authenticated') &&
        auth.actor &&
        auth.needsPinSetup && (
          <SentinelPinSetupModal
            open
            mandatory
            mustChangeAuthPin={auth.mustChangeAuthPin}
            actor={auth.actor}
            codename={auth.profile?.codename}
            onCompletePinSetup={auth.completeInitialPinSetup}
            onSignOut={() => void auth.signOut(0)}
            onClose={() => {}}
            onLocked={() => {}}
          />
        )}
      {import.meta.env.DEV && auth.isSandboxActive && LazyDevSandboxSwitcher && (
        <Suspense fallback={null}>
          <LazyDevSandboxSwitcher />
        </Suspense>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SincraRouter />
    </ErrorBoundary>
  );
}
