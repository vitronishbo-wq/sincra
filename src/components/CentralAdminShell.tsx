import {
  AlertTriangle,
  FileSearch,
  Globe2,
  KeyRound,
  Lock,
  LogOut,
  Map as MapIcon,
  Menu,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  User,
  UserCog,
  WifiOff,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ActorContext, NetworkSyncState } from '../types';
import { getPersonnelOperationalCodename, isAuditorRole } from '../utils/masking';
import type { TerritorialCatalogTelemetry } from '../utils/territorialCatalogState';

export type CentralNavRoute =
  | 'command'
  | 'territory'
  | 'policies'
  | 'incidents'
  | 'zero_trust'
  | 'users'
  | 'audit';

interface CentralNavItem {
  id: CentralNavRoute;
  label: string;
  mobileLabel: string;
  icon: typeof MapIcon;
}

const CENTRAL_NAV_ITEMS: CentralNavItem[] = [
  { id: 'command', label: 'Mapa & Situação', mobileLabel: 'Situação', icon: MapIcon },
  { id: 'territory', label: 'Governação Territorial', mobileLabel: 'Território', icon: Globe2 },
  { id: 'policies', label: 'Políticas de Segurança', mobileLabel: 'Níveis', icon: ShieldCheck },
  { id: 'incidents', label: 'Incidentes & Lockdown', mobileLabel: 'Lockdown', icon: ShieldAlert },
  { id: 'users', label: 'Administradores', mobileLabel: 'Contas', icon: UserCog },
  { id: 'zero_trust', label: 'Zero Trust & Credenciais', mobileLabel: 'ZeroTrust', icon: KeyRound },
  { id: 'audit', label: 'Auditoria Nacional', mobileLabel: 'Auditoria', icon: FileSearch },
];

