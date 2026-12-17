import {
  ChevronRight,
  Clock,
  Download,
  PieChart,
  QrCode,
  ShieldCheck,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { QuickVerifyModal } from '../components/QuickVerifyModal';
import { SyncBadge } from '../components/SyncBadge';
import {
  TargetResponsiblePicker,
  resolveTargetResponsiblePayload,
} from '../components/TargetResponsiblePicker';
import { UnitInlinePicker } from '../components/UnitInlinePicker';
import { getRepositories } from '../services/repositories';
import {
  MOVEMENT_TYPES,
  type ActorContext,
  type Asset,
  type CredentialPublicKeyRecord,
  type Movement,
  type MovementType,
  type Municipality,
  type Personnel,
  type Province,
  type RevocationConfig,
  type RevocationListEntry,
  type SectorCapabilities,
  type SecurityPolicy,
  type Unit,
} from '../types';
import { buildMovementsCsv, downloadCsvFile } from '../utils/csv';
import {
  formatOperationalCustodianLabel,
  isAuditorRole,
  stripExplicitNipPatterns,
} from '../utils/masking';
import { isCriticalMovementBlockedOffline, isUnitWithinScope } from '../utils/permissions';
import { formatUnitOptionLabel } from '../utils/unitCode';

interface DashboardPageProps {
  actor: ActorContext;
  assets: Asset[];
  movements: Movement[];
  units: Unit[];
  provinces?: Province[];
  municipalities?: Municipality[];
  personnel: Personnel[];
  securityPolicies: SecurityPolicy[];
  capabilities: SectorCapabilities;
  credentialPublicKeys?: CredentialPublicKeyRecord[];
  revocationList?: RevocationListEntry[];
  revocationConfig?: RevocationConfig;
  isOnline: boolean;
  onError: (err: unknown) => void;
  onOpenMovements?: () => void;
}

const DONUT_PALETTE = [
  '#0F203D',
  '#1D63DC',
  '#D97706',
  '#16A34A',
  '#0284C7',
  '#64748B',
] as const;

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
      return 'bg-emerald-50 text-emerald-800 border border-emerald-200';
    case 'Em Arrecadação':
      return 'bg-sky-50 text-sky-800 border border-sky-200';
    case 'Em Manutenção':
      return 'bg-amber-50 text-amber-900 border border-amber-200';
    case 'Extraviado':
    case 'Abatido':
      return 'bg-rose-50 text-rose-800 border border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border border-slate-200';
  }
}

