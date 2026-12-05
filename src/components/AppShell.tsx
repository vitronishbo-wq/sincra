import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  ClipboardList,
  FileText,
  Home,
  LogOut,
  Users,
  UserCog,
  Wifi,
  WifiOff,
  RefreshCw,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { ActorContext, NetworkSyncState } from '../types';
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
  icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'inventory', label: 'Inventário', icon: ClipboardList },
  { id: 'movements', label: 'Movimentações', icon: ArrowLeftRight },
  { id: 'personnel', label: 'Responsáveis', icon: Users },
  { id: 'units', label: 'Unidades', icon: Building2 },
  { id: 'users', label: 'Utilizadores', icon: UserCog },
  { id: 'audit', label: 'Auditoria', icon: FileText },
];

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
  const currentTitle = NAV_ITEMS.find((i) => i.id === activeRoute)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#13233D] flex flex-col md:flex-row">
      {/* Navegação responsiva única: barra lateral esquerda em desktop + barra fixa na zona do polegar em mobile */}
      <aside className="md:w-[232px] md:shrink-0 md:border-r md:border-slate-200 md:bg-[#F4F6F9] md:flex md:flex-col md:sticky md:top-0 md:h-screen">
        <div className="hidden md:flex items-center px-5 pt-6 pb-5">
          <span className="font-display text-[26px] font-extrabold tracking-tight text-[#13233D]">
            SINCRA
          </span>
        </div>

        <nav
          aria-label="Navegação Principal"
          className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe flex items-center justify-between overflow-x-auto px-1.5 py-1 md:static md:z-auto md:border-t-0 md:bg-transparent md:backdrop-blur-none md:flex-1 md:flex-col md:items-stretch md:justify-start md:gap-1 md:px-3 md:py-1"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-3 min-w-[64px] md:min-w-0 min-h-[48px] md:min-h-[42px] px-2 md:px-3.5 py-1.5 md:py-2 rounded-lg text-[10px] md:text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#182945] text-white shadow-sm'
                    : 'text-[#1E293B] hover:bg-slate-200/60'
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden md:flex flex-col gap-2 p-3 border-t border-slate-200">
          <PWAInstallButton />
          <div className="px-2 py-1 text-xs text-slate-600 truncate">
            <div className="font-semibold text-[#13233D] truncate">{actor.nome}</div>
            <div className="truncate">
              {actor.role} · {unitName}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="flex items-center gap-2 min-h-[40px] px-3 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-200/70 transition-colors"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Terminar Sessão</span>
          </button>
        </div>
      </aside>

      {/* Área principal */}
      <div className="flex-1 min-w-0 flex flex-col pb-20 md:pb-6">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 md:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="md:hidden font-display text-lg font-extrabold tracking-tight text-[#13233D] shrink-0">
              SINCRA
            </span>
            <span className="md:hidden text-slate-300" aria-hidden="true">
              /
            </span>
            <h1 className="text-[15px] md:text-[17px] font-medium text-[#1E293B] truncate">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 md:gap-3 shrink-0">
            <div
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border whitespace-nowrap ${
                networkSyncState === 'Online'
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                  : networkSyncState === 'Sincronização Pendente'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {networkSyncState === 'Online' && <Wifi className="h-3.5 w-3.5" aria-hidden="true" />}
              {networkSyncState === 'Sincronização Pendente' && (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {networkSyncState === 'Offline' && <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>
                {networkSyncState}
                {pendingWritesCount > 0 ? ` (${pendingWritesCount})` : ''}
              </span>
            </div>

            <div className="md:hidden">
              <PWAInstallButton />
            </div>

            <button
              type="button"
              onClick={onSignOut}
              aria-label="Terminar Sessão"
              className="md:hidden inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {syncError && (
          <div
            role="alert"
            className="mx-4 md:mx-6 mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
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

        <main className="flex-1 px-4 md:px-6 pt-5">{children}</main>
      </div>
    </div>
  );
}
