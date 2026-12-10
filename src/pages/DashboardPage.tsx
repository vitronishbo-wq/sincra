import {
  Check,
  ChevronRight,
  Clock,
  Download,
  ShieldCheck,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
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
  type SectorCapabilities,
  type SecurityPolicy,
  type Unit,
} from '../types';
import { buildMovementsCsv, downloadCsvFile } from '../utils/csv';
import { isAuditorRole, maskPersonName } from '../utils/masking';
import { isCriticalMovementBlockedOffline, isUnitWithinScope } from '../utils/permissions';

interface DashboardPageProps {
  actor: ActorContext;
  assets: Asset[];
  movements: Movement[];
  units: Unit[];
  personnel: Personnel[];
  securityPolicies: SecurityPolicy[];
  capabilities: SectorCapabilities;
  isOnline: boolean;
  onError: (err: unknown) => void;
  onOpenMovements?: () => void;
}

function ArmoryIcon({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M3 5.5C3 4.67 3.67 4 4.5 4H22.5C23.33 4 24 4.67 24 5.5V8.2C24 8.75 23.55 9.2 23 9.2H14.5L13.4 11.4C13.15 11.9 12.64 12.2 12.08 12.2H10.2L8.65 18.8C8.48 19.5 7.85 20 7.13 20H4.5C3.67 20 3 19.33 3 18.5C3 18.2 3.09 17.9 3.25 17.66L6.2 11.2H4.5C3.67 11.2 3 10.53 3 9.7V5.5ZM10.95 10.8H12.2L13 9.2H11.35L10.95 10.8Z" />
    </svg>
  );
}

function getStatusBadgeClasses(status: string): string {
  switch (status) {
    case 'Atribuído':
      return 'bg-emerald-100 text-emerald-800';
    case 'Em Arrecadação':
      return 'bg-sky-100 text-sky-800';
    case 'Em Manutenção':
      return 'bg-amber-100 text-amber-800';
    case 'Extraviado':
    case 'Abatido':
      return 'bg-rose-100 text-rose-800';
    default:
      return 'bg-slate-100 text-slate-700';
  }
}

