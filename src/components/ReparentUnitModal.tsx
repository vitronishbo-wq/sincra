import { GitBranch, ShieldAlert, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { getProvinceById } from '../data/angolaGeography';
import { getRepositories } from '../services/repositories';
import {
  UNIT_TYPE_LABELS,
  type ActorContext,
  type Commune,
  type Municipality,
  type Province,
  type Unit,
} from '../types';
import { isUnitWithinScope } from '../utils/permissions';
import { formatUnitOptionLabel, getUnitCode } from '../utils/unitCode';
import { UnitInlinePicker } from './UnitInlinePicker';
import {
  getAllowedParentTypesForUnitType,
  hasActiveEsquadraInMunicipality,
  inferDefaultBranchType,
  isDualAnchoredUnitType,
  planSubtreeReparent,
} from '../utils/unitTopology';

interface ReparentUnitModalProps {
  unit: Unit | null;
  units: Unit[];
  provinces: readonly Province[];
  municipalities: Municipality[];
  communes: Commune[];
  actor: ActorContext;
  restrictToScope?: boolean;
  onClose: () => void;
  onSuccess: (updatedCount: number) => void;
  onError: (err: unknown) => void;
}

export function ReparentUnitModal({
  unit,
  units,
  provinces,
  municipalities,
  communes,
  actor,
  restrictToScope = false,
  onClose,
  onSuccess,
  onError,
}: ReparentUnitModalProps) {
  const repos = getRepositories();
  const [newParentId, setNewParentId] = useState<string>(unit?.unidadeSuperiorId ?? '');
  const [newJurisdictionCommandId, setNewJurisdictionCommandId] = useState<string>(
    unit?.jurisdictionCommandId ?? unit?.delegacaoMunicipalId ?? ''
  );
  const [submitting, setSubmitting] = useState(false);

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const munMap = useMemo(() => new Map(municipalities.map((m) => [m.id, m.name])), [municipalities]);

  const effectiveBranch = unit ? inferDefaultBranchType(unit.tipoUnidade, unit.branchType) : 'OUTRO';
  const dualAnchored = unit ? isDualAnchoredUnitType(unit.tipoUnidade) : false;

  const candidateParents = useMemo(() => {
    if (!unit) return [];
    const allowedTypes = getAllowedParentTypesForUnitType(unit.tipoUnidade);
    return units.filter((u) => {
      if (u.id === unit.id || u.ancestorIds.includes(unit.id)) return false;
      if (restrictToScope && !isUnitWithinScope(u, actor)) return false;
      if (!allowedTypes.includes(u.tipoUnidade)) return false;

      if (
        dualAnchored &&
        u.tipoUnidade === 'DIRECCAO_PROVINCIAL' &&
        u.branchType &&
        u.branchType !== 'DELEGACAO_MININT' &&
        u.branchType !== effectiveBranch
      ) {
        return false;
      }

      if (unit.tipoUnidade === 'POSTO_POLICIAL' && u.tipoUnidade === 'COMANDO_MUNICIPAL') {
        if (!u.municipalityId) return false;
        if (hasActiveEsquadraInMunicipality(u.municipalityId, units, unit.id)) {
          return false;
        }
      }

      return true;
    });
  }, [actor, dualAnchored, effectiveBranch, restrictToScope, unit, units]);

  const selectedParent = useMemo(
    () => (newParentId ? unitMap.get(newParentId) ?? null : null),
    [newParentId, unitMap]
  );

  const effectiveJurId =
    selectedParent?.tipoUnidade === 'COMANDO_MUNICIPAL'
      ? selectedParent.id
      : dualAnchored
        ? newJurisdictionCommandId || null
        : undefined;

  const candidateJurisdictionCommands = useMemo(() => {
    if (!unit || !dualAnchored) return [];
    return units.filter((u) => {
      if (u.tipoUnidade !== 'COMANDO_MUNICIPAL' || u.estado === 'Inativa') return false;
      if (restrictToScope && !isUnitWithinScope(u, actor)) return false;
      if (selectedParent && u.provinceId !== selectedParent.provinceId) return false;
      return true;
    });
  }, [actor, dualAnchored, restrictToScope, selectedParent, unit, units]);

  const planPreview = useMemo(() => {
    if (!unit) return null;
    try {
      const plan = planSubtreeReparent({
        unitId: unit.id,
        newParentId: newParentId || null,
        allUnits: units,
        newJurisdictionCommandId: effectiveJurId,
        provinces,
        municipalities,
        communes,
      });
      return { ok: true as const, plan };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [communes, effectiveJurId, municipalities, newParentId, provinces, unit, units]);

  if (!unit) return null;

  const allowRootOption =
    unit.tipoUnidade === 'COMANDO_PROVINCIAL' &&
    actor.scopeMode === 'NATIONAL' &&
    !restrictToScope;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!planPreview || !planPreview.ok) {
      onError(planPreview?.error ?? 'Configuração de reorganização inválida.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await repos.units.reparentUnitSubtree(unit.id, newParentId || null, actor, {
        newJurisdictionCommandId: effectiveJurId ?? null,
      });
      onSuccess(res.updatedUnits);
      onClose();
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5 max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-[#13233D] flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-[#13294B]" aria-hidden="true" />
              Reorganizar Subárvore Orgânica
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {formatUnitOptionLabel(unit)} · {UNIT_TYPE_LABELS[unit.tipoUnidade]}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Código orgânico histórico <span className="font-mono font-semibold text-[#13233D]">[{getUnitCode(unit)}]</span> é preservado após reorganização.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nova Unidade Superior (Subordinação Orgânica)
            </label>
            <UnitInlinePicker
              value={newParentId}
              onChange={(nextId) => {
                setNewParentId(nextId);
                const nextParent = nextId ? unitMap.get(nextId) : null;
                if (nextParent?.tipoUnidade === 'COMANDO_MUNICIPAL') {
                  setNewJurisdictionCommandId(nextParent.id);
                }
              }}
              units={candidateParents}
              allUnits={units}
              provinces={provinces}
              municipalities={municipalities}
              emptyOption={{
                value: '',
                label: allowRootOption
                  ? 'Sem superior (Raiz Provincial)'
                  : 'Seleccione o novo superior orgânico...',
              }}
              ariaLabel="Nova Unidade Superior"
              formatOptionSubtitle={(p) => UNIT_TYPE_LABELS[p.tipoUnidade]}
            />
          </div>

          {dualAnchored && selectedParent?.tipoUnidade !== 'COMANDO_MUNICIPAL' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Âncora Operacional Territorial (Delegação / Comando Municipal)
              </label>
              <UnitInlinePicker
                value={newJurisdictionCommandId}
                onChange={setNewJurisdictionCommandId}
                units={candidateJurisdictionCommands}
                allUnits={units}
                provinces={provinces}
                municipalities={municipalities}
                emptyOption={{
                  value: '',
                  label: 'Seleccione a Delegação / Comando Municipal...',
                }}
                ariaLabel="Âncora Operacional Territorial"
                formatOptionSubtitle={(cmd) =>
                  cmd.municipalityId ? munMap.get(cmd.municipalityId) ?? cmd.municipalityId : cmd.provincia
                }
              />
            </div>
          )}

          {planPreview?.ok ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 space-y-1">
              <div className="font-semibold">
                Impacto Atómico Previsto: {planPreview.plan.affectedUnits.length} unidade(s)
              </div>
              <div>
                • Unidade raiz +{' '}
                <strong>{Math.max(0, planPreview.plan.affectedUnits.length - 1)}</strong>{' '}
                descendente(s) serão recalculados na mesma transacção.
              </div>
              <div>
                • Nova província herdada:{' '}
                <strong>
                  {getProvinceById(planPreview.plan.affectedUnits[0].next.provinceId, provinces)
                    ?.name ?? planPreview.plan.affectedUnits[0].next.provincia}
                </strong>
                {planPreview.plan.affectedUnits[0].next.municipalityId && (
                  <>
                    {' '}
                    · Município:{' '}
                    <strong>
                      {munMap.get(planPreview.plan.affectedUnits[0].next.municipalityId) ??
                        planPreview.plan.affectedUnits[0].next.municipalityId}
                    </strong>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{planPreview?.error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg border border-slate-300 px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !planPreview?.ok}
              className="min-h-[42px] rounded-lg bg-[#13294B] px-4 text-xs font-semibold text-white hover:bg-[#1B3966] disabled:opacity-50"
            >
              {submitting ? 'A reorganizar...' : 'Aplicar Reorganização Atómica'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
