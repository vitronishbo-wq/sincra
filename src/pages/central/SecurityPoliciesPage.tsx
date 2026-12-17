import { Lock, ShieldCheck, Unlock } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../../components/SyncBadge';
import { OFFICIAL_PROVINCES_SEED, getProvinceById } from '../../data/angolaGeography';
import { getRepositories } from '../../services/repositories';
import {
  ROLE_LABELS,
  SECURITY_LEVELS,
  SECURITY_LEVEL_META,
  type ActorContext,
  type PolicyScopeType,
  type Province,
  type ProvinceId,
  type RoleCode,
  type SecurityLevel,
  type SecurityPolicy,
  type Unit,
} from '../../types';
import { formatUnitOptionLabel, matchesUnitFilter } from '../../utils/unitCode';

interface SecurityPoliciesPageProps {
  actor: ActorContext;
  units: Unit[];
  provinces?: Province[];
  securityPolicies: SecurityPolicy[];
  onError: (err: unknown) => void;
}

const ASSIGNABLE_CEILING_ROLES: RoleCode[] = [
  'OPERADOR',
  'AUDITOR_PROVINCIAL',
  'ADMIN_MUNICIPAL',
  'ADMIN_PROVINCIAL',
];

export function SecurityPoliciesPage({
  actor,
  units,
  provinces,
  securityPolicies,
  onError,
}: SecurityPoliciesPageProps) {
  const repos = getRepositories();
  const sourceProvinces = useMemo(
    () => (provinces && provinces.length > 0 ? provinces : OFFICIAL_PROVINCES_SEED),
    [provinces]
  );

  const [targetType, setTargetType] = useState<PolicyScopeType>('PROVINCE');
  const [targetProvinceId, setTargetProvinceId] = useState<ProvinceId>('luanda');
  const [targetUnitId, setTargetUnitId] = useState<string>(units[0]?.id ?? '');
  const [unitFilter, setUnitFilter] = useState('');
  const [level, setLevel] = useState<SecurityLevel>(2);
  const [lockdown, setLockdown] = useState(false);
  const [lockdownReason, setLockdownReason] = useState('');
  const [allowOfflineMovements, setAllowOfflineMovements] = useState(true);
  const [allowCrossUnitTransfers, setAllowCrossUnitTransfers] = useState(false);
  const [allowCsvExport, setAllowCsvExport] = useState(false);
  const [allowPiiView, setAllowPiiView] = useState(true);
  const [requireDualCheckAbate, setRequireDualCheckAbate] = useState(true);
  const [maxAssignableRole, setMaxAssignableRole] = useState<RoleCode>('ADMIN_MUNICIPAL');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const filteredUnits = useMemo(
    () => units.filter((u) => matchesUnitFilter(u, unitFilter)),
    [unitFilter, units]
  );

  const applyPresetLevel = (nextLevel: SecurityLevel) => {
    const meta = SECURITY_LEVEL_META[nextLevel];
    setLevel(nextLevel);
    setAllowOfflineMovements(meta.allowOfflineMovements);
    setAllowCrossUnitTransfers(meta.allowCrossUnitTransfers);
    setAllowCsvExport(meta.allowCsvExport);
    setAllowPiiView(meta.allowPiiView);
    setRequireDualCheckAbate(meta.requireDualCheckAbate);
    setMaxAssignableRole(meta.maxAssignableRole);
  };

  const loadExistingPolicyIntoEditor = (p: SecurityPolicy) => {
    setTargetType(p.targetType);
    if (p.targetType === 'PROVINCE') {
      setTargetProvinceId(p.provinceId);
    } else {
      setTargetUnitId(p.targetId);
    }
    setLevel(p.level);
    setLockdown(p.lockdown);
    setLockdownReason(p.lockdownReason);
    setAllowOfflineMovements(p.allowOfflineMovements);
    setAllowCrossUnitTransfers(p.allowCrossUnitTransfers);
    setAllowCsvExport(p.allowCsvExport);
    setAllowPiiView(p.allowPiiView);
    setRequireDualCheckAbate(p.requireDualCheckAbate);
    setMaxAssignableRole(p.maxAssignableRole);
    setNotice(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);

    let resolvedTargetId = targetProvinceId as string;
    let resolvedTargetName = `Província ${getProvinceById(targetProvinceId, sourceProvinces)?.name ?? targetProvinceId}`;
    let resolvedProvinceId: ProvinceId = targetProvinceId;

    if (targetType === 'UNIT') {
      const unit = unitMap.get(targetUnitId);
      if (!unit) {
        onError('Seleccione uma unidade válida.');
        return;
      }
      resolvedTargetId = unit.id;
      resolvedTargetName = formatUnitOptionLabel(unit);
      resolvedProvinceId = unit.provinceId;
    }

    setSubmitting(true);
    try {
      await repos.policies.upsertPolicy(
        {
          targetType,
          targetId: resolvedTargetId,
          targetName: resolvedTargetName,
          provinceId: resolvedProvinceId,
          level,
          lockdown,
          lockdownReason,
          allowOfflineMovements,
          allowCrossUnitTransfers,
          allowCsvExport,
          allowPiiView,
          requireDualCheckAbate,
          maxAssignableRole,
        },
        actor
      );
      setNotice(`Política aplicada em tempo real a "${resolvedTargetName}".`);
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickUnlock = async (p: SecurityPolicy) => {
    const meta = SECURITY_LEVEL_META[2];
    try {
      await repos.policies.upsertPolicy(
        {
          targetType: p.targetType,
          targetId: p.targetId,
          targetName: p.targetName,
          provinceId: p.provinceId,
          level: 2,
          lockdown: false,
          lockdownReason: '',
          allowOfflineMovements: meta.allowOfflineMovements,
          allowCrossUnitTransfers: meta.allowCrossUnitTransfers,
          allowCsvExport: meta.allowCsvExport,
          allowPiiView: meta.allowPiiView,
          requireDualCheckAbate: true,
          maxAssignableRole: meta.maxAssignableRole,
        },
        actor
      );
      setNotice(`Lockdown levantado em "${p.targetName}" (reposto para Nível 2 Operacional).`);
    } catch (err) {
      onError(err);
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Editor de Política Sectorial */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4"
        >
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-[#13233D] flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#13294B]" aria-hidden="true" />
              Atribuir Política Dinâmica de Sector
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Acesso efectivo = Perfil + Competência Territorial + Política do Sector + Estado da
              Conta. O nível nunca eleva o perfil base.
            </p>
          </div>

          {notice && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {notice}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Âmbito Alvo</label>
              <select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as PolicyScopeType)}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
              >
                <option value="PROVINCE">Província (Toda a Jurisdição)</option>
                <option value="UNIT">Unidade Específica (Sobrepõe Província)</option>
              </select>
            </div>

            {targetType === 'PROVINCE' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Província</label>
                <select
                  value={targetProvinceId}
                  onChange={(e) => setTargetProvinceId(e.target.value as ProvinceId)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  {sourceProvinces.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Unidade</label>
                {units.length > 5 && (
                  <input
                    type="text"
                    value={unitFilter}
                    onChange={(e) => setUnitFilter(e.target.value)}
                    placeholder="Filtrar por código ou nome..."
                    className="w-full min-h-[34px] rounded-lg border border-slate-200 px-2.5 text-xs mb-1.5"
                  />
                )}
                <select
                  value={targetUnitId}
                  onChange={(e) => setTargetUnitId(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  {filteredUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {formatUnitOptionLabel(u)} · {u.provincia}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 4 Níveis Dinâmicos */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#13233D]">
              Nível de Segurança Sectorial (1 a 4)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SECURITY_LEVELS.map((lvl) => {
                const meta = SECURITY_LEVEL_META[lvl];
                const selected = level === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => applyPresetLevel(lvl)}
                    className={`text-left rounded-lg border p-2.5 transition-colors ${
                      selected
                        ? 'border-[#13294B] bg-[#EFF5FB]'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#13233D]">Nível {lvl}</span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        {meta.badgeText}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-1 line-clamp-2">{meta.summary}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Parâmetros Granulares */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2 text-xs">
            <div className="font-semibold text-[#13233D]">Controlos Aplicados em Tempo Real</div>
            <label className="flex items-center justify-between gap-2 py-1">
              <span>Permitir modo offline / fila local</span>
              <input
                type="checkbox"
                checked={allowOfflineMovements}
                disabled={lockdown || level === 1}
                onChange={(e) => setAllowOfflineMovements(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-2 py-1">
              <span>Autorizar transferências entre unidades</span>
              <input
                type="checkbox"
                checked={allowCrossUnitTransfers}
                disabled={lockdown || level < 2}
                onChange={(e) => setAllowCrossUnitTransfers(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-2 py-1">
              <span>Autorizar exportação CSV auditada</span>
              <input
                type="checkbox"
                checked={allowCsvExport}
                disabled={lockdown || level === 1}
                onChange={(e) => setAllowCsvExport(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-2 py-1">
              <span>Visibilidade operacional de PII (excepto Auditores)</span>
              <input
                type="checkbox"
                checked={allowPiiView}
                disabled={lockdown || level === 1}
                onChange={(e) => setAllowPiiView(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-2 py-1">
              <span>Exigir dupla referência documental no Abate (Nível 4)</span>
              <input
                type="checkbox"
                checked={level === 4 ? true : requireDualCheckAbate}
                disabled={level === 4}
                onChange={(e) => setRequireDualCheckAbate(e.target.checked)}
              />
            </label>
            <div className="pt-1 flex items-center justify-between gap-2">
              <span>Tecto máximo de atribuição local:</span>
              <select
                value={maxAssignableRole}
                onChange={(e) => setMaxAssignableRole(e.target.value as RoleCode)}
                className="min-h-[34px] rounded border border-slate-300 bg-white px-2 text-xs"
              >
                {ASSIGNABLE_CEILING_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Lockdown de Emergência */}
          <div
            className={`rounded-lg border p-3 space-y-2 ${
              lockdown ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-white'
            }`}
          >
            <label className="flex items-center justify-between gap-2 text-xs font-bold text-rose-900 cursor-pointer">
              <span className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                <span>Activar Lockdown de Emergência (Bloqueio Total de Escritas)</span>
              </span>
              <input
                type="checkbox"
                checked={lockdown}
                onChange={(e) => setLockdown(e.target.checked)}
              />
            </label>
            {lockdown && (
              <input
                type="text"
                required
                minLength={3}
                value={lockdownReason}
                onChange={(e) => setLockdownReason(e.target.value)}
                placeholder="Motivo formal obrigatório para auditoria do lockdown..."
                className="w-full min-h-[40px] rounded-lg border border-rose-300 bg-white px-3 text-xs"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-lg bg-[#13294B] hover:bg-[#1B3966] text-white text-sm font-semibold disabled:opacity-50"
          >
            {submitting ? 'A aplicar política...' : 'Guardar e Propagar Política'}
          </button>
        </form>

        {/* Lista de Políticas Activas */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[#13233D]">
              Políticas Sectoriais Configuradas ({securityPolicies.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Qualquer alteração aqui propaga imediatamente via Firestore para as interfaces
              operacionais e regras de segurança.
            </p>
          </div>

          {securityPolicies.some((p) => p.invalidPolicy) && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900">
              Atenção: existem políticas corrompidas ou inválidas. Esses sectores encontram-se em contenção fail-closed até correcção.
            </div>
          )}

          {securityPolicies.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Sem políticas personalizadas. Por omissão fail-closed, os sectores operam em Nível 2
              (transferências entre unidades, abates e exportação CSV bloqueados).
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {securityPolicies.map((p) => (
                <div key={p.id} className="py-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#13233D] truncate">
                        {p.targetName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {p.targetType === 'PROVINCE' ? 'Província' : 'Unidade'} · Nível {p.level} (
                        {SECURITY_LEVEL_META[p.level].badgeText})
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {p.invalidPolicy && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                          INVÁLIDA · FAIL-CLOSED
                        </span>
                      )}
                      {p.lockdown && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                          LOCKDOWN
                        </span>
                      )}
                      <SyncBadge status={p.syncMeta.syncStatus} />
                    </div>
                  </div>

                  {p.invalidPolicy && p.invalidReason && (
                    <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded">
                      {p.invalidReason}
                    </div>
                  )}

                  {p.lockdown && p.lockdownReason && (
                    <div className="text-xs text-rose-700 bg-rose-50 px-2.5 py-1.5 rounded">
                      {p.lockdownReason}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      Transf.: {p.allowCrossUnitTransfers ? 'Sim' : 'Não'} · Offline:{' '}
                      {p.allowOfflineMovements ? 'Sim' : 'Não'} · CSV:{' '}
                      {p.allowCsvExport ? 'Sim' : 'Não'} · PII: {p.allowPiiView ? 'Sim' : 'Sigilo'}
                    </span>
                    <div className="flex items-center gap-2">
                      {p.lockdown && (
                        <button
                          type="button"
                          onClick={() => void handleQuickUnlock(p)}
                          className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                        >
                          <Unlock className="h-3 w-3" aria-hidden="true" />
                          <span>Desbloquear</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => loadExistingPolicyIntoEditor(p)}
                        className="font-semibold text-[#13294B] hover:underline"
                      >
                        Editar
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
