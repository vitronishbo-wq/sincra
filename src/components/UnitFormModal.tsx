import { Building2, ChevronDown, ChevronUp, ShieldAlert, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from './SyncBadge';
import { TerritorySelector } from './TerritorySelector';
import { UnitInlinePicker } from './UnitInlinePicker';
import { getRepositories } from '../services/repositories';
import {
  BRANCH_TYPES,
  BRANCH_TYPE_LABELS,
  UNIT_STATUSES,
  UNIT_TYPES,
  UNIT_TYPE_LABELS,
  type ActorContext,
  type BranchType,
  type Commune,
  type CoordinateVerification,
  type Municipality,
  type Province,
  type ProvinceId,
  type Unit,
  type UnitStatus,
  type UnitType,
} from '../types';
import { isUnitWithinScope } from '../utils/permissions';
import { isValidAngolaCoordinates } from '../utils/provinceGeometry';
import {
  generateOrganicUnitCode,
  isValidUnitCode,
  normalizeUnitCode,
} from '../utils/unitCode';
import {
  deriveUnitFormTerritory,
  getActiveEsquadrasInMunicipality,
  getAllowedParentTypesForUnitType,
  hasActiveEsquadraInMunicipality,
  inferDefaultBranchType,
  isDualAnchoredUnitType,
  resolveAndValidateUnitTopology,
} from '../utils/unitTopology';

interface UnitFormModalProps {
  open: boolean;
  editing: Unit | null;
  actor: ActorContext;
  units: Unit[];
  provinces: readonly Province[];
  municipalities: Municipality[];
  communes: Commune[];
  allowedProvinceIds: ProvinceId[] | 'ALL';
  defaultProvinceId: ProvinceId;
  restrictToActorScope?: boolean;
  onClose: () => void;
  onSaved: (unitId: string, isNew: boolean) => void;
  onError: (err: unknown) => void;
}

export function UnitFormModal({
  open,
  editing,
  actor,
  units,
  provinces,
  municipalities,
  communes,
  allowedProvinceIds,
  defaultProvinceId,
  restrictToActorScope = false,
  onClose,
  onSaved,
  onError,
}: UnitFormModalProps) {
  const repos = getRepositories();
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const munMap = useMemo(() => new Map(municipalities.map((m) => [m.id, m.name])), [municipalities]);

  const initialTipo: UnitType =
    editing?.tipoUnidade ??
    (restrictToActorScope && actor.role === 'ADMIN_MUNICIPAL' ? 'ESQUADRA' : 'COMANDO_MUNICIPAL');

  const initialParentId = (() => {
    if (editing) return editing.unidadeSuperiorId ?? '';
    const candidateId = actor.scopeUnitId ?? actor.unidadeId ?? '';
    if (!candidateId) return '';
    const candidate = unitMap.get(candidateId);
    if (!candidate) return '';
    return getAllowedParentTypesForUnitType(initialTipo).includes(candidate.tipoUnidade)
      ? candidateId
      : '';
  })();

  const hasLockedUnitCode = Boolean(editing?.unitCode);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [nome, setNome] = useState(editing?.nome ?? '');
  const [codigo, setCodigo] = useState(editing?.codigo ?? '');
  const [unitCodeInput, setUnitCodeInput] = useState(editing?.unitCode ?? '');
  const [unitCodeManualEdit, setUnitCodeManualEdit] = useState(hasLockedUnitCode);
  const [tipoUnidade, setTipoUnidade] = useState<UnitType>(initialTipo);
  const [branchType, setBranchType] = useState<BranchType>(
    editing ? inferDefaultBranchType(editing.tipoUnidade, editing.branchType) : inferDefaultBranchType(initialTipo)
  );
  const [manualProvinceId, setManualProvinceId] = useState<ProvinceId>(
    editing?.provinceId ?? defaultProvinceId
  );
  const [manualMunicipalityId, setManualMunicipalityId] = useState<string | null>(
    editing?.municipalityId ?? null
  );
  const [manualCommuneId, setManualCommuneId] = useState<string | null>(
    editing?.communeId ?? null
  );
  const [unidadeSuperiorId, setUnidadeSuperiorId] = useState<string>(initialParentId);
  const [jurisdictionCommandId, setJurisdictionCommandId] = useState<string>(
    editing?.jurisdictionCommandId ?? editing?.delegacaoMunicipalId ?? ''
  );
  const [latInput, setLatInput] = useState(
    editing?.coordenadas ? String(editing.coordenadas.latitude) : ''
  );
  const [lngInput, setLngInput] = useState(
    editing?.coordenadas ? String(editing.coordenadas.longitude) : ''
  );
  const [coordVerification, setCoordVerification] = useState<CoordinateVerification>(
    editing?.coordenadas?.verification ?? 'PROVISIONAL'
  );
  const [estado, setEstado] = useState<UnitStatus>(editing?.estado ?? 'Ativa');

  const dualAnchored = isDualAnchoredUnitType(tipoUnidade);
  const branchLocked =
    tipoUnidade === 'PROTECCAO_CIVIL' ||
    tipoUnidade === 'ESQUADRA' ||
    tipoUnidade === 'POSTO_POLICIAL' ||
    tipoUnidade === 'COMANDO_NACIONAL' ||
    tipoUnidade === 'COMANDO_PROVINCIAL' ||
    tipoUnidade === 'COMANDO_MUNICIPAL';

  const allowedParentTypes = useMemo(
    () => getAllowedParentTypesForUnitType(tipoUnidade),
    [tipoUnidade]
  );

  const parentOptions = useMemo(() => {
    return units.filter((u) => {
      if (editing && (u.id === editing.id || u.ancestorIds.includes(editing.id))) return false;
      if (restrictToActorScope && !isUnitWithinScope(u, actor)) return false;
      if (!allowedParentTypes.includes(u.tipoUnidade)) return false;

      if (
        dualAnchored &&
        u.tipoUnidade === 'DIRECCAO_PROVINCIAL' &&
        u.branchType &&
        u.branchType !== 'DELEGACAO_MININT' &&
        u.branchType !== branchType
      ) {
        return false;
      }

      if (tipoUnidade === 'POSTO_POLICIAL' && u.tipoUnidade === 'COMANDO_MUNICIPAL') {
        if (!u.municipalityId) return false;
        if (hasActiveEsquadraInMunicipality(u.municipalityId, units, editing?.id)) {
          return false;
        }
      }

      return true;
    });
  }, [
    actor,
    allowedParentTypes,
    branchType,
    dualAnchored,
    editing,
    restrictToActorScope,
    tipoUnidade,
    units,
  ]);

  const parentUnit = useMemo(
    () => (unidadeSuperiorId ? unitMap.get(unidadeSuperiorId) ?? null : null),
    [unidadeSuperiorId, unitMap]
  );

  const jurisdictionOptions = useMemo(() => {
    if (!dualAnchored && tipoUnidade !== 'OUTRA_UNIDADE') return [];
    return units.filter((u) => {
      if (u.tipoUnidade !== 'COMANDO_MUNICIPAL' || u.estado === 'Inativa') return false;
      if (restrictToActorScope && !isUnitWithinScope(u, actor)) return false;
      if (parentUnit && parentUnit.tipoUnidade !== 'COMANDO_NACIONAL' && u.provinceId !== parentUnit.provinceId) {
        return false;
      }
      return true;
    });
  }, [actor, dualAnchored, parentUnit, restrictToActorScope, tipoUnidade, units]);

  const rawJurisdictionUnit = useMemo(
    () => (jurisdictionCommandId ? unitMap.get(jurisdictionCommandId) ?? null : null),
    [jurisdictionCommandId, unitMap]
  );

  const derivedTerritory = useMemo(
    () =>
      deriveUnitFormTerritory({
        tipoUnidade,
        parentUnit,
        jurisdictionCommandUnit: rawJurisdictionUnit,
        manualProvinceId,
        manualMunicipalityId,
        manualCommuneId,
        municipalities,
        communes,
      }),
    [
      communes,
      manualCommuneId,
      manualMunicipalityId,
      manualProvinceId,
      municipalities,
      parentUnit,
      rawJurisdictionUnit,
      tipoUnidade,
    ]
  );

  const jurisdictionUnit = useMemo(
    () =>
      derivedTerritory.effectiveJurisdictionCommandId
        ? unitMap.get(derivedTerritory.effectiveJurisdictionCommandId) ?? null
        : null,
    [derivedTerritory.effectiveJurisdictionCommandId, unitMap]
  );

  const allowRootParentOption =
    tipoUnidade === 'COMANDO_NACIONAL' ||
    (tipoUnidade === 'COMANDO_PROVINCIAL' && !restrictToActorScope);

  const topologyCheck = useMemo(
    () =>
      resolveAndValidateUnitTopology(
        {
          nome: nome || 'Nova Unidade',
          codigo: codigo || 'COD',
          provinceId: derivedTerritory.provinceId,
          tipoUnidade,
          branchType,
          municipalityId: derivedTerritory.municipalityId,
          communeId: derivedTerritory.communeId,
          unidadeSuperiorId: unidadeSuperiorId || null,
          jurisdictionCommandId: derivedTerritory.effectiveJurisdictionCommandId,
          delegacaoMunicipalId: derivedTerritory.effectiveJurisdictionCommandId,
          coordenadas: null,
          estado,
        },
        {
          unitId: editing?.id,
          parentUnit,
          jurisdictionCommandUnit: jurisdictionUnit,
          existingUnits: units,
          provinces,
          municipalities,
          communes,
          allowLegacyCompatibility:
            Boolean(editing) &&
            editing?.tipoUnidade === tipoUnidade &&
            (editing?.unidadeSuperiorId ?? '') === unidadeSuperiorId,
        }
      ),
    [
      branchType,
      codigo,
      communes,
      derivedTerritory.communeId,
      derivedTerritory.effectiveJurisdictionCommandId,
      derivedTerritory.municipalityId,
      derivedTerritory.provinceId,
      editing,
      estado,
      jurisdictionUnit,
      municipalities,
      nome,
      parentUnit,
      provinces,
      tipoUnidade,
      unidadeSuperiorId,
      units,
    ]
  );

  const gpsError = useMemo(() => {
    const hasLat = latInput.trim() !== '';
    const hasLng = lngInput.trim() !== '';
    if (!hasLat && !hasLng) return null;
    if (!hasLat || !hasLng) {
      return 'Indique Latitude e Longitude em conjunto.';
    }
    const lat = Number(latInput);
    const lng = Number(lngInput);
    if (!isValidAngolaCoordinates(lat, lng)) {
      return 'Coordenadas GPS fora dos limites de Angola (Lat: -18.5 a -4.0, Lng: 11.2 a 24.6).';
    }
    return null;
  }, [latInput, lngInput]);

  const suggestedUnitCode = useMemo(
    () =>
      generateOrganicUnitCode({
        provinceId: derivedTerritory.provinceId,
        municipalityId: derivedTerritory.municipalityId,
        tipoUnidade,
        nome,
        branchType,
        existingUnits: units,
        provinces,
        municipalities,
        excludeUnitId: editing?.id,
      }),
    [
      branchType,
      derivedTerritory.municipalityId,
      derivedTerritory.provinceId,
      editing?.id,
      municipalities,
      nome,
      provinces,
      tipoUnidade,
      units,
    ]
  );

  const effectiveUnitCode = hasLockedUnitCode
    ? normalizeUnitCode(editing?.unitCode ?? '')
    : unitCodeManualEdit
      ? normalizeUnitCode(unitCodeInput)
      : suggestedUnitCode;

  const unitCodeError = useMemo(() => {
    if (hasLockedUnitCode) return null;
    if (!effectiveUnitCode) return 'Indique ou gere o Código Orgânico da unidade.';
    if (!isValidUnitCode(effectiveUnitCode)) {
      return 'Código Orgânico inválido (padrão esperado: PROV-MUN-TIPO01, ex.: HUA-CAA-ESQ01).';
    }
    const collision = units.find(
      (u) =>
        u.id !== editing?.id &&
        normalizeUnitCode(u.unitCode ?? '') === effectiveUnitCode
    );
    if (collision) {
      return `Código Orgânico [${effectiveUnitCode}] já atribuído a ${collision.nome}.`;
    }
    return null;
  }, [editing?.id, effectiveUnitCode, hasLockedUnitCode, units]);

  const realBlockingError =
    topologyCheck.blockingErrors[0] ?? gpsError ?? unitCodeError ?? null;
  const visibleInlineError = realBlockingError ?? submitError;
  const hasSecondaryValues = Boolean(
    latInput.trim() || lngInput.trim() || codigo.trim() || unitCodeManualEdit
  );

  const postoMunId = derivedTerritory.municipalityId ?? '';
  const activeEsquadrasInPostoMun = useMemo(
    () =>
      tipoUnidade === 'POSTO_POLICIAL' && postoMunId
        ? getActiveEsquadrasInMunicipality(postoMunId, units, editing?.id)
        : [],
    [editing?.id, postoMunId, tipoUnidade, units]
  );

  if (!open) return null;

  const clearIncompatibleTerritoryInputs = (
    nextTipo: UnitType,
    nextParent: Unit | null,
    nextJur: Unit | null
  ) => {
    const nextDerived = deriveUnitFormTerritory({
      tipoUnidade: nextTipo,
      parentUnit: nextParent,
      jurisdictionCommandUnit: nextJur,
      manualProvinceId,
      manualMunicipalityId,
      manualCommuneId,
      municipalities,
      communes,
    });

    const provChanged = nextDerived.provinceId !== derivedTerritory.provinceId;
    const munChanged = nextDerived.municipalityId !== derivedTerritory.municipalityId;

    if (provChanged) {
      setManualMunicipalityId(null);
      setManualCommuneId(null);
      if (latInput.trim() !== '' || lngInput.trim() !== '') {
        setLatInput('');
        setLngInput('');
        setCoordVerification('PROVISIONAL');
      }
    } else if (munChanged) {
      if (nextDerived.lockMunicipality) {
        setManualMunicipalityId(null);
      }
      setManualCommuneId(null);
      if (
        derivedTerritory.municipalityId !== null &&
        (latInput.trim() !== '' || lngInput.trim() !== '')
      ) {
        setLatInput('');
        setLngInput('');
        setCoordVerification('PROVISIONAL');
      }
    }
  };

  const handleTypeChange = (nextType: UnitType) => {
    setSubmitError(null);
    const nextBranch = inferDefaultBranchType(nextType, branchType);
    setTipoUnidade(nextType);
    setBranchType(nextBranch);

    const nextAllowedParents = getAllowedParentTypesForUnitType(nextType);
    let nextParentId = unidadeSuperiorId;
    if (nextType === 'COMANDO_NACIONAL') {
      nextParentId = '';
    } else if (parentUnit && !nextAllowedParents.includes(parentUnit.tipoUnidade)) {
      nextParentId = '';
    } else if (
      parentUnit &&
      isDualAnchoredUnitType(nextType) &&
      parentUnit.tipoUnidade === 'DIRECCAO_PROVINCIAL' &&
      parentUnit.branchType &&
      parentUnit.branchType !== 'DELEGACAO_MININT' &&
      parentUnit.branchType !== nextBranch
    ) {
      nextParentId = '';
    }
    setUnidadeSuperiorId(nextParentId);

    const nextParent = nextParentId ? unitMap.get(nextParentId) ?? null : null;
    let nextJurId = '';
    if (isDualAnchoredUnitType(nextType) && nextParent?.tipoUnidade === 'COMANDO_MUNICIPAL') {
      nextJurId = nextParent.id;
    } else if (isDualAnchoredUnitType(nextType) || nextType === 'OUTRA_UNIDADE') {
      if (
        rawJurisdictionUnit &&
        (!nextParent ||
          nextParent.tipoUnidade === 'COMANDO_NACIONAL' ||
          rawJurisdictionUnit.provinceId === nextParent.provinceId)
      ) {
        nextJurId = rawJurisdictionUnit.id;
      }
    }
    setJurisdictionCommandId(nextJurId);

    clearIncompatibleTerritoryInputs(
      nextType,
      nextParent,
      nextJurId ? unitMap.get(nextJurId) ?? null : null
    );
  };

  const handleParentChange = (nextParentId: string) => {
    setSubmitError(null);
    setUnidadeSuperiorId(nextParentId);
    const nextParent = nextParentId ? unitMap.get(nextParentId) ?? null : null;

    let nextJurId = jurisdictionCommandId;
    if (dualAnchored && nextParent?.tipoUnidade === 'COMANDO_MUNICIPAL') {
      nextJurId = nextParent.id;
    } else if (!dualAnchored && tipoUnidade !== 'OUTRA_UNIDADE') {
      nextJurId = '';
    } else if (
      nextParent &&
      nextParent.tipoUnidade !== 'COMANDO_NACIONAL' &&
      rawJurisdictionUnit &&
      (rawJurisdictionUnit.provinceId !== nextParent.provinceId ||
        (nextParent.municipalityId &&
          rawJurisdictionUnit.municipalityId !== nextParent.municipalityId))
    ) {
      nextJurId = '';
    }
    if (nextJurId !== jurisdictionCommandId) {
      setJurisdictionCommandId(nextJurId);
    }

    clearIncompatibleTerritoryInputs(
      tipoUnidade,
      nextParent,
      nextJurId ? unitMap.get(nextJurId) ?? null : null
    );
  };

  const handleJurisdictionChange = (nextJurId: string) => {
    setSubmitError(null);
    setJurisdictionCommandId(nextJurId);
    const nextJur = nextJurId ? unitMap.get(nextJurId) ?? null : null;
    clearIncompatibleTerritoryInputs(tipoUnidade, parentUnit, nextJur);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (gpsError) {
      setSubmitError(gpsError);
      return;
    }

    if (!topologyCheck.valid) {
      setSubmitError(topologyCheck.errors[0] ?? 'Configuração orgânica inválida.');
      return;
    }

    if (unitCodeError) {
      setSubmitError(unitCodeError);
      return;
    }

    let coordenadas: Unit['coordenadas'] = null;
    if (latInput.trim() !== '' && lngInput.trim() !== '') {
      coordenadas = {
        latitude: Number(latInput),
        longitude: Number(lngInput),
        verification: coordVerification,
      };
    }

    setSubmitting(true);
    try {
      const payload = {
        nome,
        codigo: codigo.trim() || effectiveUnitCode,
        unitCode: hasLockedUnitCode ? editing!.unitCode : effectiveUnitCode,
        provinceId: topologyCheck.resolved.provinceId,
        tipoUnidade,
        branchType: topologyCheck.resolved.branchType,
        municipalityId: topologyCheck.resolved.municipalityId,
        communeId: topologyCheck.resolved.communeId,
        unidadeSuperiorId: topologyCheck.resolved.unidadeSuperiorId,
        jurisdictionCommandId: topologyCheck.resolved.jurisdictionCommandId,
        delegacaoMunicipalId: topologyCheck.resolved.delegacaoMunicipalId,
        coordenadas,
        estado,
      };

      if (editing) {
        await repos.units.update({ ...payload, id: editing.id }, actor, parentUnit, jurisdictionUnit);
        onSaved(editing.id, false);
      } else {
        const createdId = await repos.units.create(payload, actor, parentUnit, jurisdictionUnit);
        onSaved(createdId, true);
      }
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Erro ao guardar unidade.');
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const jurLockedToParent = dualAnchored && parentUnit?.tipoUnidade === 'COMANDO_MUNICIPAL';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-[#13233D] flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#13294B]" aria-hidden="true" />
              {editing ? 'Editar Unidade Orgânica' : 'Nova Unidade Orgânica'}
            </h2>
            {editing && <SyncBadge status={editing.syncMeta.syncStatus} />}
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

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nome</label>
            <input
              type="text"
              required
              value={nome}
              onChange={(e) => {
                setSubmitError(null);
                setNome(e.target.value);
              }}
              placeholder="Ex.: Comando Municipal da Caála"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tipologia Orgânica
              </label>
              <select
                value={tipoUnidade}
                onChange={(e) => handleTypeChange(e.target.value as UnitType)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
              >
                {UNIT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {UNIT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            {branchLocked ? (
              <div>
                <div className="block text-xs font-medium text-slate-700 mb-1">
                  Ramo / Especialidade Orgânica
                </div>
                <div className="min-h-[44px] flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-[#13233D]">
                  {BRANCH_TYPE_LABELS[branchType]}
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ramo / Especialidade Orgânica
                </label>
                <select
                  value={branchType}
                  onChange={(e) => {
                    setSubmitError(null);
                    setBranchType(e.target.value as BranchType);
                  }}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  {BRANCH_TYPES.map((b) => (
                    <option key={b} value={b}>
                      {BRANCH_TYPE_LABELS[b]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unidade Superior (Subordinação Orgânica / Administrativa)
              </label>
              <UnitInlinePicker
                value={unidadeSuperiorId}
                onChange={handleParentChange}
                units={parentOptions}
                allUnits={units}
                provinces={provinces}
                municipalities={municipalities}
                disabled={tipoUnidade === 'COMANDO_NACIONAL'}
                emptyOption={{
                  value: '',
                  label: allowRootParentOption
                    ? 'Sem superior (Comando de Topo)'
                    : 'Seleccione a unidade superior válida...',
                }}
                ariaLabel="Unidade Superior"
                formatOptionSubtitle={(u) => UNIT_TYPE_LABELS[u.tipoUnidade]}
              />
            </div>

            {dualAnchored && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Delegação / Comando Municipal (Âncora Territorial — Dec. 487/18)
                  {jurLockedToParent && (
                    <span className="ml-1.5 text-[10px] font-semibold text-[#13294B]">
                      · Herdado
                    </span>
                  )}
                </label>
                <UnitInlinePicker
                  value={derivedTerritory.effectiveJurisdictionCommandId ?? ''}
                  onChange={handleJurisdictionChange}
                  units={jurisdictionOptions}
                  allUnits={units}
                  provinces={provinces}
                  municipalities={municipalities}
                  disabled={jurLockedToParent}
                  emptyOption={{
                    value: '',
                    label: 'Seleccione o Comando Municipal de jurisdição...',
                  }}
                  ariaLabel="Delegação / Comando Municipal"
                  formatOptionSubtitle={(cmd) =>
                    cmd.municipalityId ? munMap.get(cmd.municipalityId) ?? cmd.municipalityId : cmd.provincia
                  }
                />
              </div>
            )}
          </div>

          {tipoUnidade === 'POSTO_POLICIAL' && parentUnit && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
              {topologyCheck.resolved.usedPostoWithoutEsquadraException ? (
                <span>
                  <strong>Excepção orgânica validada:</strong> o município seleccionado não tem
                  Esquadra activa registada; permitido subordinar o Posto Policial directamente ao
                  Comando Municipal.
                </span>
              ) : (
                <span>
                  <strong>Regra orgânica padrão:</strong> o Posto Policial subordina-se à Esquadra
                  Policial.
                  {activeEsquadrasInPostoMun.length > 0
                    ? ` (${activeEsquadrasInPostoMun.length} Esquadra(s) activa(s) neste município.)`
                    : ''}
                </span>
              )}
            </div>
          )}

          <TerritorySelector
            provinceId={derivedTerritory.provinceId}
            municipalityId={derivedTerritory.municipalityId}
            communeId={derivedTerritory.communeId}
            provinces={[...provinces]}
            municipalities={municipalities}
            communes={communes}
            allowedProvinceIds={allowedProvinceIds}
            lockProvince={derivedTerritory.lockProvince}
            lockMunicipality={derivedTerritory.lockMunicipality}
            compactInheritedBadges={true}
            onChange={(next) => {
              setSubmitError(null);
              if (!derivedTerritory.lockProvince) {
                setManualProvinceId(next.provinceId);
              }
              if (!derivedTerritory.lockMunicipality) {
                setManualMunicipalityId(next.municipalityId);
              }
              setManualCommuneId(next.communeId);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
              <select
                value={estado}
                onChange={(e) => {
                  setSubmitError(null);
                  setEstado(e.target.value as UnitStatus);
                }}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
              >
                {UNIT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-h-[44px] flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs">
              <span className="text-slate-500">Código Orgânico:</span>
              <span className="font-mono font-bold text-[#13233D]">
                [{effectiveUnitCode || '—'}]
              </span>
            </div>
          </div>

          <div className="pt-1">
            <button
              type="button"
              aria-expanded={showDetails}
              onClick={() => setShowDetails((prev) => !prev)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 text-xs font-semibold text-[#13233D] flex items-center justify-between gap-2"
            >
              <span>{showDetails ? '− Ocultar Detalhes' : '+ Detalhes'}</span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-normal text-slate-500">
                {gpsError || unitCodeError
                  ? 'Rever campos técnicos'
                  : hasSecondaryValues
                    ? 'Código / GPS definidos'
                    : 'Código manual e GPS WGS84'}
                {showDetails ? (
                  <ChevronUp className="h-4 w-4 text-slate-500" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
                )}
              </span>
            </button>

            {showDetails && (
              <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Código Curto / Sigla Interna (Opcional)
                    </label>
                    <input
                      type="text"
                      value={codigo}
                      onChange={(e) => {
                        setSubmitError(null);
                        setCodigo(e.target.value);
                      }}
                      placeholder={`Auto: ${effectiveUnitCode || 'CM-CAA-01'}`}
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Código Orgânico Único
                      </label>
                      {hasLockedUnitCode ? (
                        <span className="text-[10px] font-semibold text-slate-600">
                          Imutável
                        </span>
                      ) : unitCodeManualEdit ? (
                        <button
                          type="button"
                          onClick={() => {
                            setUnitCodeManualEdit(false);
                            setUnitCodeInput('');
                          }}
                          className="text-[11px] font-semibold text-[#13294B] hover:underline"
                        >
                          Automático ({suggestedUnitCode})
                        </button>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-500">Auto</span>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={hasLockedUnitCode}
                      value={effectiveUnitCode}
                      onChange={(e) => {
                        setSubmitError(null);
                        setUnitCodeManualEdit(true);
                        setUnitCodeInput(e.target.value.toUpperCase());
                      }}
                      placeholder="HUA-CAA-ESQ01"
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono font-semibold text-[#13233D] disabled:bg-slate-100"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#13233D]">
                    Georreferenciação GPS (Opcional — WGS84)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Latitude
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={latInput}
                        onChange={(e) => {
                          setSubmitError(null);
                          setLatInput(e.target.value);
                        }}
                        placeholder="-8.8383"
                        className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Longitude
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={lngInput}
                        onChange={(e) => {
                          setSubmitError(null);
                          setLngInput(e.target.value);
                        }}
                        placeholder="13.2344"
                        className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Estado do Ponto
                      </label>
                      <select
                        value={coordVerification}
                        onChange={(e) => setCoordVerification(e.target.value as CoordinateVerification)}
                        className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                      >
                        <option value="PROVISIONAL">Provisório</option>
                        <option value="VERIFIED">Verificado</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {visibleInlineError && (
            <div
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 flex items-start gap-2"
            >
              <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{visibleInlineError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || Boolean(realBlockingError)}
            className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-sm font-medium text-white hover:bg-[#1B3966] disabled:opacity-50"
          >
            {submitting ? 'A guardar...' : 'Guardar Unidade'}
          </button>
        </form>
      </div>
    </div>
  );
}