export function DashboardPage({
  actor,
  assets,
  movements,
  units,
  personnel,
  securityPolicies,
  capabilities,
  isOnline,
  onError,
  onOpenMovements,
}: DashboardPageProps) {
  const repos = getRepositories();

  const [serialOrId, setSerialOrId] = useState('');
  const [movementType, setMovementType] = useState<MovementType>('Atribuição');
  const [targetValue, setTargetValue] = useState('');
  const [docReferencia, setDocReferencia] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.nome])), [units]);

  const effectiveMovementType = useMemo<MovementType>(() => {
    if (capabilities.canRegisterMovementTypes[movementType]) return movementType;
    const firstAllowed = MOVEMENT_TYPES.find((t) => capabilities.canRegisterMovementTypes[t]);
    return firstAllowed ?? 'Devolução';
  }, [capabilities.canRegisterMovementTypes, movementType]);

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

  const canWrite =
    !isAuditorRole(actor.role) &&
    !capabilities.isLockdown &&
    Object.values(capabilities.canRegisterMovementTypes).some(Boolean);

  const blockedOffline =
    (!isOnline && !capabilities.canUseOffline) ||
    isCriticalMovementBlockedOffline(effectiveMovementType, isOnline);

  const handleQuickRegister = async (e: FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;

    if (!capabilities.canRegisterMovementTypes[effectiveMovementType]) {
      onError(
        `Política do sector (Nível ${capabilities.effectiveLevel}) não autoriza "${effectiveMovementType}".`
      );
      return;
    }

    const term = serialOrId.trim().toLowerCase();
    const matchedAsset = assets.find(
      (a) => a.numeroSerie.toLowerCase() === term || a.id.toLowerCase() === term
    );

    if (!matchedAsset) {
      onError('Bem não encontrado pelo Nº Série ou ID.');
      return;
    }

    if (blockedOffline) {
      onError(`Operação "${effectiveMovementType}" bloqueada em modo offline.`);
      return;
    }

    if (
      effectiveMovementType === 'Abate' &&
      capabilities.requireDualCheckAbate &&
      docReferencia.trim().length < 4
    ) {
      onError('Abate em Nível 4 exige referência documental válida (mínimo 4 caracteres).');
      return;
    }

    let destinoUnitId = matchedAsset.unidadeId;
    let respId: string | null = null;
    let respNome = targetValue.trim();
    let respCargo = '';

    if (effectiveMovementType === 'Transferência') {
      const matchedUnit = units.find(
        (u) => u.id === targetValue || u.nome.toLowerCase() === targetValue.trim().toLowerCase()
      );
      if (!matchedUnit) {
        onError('Selecione uma unidade de destino válida.');
        return;
      }
      destinoUnitId = matchedUnit.id;
      respNome = matchedUnit.nome;
    } else if (capabilities.canViewPii) {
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

    const originUnit = units.find((u) => u.id === matchedAsset.unidadeId) ?? null;
    const destUnit = units.find((u) => u.id === destinoUnitId) ?? null;
    setSubmitting(true);
    try {
      await repos.movements.registerMovement(
        {
          tipo: effectiveMovementType,
          bemId: matchedAsset.id,
          unidadeDestinoId: destinoUnitId,
          responsavelRecebedorId: respId,
          responsavelRecebedorNome: respNome,
          responsavelRecebedorCargo: respCargo,
          docReferencia: docReferencia.trim(),
          observacoes: '',
        },
        matchedAsset,
        actor,
        isOnline,
        originUnit,
        destUnit,
        securityPolicies
      );
      setSerialOrId('');
      setTargetValue('');
      setDocReferencia('');
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    if (!capabilities.canExportCsv) return;
    const csv = buildMovementsCsv(recentMovements, units, actor.role, capabilities.canViewPii);
    downloadCsvFile(`sincra_movimentacoes_${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  return (
    <div className="space-y-3.5 md:space-y-4 w-full min-w-0">
      {/* 4 Cartões KPI — grelha 2x2 compacta em mobile, 4 colunas em desktop */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 md:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col items-center text-center md:items-start md:text-left">
          <ArmoryIcon className="h-7 w-7 md:h-8 md:w-8 text-[#1D63DC]" />
          <div className="mt-1.5 md:mt-2.5 font-display text-2xl sm:text-3xl md:text-[34px] font-bold tracking-tight text-[#13233D] tabular-nums">
            {kpis.total}
          </div>
          <div className="mt-0.5 text-xs md:text-sm font-medium text-slate-600">
            Total Inventário
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col items-center text-center md:items-start md:text-left">
          <ShieldCheck className="h-7 w-7 md:h-8 md:w-8 text-[#16A34A]" aria-hidden="true" />
          <div className="mt-1.5 md:mt-2.5 font-display text-2xl sm:text-3xl md:text-[34px] font-bold tracking-tight text-[#13233D] tabular-nums">
            {kpis.arrecadacao}
          </div>
          <div className="mt-0.5 text-xs md:text-sm font-medium text-slate-600">
            Em Arrecadação
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col items-center text-center md:items-start md:text-left">
          <Users className="h-7 w-7 md:h-8 md:w-8 text-[#2563EB]" aria-hidden="true" />
          <div className="mt-1.5 md:mt-2.5 font-display text-2xl sm:text-3xl md:text-[34px] font-bold tracking-tight text-[#13233D] tabular-nums">
            {kpis.atribuido}
          </div>
          <div className="mt-0.5 text-xs md:text-sm font-medium text-slate-600">Atribuído</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col items-center text-center md:items-start md:text-left">
          <Wrench className="h-7 w-7 md:h-8 md:w-8 text-[#D97706]" aria-hidden="true" />
          <div className="mt-1.5 md:mt-2.5 font-display text-2xl sm:text-3xl md:text-[34px] font-bold tracking-tight text-[#13233D] tabular-nums">
            {kpis.manutencao}
          </div>
          <div className="mt-0.5 text-xs md:text-sm font-medium text-slate-600 leading-tight">
            Manutenção / Ocorrências
          </div>
        </div>
      </section>

      {/* Linha Central: Distribuição por Unidade (Desktop) + Ação Rápida / Registar Movimento */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="hidden md:block rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-[15px] font-semibold text-[#13233D]">Distribuição por Unidade</h2>
          </div>
          <div className="p-5 space-y-4">
            {unitDistribution.list.length === 0 ? (
              <div className="text-sm text-slate-500">Sem registos de unidades.</div>
            ) : (
              unitDistribution.list.map((u) => {
                const widthPct = Math.max(4, Math.round((u.count / unitDistribution.max) * 100));
                return (
                  <div key={u.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm font-medium text-[#1E293B] tabular-nums">
                      <span className="truncate">{u.nome}</span>
                      <span className="font-bold text-[#13233D] shrink-0">{u.count}</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#13294B] transition-all duration-300"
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
          <div className="px-4 md:px-5 py-3 md:py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-[#1D63DC] md:hidden shrink-0" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-[#13233D]">
                <span className="md:hidden">Registar Movimento</span>
                <span className="hidden md:inline">Ação Rápida — Registo de Movimento</span>
              </h2>
            </div>
            <span className="text-[11px] font-mono font-semibold text-slate-500">
              {capabilities.isLockdown ? 'LOCKDOWN' : `Nível ${capabilities.effectiveLevel}`}
            </span>
          </div>

          <form
            onSubmit={(e) => void handleQuickRegister(e)}
            className="p-4 md:p-5 flex-1 flex flex-col justify-between gap-3.5 md:gap-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-2.5">
              <div className="min-w-0">
                <label
                  htmlFor="quick-serial"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Nº Série / ID
                </label>
                <input
                  id="quick-serial"
                  type="text"
                  list="dashboard-asset-list"
                  value={serialOrId}
                  onChange={(e) => setSerialOrId(e.target.value)}
                  disabled={!canWrite}
                  placeholder="Ex: SN-001"
                  required
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:border-[#13294B] disabled:bg-slate-50"
                />
                <datalist id="dashboard-asset-list">
                  {assets.map((a) => (
                    <option key={a.id} value={a.numeroSerie}>
                      {a.categoria} · {a.marca}
                    </option>
                  ))}
                </datalist>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="quick-type"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Tipo
                </label>
                <select
                  id="quick-type"
                  value={effectiveMovementType}
                  onChange={(e) => {
                    setMovementType(e.target.value as MovementType);
                    setTargetValue('');
                  }}
                  disabled={!canWrite}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm text-[#13233D] bg-white focus:outline-none focus:border-[#13294B] disabled:bg-slate-50"
                >
                  {MOVEMENT_TYPES.map((t) => {
                    const blockedByPolicy = !capabilities.canRegisterMovementTypes[t];
                    const disabledOffline =
                      (!isOnline && !capabilities.canUseOffline) ||
                      isCriticalMovementBlockedOffline(t, isOnline);
                    return (
                      <option key={t} value={t} disabled={blockedByPolicy || disabledOffline}>
                        {t}
                        {blockedByPolicy ? ' (Restrito)' : disabledOffline ? ' (Offline)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="quick-target"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Destino / Responsável
                </label>
                {effectiveMovementType === 'Transferência' ? (
                  <select
                    id="quick-target"
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    disabled={!canWrite}
                    required
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm text-[#13233D] bg-white focus:outline-none focus:border-[#13294B] disabled:bg-slate-50"
                  >
                    <option value="">Selecionar unidade</option>
                    {units
                      .filter((u) => u.estado === 'Ativa' && isUnitWithinScope(u, actor))
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nome}
                        </option>
                      ))}
                  </select>
                ) : (
                  <>
                    <input
                      id="quick-target"
                      type="text"
                      list={capabilities.canViewPii ? 'dashboard-personnel-list' : undefined}
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      disabled={!canWrite}
                      placeholder={capabilities.canViewPii ? 'Nome ou Nº' : 'Arrecadação / Guia'}
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:border-[#13294B] disabled:bg-slate-50"
                    />
                    {capabilities.canViewPii && (
                      <datalist id="dashboard-personnel-list">
                        {personnel
                          .filter((p) => p.estado === 'Ativo')
                          .map((p) => (
                            <option key={p.id} value={p.nomeCompleto}>
                              {p.cargo}
                            </option>
                          ))}
                      </datalist>
                    )}
                  </>
                )}
              </div>
            </div>

            {effectiveMovementType === 'Abate' && capabilities.requireDualCheckAbate && (
              <div>
                <label
                  htmlFor="quick-docref"
                  className="block text-xs font-medium text-amber-800 mb-1"
                >
                  Guia / Despacho de Abate (Dupla Validação Nível 4)
                </label>
                <input
                  id="quick-docref"
                  type="text"
                  required
                  minLength={4}
                  value={docReferencia}
                  onChange={(e) => setDocReferencia(e.target.value)}
                  disabled={!canWrite}
                  placeholder="Ex: DESP-ABATE-2026/01"
                  className="w-full min-h-[42px] rounded-lg border border-amber-300 bg-amber-50/40 px-3 text-sm text-[#13233D]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={!canWrite || submitting || blockedOffline}
              className="w-full min-h-[48px] rounded-lg bg-[#13294B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1B3966] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {capabilities.isLockdown
                  ? 'Bloqueado (Lockdown)'
                  : submitting
                    ? 'A registar...'
                    : blockedOffline
                      ? 'Bloqueado Offline'
                      : 'Registar'}
              </span>
            </button>
          </form>
        </div>
      </section>

      {/* Últimas Movimentações: lista compacta no Mobile + tabela completa no Desktop */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="px-4 md:px-5 py-3 md:py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="h-4 w-4 text-[#1D63DC] md:hidden shrink-0" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-[#13233D]">
              Últimas Movimentações
              <span className="hidden md:inline"> — Registo Imutável</span>
            </h2>
          </div>

          {onOpenMovements && (
            <button
              type="button"
              onClick={onOpenMovements}
              aria-label="Abrir módulo de movimentações"
              className="md:hidden inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          )}

          {capabilities.canExportCsv && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="hidden md:inline-flex items-center gap-1.5 min-h-[38px] rounded-lg bg-[#13294B] px-4 py-2 text-xs md:text-sm font-medium text-white hover:bg-[#1B3966] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Exportar CSV
            </button>
          )}
        </div>

        {/* Lista compacta Mobile (alimentada pelos mesmos dados, sem forçar flex em <table>) */}
        <div className="md:hidden divide-y divide-slate-100">
          {recentMovements.length === 0 ? (
            <div className="py-6 px-4 text-center text-sm text-slate-500">
              Sem movimentações registadas.
            </div>
          ) : (
            recentMovements.map((m) => {
              const origem = unitMap.get(m.unidadeOrigemId) ?? m.unidadeOrigemId;
              const destino = unitMap.get(m.unidadeDestinoId) ?? m.unidadeDestinoId;
              return (
                <div key={m.id} className="px-4 py-3 flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${
                        m.syncMeta.syncStatus === 'Pendente' ? 'bg-amber-500' : 'bg-[#1D63DC]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#13233D] font-mono tabular-nums">
                        {new Date(m.dataHora).toLocaleString('pt-AO', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </div>
                      <div className="mt-0.5 text-sm font-medium text-[#1E293B] break-words">
                        {m.tipo} · <span className="font-mono text-xs">{m.bemNumeroSerie}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 break-words">
                        {origem === destino ? origem : `${origem} → ${destino}`}
                        {m.responsavelRecebedorNome
                          ? ` · ${maskPersonName(
                              m.responsavelRecebedorNome,
                              actor.role,
                              capabilities.canViewPii
                            )}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap ${getStatusBadgeClasses(
                        m.estadoBemResultante
                      )}`}
                    >
                      {m.estadoBemResultante}
                    </span>
                    <SyncBadge status={m.syncMeta.syncStatus} />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Tabela completa Desktop */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-[#13233D]">
                <th className="py-3 px-4 whitespace-nowrap">Data/Hora</th>
                <th className="py-3 px-4 whitespace-nowrap">Tipo</th>
                <th className="py-3 px-4 whitespace-nowrap">Nº Série</th>
                <th className="py-3 px-4 whitespace-nowrap">Origem → Destino</th>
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
                        {maskPersonName(
                          m.responsavelRecebedorNome,
                          actor.role,
                          capabilities.canViewPii
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${getStatusBadgeClasses(
                            m.estadoBemResultante
                          )}`}
                        >
                          {m.estadoBemResultante}
                        </span>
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
