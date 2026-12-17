import { AlertTriangle, Lock, Plus, ShieldAlert, Unlock, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../../components/SyncBadge';
import { OFFICIAL_PROVINCES_SEED, getProvinceById } from '../../data/angolaGeography';
import { getRepositories } from '../../services/repositories';
import {
  BRANCH_TYPE_LABELS,
  INCIDENT_CATEGORIES,
  INCIDENT_CATEGORY_LABELS,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  SECURITY_LEVEL_META,
  type ActorContext,
  type Asset,
  type IncidentCategory,
  type IncidentRouting,
  type IncidentSeverity,
  type IncidentStatus,
  type Province,
  type SecurityIncident,
  type SecurityPolicy,
  type Unit,
} from '../../types';
import { inferDefaultBranchType } from '../../utils/unitTopology';
import { formatUnitOptionLabel, matchesUnitFilter } from '../../utils/unitCode';

interface CentralIncidentsPageProps {
  actor: ActorContext;
  units: Unit[];
  provinces?: Province[];
  assets: Asset[];
  incidents: SecurityIncident[];
  incidentRoutings?: IncidentRouting[];
  securityPolicies: SecurityPolicy[];
  onError: (err: unknown) => void;
}

export function CentralIncidentsPage({
  actor,
  units,
  provinces,
  assets,
  incidents,
  incidentRoutings = [],
  securityPolicies,
  onError,
}: CentralIncidentsPageProps) {
  const repos = getRepositories();
  const sourceProvinces = useMemo(
    () => (provinces && provinces.length > 0 ? provinces : OFFICIAL_PROVINCES_SEED),
    [provinces]
  );
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const routingMap = useMemo(
    () => new Map(incidentRoutings.map((r) => [r.incidentId, r])),
    [incidentRoutings]
  );
  const lockedPolicies = useMemo(
    () => securityPolicies.filter((p) => p.lockdown),
    [securityPolicies]
  );
  const missingAssets = useMemo(() => assets.filter((a) => a.estado === 'Extraviado'), [assets]);

  const [statusFilter, setStatusFilter] = useState<IncidentStatus | 'ALL'>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [resolving, setResolving] = useState<SecurityIncident | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Novo Incidente / Bloqueio
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState<IncidentCategory>('EXTRAVIO');
  const [severidade, setSeveridade] = useState<IncidentSeverity>('ALTA');
  const [unidadeId, setUnidadeId] = useState(units[0]?.id ?? actor.unidadeId);
  const [unitFilter, setUnitFilter] = useState('');
  const [assetId, setAssetId] = useState('');
  const [triggerLockdown, setTriggerLockdown] = useState(false);

  const filteredModalUnits = useMemo(
    () => units.filter((u) => matchesUnitFilter(u, unitFilter)),
    [unitFilter, units]
  );

  // Resolução
  const [nextEstado, setNextEstado] = useState<IncidentStatus>('EM_CONTENCAO');
  const [nextSeveridade, setNextSeveridade] = useState<IncidentSeverity>('ALTA');
  const [resolucaoNotas, setResolucaoNotas] = useState('');

  const createRoutingPreview = useMemo(() => {
    if (categoria !== 'EXTRAVIO' && categoria !== 'ROUBO') return null;
    const selectedUnit = unitMap.get(unidadeId);
    if (!selectedUnit) return null;
    const primaryId =
      selectedUnit.delegacaoMunicipalId ??
      selectedUnit.jurisdictionCommandId ??
      (selectedUnit.tipoUnidade === 'COMANDO_MUNICIPAL'
        ? selectedUnit.id
        : selectedUnit.tipoUnidade === 'ESQUADRA' && selectedUnit.unidadeSuperiorId
          ? selectedUnit.unidadeSuperiorId
          : selectedUnit.id);
    const primaryUnit = unitMap.get(primaryId) ?? selectedUnit;
    const branchType = inferDefaultBranchType(selectedUnit.tipoUnidade, selectedUnit.branchType);
    const technicalUnit =
      units.find(
        (u) =>
          u.provinceId === selectedUnit.provinceId &&
          u.tipoUnidade === 'DIRECCAO_PROVINCIAL' &&
          u.estado === 'Ativa' &&
          u.branchType === branchType
      ) ?? null;
    return { primaryUnit, technicalUnit, branchType };
  }, [categoria, unitMap, unidadeId, units]);

  const filtered = useMemo(
    () => incidents.filter((i) => statusFilter === 'ALL' || i.estado === statusFilter),
    [incidents, statusFilter]
  );

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const targetUnit = unitMap.get(unidadeId);
    if (!targetUnit) {
      onError('Unidade inválida.');
      return;
    }

    setSubmitting(true);
    try {
      await repos.incidents.create(
        {
          titulo,
          descricao,
          categoria,
          severidade,
          unidadeId: targetUnit.id,
          assetId: assetId || null,
          triggeredLockdown: triggerLockdown,
        },
        actor,
        targetUnit
      );

      if (triggerLockdown) {
        await repos.policies.upsertPolicy(
          {
            targetType: 'UNIT',
            targetId: targetUnit.id,
            targetName: formatUnitOptionLabel(targetUnit),
            provinceId: targetUnit.provinceId,
            level: 1,
            lockdown: true,
            lockdownReason: `Incidente [${severidade}]: ${titulo.trim()}`,
            allowOfflineMovements: false,
            allowCrossUnitTransfers: false,
            allowCsvExport: false,
            allowPiiView: false,
            requireDualCheckAbate: true,
            maxAssignableRole: 'OPERADOR',
          },
          actor
        );
      }

      setCreateOpen(false);
      setTitulo('');
      setDescricao('');
      setAssetId('');
      setTriggerLockdown(false);
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const openResolveModal = (inc: SecurityIncident) => {
    setResolving(inc);
    setNextEstado(inc.estado === 'ABERTO' ? 'EM_CONTENCAO' : inc.estado);
    setNextSeveridade(inc.severidade);
    setResolucaoNotas(inc.resolucaoNotas);
  };

  const handleUpdateIncident = async (e: FormEvent) => {
    e.preventDefault();
    if (!resolving) return;
    setSubmitting(true);
    try {
      await repos.incidents.update(
        {
          id: resolving.id,
          estado: nextEstado,
          severidade: nextSeveridade,
          triggeredLockdown: resolving.triggeredLockdown,
          resolucaoNotas,
        },
        actor,
        unitMap.get(resolving.unidadeId) ?? null
      );
      setResolving(null);
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlockPolicy = async (p: SecurityPolicy) => {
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
    } catch (err) {
      onError(err);
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Secção de Lockdowns Activos */}
      <div className="rounded-xl border border-rose-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-rose-900 flex items-center gap-1.5">
              <Lock className="h-4 w-4 text-rose-600" aria-hidden="true" />
              Sectores em Lockdown de Emergência ({lockedPolicies.length})
            </h2>
            <p className="text-xs text-slate-500">
              Bloqueio total aplicado nas regras do Firestore para contas operacionais.
            </p>
          </div>
        </div>

        {lockedPolicies.length === 0 ? (
          <div className="text-xs text-slate-500 py-2">
            Nenhum sector em Lockdown neste momento.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {lockedPolicies.map((p) => (
              <div
                key={p.id}
                className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="text-xs font-bold text-rose-950">{p.targetName}</div>
                  <div className="text-[11px] text-rose-800 mt-0.5">{p.lockdownReason}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleUnlockPolicy(p)}
                  className="min-h-[36px] rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Levantar Lockdown</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Barra de Controlo de Incidentes */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar Estado do Incidente"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as IncidentStatus | 'ALL')}
            className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm bg-white"
          >
            <option value="ALL">Todos os Estados ({incidents.length})</option>
            {INCIDENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {missingAssets.length > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              {missingAssets.length} bem(ns) marcado(s) como Extraviado
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg bg-[#13294B] px-4 text-sm font-medium text-white hover:bg-[#1B3966]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Registar Incidente / Bloqueio</span>
        </button>
      </div>

      {/* Lista de Incidentes */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Sem incidentes registados neste filtro.
          </div>
        ) : (
          filtered.map((inc) => {
            const unit = unitMap.get(inc.unidadeId);
            const provName = getProvinceById(inc.provinceId, sourceProvinces)?.name ?? inc.provinceId;
            const routing = routingMap.get(inc.id);
            const primaryDilId = inc.primaryDiligenceUnitId ?? routing?.primaryDiligenceUnitId ?? null;
            const techUnitId =
              inc.technicalKnowledgeUnitId ?? routing?.technicalKnowledgeUnitId ?? null;
            const techStatus =
              inc.technicalKnowledgeStatus ?? routing?.technicalKnowledgeStatus;

            return (
              <div
                key={inc.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        inc.severidade === 'CRITICA'
                          ? 'bg-rose-100 text-rose-800'
                          : inc.severidade === 'ALTA'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {inc.severidade}
                    </span>
                    <span className="text-xs font-mono font-semibold text-slate-600">
                      {inc.estado}
                    </span>
                    {inc.triggeredLockdown && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-700 text-white text-[10px] font-bold">
                        LOCKDOWN
                      </span>
                    )}
                    {techStatus === 'ENCAMINHADO' && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-semibold">
                        ENCAMINHADO
                      </span>
                    )}
                    {techStatus === 'PENDENTE_DIRECCAO' && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                        PENDENTE DIRECÇÃO
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-[#13233D]">{inc.titulo}</div>
                  <div className="text-xs text-slate-600">{inc.descricao}</div>
                  <div className="text-[11px] text-slate-500">
                    {unit ? formatUnitOptionLabel(unit) : inc.unidadeId} ({provName}) ·{' '}
                    {INCIDENT_CATEGORY_LABELS[inc.categoria]} · Reportado por {inc.reportedByNome}
                  </div>
                  {(primaryDilId || techStatus === 'PENDENTE_DIRECCAO' || techStatus === 'ENCAMINHADO') && (
                    <div className="text-[11px] text-sky-900 bg-sky-50/70 border border-sky-100 rounded px-2 py-1 mt-1 space-y-0.5">
                      {primaryDilId && (
                        <div>
                          <strong>1.ª Diligência:</strong>{' '}
                          {unitMap.get(primaryDilId)
                            ? formatUnitOptionLabel(unitMap.get(primaryDilId))
                            : primaryDilId}
                        </div>
                      )}
                      <div>
                        <strong>Conhecimento Técnico (Só-leitura):</strong>{' '}
                        {techUnitId
                          ? unitMap.get(techUnitId)
                            ? formatUnitOptionLabel(unitMap.get(techUnitId))
                            : techUnitId
                          : 'Pendente — Direcção Provincial da especialidade não registada'}
                      </div>
                    </div>
                  )}
                  {inc.resolucaoNotas && (
                    <div className="text-xs text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded mt-1">
                      Nota Central: {inc.resolucaoNotas}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <SyncBadge status={inc.syncMeta.syncStatus} />
                  <button
                    type="button"
                    onClick={() => openResolveModal(inc)}
                    className="min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs font-semibold text-[#13233D] hover:bg-slate-50"
                  >
                    Gerir / Resolver
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal Criar Incidente */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#13233D] flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-rose-600" aria-hidden="true" />
                Registar Incidente Crítico
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreate(e)} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Título</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ex.: Divergência grave no Paiol Provincial"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Categoria</label>
                  <select
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value as IncidentCategory)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {INCIDENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {INCIDENT_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Severidade</label>
                  <select
                    value={severidade}
                    onChange={(e) => setSeveridade(e.target.value as IncidentSeverity)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {INCIDENT_SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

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
                  value={unidadeId}
                  onChange={(e) => setUnidadeId(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  {filteredModalUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {formatUnitOptionLabel(u)} · {u.provincia}
                    </option>
                  ))}
                </select>
              </div>

              {createRoutingPreview && (
                <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-2.5 text-[11px] text-sky-950 space-y-1">
                  <div className="font-semibold">Encaminhamento Orgânico Automático</div>
                  <div>
                    <strong>1.ª Diligência:</strong>{' '}
                    {formatUnitOptionLabel(createRoutingPreview.primaryUnit)}
                  </div>
                  <div>
                    <strong>Conhecimento Técnico ({BRANCH_TYPE_LABELS[createRoutingPreview.branchType]}):</strong>{' '}
                    {createRoutingPreview.technicalUnit
                      ? formatUnitOptionLabel(createRoutingPreview.technicalUnit)
                      : 'Pendente — Direcção Provincial da especialidade não registada'}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Bem Relacionado (Opcional)
                </label>
                <select
                  value={assetId}
                  onChange={(e) => setAssetId(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  <option value="">Nenhum bem específico</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.numeroSerie} — {a.marca} {a.modelo} ({a.estado})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Descrição</label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-900">
                <input
                  type="checkbox"
                  checked={triggerLockdown}
                  onChange={(e) => setTriggerLockdown(e.target.checked)}
                />
                <span>Aplicar Lockdown de emergência imediatamente nesta unidade</span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-white text-sm font-semibold hover:bg-[#1B3966] disabled:opacity-50"
              >
                {submitting ? 'A registar...' : 'Registar Incidente'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Gerir / Resolver Incidente */}
      {resolving && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#13233D]">Tratar Incidente</h2>
              <button
                type="button"
                onClick={() => setResolving(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleUpdateIncident(e)} className="mt-4 space-y-3">
              <div className="text-xs font-semibold text-[#13233D]">{resolving.titulo}</div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
                  <select
                    value={nextEstado}
                    onChange={(e) => setNextEstado(e.target.value as IncidentStatus)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {INCIDENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Severidade
                  </label>
                  <select
                    value={nextSeveridade}
                    onChange={(e) => setNextSeveridade(e.target.value as IncidentSeverity)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {INCIDENT_SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Parecer / Resolução Central
                </label>
                <textarea
                  rows={3}
                  value={resolucaoNotas}
                  onChange={(e) => setResolucaoNotas(e.target.value)}
                  placeholder="Descreva as medidas de contenção ou conclusão da sindicância..."
                  className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-white text-sm font-semibold hover:bg-[#1B3966] disabled:opacity-50"
              >
                {submitting ? 'A actualizar...' : 'Guardar Despacho Central'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
