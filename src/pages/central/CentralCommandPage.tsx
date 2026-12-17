import {
  AlertTriangle,
  Building2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { AngolaMap } from '../../components/AngolaMap';
import { SyncBadge } from '../../components/SyncBadge';
import { OFFICIAL_PROVINCES_SEED, getProvinceById } from '../../data/angolaGeography';
import { getRepositories } from '../../services/repositories';
import {
  INCIDENT_CATEGORY_LABELS,
  SECURITY_LEVEL_META,
  type ActorContext,
  type Asset,
  type AuditLog,
  type Province,
  type ProvinceId,
  type SecurityIncident,
  type SecurityPolicy,
  type Unit,
} from '../../types';
import { resolveEffectiveSectorPolicy } from '../../utils/permissions';
import { formatUnitOptionLabel } from '../../utils/unitCode';
import type { CentralNavRoute } from '../../components/CentralAdminShell';

interface CentralCommandPageProps {
  actor: ActorContext;
  units: Unit[];
  provinces?: Province[];
  assets: Asset[];
  securityPolicies: SecurityPolicy[];
  incidents: SecurityIncident[];
  auditLogs: AuditLog[];
  onNavigate: (route: CentralNavRoute) => void;
  onError: (err: unknown) => void;
}

export function CentralCommandPage({
  actor,
  units,
  provinces,
  assets,
  securityPolicies,
  incidents,
  auditLogs,
  onNavigate,
  onError,
}: CentralCommandPageProps) {
  const repos = getRepositories();
  const sourceProvinces = useMemo(
    () => (provinces && provinces.length > 0 ? provinces : OFFICIAL_PROVINCES_SEED),
    [provinces]
  );
  const [selectedProvinceId, setSelectedProvinceId] = useState<ProvinceId | 'ALL'>('ALL');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const lockedPolicies = useMemo(
    () => securityPolicies.filter((p) => p.lockdown),
    [securityPolicies]
  );
  const openIncidents = useMemo(
    () => incidents.filter((i) => i.estado !== 'RESOLVIDO'),
    [incidents]
  );
  const missingAssets = useMemo(
    () => assets.filter((a) => a.estado === 'Extraviado'),
    [assets]
  );

  const focusedProvince: ProvinceId =
    selectedProvinceId !== 'ALL' ? selectedProvinceId : 'luanda';
  const focusedProvName =
    getProvinceById(focusedProvince, sourceProvinces)?.name ?? focusedProvince;

  const provinceUnits = useMemo(
    () => units.filter((u) => u.provinceId === focusedProvince),
    [focusedProvince, units]
  );
  const provinceAssets = useMemo(() => {
    const unitIds = new Set(provinceUnits.map((u) => u.id));
    return assets.filter((a) => a.provinceId === focusedProvince || unitIds.has(a.unidadeId));
  }, [assets, focusedProvince, provinceUnits]);

  const focusedUnit = useMemo(() => {
    if (!selectedUnitId) return null;
    return units.find((u) => u.id === selectedUnitId) ?? null;
  }, [selectedUnitId, units]);

  const sectorEval = useMemo(
    () =>
      resolveEffectiveSectorPolicy(
        securityPolicies,
        focusedUnit ?? { unitId: null, provinceId: focusedProvince }
      ),
    [focusedProvince, focusedUnit, securityPolicies]
  );

  const effectiveLevel = sectorEval.effectivePolicy?.level ?? 2;

  const handleQuickToggleLockdown = async () => {
    const targetType = focusedUnit ? 'UNIT' : 'PROVINCE';
    const targetId = focusedUnit ? focusedUnit.id : focusedProvince;
    const targetName = focusedUnit
      ? formatUnitOptionLabel(focusedUnit)
      : `Província ${focusedProvName}`;
    const nextLock = !sectorEval.isLockdown;
    const meta = SECURITY_LEVEL_META[effectiveLevel];

    setQuickBusy(true);
    try {
      await repos.policies.upsertPolicy(
        {
          targetType,
          targetId,
          targetName,
          provinceId: focusedUnit ? focusedUnit.provinceId : focusedProvince,
          level: nextLock ? 1 : effectiveLevel,
          lockdown: nextLock,
          lockdownReason: nextLock
            ? 'Contenção imediata accionada pela Sala de Situação Central.'
            : '',
          allowOfflineMovements: nextLock ? false : meta.allowOfflineMovements,
          allowCrossUnitTransfers: nextLock ? false : meta.allowCrossUnitTransfers,
          allowCsvExport: nextLock ? false : meta.allowCsvExport,
          allowPiiView: nextLock ? false : meta.allowPiiView,
          requireDualCheckAbate: true,
          maxAssignableRole: nextLock ? 'OPERADOR' : meta.maxAssignableRole,
        },
        actor
      );
    } catch (err) {
      onError(err);
    } finally {
      setQuickBusy(false);
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* 4 KPIs da Sala de Situação Nacional */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Património Nacional</span>
            <Building2 className="h-4 w-4 text-[#1D63DC]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#13233D]">
            {assets.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{units.length} unidades activas</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Sectores em Lockdown</span>
            <Lock className="h-4 w-4 text-rose-600" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-rose-700">
            {lockedPolicies.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {securityPolicies.length} política(s) configurada(s)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Incidentes Abertos</span>
            <ShieldAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {openIncidents.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {openIncidents.filter((i) => i.severidade === 'CRITICA').length} crítico(s)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Bens Extraviados</span>
            <AlertTriangle className="h-4 w-4 text-rose-600" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#13233D]">
            {missingAssets.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Monitorização forense</div>
        </div>
      </div>

      {/* Mapa Nacional + Painel Situacional do Sector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 min-w-0">
          <AngolaMap
            units={units}
            provinces={sourceProvinces}
            selectedProvinceId={selectedProvinceId}
            selectedUnitId={selectedUnitId}
            allowedProvinceIds="ALL"
            onSelectProvince={(pid) => {
              setSelectedProvinceId(pid);
              setSelectedUnitId(null);
            }}
            onSelectUnit={(u) => {
              setSelectedProvinceId(u.provinceId);
              setSelectedUnitId(u.id);
            }}
          />
        </div>

        <div className="lg:col-span-5 min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3.5">
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {focusedUnit ? 'Situação da Unidade' : 'Situação Provincial'}
              </div>
              <h2 className="text-base font-bold text-[#13233D] truncate mt-0.5">
                {focusedUnit ? formatUnitOptionLabel(focusedUnit) : focusedProvName}
              </h2>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                sectorEval.isLockdown
                  ? 'bg-rose-100 text-rose-800'
                  : effectiveLevel === 1
                    ? 'bg-red-100 text-red-800'
                    : effectiveLevel === 4
                      ? 'bg-amber-100 text-amber-800'
                      : effectiveLevel === 3
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {sectorEval.isLockdown
                ? 'LOCKDOWN ATIVO'
                : `Nível ${effectiveLevel} · ${SECURITY_LEVEL_META[effectiveLevel].badgeText}`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg bg-slate-50 p-2.5">
              <div className="text-slate-500">Unidades em {focusedProvName}</div>
              <div className="font-mono text-base font-bold text-[#13233D] mt-0.5">
                {provinceUnits.length}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <div className="text-slate-500">Bens Registados</div>
              <div className="font-mono text-base font-bold text-[#13233D] mt-0.5">
                {provinceAssets.length}
              </div>
            </div>
          </div>

          {sectorEval.isLockdown && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900">
              <strong>Motivo do bloqueio:</strong> {sectorEval.lockdownReason}
            </div>
          )}

          <div className="text-xs text-slate-600 leading-relaxed">
            {sectorEval.effectivePolicy
              ? `Política aplicada por ${sectorEval.effectivePolicy.updatedByNome}.`
              : 'Sem política personalizada; aplica-se o Nível 2 (Operacional) por omissão.'}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={quickBusy}
              onClick={() => void handleQuickToggleLockdown()}
              className={`min-h-[42px] rounded-lg px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                sectorEval.isLockdown
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  : 'bg-rose-700 hover:bg-rose-800 text-white'
              }`}
            >
              {sectorEval.isLockdown ? (
                <>
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Levantar Lockdown</span>
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Lockdown Imediato</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('policies')}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 text-xs font-semibold text-[#13233D] flex items-center justify-center gap-1.5"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Configurar Níveis (1-4)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Feed Situacional: Incidentes Críticos & Actividade Forense Nacional */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#13233D]">
              Alertas e Incidentes Recentes
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('incidents')}
              className="text-xs font-semibold text-[#13294B] hover:underline"
            >
              Gerir Todos
            </button>
          </div>

          {openIncidents.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Sem incidentes abertos no território nacional.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {openIncidents.slice(0, 5).map((inc) => (
                <div key={inc.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#13233D] truncate">
                      {inc.titulo}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {unitMap.get(inc.unidadeId)
                        ? formatUnitOptionLabel(unitMap.get(inc.unidadeId))
                        : inc.unidadeId}{' '}
                      · {INCIDENT_CATEGORY_LABELS[inc.categoria]}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                      inc.severidade === 'CRITICA'
                        ? 'bg-rose-100 text-rose-800'
                        : inc.severidade === 'ALTA'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {inc.severidade}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#13233D]">
              Auditoria Forense Nacional (Últimos Registos)
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-semibold text-[#13294B] hover:underline"
            >
              Ver Completa
            </button>
          </div>

          {auditLogs.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">Sem eventos recentes.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {auditLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#13233D] truncate">{log.resumo}</div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      {log.acao} · {log.actorNome}
                    </div>
                  </div>
                  <SyncBadge status={log.syncMeta.syncStatus} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
