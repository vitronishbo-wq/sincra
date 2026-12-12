import { Building2, ShieldAlert, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from './SyncBadge';
import { TerritorySelector } from './TerritorySelector';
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

  const [submitting, setSubmitting] = useState(false);
  const [nome, setNome] = useState(editing?.nome ?? '');
  const [codigo, setCodigo] = useState(editing?.codigo ?? '');
  const [tipoUnidade, setTipoUnidade] = useState<UnitType>(
    editing?.tipoUnidade ??
      (restrictToActorScope && actor.role === 'ADMIN_MUNICIPAL' ? 'ESQUADRA' : 'COMANDO_MUNICIPAL')
  );
  const [branchType, setBranchType] = useState<BranchType>(
    editing
      ? inferDefaultBranchType(editing.tipoUnidade, editing.branchType)
      : inferDefaultBranchType(
          restrictToActorScope && actor.role === 'ADMIN_MUNICIPAL'
            ? 'ESQUADRA'
            : 'COMANDO_MUNICIPAL'
        )
  );
  const [provinceId, setProvinceId] = useState<ProvinceId>(
    editing?.provinceId ?? defaultProvinceId
  );
  const [municipalityId, setMunicipalityId] = useState<string | null>(
    editing?.municipalityId ?? null
  );
  const [communeId, setCommuneId] = useState<string | null>(editing?.communeId ?? null);
  const [unidadeSuperiorId, setUnidadeSuperiorId] = useState<string>(
    editing ? editing.unidadeSuperiorId ?? '' : actor.scopeUnitId ?? actor.unidadeId ?? ''
  );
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

  const effectiveJurId =
    dualAnchored && parentUnit?.tipoUnidade === 'COMANDO_MUNICIPAL'
      ? parentUnit.id
      : jurisdictionCommandId;

  const jurisdictionUnit = useMemo(
    () => (effectiveJurId ? unitMap.get(effectiveJurId) ?? null : null),
    [effectiveJurId, unitMap]
  );

  const effectiveProvinceId: ProvinceId =
    jurisdictionUnit?.provinceId ??
    (parentUnit && parentUnit.tipoUnidade !== 'COMANDO_NACIONAL' ? parentUnit.provinceId : provinceId);

  const effectiveMunicipalityId: string | null =
    parentUnit?.tipoUnidade === 'COMANDO_MUNICIPAL' || parentUnit?.tipoUnidade === 'ESQUADRA'
      ? parentUnit.municipalityId
      : jurisdictionUnit?.municipalityId ?? municipalityId;

  const lockProvince = Boolean(
    jurisdictionUnit ||
      (parentUnit && parentUnit.tipoUnidade !== 'COMANDO_NACIONAL')
  );
  const lockMunicipality = Boolean(
    jurisdictionUnit ||
      parentUnit?.tipoUnidade === 'COMANDO_MUNICIPAL' ||
      parentUnit?.tipoUnidade === 'ESQUADRA'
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
          provinceId: effectiveProvinceId,
          tipoUnidade,
          branchType,
          municipalityId: effectiveMunicipalityId,
          communeId,
          unidadeSuperiorId: unidadeSuperiorId || null,
          jurisdictionCommandId: effectiveJurId || null,
          delegacaoMunicipalId: effectiveJurId || null,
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
      communeId,
      communes,
      editing,
      effectiveJurId,
      effectiveMunicipalityId,
      effectiveProvinceId,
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

  const postoMunId = effectiveMunicipalityId ?? '';
  const activeEsquadrasInPostoMun = useMemo(
    () =>
      tipoUnidade === 'POSTO_POLICIAL' && postoMunId
        ? getActiveEsquadrasInMunicipality(postoMunId, units, editing?.id)
        : [],
    [editing?.id, postoMunId, tipoUnidade, units]
  );

  if (!open) return null;

  const handleTypeChange = (nextType: UnitType) => {
    setTipoUnidade(nextType);
    setBranchType((prev) => inferDefaultBranchType(nextType, prev));
    if (nextType === 'COMANDO_NACIONAL') {
      setUnidadeSuperiorId('');
      setJurisdictionCommandId('');
    } else if (!isDualAnchoredUnitType(nextType)) {
      setJurisdictionCommandId('');
    }
  };

  const handleParentChange = (nextParentId: string) => {
    setUnidadeSuperiorId(nextParentId);
    const nextParent = nextParentId ? unitMap.get(nextParentId) ?? null : null;
    if (nextParent) {
      if (nextParent.tipoUnidade !== 'COMANDO_NACIONAL') {
        setProvinceId(nextParent.provinceId);
      }
      if (nextParent.tipoUnidade === 'COMANDO_MUNICIPAL' || nextParent.tipoUnidade === 'ESQUADRA') {
        if (nextParent.municipalityId !== municipalityId) {
          setMunicipalityId(nextParent.municipalityId);
          setCommuneId(null);
        }
      }
      if (dualAnchored && nextParent.tipoUnidade === 'COMANDO_MUNICIPAL') {
        setJurisdictionCommandId(nextParent.id);
      }
    }
  };

  const handleJurisdictionChange = (nextJurId: string) => {
    setJurisdictionCommandId(nextJurId);
    const jur = nextJurId ? unitMap.get(nextJurId) ?? null : null;
    if (jur) {
      setProvinceId(jur.provinceId);
      if (jur.municipalityId !== municipalityId) {
        setMunicipalityId(jur.municipalityId);
        setCommuneId(null);
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!topologyCheck.valid) {
      onError(topologyCheck.errors[0] ?? 'Configuração orgânica inválida.');
      return;
    }

    let coordenadas: Unit['coordenadas'] = null;
    if (latInput.trim() !== '' || lngInput.trim() !== '') {
      const lat = Number(latInput);
      const lng = Number(lngInput);
      if (!isValidAngolaCoordinates(lat, lng)) {
        onError(
          'Coordenadas GPS fora dos limites de Angola (Lat: -18.5 a -4.0, Lng: 11.2 a 24.6).'
        );
        return;
      }
      coordenadas = {
        latitude: lat,
        longitude: lng,
        verification: coordVerification,
      };
    }

    setSubmitting(true);
    try {
      const payload = {
        nome,
        codigo,
        provinceId: topologyCheck.resolved.provinceId,
        tipoUnidade,
        branchType: topologyCheck.resolved.branchType,
        municipalityId: topologyCheck.resolved.municipalityId,
        communeId,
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
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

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
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nome</label>
              <input
                type="text"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Comando Municipal da Caála"
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Código</label>
              <input
                type="text"
                required
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                placeholder="EX: CM-CAA-01"
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tipologia Orgânica
              </label>
              <select
                value={tipoUnidade}
                onChange={(e) => handleTypeChange(e.target.value as UnitType)}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
              >
                {UNIT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {UNIT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ramo / Especialidade Orgânica
              </label>
              <select
                value={branchType}
                disabled={branchLocked}
                onChange={(e) => setBranchType(e.target.value as BranchType)}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white disabled:bg-slate-50"
              >
                {BRANCH_TYPES.map((b) => (
                  <option key={b} value={b}>
                    {BRANCH_TYPE_LABELS[b]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className={dualAnchored ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unidade Superior (Subordinação Orgânica / Administrativa)
              </label>
              <select
                value={unidadeSuperiorId}
                disabled={tipoUnidade === 'COMANDO_NACIONAL'}
                onChange={(e) => handleParentChange(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white disabled:bg-slate-50"
              >
                {allowRootParentOption ? (
                  <option value="">Sem superior (Comando de Topo)</option>
                ) : (
                  <option value="">Seleccione a unidade superior válida...</option>
                )}
                {parentOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nome} ({u.codigo} · {UNIT_TYPE_LABELS[u.tipoUnidade]})
                  </option>
                ))}
              </select>
            </div>

            {dualAnchored && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Delegação / Comando Municipal (Âncora Territorial — Dec. 487/18)
                </label>
                <select
                  value={effectiveJurId}
                  disabled={parentUnit?.tipoUnidade === 'COMANDO_MUNICIPAL'}
                  onChange={(e) => handleJurisdictionChange(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white disabled:bg-slate-50"
                >
                  <option value="">Seleccione o Comando Municipal de jurisdição...</option>
                  {jurisdictionOptions.map((cmd) => (
                    <option key={cmd.id} value={cmd.id}>
                      {cmd.nome} ({cmd.codigo} ·{' '}
                      {cmd.municipalityId ? munMap.get(cmd.municipalityId) ?? cmd.municipalityId : cmd.provincia})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {tipoUnidade === 'POSTO_POLICIAL' && (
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
            provinceId={effectiveProvinceId}
            municipalityId={effectiveMunicipalityId}
            communeId={communeId}
            provinces={[...provinces]}
            municipalities={municipalities}
            communes={communes}
            allowedProvinceIds={allowedProvinceIds}
            lockProvince={lockProvince}
            lockMunicipality={lockMunicipality}
            onChange={(next) => {
              setProvinceId(next.provinceId);
              setMunicipalityId(next.municipalityId);
              setCommuneId(next.communeId);
            }}
          />

          {(lockProvince || lockMunicipality) && (
            <p className="text-[11px] text-slate-500">
              {lockMunicipality
                ? 'Província e Município herdados automaticamente pela vinculação orgânica/ancoragem municipal (apenas Comuna editável).'
                : 'Província herdada automaticamente pela Unidade Superior.'}
            </p>
          )}

          {!topologyCheck.valid && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                {topologyCheck.errors.map((err, idx) => (
                  <div key={idx}>{err}</div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2.5">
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
                  onChange={(e) => setLatInput(e.target.value)}
                  placeholder="-8.8383"
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-mono"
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
                  onChange={(e) => setLngInput(e.target.value)}
                  placeholder="13.2344"
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Estado do Ponto
                </label>
                <select
                  value={coordVerification}
                  onChange={(e) => setCoordVerification(e.target.value as CoordinateVerification)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                >
                  <option value="PROVISIONAL">Provisório</option>
                  <option value="VERIFIED">Verificado</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
            <select
              value={estado}
              onChange={(e) => setEstado(e.target.value as UnitStatus)}
              className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
            >
              {UNIT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting || !topologyCheck.valid}
            className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-sm font-medium text-white hover:bg-[#1B3966] disabled:opacity-50"
          >
            {submitting ? 'A guardar...' : 'Guardar Unidade'}
          </button>
        </form>
      </div>
    </div>
  );
}
