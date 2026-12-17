import { ShieldAlert, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { getRepositories } from '../services/repositories';
import {
  BRANCH_TYPE_LABELS,
  INCIDENT_CATEGORIES,
  INCIDENT_CATEGORY_LABELS,
  INCIDENT_SEVERITIES,
  type ActorContext,
  type Asset,
  type IncidentCategory,
  type IncidentSeverity,
  type Unit,
} from '../types';
import { isAuditorRole } from '../utils/masking';
import { isUnitWithinScope } from '../utils/permissions';
import { formatUnitOptionLabel, matchesUnitFilter } from '../utils/unitCode';
import { inferDefaultBranchType } from '../utils/unitTopology';

interface ReportIncidentModalProps {
  open: boolean;
  actor: ActorContext;
  units: Unit[];
  assets: Asset[];
  onClose: () => void;
  onSuccess: () => void;
  onError: (err: unknown) => void;
}

export function ReportIncidentModal({
  open,
  actor,
  units,
  assets,
  onClose,
  onSuccess,
  onError,
}: ReportIncidentModalProps) {
  const repos = getRepositories();
  const scopedUnits = useMemo(
    () => units.filter((u) => isUnitWithinScope(u, actor)),
    [actor, units]
  );
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState<IncidentCategory>('EXTRAVIO');
  const [severidade, setSeveridade] = useState<IncidentSeverity>('ALTA');
  const [unidadeId, setUnidadeId] = useState(actor.unidadeId);
  const [unitFilter, setUnitFilter] = useState('');
  const [assetId, setAssetId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const unitChoices = useMemo(() => {
    const base = scopedUnits.length > 0 ? scopedUnits : units;
    if (!unitFilter.trim()) return base;
    return base.filter((u) => u.id === unidadeId || matchesUnitFilter(u, unitFilter));
  }, [scopedUnits, unitFilter, unidadeId, units]);

  const selectedUnit = useMemo(
    () => scopedUnits.find((u) => u.id === unidadeId) ?? unitMap.get(unidadeId) ?? null,
    [scopedUnits, unidadeId, unitMap]
  );

  const routingPreview = useMemo(() => {
    if (!selectedUnit || (categoria !== 'EXTRAVIO' && categoria !== 'ROUBO')) return null;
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

    return {
      primaryUnit,
      technicalUnit,
      branchType,
    };
  }, [categoria, selectedUnit, unitMap, units]);

  if (!open || isAuditorRole(actor.role)) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const targetUnit =
      scopedUnits.find((u) => u.id === unidadeId) ??
      units.find((u) => u.id === unidadeId) ??
      null;
    if (!targetUnit) {
      onError('Seleccione uma unidade válida para registar a ocorrência.');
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
          triggeredLockdown: false,
        },
        actor,
        targetUnit
      );
      setTitulo('');
      setDescricao('');
      setAssetId('');
      onSuccess();
      onClose();
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="text-base font-bold text-[#13233D] flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-600" aria-hidden="true" />
            Reportar Ocorrência Crítica
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2.5 text-xs text-slate-600">
          O reporte é encaminhado directamente para a Sala de Situação da Administração Central com
          registo imutável de auditoria (permitido mesmo em Contenção ou Lockdown).
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-3.5 space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Título</label>
            <input
              type="text"
              required
              minLength={3}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ex.: Extravio detectado na conferência de turno"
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
            {actor.scopeMode !== 'EXACT' && (scopedUnits.length > 5 || units.length > 5) && (
              <input
                type="search"
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                placeholder="Filtrar por código orgânico ou nome..."
                className="w-full min-h-[36px] rounded-lg border border-slate-200 px-2.5 text-xs mb-1.5"
              />
            )}
            <select
              value={unidadeId}
              disabled={actor.scopeMode === 'EXACT'}
              onChange={(e) => setUnidadeId(e.target.value)}
              className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white disabled:bg-slate-50"
            >
              {unitChoices.map((u) => (
                <option key={u.id} value={u.id}>
                  {formatUnitOptionLabel(u)} · {u.provincia}
                </option>
              ))}
            </select>
          </div>

          {routingPreview && (
            <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-2.5 text-[11px] text-sky-950 space-y-1">
              <div className="font-semibold">
                Encaminhamento Orgânico Automático (Dec. Exec. n.º 487/18)
              </div>
              <div>
                <strong>1.ª Diligência (Territorial):</strong> {formatUnitOptionLabel(routingPreview.primaryUnit)}
              </div>
              <div>
                <strong>Conhecimento Técnico (Só-leitura · {BRANCH_TYPE_LABELS[routingPreview.branchType]}):</strong>{' '}
                {routingPreview.technicalUnit
                  ? formatUnitOptionLabel(routingPreview.technicalUnit)
                  : 'Pendente — Direcção Provincial da especialidade não registada'}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Bem Associado (Opcional)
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
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Descrição da Ocorrência
            </label>
            <textarea
              required
              minLength={3}
              rows={3}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Descreva factos, circunstâncias e medidas tomadas..."
              className="w-full rounded-lg border border-slate-300 p-3 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-white text-sm font-semibold hover:bg-[#1B3966] disabled:opacity-50"
          >
            {submitting ? 'A submeter...' : 'Enviar Ocorrência à Administração Central'}
          </button>
        </form>
      </div>
    </div>
  );
}
