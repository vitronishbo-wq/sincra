import { ArrowLeftRight, ChevronDown, ChevronUp, Database, LogOut, Terminal } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RoleCode } from '../types';
import {
  DEV_SANDBOX_PRESET_ROLES,
  deactivateDevSandbox,
  getDevSandboxSessionSnapshot,
  seedDevSandboxDemo,
  subscribeDevSandboxSession,
  switchDevSandboxPanel,
  switchDevSandboxRole,
  type DevSandboxSessionSnapshot,
} from './devSandboxRepository';

export function DevSandboxSwitcher() {
  const [session, setSession] = useState<DevSandboxSessionSnapshot | null>(() =>
    getDevSandboxSessionSnapshot()
  );
  const [collapsed, setCollapsed] = useState(false);
  const [seedSummary, setSeedSummary] = useState<string | null>(null);

  useEffect(() => {
    setSession(getDevSandboxSessionSnapshot());
    return subscribeDevSandboxSession(() => {
      setSession(getDevSandboxSessionSnapshot());
    });
  }, []);

  if (!import.meta.env.DEV || !session) return null;

  const handleSeedDemo = () => {
    const counts = seedDevSandboxDemo();
    setSeedSummary(`${counts.units} unid · ${counts.assets} armas · ${counts.movements} mov`);
  };

  if (collapsed) {
    return (
      <div className="fixed bottom-20 md:bottom-4 right-3 sm:right-4 z-50">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex items-center gap-1.5 rounded-lg border border-amber-400/60 bg-[#0F203D] px-3 py-2 text-xs font-semibold text-amber-200 shadow-lg hover:bg-[#162C52]"
        >
          <Terminal className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          <span>DEV · {session.panel === 'central' ? 'Central' : session.role}</span>
          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed bottom-20 md:bottom-4 right-3 sm:right-4 z-50 w-[min(320px,calc(100vw-1.5rem))] rounded-xl border border-amber-400/50 bg-[#0B1A33] text-slate-100 shadow-2xl p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Terminal className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
          <span className="text-[11px] font-bold tracking-wide text-amber-300 uppercase truncate">
            Sandbox DEV · {session.panel === 'central' ? 'Painel Central' : 'Operacional'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label="Minimizar barra DEV"
          className="h-6 w-6 inline-flex items-center justify-center rounded hover:bg-white/10 text-slate-300"
        >
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() =>
            switchDevSandboxPanel(session.panel === 'central' ? 'operational' : 'central')
          }
          className="col-span-2 min-h-[34px] rounded-lg bg-amber-500 hover:bg-amber-400 text-[#091529] px-2.5 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
        >
          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {session.panel === 'central' ? 'Ir para Painel Operacional' : 'Ir para Painel Central'}
          </span>
        </button>
      </div>

      <div>
        <label htmlFor="dev-role-switch" className="block text-[10px] font-medium text-slate-400 mb-1">
          Testar Perfil / Isolamento Territorial
        </label>
        <select
          id="dev-role-switch"
          value={session.role}
          onChange={(e) => switchDevSandboxRole(e.target.value as RoleCode)}
          className="w-full min-h-[34px] rounded-lg border border-slate-600 bg-[#091529] px-2 text-xs text-white"
        >
          {DEV_SANDBOX_PRESET_ROLES.map((preset) => (
            <option key={preset.role} value={preset.role}>
              {preset.label}
            </option>
          ))}
        </select>
      </div>

      {seedSummary && (
        <div className="text-[10.5px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 rounded-md px-2 py-1">
          Demo carregada: {seedSummary}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
        <button
          type="button"
          onClick={handleSeedDemo}
          className="min-h-[30px] rounded-md border border-amber-400/35 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20 inline-flex items-center gap-1"
        >
          <Database className="h-3 w-3" aria-hidden="true" />
          <span>Carregar Demo</span>
        </button>
        <button
          type="button"
          onClick={() => deactivateDevSandbox()}
          className="min-h-[30px] rounded-md border border-rose-400/30 px-2.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20 inline-flex items-center gap-1"
        >
          <LogOut className="h-3 w-3" aria-hidden="true" />
          <span>Sair DEV</span>
        </button>
      </div>
    </div>
  );
}
