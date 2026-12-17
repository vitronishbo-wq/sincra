import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileText,
  Home,
  Lock,
  LogOut,
  Menu,
  QrCode,
  RefreshCw,
  Shield,
  ShieldAlert,
  User,
  UserCog,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ContingencyEntry } from '../services/offline/contingencyQueue';
import {
  ROLE_LABELS,
  type ActorContext,
  type NetworkSyncState,
  type SectorCapabilities,
} from '../types';
import { getPersonnelOperationalCodename, isAuditorRole } from '../utils/masking';
import type { TerritorialCatalogTelemetry } from '../utils/territorialCatalogState';
import { PWAInstallButton } from './PWAInstallButton';

export type NavRoute =
  | 'dashboard'
  | 'inventory'
  | 'movements'
  | 'personnel'
  | 'units'
  | 'credentials'
  | 'users'
  | 'audit';

interface NavItem {
  id: NavRoute;
  label: string;
  mobileLabel?: string;
  mobilePrimary?: boolean;
  icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Início', mobilePrimary: true, icon: Home },
  {
    id: 'inventory',
    label: 'Inventário',
    mobileLabel: 'Inventário',
    mobilePrimary: true,
    icon: ClipboardList,
  },
  {
    id: 'movements',
    label: 'Movimentações',
    mobileLabel: 'Movimentos',
    mobilePrimary: true,
    icon: ArrowLeftRight,
  },
  { id: 'personnel', label: 'Responsáveis', mobileLabel: 'Equipa', mobilePrimary: true, icon: Users },
  { id: 'units', label: 'Unidades', mobileLabel: 'Unidades', mobilePrimary: true, icon: Building2 },
  { id: 'credentials', label: 'Credenciais & Dispositivo', icon: QrCode },
  { id: 'users', label: 'Utilizadores', icon: UserCog },
  { id: 'audit', label: 'Auditoria', icon: FileText },
];

const MOBILE_DRAWER_ROUTES: NavRoute[] = ['units', 'credentials', 'users', 'audit'];

function SincraEmblem({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 44"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M20 2L35 7.5V20.5C35 30.2 28.6 38.4 20 42C11.4 38.4 5 30.2 5 20.5V7.5L20 2Z"
        fill="#0F203D"
        stroke="#EAB308"
        strokeWidth="2.2"
      />
      <path
        d="M20 5.5L31.5 9.8V20.2C31.5 28 26.5 34.8 20 38V5.5Z"
        fill="#B91C1C"
      />
      <path
        d="M20 5.5L8.5 9.8V20.2C8.5 28 13.5 34.8 20 38V5.5Z"
        fill="#13294B"
      />
      <path
        d="M20 11.5L22.35 16.45L27.8 17.15L23.8 20.95L24.82 26.35L20 23.7L15.18 26.35L16.2 20.95L12.2 17.15L17.65 16.45L20 11.5Z"
        fill="#FACC15"
      />
    </svg>
  );
}

interface AppShellProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  actor: ActorContext;
  unitName: string;
  capabilities: SectorCapabilities;
  policiesLoaded?: boolean;
  policiesRestricted?: boolean;
  openIncidentsCount: number;
  networkSyncState: NetworkSyncState;
  catalogStatus?: TerritorialCatalogTelemetry;
  pendingWritesCount: number;
  syncError: string | null;
  authError?: string | null;
  onDismissError: () => void;
  onDismissAuthError?: () => void;
  contingencyEntries?: ContingencyEntry[];
  onDismissContingencyEntry?: (id: string) => void;
  onRequestCentralAccess: () => void;
  onReportIncident: () => void;
  onLockTerminal?: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

