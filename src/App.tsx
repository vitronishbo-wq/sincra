import { useMemo, useState } from 'react';
import { AppShell, type NavRoute } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useSincraAuth } from './hooks/useSincraAuth';
import { useSincraData } from './hooks/useSincraData';
import { AuditPage } from './pages/AuditPage';
import { DashboardPage } from './pages/DashboardPage';
import { InventoryPage } from './pages/InventoryPage';
import { LoginPage } from './pages/LoginPage';
import { MovementsPage } from './pages/MovementsPage';
import { PersonnelPage } from './pages/PersonnelPage';
import { UnitsPage } from './pages/UnitsPage';
import { UsersPage } from './pages/UsersPage';

function SincraWorkspace() {
  const auth = useSincraAuth();
  const data = useSincraData(auth.phase === 'authenticated' ? auth.actor : null);
  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');

  const unitName = useMemo(() => {
    if (!auth.actor) return '';
    return data.units.find((u) => u.id === auth.actor?.unidadeId)?.nome ?? auth.actor.unidadeId;
  }, [auth.actor, data.units]);

  if (auth.phase !== 'authenticated' || !auth.actor) {
    return (
      <LoginPage
        phase={auth.phase}
        authEmail={auth.authEmail}
        error={auth.error}
        onSignIn={auth.signIn}
        onRegisterBootstrap={auth.registerBootstrapAccount}
        onCompleteBootstrap={auth.completeBootstrap}
        onResendVerification={auth.resendVerification}
        onRecheckVerification={auth.recheckVerification}
        onSignOut={auth.signOut}
      />
    );
  }

  return (
    <AppShell
      activeRoute={activeRoute}
      onNavigate={setActiveRoute}
      actor={auth.actor}
      unitName={unitName}
      networkSyncState={data.networkSyncState}
      pendingWritesCount={data.pendingWritesCount}
      syncError={data.syncError}
      onDismissError={data.clearSyncError}
      onSignOut={() => void auth.signOut()}
    >
      {data.loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((k) => (
              <div key={k} className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse" />
            ))}
          </div>
          <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
        </div>
      ) : (
        <>
          {activeRoute === 'dashboard' && (
            <DashboardPage
              actor={auth.actor}
              assets={data.assets}
              movements={data.movements}
              units={data.units}
              personnel={data.personnel}
              isOnline={data.isOnline}
              onError={data.reportError}
              onOpenMovements={() => setActiveRoute('movements')}
            />
          )}
          {activeRoute === 'inventory' && (
            <InventoryPage
              actor={auth.actor}
              assets={data.assets}
              units={data.units}
              personnel={data.personnel}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'movements' && (
            <MovementsPage
              actor={auth.actor}
              movements={data.movements}
              assets={data.assets}
              units={data.units}
              personnel={data.personnel}
              isOnline={data.isOnline}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'personnel' && (
            <PersonnelPage
              actor={auth.actor}
              personnel={data.personnel}
              units={data.units}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'units' && (
            <UnitsPage
              actor={auth.actor}
              units={data.units}
              municipalities={data.municipalities}
              communes={data.communes}
              catalogLogs={data.catalogLogs}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'users' && (
            <UsersPage
              actor={auth.actor}
              users={data.users}
              units={data.units}
              isOnline={data.isOnline}
              onError={data.reportError}
            />
          )}
          {activeRoute === 'audit' && (
            <AuditPage actor={auth.actor} auditLogs={data.auditLogs} units={data.units} />
          )}
        </>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SincraWorkspace />
    </ErrorBoundary>
  );
}
