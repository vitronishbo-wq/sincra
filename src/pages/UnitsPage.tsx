import { Building2, MapPin, Plus, Search, ShieldAlert, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../components/SyncBadge';
import { TerritorySelector } from '../components/TerritorySelector';
import { PROVINCES, PROVINCE_BY_ID } from '../data/angolaGeography';
import { getRepositories } from '../services/repositories';
import {
  UNIT_STATUSES,
  UNIT_TYPES,
  UNIT_TYPE_LABELS,
  type ActorContext,
  type Commune,
  type CoordinateVerification,
  type Municipality,
  type ProvinceId,
  type SectorCapabilities,
  type Unit,
  type UnitStatus,
  type UnitType,
} from '../types';
import {
  canManageUnits,
  getAllowedProvinceIds,
  isUnitWithinScope,
} from '../utils/permissions';
import { isValidAngolaCoordinates } from '../utils/provinceGeometry';

interface UnitsPageProps {
  actor: ActorContext;
  units: Unit[];
  municipalities: Municipality[];
  communes: Commune[];
  capabilities?: SectorCapabilities;
  onError: (err: unknown) => void;
}

export function UnitsPage({
  actor,
  units,
  municipalities,
  communes,
  capabilities,
  onError,
}: UnitsPageProps) {
  const repos = getRepositories();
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
  const [submitting, setSubmitting] = useState(false);
  const [nome, setNome] = useState('');
  const [codigo, setCodigo] = useState('');
  const [tipoUnidade, setTipoUnidade] = useState<UnitType>('ESQUADRA');
  const [provinceId, setProvinceId] = useState<ProvinceId>(defaultProvinceId);
  const [municipalityId, setMunicipalityId] = useState<string | null>(null);
  const [communeId, setCommuneId] = useState<string | null>(null);
  const [unidadeSuperiorId, setUnidadeSuperiorId] = useState<string>('');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [coordVerification, setCoordVerification] = useState<CoordinateVerification>('PROVISIONAL');
  const [estado, setEstado] = useState<UnitStatus>('Ativa');

  const visibleProvinces = useMemo(() => {
    if (allowedProvinceIds === 'ALL') return PROVINCES;
    return PROVINCES.filter((p) => allowedProvinceIds.includes(p.id));
  }, [allowedProvinceIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return units.filter((u) => {
      if (selectedProvinceFilter !== 'ALL' && u.provinceId !== selectedProvinceFilter) return false;
      if (unitTypeFilter !== 'ALL' && u.tipoUnidade !== unitTypeFilter) return false;
      if (!q) return true;
      const munName = u.municipalityId ? munMap.get(u.municipalityId)?.toLowerCase() ?? '' : '';
      return (
        u.nome.toLowerCase().includes(q) ||
        u.codigo.toLowerCase().includes(q) ||
        u.provincia.toLowerCase().includes(q) ||
        munName.includes(q)
      );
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
    setNome('');
    setCodigo('');
    setTipoUnidade(actor.role === 'ADMIN_MUNICIPAL' ? 'ESQUADRA' : 'COMANDO_MUNICIPAL');
    const initialProv =
      selectedProvinceFilter !== 'ALL'
        ? selectedProvinceFilter
        : allowedProvinceIds === 'ALL'
          ? 'luanda'
          : allowedProvinceIds[0] ?? 'luanda';
    setProvinceId(initialProv);
    setMunicipalityId(null);
    setCommuneId(null);
    setUnidadeSuperiorId(actor.scopeUnitId ?? actor.unidadeId ?? '');
    setLatInput('');
    setLngInput('');
    setCoordVerification('PROVISIONAL');
    setEstado('Ativa');
    setModalOpen(true);
  };

  const openEdit = (u: Unit) => {
    if (!canEdit) return;
    setEditing(u);
    setNome(u.nome);
    setCodigo(u.codigo);
    setTipoUnidade(u.tipoUnidade);
    setProvinceId(u.provinceId);
    setMunicipalityId(u.municipalityId);
    setCommuneId(u.communeId);
    setUnidadeSuperiorId(u.unidadeSuperiorId ?? '');
    setLatInput(u.coordenadas ? String(u.coordenadas.latitude) : '');
    setLngInput(u.coordenadas ? String(u.coordenadas.longitude) : '');
    setCoordVerification(u.coordenadas?.verification ?? 'PROVISIONAL');
    setEstado(u.estado);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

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

    const parentUnit = unidadeSuperiorId ? unitMap.get(unidadeSuperiorId) ?? null : null;

    setSubmitting(true);
    try {
      const payload = {
        nome,
        codigo,
        provinceId,
        tipoUnidade,
        municipalityId,
        communeId,
        unidadeSuperiorId: unidadeSuperiorId || null,
        coordenadas,
        estado,
      };

      if (editing) {
        await repos.units.update({ ...payload, id: editing.id }, actor, parentUnit);
      } else {
        const createdId = await repos.units.create(payload, actor, parentUnit);
        setSelectedUnitId(createdId);
      }
      setModalOpen(false);
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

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

      {/* Área operacional: Lista/Tabela da Jurisdição + Ficha Territorial da Unidade (sem Mapa Nacional) */}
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
                          {u.nome}
                        </div>
                        <div className="text-xs text-slate-500">
                          <span className="font-mono">{u.codigo}</span> ·{' '}
                          {UNIT_TYPE_LABELS[u.tipoUnidade]}
                        </div>
                      </div>
                      <SyncBadge status={u.syncMeta.syncStatus} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                      <span className="truncate">
                        {u.provincia}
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
                  <th className="py-3 px-4 whitespace-nowrap">Código</th>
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
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{u.codigo}</td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        {UNIT_TYPE_LABELS[u.tipoUnidade]}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {u.provincia}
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
                {selectedUnit ? selectedUnit.nome : 'Nenhuma unidade seleccionada'}
              </h2>
            </div>
            {selectedUnit && canEdit && isUnitWithinScope(selectedUnit, actor) && (
              <button
                type="button"
                onClick={() => openEdit(selectedUnit)}
                className="min-h-[34px] rounded-lg border border-slate-300 px-3 text-xs font-medium text-[#13233D] hover:bg-slate-50 shrink-0"
              >
                Editar
              </button>
            )}
          </div>

          {selectedUnit ? (
            <div className="space-y-2.5 text-sm">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Código</div>
                  <div className="font-mono text-xs font-semibold text-[#13233D]">
                    {selectedUnit.codigo}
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
                    {PROVINCE_BY_ID.get(selectedUnit.provinceId)?.name ?? selectedUnit.provincia}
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
                  <span className="text-slate-500">Unidade Superior:</span>
                  <span className="font-medium text-[#13233D] truncate">
                    {selectedUnit.unidadeSuperiorId
                      ? unitMap.get(selectedUnit.unidadeSuperiorId)?.nome ??
                        selectedUnit.unidadeSuperiorId
                      : 'Topo da Hierarquia'}
                  </span>
                </div>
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

      {/* Modal Criar / Editar Unidade */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
          <div className="w-full sm:max-w-xl rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#13233D] flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#13294B]" aria-hidden="true" />
                {editing ? 'Editar Unidade Policial' : 'Nova Unidade Policial'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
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
                    placeholder="1ª Esquadra do Cazenga"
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
                    placeholder="ESQ-CAZ-01"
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
                    onChange={(e) => setTipoUnidade(e.target.value as UnitType)}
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
                    Unidade Superior (Hierarquia)
                  </label>
                  <select
                    value={unidadeSuperiorId}
                    onChange={(e) => setUnidadeSuperiorId(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {actor.scopeMode === 'NATIONAL' || actor.role === 'ADMIN_PROVINCIAL' ? (
                      <option value="">Sem superior (Comando de Topo)</option>
                    ) : null}
                    {units
                      .filter(
                        (u) =>
                          (!editing || (u.id !== editing.id && !u.ancestorIds.includes(editing.id))) &&
                          isUnitWithinScope(u, actor)
                      )
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nome} ({u.codigo})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <TerritorySelector
                provinceId={provinceId}
                municipalityId={municipalityId}
                communeId={communeId}
                municipalities={municipalities}
                communes={communes}
                allowedProvinceIds={allowedProvinceIds}
                onChange={(next) => {
                  setProvinceId(next.provinceId);
                  setMunicipalityId(next.municipalityId);
                  setCommuneId(next.communeId);
                }}
              />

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
                      onChange={(e) =>
                        setCoordVerification(e.target.value as CoordinateVerification)
                      }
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
                disabled={submitting}
                className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-sm font-medium text-white hover:bg-[#1B3966] disabled:opacity-50"
              >
                {submitting ? 'A guardar...' : 'Guardar Unidade'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
