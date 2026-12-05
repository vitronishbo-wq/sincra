import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../components/SyncBadge';
import { getRepositories } from '../services/repositories';
import {
  MOVEMENT_TYPES,
  type ActorContext,
  type Asset,
  type Movement,
  type MovementType,
  type Personnel,
  type Unit,
} from '../types';
import { buildMovementsCsv, downloadCsvFile } from '../utils/csv';
import { maskPersonName } from '../utils/masking';
import { isCriticalMovementBlockedOffline } from '../utils/permissions';

interface DashboardPageProps {
  actor: ActorContext;
  assets: Asset[];
  movements: Movement[];
  units: Unit[];
  personnel: Personnel[];
  isOnline: boolean;
  onError: (err: unknown) => void;
}

export function DashboardPage({
  actor,
  assets,
  movements,
  units,
  personnel,
  isOnline,
  onError,
}: DashboardPageProps) {
  const repos = getRepositories();

  const [serialOrId, setSerialOrId] = useState('');
  const [movementType, setMovementType] = useState<MovementType>('Atribuição');
  const [targetValue, setTargetValue] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.nome])), [units]);

  const kpis = useMemo(() => {
    const total = assets.length;
    const arrecadacao = assets.filter((a) => a.estado === 'Em Arrecadação').length;
    const atribuido = assets.filter((a) => a.estado === 'Atribuído').length;
    const manutencao = assets.filter(
      (a) => a.estado === 'Em Manutenção' || a.estado === 'Extraviado'
    ).length;
    return { total, arrecadacao, atribuido, manutencao };
  }, [assets]);

  const unitDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of units) {
      counts.set(u.id, 0);
    }
    for (const a of assets) {
      counts.set(a.unidadeId, (counts.get(a.unidadeId) ?? 0) + 1);
    }
    const list = Array.from(counts.entries())
      .map(([id, count]) => ({
        id,
        nome: unitMap.get(id) ?? id,
        count,
      }))
      .filter((item) => item.count > 0 || units.length <= 5)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const max = Math.max(1, ...list.map((i) => i.count));
    return { list, max };
  }, [assets, unitMap, units]);

  const recentMovements = useMemo(() => movements.slice(0, 8), [movements]);

  const canWrite = actor.role !== 'Auditor';
  const blockedOffline = isCriticalMovementBlockedOffline(movementType, isOnline);

  const handleQuickRegister = async (e: FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;

    const term = serialOrId.trim().toLowerCase();
    const matchedAsset = assets.find(
      (a) => a.numeroSerie.toLowerCase() === term || a.id.toLowerCase() === term
    );

    if (!matchedAsset) {
      onError('Bem não encontrado pelo Nº Série ou ID.');
      return;
    }

    if (blockedOffline) {
      onError(`Operação "${movementType}" bloqueada em modo offline.`);
      return;
    }

    let destinoUnitId = matchedAsset.unidadeId;
    let respId: string | null = null;
    let respNome = targetValue.trim();
    let respCargo = '';

    if (movementType === 'Transferência') {
      const matchedUnit = units.find(
        (u) => u.id === targetValue || u.nome.toLowerCase() === targetValue.trim().toLowerCase()
      );
      if (!matchedUnit) {
        onError('Selecione uma unidade de destino válida.');
        return;
      }
      destinoUnitId = matchedUnit.id;
      respNome = matchedUnit.nome;
    } else {
      const matchedPerson = personnel.find(
        (p) =>
          p.id === targetValue || p.nomeCompleto.toLowerCase() === targetValue.trim().toLowerCase()
      );
      if (matchedPerson) {
        respId = matchedPerson.id;
        respNome = matchedPerson.nomeCompleto;
        respCargo = matchedPerson.cargo;
      }
    }

    setSubmitting(true);
    try {
      await repos.movements.registerMovement(
        {
          tipo: movementType,
          bemId: matchedAsset.id,
          unidadeDestinoId: destinoUnitId,
          responsavelRecebedorId: respId,
          responsavelRecebedorNome: respNome,
          responsavelRecebedorCargo: respCargo,
          docReferencia: '',
          observacoes: '',
        },
        matchedAsset,
        actor,
        isOnline
      );
      setSerialOrId('');
      setTargetValue('');
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const csv = buildMovementsCsv(recentMovements, units, actor.role);
    downloadCsvFile(`sincra_movimentacoes_${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  return (
    <div className="space-y-4">
      {/* 4 Cartões KPI */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="text-xs md:text-sm font-medium text-slate-700">Total Inventário:</div>
          <div className="mt-2 font-display text-3xl md:text-[38px] font-bold tracking-tight text-[#13233D] tabular-nums">
            {kpis.total}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="text-xs md:text-sm font-medium text-slate-700">Em Arrecadação:</div>
          <div className="mt-2 font-display text-3xl md:text-[38px] font-bold tracking-tight text-[#13233D] tabular-nums">
            {kpis.arrecadacao}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="text-xs md:text-sm font-medium text-slate-700">Atribuído:</div>
          <div className="mt-2 font-display text-3xl md:text-[38px] font-bold tracking-tight text-[#13233D] tabular-nums">
            {kpis.atribuido}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="text-xs md:text-sm font-medium text-slate-700">
            Manutenção / Ocorrências:
          </div>
          <div className="mt-2 font-display text-3xl md:text-[38px] font-bold tracking-tight text-[#13233D] tabular-nums">
            {kpis.manutencao}
          </div>
        </div>
      </section>

      {/* Linha Central: Distribuição por Unidade + Ação Rápida */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-[15px] font-medium text-[#13233D]">Distribuição por Unidade</h2>
          </div>
          <div className="p-5 space-y-4">
            {unitDistribution.list.length === 0 ? (
              <div className="text-sm text-slate-500">Sem registos de unidades.</div>
            ) : (
              unitDistribution.list.map((u) => {
                const widthPct = Math.max(4, Math.round((u.count / unitDistribution.max) * 100));
                return (
                  <div key={u.id} className="space-y-1.5">
                    <div className="text-sm font-medium text-[#1E293B] tabular-nums">
                      {u.nome} - {u.count}
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#182945] transition-all duration-300"
                        style={{ width: `${u.count === 0 ? 0 : widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-[15px] font-medium text-[#13233D]">
              Ação Rápida — Registo de Movimento
            </h2>
          </div>

          <form
            onSubmit={(e) => void handleQuickRegister(e)}
            className="p-5 flex-1 flex flex-col justify-between gap-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <input
                  type="text"
                  list="dashboard-asset-list"
                  value={serialOrId}
                  onChange={(e) => setSerialOrId(e.target.value)}
                  disabled={!canWrite}
                  placeholder="Nº Série / ID"
                  required
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:border-[#182945] disabled:bg-slate-50"
                />
                <datalist id="dashboard-asset-list">
                  {assets.map((a) => (
                    <option key={a.id} value={a.numeroSerie}>
                      {a.categoria} · {a.marca}
                    </option>
                  ))}
                </datalist>
              </div>

              <div>
                <select
                  value={movementType}
                  onChange={(e) => {
                    setMovementType(e.target.value as MovementType);
                    setTargetValue('');
                  }}
                  disabled={!canWrite}
                  aria-label="Tipo Movimento"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm text-[#13233D] bg-white focus:outline-none focus:border-[#182945] disabled:bg-slate-50"
                >
                  {MOVEMENT_TYPES.map((t) => {
                    const disabledOffline = isCriticalMovementBlockedOffline(t, isOnline);
                    return (
                      <option key={t} value={t} disabled={disabledOffline}>
                        {t}
                        {disabledOffline ? ' (Offline)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                {movementType === 'Transferência' ? (
                  <select
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    disabled={!canWrite}
                    aria-label="Destino"
                    required
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm text-[#13233D] bg-white focus:outline-none focus:border-[#182945] disabled:bg-slate-50"
                  >
                    <option value="">Destino / Unidade</option>
                    {units
                      .filter((u) => u.estado === 'Ativa')
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nome}
                        </option>
                      ))}
                  </select>
                ) : (
                  <>
                    <input
                      type="text"
                      list="dashboard-personnel-list"
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      disabled={!canWrite}
                      placeholder="Destino / Responsável"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:border-[#182945] disabled:bg-slate-50"
                    />
                    <datalist id="dashboard-personnel-list">
                      {personnel
                        .filter((p) => p.estado === 'Ativo')
                        .map((p) => (
                          <option key={p.id} value={p.nomeCompleto}>
                            {p.cargo}
                          </option>
                        ))}
                    </datalist>
                  </>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={!canWrite || submitting || blockedOffline}
              className="w-full min-h-[46px] rounded-lg bg-[#182945] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E3356] disabled:opacity-50 transition-colors"
            >
              {submitting ? 'A registar...' : blockedOffline ? 'Bloqueado Offline' : 'Registar'}
            </button>
          </form>
        </div>
      </section>

      {/* Tabela Inferior: Últimas Movimentações — Registo Imutável */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-medium text-[#13233D] truncate">
            Últimas Movimentações — Registo Imutável
          </h2>
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[38px] rounded-lg bg-[#182945] px-4 py-2 text-xs md:text-sm font-medium text-white hover:bg-[#1E3356] transition-colors whitespace-nowrap shrink-0"
          >
            Exportar CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
                <th className="py-3 px-4 whitespace-nowrap">Data/Hora</th>
                <th className="py-3 px-4 whitespace-nowrap">Tipo</th>
                <th className="py-3 px-4 whitespace-nowrap">Nº Série</th>
                <th className="py-3 px-4 whitespace-nowrap">Origem -&gt; Destino</th>
                <th className="py-3 px-4 whitespace-nowrap">Responsável</th>
                <th className="py-3 px-4 whitespace-nowrap">Estado</th>
                <th className="py-3 px-4 whitespace-nowrap">Sincronização</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm text-[#1E293B]">
              {recentMovements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                    Sem movimentações registadas.
                  </td>
                </tr>
              ) : (
                recentMovements.map((m) => {
                  const origem = unitMap.get(m.unidadeOrigemId) ?? m.unidadeOrigemId;
                  const destino = unitMap.get(m.unidadeDestinoId) ?? m.unidadeDestinoId;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-xs tabular-nums">
                        {new Date(m.dataHora).toLocaleString('pt-AO', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">{m.tipo}</td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-xs">
                        {m.bemNumeroSerie}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {origem === destino ? origem : `${origem} → ${destino}`}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {maskPersonName(m.responsavelRecebedorNome, actor.role)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-medium text-slate-700">
                        {m.estadoBemResultante}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <SyncBadge status={m.syncMeta.syncStatus} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
