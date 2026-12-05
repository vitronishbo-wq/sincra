import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  ClipboardList,
  FileText,
  Home,
  LogOut,
  Menu,
  RefreshCw,
  User,
  UserCog,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ROLE_LABELS, type ActorContext, type NetworkSyncState } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

export type NavRoute =
  | 'dashboard'
  | 'inventory'
  | 'movements'
  | 'personnel'
  | 'units'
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
  { id: 'users', label: 'Utilizadores', icon: UserCog },
  { id: 'audit', label: 'Auditoria', icon: FileText },
];

const MOBILE_DRAWER_ROUTES: NavRoute[] = ['units', 'users', 'audit'];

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
  networkSyncState: NetworkSyncState;
  pendingWritesCount: number;
  syncError: string | null;
  onDismissError: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

export function AppShell({
  activeRoute,
  onNavigate,
  actor,
  unitName,
  networkSyncState,
  pendingWritesCount,
  syncError,
  onDismissError,
  onSignOut,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const currentTitle = NAV_ITEMS.find((i) => i.id === activeRoute)?.label ?? 'Dashboard';

  const handleSelectRoute = (route: NavRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen w-full bg-[#F4F6F9] text-[#13233D] flex flex-col md:flex-row">
      {/* Navegação única responsiva: Sidebar institucional #13294B em desktop + Barra inferior fixa em mobile */}
      <aside className="md:w-[232px] md:shrink-0 md:bg-[#13294B] md:text-white md:flex md:flex-col md:sticky md:top-0 md:h-screen md:border-r md:border-[#0E203C]">
        <div className="hidden md:flex items-center gap-2.5 px-5 pt-5 pb-5 border-b border-white/10">
          <SincraEmblem className="h-8 w-8 shrink-0" />
          <span className="font-display text-[23px] font-extrabold tracking-tight text-white">
            SINCRA
          </span>
        </div>

        <nav
          aria-label="Navegação Principal"
          className="fixed bottom-0 inset-x-0 z-40 bg-[#13294B] border-t border-white/10 pb-safe grid grid-cols-5 md:static md:z-auto md:border-t-0 md:bg-transparent md:flex md:flex-1 md:flex-col md:items-stretch md:justify-start md:gap-1 md:px-3 md:py-3"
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
                } flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-3 min-w-0 min-h-[54px] md:min-h-[42px] px-0.5 md:px-3.5 py-1.5 md:py-2 md:rounded-lg text-[10.5px] leading-tight md:text-[14px] font-medium transition-colors ${
                  isActive
                    ? 'bg-[#1D3B6B] text-white md:shadow-sm'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span className="md:hidden text-center">{item.mobileLabel ?? item.label}</span>
                <span className="hidden md:inline truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden md:flex flex-col gap-2.5 p-3 border-t border-white/10 bg-[#0F213E]">
          <PWAInstallButton variant="dark" />

          <div className="flex items-center gap-2.5 px-2 py-1 min-w-0">
            <div className="h-8 w-8 rounded-full bg-white/15 flex items-center justify-center shrink-0 text-slate-200">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-white truncate">{actor.nome}</div>
              <div className="text-[11px] text-slate-300 truncate">{ROLE_LABELS[actor.role]}</div>
              <div className="text-[11px] text-slate-400 truncate">{unitName}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="flex items-center gap-2.5 min-h-[40px] px-3 py-2 rounded-lg text-xs font-medium text-slate-100 hover:bg-white/10 transition-colors"
          >
            <LogOut className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>Terminar Sessão</span>
          </button>
        </div>
      </aside>

      {/* Área principal */}
      <div className="flex-1 min-w-0 flex flex-col pb-24 md:pb-6">
        <header className="sticky top-0 z-30 bg-[#13294B] text-white border-b border-[#0E203C] px-3 sm:px-4 md:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <SincraEmblem className="h-7 w-7 shrink-0 md:hidden" />
            <span className="md:hidden font-display text-lg font-extrabold tracking-tight text-white shrink-0">
              SINCRA
            </span>
            <h1 className="hidden md:block text-[16px] font-semibold text-white/95 truncate">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border whitespace-nowrap ${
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
              {networkSyncState === 'Sincronização Pendente' ? (
                <span>
                  <span className="sm:hidden">Pendente</span>
                  <span className="hidden sm:inline">Sincronização Pendente</span>
                  {pendingWritesCount > 0 ? ` (${pendingWritesCount})` : ''}
                </span>
              ) : (
                <span>
                  {networkSyncState}
                  {pendingWritesCount > 0 ? ` (${pendingWritesCount})` : ''}
                </span>
              )}
            </div>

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
          </div>
        </header>

        {/* Menu móvel superior (≡): Unidades, Utilizadores, Auditoria e Sessão */}
        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 top-14 z-40 bg-black/45">
            <div className="bg-[#13294B] text-white border-t border-white/10 shadow-xl px-4 py-4 space-y-3">
              <div className="flex items-center gap-3 pb-3 border-b border-white/10">
                <div className="h-9 w-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                  <User className="h-4 w-4 text-slate-200" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">{actor.nome}</div>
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
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2">
                <PWAInstallButton variant="dark" />
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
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
              aria-label="Fechar alerta"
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