export function AppShell({
  activeRoute,
  onNavigate,
  actor,
  unitName,
  capabilities,
  policiesLoaded = true,
  policiesRestricted = false,
  openIncidentsCount,
  networkSyncState,
  catalogStatus,
  pendingWritesCount,
  syncError,
  authError = null,
  onDismissError,
  onDismissAuthError,
  contingencyEntries = [],
  onDismissContingencyEntry,
  onRequestCentralAccess,
  onReportIncident,
  onLockTerminal,
  onSignOut,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [centralBlockedOpen, setCentralBlockedOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [errorDetailsOpen, setErrorDetailsOpen] = useState(false);
  const currentTitle = NAV_ITEMS.find((i) => i.id === activeRoute)?.label ?? 'Dashboard';
  const canReportIncident = !isAuditorRole(actor.role);
  const piiAuthorized =
    capabilities.canViewPii &&
    !isAuditorRole(actor.role) &&
    policiesLoaded &&
    !policiesRestricted;
  const sidebarIdentityLabel = piiAuthorized
    ? actor.nome
    : actor.sessionAlias || getPersonnelOperationalCodename(actor.uid);
  const activeErrorMessage = syncError || authError;
  const showLocalCatalogBadge = Boolean(
    catalogStatus?.overallSyncCode === 'LOCAL_FALLBACK' || catalogStatus?.usingLocalFallback
  );

  const hasUnsyncedQueue = contingencyEntries.some(
    (e) => e.status === 'PENDING_SYNC' || e.status === 'PRESERVED_UNSYNCED'
  );
  const hasPendingOrOffline =
    pendingWritesCount > 0 || hasUnsyncedQueue || networkSyncState === 'Offline';

  const handleSelectRoute = (route: NavRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  const handleCentralTrigger = () => {
    if (hasPendingOrOffline) {
      setCentralBlockedOpen(true);
      return;
    }
    onRequestCentralAccess();
  };

  const handleSignOutTrigger = () => {
    if (hasPendingOrOffline) {
      setSignOutConfirmOpen(true);
      return;
    }
    onSignOut();
  };

  return (
    <div className="min-h-screen w-full bg-[#F4F6F9] text-[#13233D] flex flex-col md:flex-row">
      {/* Navegação única responsiva: Sidebar institucional #0F203D em desktop + Barra inferior fixa em mobile */}
      <aside className="md:w-[244px] md:shrink-0 md:bg-[#0F203D] md:text-white md:flex md:flex-col md:sticky md:top-0 md:h-screen md:border-r md:border-amber-400/20">
        <div className="hidden md:flex items-center gap-3 px-4 pt-5 pb-4 border-b border-white/10">
          <SincraEmblem className="h-9 w-9 shrink-0" />
          <div className="min-w-0">
            <div className="font-display text-[21px] leading-none font-extrabold tracking-tight text-white">
              SINCRA
            </div>
            <div className="mt-1 text-[11px] leading-tight text-slate-300 truncate">
              Controlo Nacional de Armas
            </div>
          </div>
        </div>

        <nav
          aria-label="Navegação Principal"
          className="fixed bottom-0 inset-x-0 z-40 bg-[#0F203D] border-t border-white/15 pb-safe grid grid-cols-5 md:static md:z-auto md:border-t-0 md:bg-transparent md:flex md:flex-1 md:flex-col md:items-stretch md:justify-start md:gap-1 md:px-3 md:py-3 md:overflow-y-auto"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectRoute(item.id)}
                className={`${
                  item.mobilePrimary ? 'flex' : 'hidden md:flex'
                } flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-3 min-w-0 min-h-[54px] md:min-h-[40px] px-1 md:px-3 py-1.5 md:py-2 md:rounded-lg text-[10.5px] leading-tight md:text-[13.5px] font-medium transition-colors ${
                  isActive
                    ? 'bg-[#18335F] text-white md:border md:border-amber-400/45 border-t-2 border-t-amber-400 md:border-t-amber-400/45'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white border border-transparent'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'text-amber-300' : 'text-slate-300'}`}
                  aria-hidden="true"
                />
                <span className="md:hidden text-center whitespace-nowrap">
                  {item.mobileLabel ?? item.label}
                </span>
                <span className="hidden md:inline truncate whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden md:flex flex-col gap-2 p-3 border-t border-white/10 bg-[#0B1830]">
          <PWAInstallButton variant="dark" />

          {canReportIncident && (
            <button
              type="button"
              onClick={onReportIncident}
              className="flex items-center justify-between gap-2 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium text-amber-200 bg-white/5 hover:bg-white/10 transition-colors"
            >
              <span className="flex items-center gap-2 truncate">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                <span>Reportar Ocorrência</span>
              </span>
              {openIncidentsCount > 0 && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 tabular-nums">
                  {openIncidentsCount}
                </span>
              )}
            </button>
          )}

          <div className="flex items-center gap-2.5 px-2 py-1.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-[#18335F] border border-amber-400/30 flex items-center justify-center shrink-0 text-amber-300">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-white truncate" title={sidebarIdentityLabel}>
                {sidebarIdentityLabel}
              </div>
              <div className="text-[11px] text-slate-300 truncate">{ROLE_LABELS[actor.role]}</div>
              <div className="text-[10.5px] text-slate-400 truncate">
                {unitName} · {piiAuthorized ? 'PII Autorizado' : 'Sigilo Activo'}
              </div>
            </div>
          </div>

          {onLockTerminal && (
            <button
              type="button"
              onClick={onLockTerminal}
              className="flex items-center gap-2.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors"
            >
              <Lock className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span>Bloquear Terminal</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSignOutTrigger}
            className="flex items-center gap-2.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-100 hover:bg-white/10 transition-colors"
          >
            <LogOut className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>Terminar Sessão</span>
          </button>
        </div>
      </aside>

      {/* Área principal */}
      <div className="flex-1 min-w-0 flex flex-col pb-24 md:pb-6">
        <div className="sticky top-0 z-30">
          <header className="bg-[#0F203D] text-white md:bg-white md:text-[#13233D] border-b border-[#0A172D] md:border-slate-200 px-3 sm:px-4 md:px-6 h-14 flex items-center justify-between gap-2 md:gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <SincraEmblem className="h-7 w-7 shrink-0 md:hidden" />
              <span className="md:hidden font-display text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
                SINCRA
              </span>
              <div className="hidden md:flex items-baseline gap-2.5 min-w-0">
                <h1 className="font-display text-[17px] font-bold tracking-tight text-[#13233D] whitespace-nowrap">
                  {currentTitle}
                </h1>
                <span className="text-xs text-slate-500 truncate">
                  {unitName} · {capabilities.isLockdown ? 'Lockdown' : `Nível ${capabilities.effectiveLevel}`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {showLocalCatalogBadge && (
                <span
                  title="Catálogo territorial a operar com dados locais de referência (Lei n.º 14/24)"
                  className="hidden md:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md border border-amber-300 bg-amber-50 text-amber-900 whitespace-nowrap"
                >
                  Catálogo Local
                </span>
              )}

              <div
                className={`inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-medium px-2 sm:px-2.5 py-1 rounded-md border whitespace-nowrap ${
                  networkSyncState === 'Online'
                    ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200 md:border-emerald-200 md:bg-emerald-50 md:text-emerald-800'
                    : networkSyncState === 'Sincronização Pendente'
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 md:border-amber-300 md:bg-amber-50 md:text-amber-900'
                      : 'border-rose-400/40 bg-rose-500/15 text-rose-200 md:border-rose-300 md:bg-rose-50 md:text-rose-800'
                }`}
              >
                {networkSyncState === 'Online' && (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                {networkSyncState === 'Sincronização Pendente' && (
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                {networkSyncState === 'Offline' && (
                  <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                {networkSyncState === 'Sincronização Pendente' ? (
                  <span className="tabular-nums">
                    <span className="sm:hidden">Pendente</span>
                    <span className="hidden sm:inline">Sincronização Pendente</span>
                    {pendingWritesCount > 0 ? ` (${pendingWritesCount})` : ''}
                  </span>
                ) : (
                  <span className="tabular-nums">
                    {networkSyncState}
                    {pendingWritesCount > 0 ? ` (${pendingWritesCount})` : ''}
                  </span>
                )}
              </div>

              {canReportIncident && (
                <button
                  type="button"
                  onClick={onReportIncident}
                  title={
                    openIncidentsCount > 0
                      ? `${openIncidentsCount} ocorrência(s) em aberto — reportar ou acompanhar`
                      : 'Reportar ocorrência operacional'
                  }
                  aria-label="Ocorrências operacionais"
                  className="hidden md:inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-[#13233D] hover:bg-slate-50 transition-colors shrink-0 tabular-nums"
                >
                  <Bell className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                  {openIncidentsCount > 0 && (
                    <span className="font-mono text-[11px] font-semibold text-amber-800">
                      {openIncidentsCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
                aria-expanded={mobileMenuOpen}
                className="md:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-white hover:bg-white/10 transition-colors"
              >
                {mobileMenuOpen ? (
                  <X className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Menu className="h-5 w-5" aria-hidden="true" />
                )}
              </button>

              {/* Botão discreto no canto superior direito para troca explícita ao Painel Central */}
              <button
                type="button"
                onClick={handleCentralTrigger}
                title="Administração Central"
                aria-label="Acesso à Administração Central"
                className="inline-flex items-center justify-center h-8 w-8 rounded-md text-slate-300 md:text-slate-500 opacity-20 md:opacity-45 hover:opacity-85 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 transition-opacity shrink-0"
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </header>

          {showLocalCatalogBadge && (
            <div className="md:hidden bg-[#0B1830] text-slate-200 border-b border-[#0A172D] px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate text-slate-300">{unitName}</span>
              <span
                title="Catálogo territorial a operar com dados locais de referência (Lei n.º 14/24)"
                className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md border border-amber-400/40 bg-amber-500/15 text-amber-200 whitespace-nowrap shrink-0"
              >
                Catálogo Local
              </span>
            </div>
          )}
        </div>

        {/* Faixa de Política Sectorial quando o sector está em Lockdown ou Nível 1 (Contenção) */}
        {capabilities.isLockdown && (
          <div
            role="status"
            className="bg-rose-950 text-rose-100 border-b border-rose-800 px-3 sm:px-4 md:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="h-4 w-4 text-rose-400 shrink-0" aria-hidden="true" />
              <span className="truncate">
                <strong>LOCKDOWN ACTIVO:</strong> {capabilities.lockdownReason}
              </span>
            </div>
            {canReportIncident && (
              <button
                type="button"
                onClick={onReportIncident}
                className="min-h-[32px] rounded-md bg-rose-800 hover:bg-rose-700 px-2.5 text-xs font-semibold text-white shrink-0"
              >
                Reportar Ocorrência
              </button>
            )}
          </div>
        )}

        {capabilities.hasInvalidPolicy && (
          <div
            role="alert"
            className="bg-rose-900 text-rose-50 border-b border-rose-700 px-3 sm:px-4 md:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
              <span className="truncate">
                <strong>POLÍTICA SECTORIAL INVÁLIDA (FAIL-CLOSED):</strong>{' '}
                {capabilities.invalidPolicyWarning ??
                  'Política corrompida ou ilegível; operações sensíveis bloqueadas.'}
              </span>
            </div>
          </div>
        )}

        {!capabilities.isLockdown && capabilities.effectiveLevel === 1 && (
          <div
            role="status"
            className="bg-amber-50 text-amber-950 border-b border-amber-200 px-3 sm:px-4 md:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span className="truncate">
                <strong>Nível 1 (Contenção):</strong> Consulta autorizada, devoluções, manutenção e
                registo de ocorrências.
              </span>
            </div>
            {canReportIncident && (
              <button
                type="button"
                onClick={onReportIncident}
                className="min-h-[30px] rounded-md border border-amber-300 bg-white hover:bg-amber-100 px-2.5 text-xs font-semibold text-amber-900 shrink-0"
              >
                Reportar Ocorrência
              </button>
            )}
          </div>
        )}

        {/* Menu móvel superior (≡): Unidades, Utilizadores, Auditoria, Ocorrências e Sessão */}
        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 top-14 z-40 bg-black/45">
            <div className="bg-[#13294B] text-white border-t border-white/10 shadow-xl px-4 py-4 space-y-3">
              <div className="flex items-center gap-3 pb-3 border-b border-white/10">
                <div className="h-9 w-9 rounded-lg bg-[#18335F] border border-amber-400/30 flex items-center justify-center shrink-0">
                  <User className="h-4 w-4 text-amber-300" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {sidebarIdentityLabel}
                  </div>
                  <div className="text-xs text-slate-300 truncate">
                    {ROLE_LABELS[actor.role]} · {unitName}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                {NAV_ITEMS.filter((item) => MOBILE_DRAWER_ROUTES.includes(item.id)).map((item) => {
                  const Icon = item.icon;
                  const isActive = activeRoute === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectRoute(item.id)}
                      className={`w-full flex items-center gap-3 min-h-[44px] px-3 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-[#1D3B6B] text-white'
                          : 'text-slate-200 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}

                {canReportIncident && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onReportIncident();
                    }}
                    className="w-full flex items-center justify-between gap-3 min-h-[44px] px-3 rounded-lg text-sm font-medium text-amber-200 hover:bg-white/10 transition-colors"
                  >
                    <span className="flex items-center gap-3">
                      <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                      <span>Reportar Ocorrência</span>
                    </span>
                    {openIncidentsCount > 0 && (
                      <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200">
                        {openIncidentsCount}
                      </span>
                    )}
                  </button>
                )}
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2">
                <PWAInstallButton variant="dark" />
                {onLockTerminal && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onLockTerminal();
                    }}
                    className="w-full flex items-center gap-3 min-h-[44px] px-3 rounded-lg text-sm font-medium text-slate-100 hover:bg-white/10 transition-colors"
                  >
                    <Lock className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <span>Bloquear Terminal</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleSignOutTrigger();
                  }}
                  className="w-full flex items-center gap-3 min-h-[44px] px-3 rounded-lg text-sm font-medium text-rose-200 hover:bg-white/10 transition-colors"
                >
                  <LogOut className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  <span>Terminar Sessão</span>
                </button>
              </div>
            </div>
            <button
              type="button"
              aria-label="Fechar menu"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full h-full cursor-default"
            />
          </div>
        )}

        {/* Bloqueio estrito de troca para Painel Central quando há escritas pendentes ou modo offline */}
        {centralBlockedOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-5 shadow-xl space-y-4">
              <div className="flex items-start gap-3">
                <Lock className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#13233D]">
                    Entrada no Painel Central Bloqueada
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Existem {pendingWritesCount} escritas pendentes, fila offline preservada ou
                    ligação de rede indisponível ({networkSyncState}). Para impedir a perda de
                    registos locais, a troca de sessão não pode ocorrer até sincronizar online com o
                    servidor.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCentralBlockedOpen(false)}
                  className="min-h-[40px] rounded-lg bg-[#13294B] px-4 text-xs font-semibold text-white hover:bg-[#1B3966]"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Confirmação de encerramento de sessão com preservação garantida da fila offline */}
        {signOutConfirmOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-xl border border-amber-200 bg-white p-5 shadow-xl space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#13233D]">
                    Terminar Sessão com Dados Offline Preservados
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    A base local (IndexedDB) não será apagada silenciosamente. Os seus registos não
                    sincronizados permanecerão preservados na fila de contingência isolada da sua
                    conta e outro utilizador ficará impedido de iniciar sessão até concluir a
                    sincronização online.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSignOutConfirmOpen(false)}
                  className="min-h-[40px] rounded-lg border border-slate-300 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSignOutConfirmOpen(false);
                    onSignOut();
                  }}
                  className="min-h-[40px] rounded-lg bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-800"
                >
                  Terminar e Preservar Fila
                </button>
              </div>
            </div>
          </div>
        )}

        {activeErrorMessage && (
          <div
            role="alert"
            className="mx-3 sm:mx-4 md:mx-6 mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 space-y-2"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span className="break-words font-medium">{activeErrorMessage}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setErrorDetailsOpen((prev) => !prev)}
                  aria-expanded={errorDetailsOpen}
                  className="min-h-[34px] inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 transition-colors whitespace-nowrap"
                >
                  <span>{errorDetailsOpen ? 'Ocultar' : 'Ver Detalhes'}</span>
                  <ChevronRight
                    className={`h-3.5 w-3.5 transition-transform ${errorDetailsOpen ? 'rotate-90' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorDetailsOpen(false);
                    if (syncError) onDismissError();
                    if (authError) onDismissAuthError?.();
                  }}
                  aria-label="Fechar alerta"
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md hover:bg-amber-200/60 text-amber-900 shrink-0"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            {errorDetailsOpen && (
              <div className="pt-2 border-t border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <span>
                  Âmbito activo: <strong>{unitName}</strong> · Política:{' '}
                  <strong>
                    {capabilities.isLockdown ? 'LOCKDOWN' : `Nível ${capabilities.effectiveLevel}`}
                  </strong>{' '}
                  · Ligação: <strong>{networkSyncState}</strong>. Confirme se o perfil e a unidade
                  autorizada correspondem à acção solicitada.
                </span>
                {canReportIncident && (
                  <button
                    type="button"
                    onClick={onReportIncident}
                    className="min-h-[32px] shrink-0 rounded-md bg-[#0F203D] px-3 text-xs font-semibold text-white hover:bg-[#18335F] whitespace-nowrap"
                  >
                    Reportar Ocorrência
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {contingencyEntries.length > 0 && (
          <section
            aria-label="Fila de Contingência Offline"
            className="mx-3 sm:mx-4 md:mx-6 mt-4 rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>
                  Fila de Contingência do Utilizador ({contingencyEntries.length})
                </span>
              </div>
              <span className="text-[11px] font-medium text-amber-900">
                Isolada por conta · Sem replay automático após rejeição
              </span>
            </div>
            <div className="space-y-2">
              {contingencyEntries.map((entry) => {
                const isRejected =
                  entry.status === 'REJECTED_LOCKDOWN' || entry.status === 'REJECTED_POLICY';
                return (
                  <div
                    key={entry.id}
                    className={`rounded-lg border px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
                      isRejected
                        ? 'border-rose-200 bg-rose-50 text-rose-950'
                        : 'border-amber-200 bg-white text-slate-800'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">
                          {entry.payload.tipo} · {entry.payload.bemNumeroSerie}
                        </span>
                        <span
                          className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                            isRejected
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {isRejected ? `${entry.status} · AUDITORIA` : entry.status}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono">
                          {entry.unidadeOrigem}
                        </span>
                      </div>
                      {entry.motivoRejeicao && (
                        <div className="text-[11px] text-rose-800">{entry.motivoRejeicao}</div>
                      )}
                    </div>
                    {entry.lockedForAutoReplay && onDismissContingencyEntry && (
                      <button
                        type="button"
                        onClick={() => onDismissContingencyEntry(entry.id)}
                        className="min-h-[32px] shrink-0 rounded-md border border-rose-300 bg-white px-2.5 text-[11px] font-semibold text-rose-900 hover:bg-rose-100"
                      >
                        Marcar Analisado
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <main className="flex-1 min-w-0 w-full px-3 sm:px-4 md:px-6 pt-4 md:pt-5">{children}</main>
      </div>
    </div>
  );
}
