import { GitBranch, MapPin, Plus, Search, ShieldAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ReparentUnitModal } from '../components/ReparentUnitModal';
import { SyncBadge } from '../components/SyncBadge';
import { UnitFormModal } from '../components/UnitFormModal';
import { OFFICIAL_PROVINCES_SEED, getProvinceById } from '../data/angolaGeography';
import {
  BRANCH_TYPE_LABELS,
  UNIT_TYPES,
  UNIT_TYPE_LABELS,
  type ActorContext,
  type Commune,
  type Municipality,
  type Province,
  type ProvinceId,
  type SectorCapabilities,
  type Unit,
  type UnitType,
} from '../types';
import {
  canManageUnits,
  getAllowedProvinceIds,
  isUnitWithinScope,
} from '../utils/permissions';
import { formatUnitOptionLabel, getUnitCode, matchesUnitFilter } from '../utils/unitCode';

interface UnitsPageProps {
  actor: ActorContext;
  units: Unit[];
  provinces?: Province[];
  municipalities: Municipality[];
  communes: Commune[];
  capabilities?: SectorCapabilities;
  onError: (err: unknown) => void;
}

export function UnitsPage({
  actor,
  units,
  provinces,
  municipalities,
  communes,
  capabilities,
  onError,
}: UnitsPageProps) {
  const sourceProvinces = useMemo(
    () => (provinces && provinces.length > 0 ? provinces : OFFICIAL_PROVINCES_SEED),
    [provinces]
  );
  const canEdit =
    canManageUnits(actor.role) && (capabilities ? capabilities.canManageUnitsInSector : true);
  const allowedProvinceIds = useMemo(() => getAllowedProvinceIds(actor), [actor]);

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const munMap = useMemo(() => new Map(municipalities.map((m) => [m.id, m.name])), [municipalities]);
  const comMap = useMemo(() => new Map(communes.map((c) => [c.id, c.name])), [communes]);

  const defaultProvinceId: ProvinceId =
    allowedProvinceIds === 'ALL' ? 'luanda' : allowedProvinceIds[0] ?? 'luanda';

  const [search, setSearch] = useState('');
  const [selectedProvinceFilter, setSelectedProvinceFilter] = useState<ProvinceId | 'ALL'>(
    allowedProvinceIds === 'ALL' ? 'ALL' : allowedProvinceIds[0] ?? 'luanda'
  );
  const [unitTypeFilter, setUnitTypeFilter] = useState<UnitType | 'ALL'>('ALL');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Unit | null>(null);
  const [modalSeq, setModalSeq] = useState(0);
  const [reparentTarget, setReparentTarget] = useState<Unit | null>(null);
  const [reparentNotice, setReparentNotice] = useState<string | null>(null);

  const visibleProvinces = useMemo(() => {
    if (allowedProvinceIds === 'ALL') return sourceProvinces;
    return sourceProvinces.filter((p) => allowedProvinceIds.includes(p.id));
  }, [allowedProvinceIds, sourceProvinces]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return units.filter((u) => {
      if (selectedProvinceFilter !== 'ALL' && u.provinceId !== selectedProvinceFilter) return false;
      if (unitTypeFilter !== 'ALL' && u.tipoUnidade !== unitTypeFilter) return false;
      if (!q) return true;
      const munName = u.municipalityId ? munMap.get(u.municipalityId)?.toLowerCase() ?? '' : '';
      return matchesUnitFilter(u, search) || munName.includes(q);
    });
  }, [munMap, search, selectedProvinceFilter, unitTypeFilter, units]);

  const selectedUnit = useMemo(() => {
    if (selectedUnitId) {
      const found = units.find((u) => u.id === selectedUnitId);
      if (found) return found;
    }
    return filtered[0] ?? null;
  }, [filtered, selectedUnitId, units]);

  const openCreate = () => {
    if (!canEdit) return;
    setEditing(null);
    setModalSeq((s) => s + 1);
    setModalOpen(true);
  };

  const openEdit = (u: Unit) => {
    if (!canEdit) return;
    setEditing(u);
    setModalSeq((s) => s + 1);
    setModalOpen(true);
  };

  const modalDefaultProvinceId: ProvinceId =
    selectedProvinceFilter !== 'ALL'
      ? selectedProvinceFilter
      : allowedProvinceIds === 'ALL'
        ? defaultProvinceId
        : allowedProvinceIds[0] ?? defaultProvinceId;

  return (
    <div className="space-y-4 w-full min-w-0">
      {capabilities && (capabilities.isLockdown || capabilities.effectiveLevel === 1) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
          <span>
            {capabilities.isLockdown
              ? 'Criação e alteração de unidades bloqueadas durante o Lockdown sectorial.'
              : 'Em Nível 1 (Contenção), a gestão orgânica de unidades encontra-se em modo só-leitura.'}
          </span>
        </div>
      )}

      {reparentNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between gap-2">
          <span>{reparentNotice}</span>
          <button
            type="button"
            onClick={() => setReparentNotice(null)}
            className="font-semibold hover:underline"
          >
            Dispensar
          </button>
        </div>
      )}

      {/* Barra de pesquisa, filtros e acção operacional */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1 min-w-0">
          <div className="relative min-w-0">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Unidade, código, município..."
              className="w-full min-h-[42px] rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            aria-label="Filtrar Província"
            value={selectedProvinceFilter}
            onChange={(e) => setSelectedProvinceFilter(e.target.value as ProvinceId | 'ALL')}
            className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
          >
            {allowedProvinceIds === 'ALL' && <option value="ALL">Todas as Províncias</option>}
            {visibleProvinces.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar Tipo de Unidade"
            value={unitTypeFilter}
            onChange={(e) => setUnitTypeFilter(e.target.value as UnitType | 'ALL')}
            className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
          >
            <option value="ALL">Todos os Tipos</option>
            {UNIT_TYPES.map((t) => (
              <option key={t} value={t}>
                {UNIT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg bg-[#13294B] px-4 text-sm font-medium text-white hover:bg-[#1B3966] shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Nova Unidade</span>
          </button>
        )}
      </div>

      {/* Área operacional: Lista/Tabela da Jurisdição + Ficha Territorial da Unidade */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-8 min-w-0">
          {/* Lista compacta Mobile (zero overflow em 320px) */}
          <div className="md:hidden space-y-2.5">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
                Sem unidades no filtro actual.
              </div>
            ) : (
              filtered.map((u) => {
                const isSelected = selectedUnit?.id === u.id;
                return (
                  <div
                    key={u.id}
                    onClick={() => setSelectedUnitId(u.id)}
                    className={`rounded-xl border bg-white p-3.5 space-y-1.5 cursor-pointer ${
                      isSelected ? 'border-[#13294B] ring-1 ring-[#13294B]/20' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-[#13233D] break-words">
                          {formatUnitOptionLabel(u)}
                        </div>
                        <div className="text-xs text-slate-500">
                          <span className="font-mono">{getUnitCode(u)}</span> ·{' '}
                          {UNIT_TYPE_LABELS[u.tipoUnidade]}
                        </div>
                      </div>
                      <SyncBadge status={u.syncMeta.syncStatus} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                      <span className="truncate">
                        {getProvinceById(u.provinceId, sourceProvinces)?.name ?? u.provincia}
                        {u.municipalityId && munMap.get(u.municipalityId)
                          ? ` · ${munMap.get(u.municipalityId)}`
                          : ''}
                      </span>
                      {canEdit && isUnitWithinScope(u, actor) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEdit(u);
                          }}
                          className="text-xs font-semibold text-[#13294B] shrink-0"
                        >
                          Editar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Tabela completa Desktop */}
          <div className="hidden md:block rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
                  <th className="py-3 px-4 whitespace-nowrap">Nome</th>
                  <th className="py-3 px-4 whitespace-nowrap">Código Orgânico</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tipologia</th>
                  <th className="py-3 px-4 whitespace-nowrap">Província / Município</th>
                  <th className="py-3 px-4 whitespace-nowrap">Estado</th>
                  <th className="py-3 px-4 whitespace-nowrap">Sincronização</th>
                  {canEdit && <th className="py-3 px-4 whitespace-nowrap text-right">Acção</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm text-[#1E293B]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={canEdit ? 7 : 6} className="py-8 text-center text-slate-500">
                      Sem unidades registadas.
                    </td>
                  </tr>
                ) : (
                  filtered.map((u) => (
                    <tr
                      key={u.id}
                      onClick={() => setSelectedUnitId(u.id)}
                      className={`hover:bg-slate-50/80 cursor-pointer ${
                        selectedUnit?.id === u.id ? 'bg-sky-50/50' : ''
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap font-medium">{u.nome}</td>
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{getUnitCode(u)}</td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        {UNIT_TYPE_LABELS[u.tipoUnidade]}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {getProvinceById(u.provinceId, sourceProvinces)?.name ?? u.provincia}
                        {u.municipalityId && munMap.get(u.municipalityId)
                          ? ` · ${munMap.get(u.municipalityId)}`
                          : ''}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">{u.estado}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <SyncBadge status={u.syncMeta.syncStatus} />
                      </td>
                      {canEdit && (
                        <td className="py-3 px-4 whitespace-nowrap text-right">
                          {isUnitWithinScope(u, actor) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEdit(u);
                              }}
                              className="min-h-[36px] px-2.5 text-xs font-medium text-[#182945] hover:underline"
                            >
                              Editar
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Ficha Territorial da Unidade */}
        <div className="lg:col-span-4 min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Ficha da Unidade
              </div>
              <h2 className="text-base font-bold text-[#13233D] truncate mt-0.5">
                {selectedUnit ? formatUnitOptionLabel(selectedUnit) : 'Nenhuma unidade seleccionada'}
              </h2>
            </div>
            {selectedUnit && canEdit && isUnitWithinScope(selectedUnit, actor) && (
              <div className="flex items-center gap-1.5 shrink-0">
                {selectedUnit.tipoUnidade !== 'COMANDO_NACIONAL' && (
                  <button
                    type="button"
                    onClick={() => setReparentTarget(selectedUnit)}
                    title="Reorganizar subárvore orgânica"
                    className="min-h-[34px] rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-[#13233D] hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden xl:inline">Reorganizar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openEdit(selectedUnit)}
                  className="min-h-[34px] rounded-lg border border-slate-300 px-3 text-xs font-medium text-[#13233D] hover:bg-slate-50"
                >
                  Editar
                </button>
              </div>
            )}
          </div>

          {selectedUnit ? (
            <div className="space-y-2.5 text-sm">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Código Orgânico (Imutável)</div>
                  <div className="font-mono text-xs font-semibold text-[#13233D]">
                    {getUnitCode(selectedUnit)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Tipologia</div>
                  <div className="text-xs font-semibold text-[#13233D] truncate">
                    {UNIT_TYPE_LABELS[selectedUnit.tipoUnidade]}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-100 p-2.5 space-y-1 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Província:</span>
                  <span className="font-medium text-[#13233D]">
                    {getProvinceById(selectedUnit.provinceId, sourceProvinces)?.name ??
                      selectedUnit.provincia}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Município:</span>
                  <span className="font-medium text-[#13233D] truncate">
                    {selectedUnit.municipalityId
                      ? munMap.get(selectedUnit.municipalityId) ?? selectedUnit.municipalityId
                      : '— (Nível Provincial)'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Comuna:</span>
                  <span className="font-medium text-[#13233D] truncate">
                    {selectedUnit.communeId
                      ? comMap.get(selectedUnit.communeId) ?? selectedUnit.communeId
                      : '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Ramo Técnico:</span>
                  <span className="font-medium text-[#13233D] truncate">
                    {selectedUnit.branchType ? BRANCH_TYPE_LABELS[selectedUnit.branchType] : '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Unidade Superior:</span>
                  <span className="font-medium text-[#13233D] truncate">
                    {selectedUnit.unidadeSuperiorId
                      ? (() => {
                          const sup = unitMap.get(selectedUnit.unidadeSuperiorId);
                          return sup ? formatUnitOptionLabel(sup) : selectedUnit.unidadeSuperiorId;
                        })()
                      : 'Topo da Hierarquia'}
                  </span>
                </div>
                {(selectedUnit.jurisdictionCommandId || selectedUnit.delegacaoMunicipalId) && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Delegação Municipal:</span>
                    <span className="font-medium text-[#13233D] truncate">
                      {(() => {
                        const jId =
                          selectedUnit.jurisdictionCommandId ??
                          selectedUnit.delegacaoMunicipalId ??
                          '';
                        const jUnit = unitMap.get(jId);
                        return jUnit ? formatUnitOptionLabel(jUnit) : jId;
                      })()}
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-slate-100 p-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="h-3.5 w-3.5 text-[#1D63DC] shrink-0" aria-hidden="true" />
                  {selectedUnit.coordenadas ? (
                    <span className="font-mono text-[11px] truncate">
                      {selectedUnit.coordenadas.latitude.toFixed(4)},{' '}
                      {selectedUnit.coordenadas.longitude.toFixed(4)}
                    </span>
                  ) : (
                    <span className="text-slate-500">Sem coordenadas GPS registadas</span>
                  )}
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                    selectedUnit.coordenadas?.verification === 'VERIFIED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : selectedUnit.coordenadas
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {selectedUnit.coordenadas?.verification === 'VERIFIED'
                    ? 'Verificado'
                    : selectedUnit.coordenadas
                      ? 'Provisório'
                      : 'Local'}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-slate-600">
                  Estado: <strong className="text-[#13233D]">{selectedUnit.estado}</strong>
                </span>
                <SyncBadge status={selectedUnit.syncMeta.syncStatus} />
              </div>
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-500">
              Seleccione uma unidade na lista para consultar a sua jurisdição local.
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <UnitFormModal
          key={`unit-modal-${modalSeq}-${editing?.id ?? 'new'}`}
          open={modalOpen}
          editing={editing}
          actor={actor}
          units={units}
          provinces={sourceProvinces}
          municipalities={municipalities}
          communes={communes}
          allowedProvinceIds={allowedProvinceIds}
          defaultProvinceId={modalDefaultProvinceId}
          restrictToActorScope={true}
          onClose={() => setModalOpen(false)}
          onSaved={(savedId, isNew) => {
            if (isNew) setSelectedUnitId(savedId);
          }}
          onError={onError}
        />
      )}

      {reparentTarget && (
        <ReparentUnitModal
          key={`reparent-${reparentTarget.id}`}
          unit={reparentTarget}
          units={units}
          provinces={sourceProvinces}
          municipalities={municipalities}
          communes={communes}
          actor={actor}
          restrictToScope={true}
          onClose={() => setReparentTarget(null)}
          onSuccess={(updatedCount) =>
            setReparentNotice(
              `Reorganização orgânica concluída atomicamente (${updatedCount} unidade(s) actualizada(s)).`
            )
          }
          onError={onError}
        />
      )}
    </div>
  );
}