interface CentralAdminShellProps {
  activeRoute: CentralNavRoute;
  onNavigate: (route: CentralNavRoute) => void;
  actor: ActorContext;
  provincesCount?: number;
  networkSyncState: NetworkSyncState;
  catalogStatus?: TerritorialCatalogTelemetry;
  pendingWritesCount: number;
  lockdownCount: number;
  openIncidentsCount: number;
  syncError: string | null;
  onDismissError: () => void;
  onLockTerminal?: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

export function CentralAdminShell({
  activeRoute,
  onNavigate,
  actor,
  provincesCount,
  networkSyncState,
  catalogStatus,
  pendingWritesCount,
  lockdownCount,
  openIncidentsCount,
  syncError,
  onDismissError,
  onLockTerminal,
  onSignOut,
  children,
}: CentralAdminShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const currentTitle =
    CENTRAL_NAV_ITEMS.find((i) => i.id === activeRoute)?.label ?? 'Comando Central';
  const identityLabel = isAuditorRole(actor.role)
    ? actor.sessionAlias || getPersonnelOperationalCodename(actor.uid)
    : actor.nome;
  const showLocalCatalogBadge = Boolean(
    catalogStatus?.overallSyncCode === 'LOCAL_FALLBACK' || catalogStatus?.usingLocalFallback
  );

  const handleSelectRoute = (route: CentralNavRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  const handleSignOutTrigger = () => {
    if (pendingWritesCount > 0 || networkSyncState === 'Offline') {
      setSignOutConfirmOpen(true);
      return;
    }
    onSignOut();
  };

  return (
    <div className="min-h-screen w-full bg-[#F1F4F8] text-[#13233D] flex flex-col md:flex-row">
      {/* Sidebar institucional isolada do Comando Central */}
      <aside className="md:w-[248px] md:shrink-0 md:bg-[#0B1A33] md:text-white md:flex md:flex-col md:sticky md:top-0 md:h-screen md:border-r md:border-amber-500/20">
        <div className="hidden md:flex flex-col gap-1 px-5 pt-5 pb-4 border-b border-white/10">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-[21px] font-extrabold tracking-tight text-white">
              SINCRA
            </span>
            <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30">
              CENTRAL
            </span>
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            Administração Central · {provincesCount && provincesCount > 0 ? provincesCount : 21} Províncias
          </div>
        </div>

        <nav
          aria-label="Navegação Administração Central"
          className="fixed bottom-0 inset-x-0 z-40 bg-[#0B1A33] border-t border-white/10 pb-safe grid grid-cols-5 md:static md:z-auto md:border-t-0 md:bg-transparent md:flex md:flex-1 md:flex-col md:items-stretch md:justify-start md:gap-1 md:px-3 md:py-3"
        >
          {CENTRAL_NAV_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            const showMobile = idx < 5;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectRoute(item.id)}
                className={`${
                  showMobile ? 'flex' : 'hidden md:flex'
                } flex-col md:flex-row items-center justify-center md:justify-between gap-1 md:gap-2 min-w-0 min-h-[54px] md:min-h-[42px] px-0.5 md:px-3.5 py-1.5 md:py-2 md:rounded-lg text-[10.5px] leading-tight md:text-[13.5px] font-medium transition-colors ${
                  isActive
                    ? 'bg-amber-500/20 text-amber-200 md:border md:border-amber-400/30'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex flex-col md:flex-row items-center gap-1 md:gap-2.5 min-w-0">
                  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  <span className="md:hidden text-center">{item.mobileLabel}</span>
                  <span className="hidden md:inline truncate">{item.label}</span>
                </span>
                {item.id === 'incidents' && (openIncidentsCount > 0 || lockdownCount > 0) && (
                  <span className="hidden md:inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded bg-rose-500/90 text-white font-mono text-[10px] font-bold">
                    {openIncidentsCount + lockdownCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden md:flex flex-col gap-2.5 p-3 border-t border-white/10 bg-[#081326]">
          <div className="flex items-center gap-2.5 px-2 py-1 min-w-0">
            <div className="h-8 w-8 rounded-full bg-amber-500/20 border border-amber-400/30 flex items-center justify-center shrink-0 text-amber-300">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-white truncate">{identityLabel}</div>
              <div className="text-[11px] font-mono text-amber-300 truncate">ADMIN_NACIONAL</div>
            </div>
          </div>

          {onLockTerminal && (
            <button
              type="button"
              onClick={onLockTerminal}
              className="flex items-center gap-2.5 min-h-[40px] px-3 py-2 rounded-lg text-xs font-medium text-amber-200 hover:bg-white/10 transition-colors"
            >
              <Lock className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              <span>Bloquear Terminal</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSignOutTrigger}
            className="flex items-center gap-2.5 min-h-[40px] px-3 py-2 rounded-lg text-xs font-medium text-slate-100 hover:bg-white/10 transition-colors"
          >
            <LogOut className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>Encerrar Comando Central</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col pb-24 md:pb-6">
        <div className="sticky top-0 z-30">
          <header className="bg-[#0B1A33] text-white border-b border-amber-500/25 px-3 sm:px-4 md:px-6 h-14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="md:hidden inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30 shrink-0">
                CENTRAL
              </span>
              <h1 className="text-sm sm:text-[16px] font-semibold text-white truncate">
                {currentTitle}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {lockdownCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('incidents')}
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-md border border-rose-400/40 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{lockdownCount} Lockdown</span>
                </button>
              )}

              {showLocalCatalogBadge && (
                <span
                  title="Catálogo territorial a operar com dados locais de referência (Lei n.º 14/24)"
                  className="hidden md:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md border border-amber-400/35 bg-amber-500/15 text-amber-200 whitespace-nowrap"
                >
                  Catálogo Local
                </span>
              )}

              <div
                className={`inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium px-2 sm:px-2.5 py-1 rounded-md border whitespace-nowrap ${
                  networkSyncState === 'Online'
                    ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200'
                    : networkSyncState === 'Sincronização Pendente'
                      ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                      : 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                }`}
              >
                {networkSyncState === 'Online' && (
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                )}
                {networkSyncState === 'Sincronização Pendente' && (
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                {networkSyncState === 'Offline' && (
                  <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {networkSyncState === 'Sincronização Pendente' ? 'Pendente' : networkSyncState}
                  {pendingWritesCount > 0 ? ` (${pendingWritesCount})` : ''}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label={mobileMenuOpen ? 'Fechar menu central' : 'Abrir menu central'}
                className="md:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-white hover:bg-white/10"
              >
                {mobileMenuOpen ? (
                  <X className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Menu className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
          </header>

          {showLocalCatalogBadge && (
            <div className="md:hidden bg-[#081326] text-slate-200 border-b border-amber-500/20 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate text-slate-300">
                Administração Central · {provincesCount && provincesCount > 0 ? provincesCount : 21} Províncias
              </span>
              <span
                title="Catálogo territorial a operar com dados locais de referência (Lei n.º 14/24)"
                className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md border border-amber-400/35 bg-amber-500/15 text-amber-200 whitespace-nowrap shrink-0"
              >
                Catálogo Local
              </span>
            </div>
          )}
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 top-14 z-40 bg-black/50">
            <div className="bg-[#0B1A33] text-white border-t border-white/10 px-4 py-4 space-y-2.5">
              <div className="pb-2 border-b border-white/10 text-xs">
                <div className="font-semibold text-white">{identityLabel}</div>
                <div className="font-mono text-amber-300">ADMIN_NACIONAL · Âmbito Nacional</div>
              </div>
              {CENTRAL_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectRoute(item.id)}
                    className={`w-full flex items-center gap-3 min-h-[44px] px-3 rounded-lg text-sm font-medium ${
                      activeRoute === item.id
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              {onLockTerminal && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onLockTerminal();
                  }}
                  className="w-full flex items-center gap-3 min-h-[44px] px-3 rounded-lg text-sm font-medium text-amber-200 hover:bg-white/10 border-t border-white/10 pt-2"
                >
                  <Lock className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  <span>Bloquear Terminal</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleSignOutTrigger();
                }}
                className="w-full flex items-center gap-3 min-h-[44px] px-3 rounded-lg text-sm font-medium text-rose-200 hover:bg-white/10 border-t border-white/10 pt-2"
              >
                <LogOut className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                <span>Encerrar Comando Central</span>
              </button>
            </div>
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full h-full cursor-default"
            />
          </div>
        )}

        {signOutConfirmOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-xl border border-amber-200 bg-white p-5 shadow-xl space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#13233D]">
                    Encerrar Comando Central com Dados Pendentes
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Existem escritas pendentes ({pendingWritesCount}) ou ligação offline (
                    {networkSyncState}). A base local não será apagada silenciosamente e outra
                    conta não poderá iniciar sessão neste navegador até concluir o isolamento.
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
                  Encerrar e Preservar
                </button>
              </div>
            </div>
          </div>
        )}

        {syncError && (
          <div
            role="alert"
            className="mx-3 sm:mx-4 md:mx-6 mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span className="truncate">{syncError}</span>
            </div>
            <button
              type="button"
              onClick={onDismissError}
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md hover:bg-red-100 shrink-0"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <main className="flex-1 min-w-0 w-full px-3 sm:px-4 md:px-6 pt-4 md:pt-5">{children}</main>
      </div>
    </div>
  );
}