export function DashboardPage({
  actor,
  assets,
  movements,
  units,
  provinces,
  municipalities,
  personnel,
  securityPolicies,
  capabilities,
  credentialPublicKeys,
  revocationList,
  revocationConfig,
  isOnline,
  onError,
  onOpenMovements,
}: DashboardPageProps) {
  const repos = getRepositories();

  const [quickVerifyOpen, setQuickVerifyOpen] = useState(false);
  const [distributionFilter, setDistributionFilter] = useState<'ALL' | 'ASSIGNED'>('ALL');
  const [serialOrId, setSerialOrId] = useState('');
  const [movementType, setMovementType] = useState<MovementType>('Atribuição');
  const [targetValue, setTargetValue] = useState('');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [docReferencia, setDocReferencia] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const scopedActiveUnits = useMemo(
    () => units.filter((u) => u.estado === 'Ativa' && isUnitWithinScope(u, actor)),
    [actor, units]
  );

  const unitMap = useMemo(
    () => new Map(units.map((u) => [u.id, formatUnitOptionLabel(u)])),
    [units]
  );

  const effectiveMovementType = useMemo<MovementType>(() => {
    if (capabilities.canRegisterMovementTypes[movementType]) return movementType;
    const firstAllowed = MOVEMENT_TYPES.find((t) => capabilities.canRegisterMovementTypes[t]);
    return firstAllowed ?? 'Devolução';
  }, [capabilities.canRegisterMovementTypes, movementType]);

  const kpis = useMemo(() => {
    const total = assets.length;
    const arrecadacao = assets.filter((a) => a.estado === 'Em Arrecadação').length;
    const atribuido = assets.filter((a) => a.estado === 'Atribuído').length;
    const extraviado = assets.filter((a) => a.estado === 'Extraviado').length;
    const manutencao = assets.filter(
      (a) => a.estado === 'Em Manutenção' || a.estado === 'Extraviado'
    ).length;
    const pct = (value: number) => (total > 0 ? Math.round((value / total) * 100) : 0);
    return {
      total,
      arrecadacao,
      atribuido,
      manutencao,
      extraviado,
      arrecadacaoPct: pct(arrecadacao),
      atribuidoPct: pct(atribuido),
    };
  }, [assets]);

  const unitDistribution = useMemo(() => {
    const filteredAssets =
      distributionFilter === 'ASSIGNED'
        ? assets.filter((a) => a.estado === 'Atribuído')
        : assets;
    const counts = new Map<string, number>();
    for (const u of units) {
      counts.set(u.id, 0);
    }
    for (const a of filteredAssets) {
      counts.set(a.unidadeId, (counts.get(a.unidadeId) ?? 0) + 1);
    }

    const sorted = Array.from(counts.entries())
      .map(([id, count]) => ({
        id,
        nome: unitMap.get(id) ?? id,
        count,
      }))
      .filter((item) => item.count > 0 || units.length <= 4)
      .sort((a, b) => b.count - a.count);

    const topItems = sorted.slice(0, 5);
    const remainderCount = sorted.slice(5).reduce((acc, item) => acc + item.count, 0);
    const rows =
      remainderCount > 0
        ? [
            ...topItems,
            { id: '__outras__', nome: 'Outras Unidades', count: remainderCount },
          ]
        : topItems;

    const total = filteredAssets.length;
    const circumference = 2 * Math.PI * 64;
    let accumulatedOffset = 0;

    const segments = rows.map((row, idx) => {
      const share = total > 0 ? row.count / total : 0;
      const pct = total > 0 ? Math.round(share * 100) : 0;
      const dashLength = share * circumference;
      const segment = {
        ...row,
        pct,
        color: DONUT_PALETTE[idx % DONUT_PALETTE.length],
        dashLength,
        dashOffset: -accumulatedOffset,
      };
      accumulatedOffset += dashLength;
      return segment;
    });

    return { segments, total, circumference };
  }, [assets, distributionFilter, unitMap, units]);

  const recentMovements = useMemo(() => movements.slice(0, 8), [movements]);
  const piiAuthorized = capabilities.canViewPii && !isAuditorRole(actor.role);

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
    let respNome = '';
    let respCargo = '';

    if (effectiveMovementType === 'Transferência') {
      const targetNorm = targetValue.trim().toLowerCase();
      const matchedUnit = scopedActiveUnits.find(
        (u) =>
          u.id === targetValue ||
          u.nome.toLowerCase() === targetNorm ||
          (u.unitCode ?? '').toLowerCase() === targetNorm ||
          formatUnitOptionLabel(u).toLowerCase() === targetNorm
      );
      if (!matchedUnit) {
        onError('Selecione uma unidade de destino válida.');
        return;
      }
      destinoUnitId = matchedUnit.id;
      respId = null;
      respNome = formatUnitOptionLabel(matchedUnit);
    } else {
      const resolvedTarget = resolveTargetResponsiblePayload({
        targetValue,
        selectedPersonId,
        personnel,
        units,
        canViewPii: capabilities.canViewPii,
        movementType: effectiveMovementType,
      });
      respId = resolvedTarget.responsavelRecebedorId;
      respNome = resolvedTarget.responsavelRecebedorNome;
      respCargo = resolvedTarget.responsavelRecebedorCargo;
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
      setSelectedPersonId(null);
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
    <div className="space-y-4 w-full min-w-0">
      {/* Atalho minimalista mobile no topo (zona do polegar) acima da grelha 2x2 de KPIs */}
      <div className="md:hidden">
        <button
          type="button"
          onClick={() => setQuickVerifyOpen(true)}
          className="w-full min-h-[44px] rounded-xl border border-[#0F203D]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#13233D] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:bg-slate-50 active:bg-slate-100 transition-colors flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2 min-w-0">
            <QrCode className="h-4 w-4 text-[#1D63DC] shrink-0" aria-hidden="true" />
            <span className="truncate whitespace-nowrap">Verificar Porte / NIP</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 shrink-0 whitespace-nowrap">
            <span>Offline</span>
            <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </span>
        </button>
      </div>

      {/* Cabeçalho contextual discreto em Desktop + acção de verificação offline */}
      <div className="hidden md:flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-slate-600">
            Visão geral do Sistema Integrado Nacional de Controlo de Armas ·{' '}
            <span className="font-medium text-[#13233D]">
              {scopedActiveUnits.length} unidade(s) activas no âmbito
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setQuickVerifyOpen(true)}
          className="inline-flex items-center gap-2 min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#13233D] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <QrCode className="h-3.5 w-3.5 text-[#1D63DC]" aria-hidden="true" />
          <span>Verificar Porte / NIP</span>
        </button>
      </div>

      {/* 4 Cartões KPI — grelha 2x2 compacta em mobile, 4 colunas em desktop */}
      <section aria-label="Indicadores Operacionais" className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col items-center text-center md:flex-row md:items-center md:text-left gap-2 md:gap-4">
          <div className="h-10 w-10 md:h-12 md:w-12 rounded-lg bg-sky-50 border border-sky-200/80 flex items-center justify-center shrink-0">
            <ArmoryIcon className="h-6 w-6 md:h-7 md:w-7 text-[#1D63DC]" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl sm:text-3xl md:text-[32px] leading-none font-bold tracking-tight text-[#13233D] tabular-nums">
              {kpis.total}
            </div>
            <div className="mt-1 text-xs md:text-[13px] font-semibold text-slate-700">
              Total Inventário
            </div>
            <div className="hidden md:block mt-0.5 text-[11px] text-slate-500 tabular-nums">
              {units.length} unidade(s) no âmbito
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col items-center text-center md:flex-row md:items-center md:text-left gap-2 md:gap-4">
          <div className="h-10 w-10 md:h-12 md:w-12 rounded-lg bg-emerald-50 border border-emerald-200/80 flex items-center justify-center shrink-0">
            <ShieldCheck className="h-6 w-6 md:h-7 md:w-7 text-[#16A34A]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl sm:text-3xl md:text-[32px] leading-none font-bold tracking-tight text-[#13233D] tabular-nums">
              {kpis.arrecadacao}
            </div>
            <div className="mt-1 text-xs md:text-[13px] font-semibold text-slate-700">
              Em Arrecadação
            </div>
            <div className="hidden md:block mt-0.5 text-[11px] text-slate-500 tabular-nums">
              {kpis.arrecadacaoPct}% em depósito
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col items-center text-center md:flex-row md:items-center md:text-left gap-2 md:gap-4">
          <div className="h-10 w-10 md:h-12 md:w-12 rounded-lg bg-indigo-50 border border-indigo-200/80 flex items-center justify-center shrink-0">
            <Users className="h-6 w-6 md:h-7 md:w-7 text-[#2563EB]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl sm:text-3xl md:text-[32px] leading-none font-bold tracking-tight text-[#13233D] tabular-nums">
              {kpis.atribuido}
            </div>
            <div className="mt-1 text-xs md:text-[13px] font-semibold text-slate-700">
              Atribuído
            </div>
            <div className="hidden md:block mt-0.5 text-[11px] text-slate-500 tabular-nums">
              {kpis.atribuidoPct}% sob custódia
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 md:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col items-center text-center md:flex-row md:items-center md:text-left gap-2 md:gap-4">
          <div className="h-10 w-10 md:h-12 md:w-12 rounded-lg bg-amber-50 border border-amber-200/80 flex items-center justify-center shrink-0">
            <Wrench className="h-6 w-6 md:h-7 md:w-7 text-[#D97706]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl sm:text-3xl md:text-[32px] leading-none font-bold tracking-tight text-[#13233D] tabular-nums">
              {kpis.manutencao}
            </div>
            <div className="mt-1 text-xs md:text-[13px] font-semibold text-slate-700 leading-tight">
              Manutenção / Ocorrências
            </div>
            <div className="hidden md:block mt-0.5 text-[11px] text-slate-500 tabular-nums">
              {kpis.extraviado > 0 ? `${kpis.extraviado} extraviado(s)` : 'Sem extravios'}
            </div>
          </div>
        </div>
      </section>

      {/* Linha Central: Distribuição por Unidade (Donut SVG) + Ação Rápida — Registo de Movimento */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="hidden md:flex flex-col rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <PieChart className="h-4 w-4 text-[#0F203D] shrink-0" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-[#13233D] truncate">
                Distribuição por Unidade
              </h2>
            </div>

            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => setDistributionFilter('ALL')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                  distributionFilter === 'ALL'
                    ? 'bg-white text-[#13233D] shadow-xs'
                    : 'text-slate-600 hover:text-[#13233D]'
                }`}
              >
                Todo Inventário
              </button>
              <button
                type="button"
                onClick={() => setDistributionFilter('ASSIGNED')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                  distributionFilter === 'ASSIGNED'
                    ? 'bg-white text-[#13233D] shadow-xs'
                    : 'text-slate-600 hover:text-[#13233D]'
                }`}
              >
                Atribuídos
              </button>
            </div>
          </div>

          <div className="p-5 flex-1 flex items-center">
            {unitDistribution.segments.length === 0 ? (
              <div className="w-full py-6 text-center text-sm text-slate-500">
                Sem unidades ou bens registados no âmbito autorizado.
              </div>
            ) : (
              <div className="w-full grid grid-cols-[164px_1fr] items-center gap-6">
                <div className="relative h-[164px] w-[164px] mx-auto shrink-0">
                  <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" aria-hidden="true">
                    <circle
                      cx="90"
                      cy="90"
                      r="64"
                      fill="none"
                      stroke="#E2E8F0"
                      strokeWidth="22"
                    />
                    {unitDistribution.total > 0 &&
                      unitDistribution.segments.map((seg) =>
                        seg.count > 0 ? (
                          <circle
                            key={seg.id}
                            cx="90"
                            cy="90"
                            r="64"
                            fill="none"
                            stroke={seg.color}
                            strokeWidth="22"
                            strokeDasharray={`${seg.dashLength} ${unitDistribution.circumference}`}
                            strokeDashoffset={seg.dashOffset}
                          />
                        ) : null
                      )}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                    <span className="font-display text-2xl font-bold text-[#13233D] tabular-nums">
                      {unitDistribution.total}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">Total</span>
                  </div>
                </div>

                <div className="min-w-0 space-y-2.5">
                  {unitDistribution.segments.map((seg) => (
                    <div
                      key={seg.id}
                      className="flex items-center justify-between gap-3 text-xs text-[#1E293B]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                          style={{ backgroundColor: seg.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium" title={seg.nome}>
                          {seg.nome}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                        <span className="text-slate-500">{seg.pct}%</span>
                        <span className="font-semibold text-[#13233D] w-7 text-right">
                          {seg.count}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
          <div className="px-4 md:px-5 py-3 md:py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Zap className="h-4 w-4 text-[#1D63DC] shrink-0" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-[#13233D] truncate">
                <span className="md:hidden">Registar Movimento</span>
                <span className="hidden md:inline">Ação Rápida — Registo de Movimento</span>
              </h2>
            </div>
            <span className="text-[11px] font-mono font-semibold text-slate-600 whitespace-nowrap shrink-0">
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
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:border-[#0F203D] disabled:bg-slate-50"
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
                    setSelectedPersonId(null);
                  }}
                  disabled={!canWrite}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm text-[#13233D] bg-white focus:outline-none focus:border-[#0F203D] disabled:bg-slate-50"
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
                  <UnitInlinePicker
                    id="quick-target"
                    value={targetValue}
                    onChange={(nextUnitId) => {
                      setTargetValue(nextUnitId);
                      setSelectedPersonId(null);
                    }}
                    units={scopedActiveUnits}
                    allUnits={units}
                    provinces={provinces}
                    municipalities={municipalities}
                    isOnline={isOnline}
                    disabled={!canWrite}
                    required
                    placeholder="Pesquisar [código] ou nome..."
                    ariaLabel="Unidade de destino"
                  />
                ) : (
                  <TargetResponsiblePicker
                    id="quick-target"
                    value={targetValue}
                    selectedPersonId={selectedPersonId}
                    onChange={({ value: nextVal, personId }) => {
                      setTargetValue(nextVal);
                      setSelectedPersonId(personId);
                    }}
                    personnel={personnel}
                    units={units}
                    canViewPii={capabilities.canViewPii}
                    movementType={effectiveMovementType}
                    disabled={!canWrite}
                  />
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
              className="w-full min-h-[48px] rounded-lg bg-[#0F203D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#18335F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Zap className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
              <span>
                {capabilities.isLockdown
                  ? 'Bloqueado (Lockdown)'
                  : submitting
                    ? 'A registar...'
                    : blockedOffline
                      ? 'Bloqueado Offline'
                      : 'Registar Movimento'}
              </span>
            </button>
          </form>
        </div>
      </section>

      {/* Últimas Movimentações: lista compacta no Mobile + tabela completa no Desktop */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="px-4 md:px-5 py-3 md:py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="h-4 w-4 text-[#1D63DC] shrink-0" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-[#13233D] truncate">
              Últimas Movimentações
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {capabilities.canExportCsv && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="hidden md:inline-flex items-center gap-1.5 min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#13233D] hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Exportar CSV
              </button>
            )}

            {onOpenMovements && (
              <button
                type="button"
                onClick={onOpenMovements}
                className="inline-flex items-center gap-1 min-h-[36px] rounded-lg px-2.5 text-xs font-semibold text-[#1D63DC] hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <span>Ver Todas</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Lista compacta Mobile */}
        <div className="md:hidden divide-y divide-slate-100">
          {recentMovements.length === 0 ? (
            <div className="py-6 px-4 text-center text-sm text-slate-500">
              Sem movimentações registadas.
            </div>
          ) : (
            recentMovements.map((m) => {
              const origem = unitMap.get(m.unidadeOrigemId) ?? m.unidadeOrigemId;
              const destino = unitMap.get(m.unidadeDestinoId) ?? m.unidadeDestinoId;
              const respLabel = m.responsavelRecebedorNome
                ? formatOperationalCustodianLabel(
                    m.responsavelRecebedorNome,
                    m.responsavelRecebedorId,
                    actor.role,
                    capabilities.canViewPii
                  )
                : '';
              return (
                <div key={m.id} className="px-4 py-3 flex items-start justify-between gap-2.5">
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
                      {respLabel ? ` · ${respLabel}` : ''}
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
                <th className="py-3 px-4 whitespace-nowrap">Observações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm text-[#1E293B]">
              {recentMovements.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-slate-500">
                    Sem movimentações registadas.
                  </td>
                </tr>
              ) : (
                recentMovements.map((m) => {
                  const origem = unitMap.get(m.unidadeOrigemId) ?? m.unidadeOrigemId;
                  const destino = unitMap.get(m.unidadeDestinoId) ?? m.unidadeDestinoId;
                  const obsText = piiAuthorized
                    ? m.observacoes
                    : stripExplicitNipPatterns(m.observacoes);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 whitespace-nowrap font-mono text-xs tabular-nums">
                        {new Date(m.dataHora).toLocaleString('pt-AO', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">{m.tipo}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap font-mono text-xs">
                        {m.bemNumeroSerie}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {origem === destino ? origem : `${origem} → ${destino}`}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {formatOperationalCustodianLabel(
                          m.responsavelRecebedorNome,
                          m.responsavelRecebedorId,
                          actor.role,
                          capabilities.canViewPii
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${getStatusBadgeClasses(
                            m.estadoBemResultante
                          )}`}
                        >
                          {m.estadoBemResultante}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <SyncBadge status={m.syncMeta.syncStatus} />
                      </td>
                      <td className="py-2.5 px-4 max-w-[200px] truncate text-xs text-slate-600">
                        {obsText || '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <QuickVerifyModal
        open={quickVerifyOpen}
        onClose={() => setQuickVerifyOpen(false)}
        actor={actor}
        units={units}
        assets={assets}
        personnel={personnel}
        canViewPii={capabilities.canViewPii}
        credentialPublicKeys={credentialPublicKeys}
        revocationList={revocationList}
        revocationConfig={revocationConfig}
        isOnline={isOnline}
        onError={onError}
      />
    </div>
  );
}
