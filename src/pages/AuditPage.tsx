import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SyncBadge } from '../components/SyncBadge';
import type { ActorContext, AuditLog, SectorCapabilities, Unit } from '../types';
import { buildAuditCsv, downloadCsvFile } from '../utils/csv';
import { maskPersonName } from '../utils/masking';
import { formatUnitOptionLabel } from '../utils/unitCode';

interface AuditPageProps {
  actor: ActorContext;
  auditLogs: AuditLog[];
  units: Unit[];
  capabilities?: SectorCapabilities;
}

export function AuditPage({ actor, auditLogs, units, capabilities }: AuditPageProps) {
  const unitMap = useMemo(
    () => new Map(units.map((u) => [u.id, formatUnitOptionLabel(u)])),
    [units]
  );
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('ALL');
  const canExport = capabilities
    ? capabilities.canExportCsv
    : actor.role === 'ADMIN_NACIONAL' && actor.scopeMode === 'NATIONAL';
  const canViewPii = capabilities ? capabilities.canViewPii : true;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (entityFilter !== 'ALL' && l.entidade !== entityFilter) return false;
      if (!q) return true;
      return (
        l.acao.toLowerCase().includes(q) ||
        l.resumo.toLowerCase().includes(q) ||
        l.entidadeId.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, entityFilter, search]);

  const handleExport = () => {
    if (!canExport) return;
    const csv = buildAuditCsv(filtered, units, actor.role, canViewPii);
    downloadCsvFile(`sincra_auditoria_${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ação, Resumo, ID..."
              className="w-full min-h-[42px] rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            aria-label="Filtrar Entidade"
            className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm bg-white"
          >
            <option value="ALL">Todas Entidades</option>
            <option value="inventory">Inventário</option>
            <option value="movements">Movimentações</option>
            <option value="personnel">Responsáveis</option>
            <option value="units">Unidades</option>
            <option value="users">Utilizadores</option>
            <option value="security_policies">Políticas de Segurança</option>
            <option value="incidents">Incidentes Críticos</option>
            <option value="municipalities">Municípios (Catálogo)</option>
            <option value="communes">Comunas (Catálogo)</option>
            <option value="system">Sistema</option>
          </select>
        </div>

        {canExport && (
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[42px] rounded-lg bg-[#182945] px-4 text-sm font-medium text-white hover:bg-[#1E3356] whitespace-nowrap"
          >
            Exportar CSV
          </button>
        )}
      </div>

      {/* Tabela Só-Leitura Imutável */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
              <th className="py-3 px-4 whitespace-nowrap">Data/Hora</th>
              <th className="py-3 px-4 whitespace-nowrap">Ação</th>
              <th className="py-3 px-4 whitespace-nowrap">Entidade</th>
              <th className="py-3 px-4 whitespace-nowrap">Unidade</th>
              <th className="py-3 px-4 whitespace-nowrap">Utilizador</th>
              <th className="py-3 px-4 whitespace-nowrap">Resumo</th>
              <th className="py-3 px-4 whitespace-nowrap">Sincronização</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm text-[#1E293B]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  Sem registos de auditoria.
                </td>
              </tr>
            ) : (
              filtered.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 font-mono text-xs whitespace-nowrap tabular-nums">
                    {new Date(l.dataHora).toLocaleString('pt-AO', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs whitespace-nowrap font-medium">
                    {l.acao}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">{l.entidade}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {unitMap.get(l.unidadeId) ?? l.unidadeId}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {maskPersonName(l.actorNome, actor.role, canViewPii)} ({l.actorRole})
                  </td>
                  <td className="py-3 px-4 min-w-[220px]">{l.resumo}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <SyncBadge status={l.syncMeta.syncStatus} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
