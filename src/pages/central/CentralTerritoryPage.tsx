import {
  BookOpen,
  Database,
  GitBranch,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { AngolaMap } from '../../components/AngolaMap';
import { ReparentUnitModal } from '../../components/ReparentUnitModal';
import { SyncBadge } from '../../components/SyncBadge';
import { UnitFormModal } from '../../components/UnitFormModal';
import { OFFICIAL_PROVINCES_SEED, getProvinceById } from '../../data/angolaGeography';
import { getRepositories } from '../../services/repositories';
import {
  BRANCH_TYPE_LABELS,
  UNIT_TYPES,
  UNIT_TYPE_LABELS,
  type ActorContext,
  type Commune,
  type Municipality,
  type Province,
  type ProvinceId,
  type TerritorialCatalogLog,
  type Unit,
  type UnitType,
} from '../../types';
import { formatUnitOptionLabel, getUnitCode, matchesUnitFilter } from '../../utils/unitCode';

interface CentralTerritoryPageProps {
  actor: ActorContext;
  units: Unit[];
  provinces?: Province[];
  municipalities: Municipality[];
  communes: Commune[];
  catalogLogs: TerritorialCatalogLog[];
  onError: (err: unknown) => void;
}

export function CentralTerritoryPage({
  actor,
  units,
  provinces,
  municipalities,
  communes,
  catalogLogs,
  onError,
}: CentralTerritoryPageProps) {
  const repos = getRepositories();
  const sourceProvinces = useMemo(
    () => (provinces && provinces.length > 0 ? provinces : OFFICIAL_PROVINCES_SEED),
    [provinces]
  );
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const munMap = useMemo(() => new Map(municipalities.map((m) => [m.id, m.name])), [municipalities]);
  const comMap = useMemo(() => new Map(communes.map((c) => [c.id, c.name])), [communes]);

  const [search, setSearch] = useState('');
  const [selectedProvinceFilter, setSelectedProvinceFilter] = useState<ProvinceId | 'ALL'>('ALL');
  const [unitTypeFilter, setUnitTypeFilter] = useState<UnitType | 'ALL'>('ALL');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Unit | null>(null);
  const [modalSeq, setModalSeq] = useState(0);
  const [reparentTarget, setReparentTarget] = useState<Unit | null>(null);

  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [catalogNotice, setCatalogNotice] = useState<string | null>(null);
  const [catEntity, setCatEntity] = useState<'province' | 'municipality' | 'commune'>('municipality');
  const [catProvinceId, setCatProvinceId] = useState<ProvinceId>('luanda');
  const [catMunicipalityId, setCatMunicipalityId] = useState<string>('');
  const [catName, setCatName] = useState('');
  const [catProvCode, setCatProvCode] = useState('');
  const [catProvCapital, setCatProvCapital] = useState('');
  const [catProvRegion, setCatProvRegion] = useState('Nacional');
  const [catIsSeat, setCatIsSeat] = useState(false);
  const [catDiploma, setCatDiploma] = useState('Lei n.º 14/24');
  const [migrating, setMigrating] = useState(false);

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

  const legacyNeedingMigration = useMemo(
    () =>
      units.filter(
        (u) =>
          !u.unitCode ||
          u.needsTerritorialMigration ||
          !u.tipoUnidade ||
          (u.unidadeSuperiorId && u.ancestorIds.length === 0)
      ).length,
    [units]
  );

  const catalogProvinceMuns = useMemo(
    () => municipalities.filter((m) => m.provinceId === catProvinceId),
    [catProvinceId, municipalities]
  );

  const catalogProvinceCommunes = useMemo(
    () => communes.filter((c) => c.provinceId === catProvinceId),
    [catProvinceId, communes]
  );

  const openCreate = () => {
    setEditing(null);
    setModalSeq((s) => s + 1);
    setModalOpen(true);
  };

  const openEdit = (u: Unit) => {
    setEditing(u);
    setModalSeq((s) => s + 1);
    setModalOpen(true);
  };

  const handleSeedCatalog = async () => {
    setCatalogBusy(true);
    setCatalogNotice(null);
    try {
      const res = await repos.catalog.seedOfficialCatalog(actor);
      setCatalogNotice(
        `Carga Lei n.º 14/24 concluída: +${res.provinces} províncias, +${res.municipalities} municípios e +${res.communes} comunas.`
      );
    } catch (err) {
      onError(err);
    } finally {
      setCatalogBusy(false);
    }
  };

  const handleCatalogCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCatalogBusy(true);
    setCatalogNotice(null);
    try {
      if (catEntity === 'province') {
        await repos.catalog.createProvince(
          {
            code: catProvCode,
            name: catName,
            capital: catProvCapital,
            region: catProvRegion,
            diplomaReferencia: catDiploma,
            estado: 'Ativo',
          },
          actor
        );
        setCatalogNotice(`Província "${catName}" registada dinamicamente em /provinces.`);
        setCatProvCode('');
        setCatProvCapital('');
      } else if (catEntity === 'municipality') {
        await repos.catalog.createMunicipality(
          {
            provinceId: catProvinceId,
            name: catName,
            isProvincialSeat: catIsSeat,
            diplomaReferencia: catDiploma,
            estado: 'Ativo',
          },
          actor
        );
        setCatalogNotice(`Município "${catName}" registado com histórico oficial.`);
      } else {
        if (!catMunicipalityId) {
          onError('Seleccione o município oficial para associar a comuna.');
          return;
        }
        await repos.catalog.createCommune(
          {
            municipalityId: catMunicipalityId,
            provinceId: catProvinceId,
            name: catName,
            diplomaReferencia: catDiploma,
            estado: 'Ativo',
          },
          actor
        );
        setCatalogNotice(`Comuna "${catName}" registada com histórico oficial.`);
      }
      setCatName('');
    } catch (err) {
      onError(err);
    } finally {
      setCatalogBusy(false);
    }
  };

  const handleToggleProvinceStatus = async (p: Province) => {
    try {
      await repos.catalog.updateProvince(
        {
          id: p.id,
          code: p.code,
          name: p.name,
          legacyName: p.legacyName,
          capital: p.capital,
          region: p.region,
          diplomaReferencia: p.diplomaReferencia || 'Lei n.º 14/24',
          estado: p.estado === 'Inativo' ? 'Ativo' : 'Inativo',
        },
        actor
      );
    } catch (err) {
      onError(err);
    }
  };

  const handleToggleMunStatus = async (m: Municipality) => {
    try {
      await repos.catalog.updateMunicipality(
        {
          id: m.id,
          provinceId: m.provinceId,
          name: m.name,
          isProvincialSeat: m.isProvincialSeat,
          diplomaReferencia: m.diplomaReferencia,
          estado: m.estado === 'Ativo' ? 'Inativo' : 'Ativo',
        },
        actor
      );
    } catch (err) {
      onError(err);
    }
  };

  const handleToggleCommuneStatus = async (c: Commune) => {
    try {
      await repos.catalog.updateCommune(
        {
          id: c.id,
          municipalityId: c.municipalityId,
          provinceId: c.provinceId,
          name: c.name,
          diplomaReferencia: c.diplomaReferencia,
          estado: c.estado === 'Ativo' ? 'Inativo' : 'Ativo',
        },
        actor
      );
    } catch (err) {
      onError(err);
    }
  };

  const handleMigrateLegacy = async () => {
    setMigrating(true);
    try {
      const count = await repos.units.migrateLegacyUnits(units, actor);
      setCatalogNotice(`Migração concluída: ${count} unidade(s) actualizada(s).`);
    } catch (err) {
      onError(err);
    } finally {
      setMigrating(false);
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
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
            <option value="ALL">Todas as {sourceProvinces.length} Províncias</option>
            {sourceProvinces.map((p) => (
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

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm font-medium text-[#13233D] hover:bg-slate-50"
          >
            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Catálogo Territorial</span>
          </button>

          {legacyNeedingMigration > 0 && (
            <button
              type="button"
              disabled={migrating}
              onClick={() => void handleMigrateLegacy()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Migrar ({legacyNeedingMigration})</span>
            </button>
          )}

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg bg-[#13294B] px-4 text-sm font-medium text-white hover:bg-[#1B3966]"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Nova Unidade</span>
          </button>
        </div>
      </div>

      {catalogNotice && !catalogOpen && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between gap-2">
          <span>{catalogNotice}</span>
          <button
            type="button"
            onClick={() => setCatalogNotice(null)}
            className="font-semibold hover:underline"
          >
            Dispensar
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 min-w-0">
          <AngolaMap
            units={filtered}
            provinces={sourceProvinces}
            selectedProvinceId={selectedProvinceFilter}
            selectedUnitId={selectedUnit?.id ?? null}
            allowedProvinceIds="ALL"
            onSelectProvince={(pid) => setSelectedProvinceFilter(pid)}
            onSelectUnit={(u) => setSelectedUnitId(u.id)}
          />
        </div>

        <div className="lg:col-span-5 min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Ficha Territorial Nacional
              </div>
              <h2 className="text-base font-bold text-[#13233D] truncate mt-0.5">
                {selectedUnit ? formatUnitOptionLabel(selectedUnit) : 'Nenhuma unidade seleccionada'}
              </h2>
            </div>
            {selectedUnit && (
              <div className="flex items-center gap-1.5 shrink-0">
                {selectedUnit.tipoUnidade !== 'COMANDO_NACIONAL' && (
                  <button
                    type="button"
                    onClick={() => setReparentTarget(selectedUnit)}
                    title="Reorganizar subárvore orgânica"
                    className="min-h-[34px] rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-[#13233D] hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reorganizar</span>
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
                  {selectedUnit.codigo && selectedUnit.codigo !== getUnitCode(selectedUnit) && (
                    <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                      Sigla: {selectedUnit.codigo}
                    </div>
                  )}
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
                      ? unitMap.get(selectedUnit.unidadeSuperiorId)
                        ? formatUnitOptionLabel(unitMap.get(selectedUnit.unidadeSuperiorId)!)
                        : selectedUnit.unidadeSuperiorId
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
                    <span className="text-slate-500">Estimativa pelo centro provincial</span>
                  )}
                </div>
                <SyncBadge status={selectedUnit.syncMeta.syncStatus} />
              </div>
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-500">
              Seleccione uma unidade no mapa nacional ou na tabela abaixo.
            </div>
          )}
        </div>
      </div>

      {/* Tabela Nacional Desktop + Cartões Mobile */}
      <div className="md:hidden space-y-2.5">
        {filtered.map((u) => (
          <div
            key={u.id}
            onClick={() => setSelectedUnitId(u.id)}
            className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-sm text-[#13233D] break-words">
                  {formatUnitOptionLabel(u)}
                </div>
                <div className="text-xs text-slate-500">
                  <span className="font-mono">{getUnitCode(u)}</span> ·{' '}
                  {getProvinceById(u.provinceId, sourceProvinces)?.name ?? u.provincia}
                </div>
              </div>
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
            </div>
          </div>
        ))}
      </div>

      <div className="hidden md:block rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
              <th className="py-3 px-4 whitespace-nowrap">Unidade</th>
              <th className="py-3 px-4 whitespace-nowrap">Código Orgânico</th>
              <th className="py-3 px-4 whitespace-nowrap">Tipologia</th>
              <th className="py-3 px-4 whitespace-nowrap">Província / Município</th>
              <th className="py-3 px-4 whitespace-nowrap">Unidade Superior</th>
              <th className="py-3 px-4 whitespace-nowrap">Estado</th>
              <th className="py-3 px-4 whitespace-nowrap">Sincronização</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Acção</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm text-[#1E293B]">
            {filtered.map((u) => (
              <tr
                key={u.id}
                onClick={() => setSelectedUnitId(u.id)}
                className={`hover:bg-slate-50/80 cursor-pointer ${
                  selectedUnit?.id === u.id ? 'bg-sky-50/50' : ''
                }`}
              >
                <td className="py-3 px-4 whitespace-nowrap font-medium">{u.nome}</td>
                <td className="py-3 px-4 font-mono text-xs whitespace-nowrap font-semibold text-[#13233D]">
                  {getUnitCode(u)}
                </td>
                <td className="py-3 px-4 whitespace-nowrap text-xs">
                  {UNIT_TYPE_LABELS[u.tipoUnidade]}
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  {getProvinceById(u.provinceId, sourceProvinces)?.name ?? u.provincia}
                  {u.municipalityId && munMap.get(u.municipalityId)
                    ? ` · ${munMap.get(u.municipalityId)}`
                    : ''}
                </td>
                <td className="py-3 px-4 whitespace-nowrap text-xs">
                  {u.unidadeSuperiorId && unitMap.get(u.unidadeSuperiorId)
                    ? formatUnitOptionLabel(unitMap.get(u.unidadeSuperiorId)!)
                    : '—'}
                </td>
                <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">{u.estado}</td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <SyncBadge status={u.syncMeta.syncStatus} />
                </td>
                <td className="py-3 px-4 whitespace-nowrap text-right">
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
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <UnitFormModal
          key={`central-unit-modal-${modalSeq}-${editing?.id ?? 'new'}`}
          open={modalOpen}
          editing={editing}
          actor={actor}
          units={units}
          provinces={sourceProvinces}
          municipalities={municipalities}
          communes={communes}
          allowedProvinceIds="ALL"
          defaultProvinceId={selectedProvinceFilter !== 'ALL' ? selectedProvinceFilter : 'luanda'}
          restrictToActorScope={false}
          onClose={() => setModalOpen(false)}
          onSaved={(savedId, isNew) => {
            if (isNew) setSelectedUnitId(savedId);
          }}
          onError={onError}
        />
      )}

      {reparentTarget && (
        <ReparentUnitModal
          key={`central-reparent-${reparentTarget.id}`}
          unit={reparentTarget}
          units={units}
          provinces={sourceProvinces}
          municipalities={municipalities}
          communes={communes}
          actor={actor}
          restrictToScope={false}
          onClose={() => setReparentTarget(null)}
          onSuccess={(updatedCount) =>
            setCatalogNotice(
              `Reorganização orgânica concluída atomicamente (${updatedCount} unidade(s) actualizada(s)).`
            )
          }
          onError={onError}
        />
      )}

      {/* Modal Catálogo Territorial Lei n.º 14/24 (Exclusivo Comando Central) */}
      {catalogOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4">
          <div className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5 max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-[#13233D] flex items-center gap-2">
                  <Database className="h-4 w-4 text-[#13294B]" aria-hidden="true" />
                  Catálogo Territorial Oficial (ADMIN_NACIONAL)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Províncias, Municípios e Comunas dinâmicos em Firestore com descontinuação lógica e
                  histórico imutável.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatalogOpen(false)}
                aria-label="Fechar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {catalogNotice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                {catalogNotice}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 p-3">
              <div className="text-xs text-slate-700">
                Catálogo activo: <strong>{sourceProvinces.length}</strong> províncias,{' '}
                <strong>{municipalities.length}</strong> municípios e{' '}
                <strong>{communes.length}</strong> comunas.
              </div>
              <button
                type="button"
                disabled={catalogBusy}
                onClick={() => void handleSeedCatalog()}
                className="min-h-[38px] rounded-lg bg-[#13294B] px-3.5 text-xs font-medium text-white hover:bg-[#1B3966] disabled:opacity-50"
              >
                {catalogBusy ? 'A sincronizar...' : 'Carregar Base Lei n.º 14/24'}
              </button>
            </div>

            <form
              onSubmit={(e) => void handleCatalogCreate(e)}
              className="rounded-xl border border-slate-200 p-3.5 space-y-3"
            >
              <div className="text-xs font-semibold text-[#13233D]">
                Registar Nova Entidade Territorial Oficial
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={catEntity}
                  onChange={(e) =>
                    setCatEntity(e.target.value as 'province' | 'municipality' | 'commune')
                  }
                  className="min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  <option value="province">Província</option>
                  <option value="municipality">Município</option>
                  <option value="commune">Comuna</option>
                </select>
                {catEntity !== 'province' ? (
                  <select
                    value={catProvinceId}
                    onChange={(e) => {
                      setCatProvinceId(e.target.value as ProvinceId);
                      setCatMunicipalityId('');
                    }}
                    className="min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {sourceProvinces.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={5}
                    value={catProvCode}
                    onChange={(e) => setCatProvCode(e.target.value.toUpperCase())}
                    placeholder="Código (ex.: LDA, MLS)"
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm font-mono"
                  />
                )}
              </div>

              {catEntity === 'province' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={catProvCapital}
                    onChange={(e) => setCatProvCapital(e.target.value)}
                    placeholder="Sede / Capital Provincial"
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={catProvRegion}
                    onChange={(e) => setCatProvRegion(e.target.value)}
                    placeholder="Região (ex.: Planalto Central)"
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              )}

              {catEntity === 'commune' && (
                <select
                  required
                  value={catMunicipalityId}
                  onChange={(e) => setCatMunicipalityId(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  <option value="">Seleccionar Município da Província</option>
                  {catalogProvinceMuns.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder={
                    catEntity === 'province'
                      ? 'Nome da Província'
                      : catEntity === 'municipality'
                        ? 'Nome do Município'
                        : 'Nome da Comuna'
                  }
                  className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                />
                <input
                  type="text"
                  required
                  value={catDiploma}
                  onChange={(e) => setCatDiploma(e.target.value)}
                  placeholder="Diploma / Ref. Legal"
                  className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              {catEntity === 'municipality' && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={catIsSeat}
                    onChange={(e) => setCatIsSeat(e.target.checked)}
                  />
                  Sede Provincial
                </label>
              )}

              <button
                type="submit"
                disabled={catalogBusy}
                className="w-full min-h-[42px] rounded-lg bg-[#13294B] text-xs font-semibold text-white hover:bg-[#1B3966] disabled:opacity-50"
              >
                Registar no Catálogo Oficial
              </button>
            </form>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#13233D]">
                Províncias Dinâmicas ({sourceProvinces.length})
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
                {sourceProvinces.map((p) => (
                  <div key={p.id} className="px-3 py-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono text-slate-500 mr-1.5">[{p.code}]</span>
                      <span className="font-medium text-[#13233D]">{p.name}</span>{' '}
                      <span className="text-slate-500">({p.capital})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleProvinceStatus(p)}
                      className={`px-2 py-0.5 rounded font-medium ${
                        p.estado !== 'Inativo'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {p.estado ?? 'Ativo'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#13233D]">
                Municípios em {getProvinceById(catProvinceId, sourceProvinces)?.name} (
                {catalogProvinceMuns.length})
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
                {catalogProvinceMuns.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500">Sem municípios nesta província.</div>
                ) : (
                  catalogProvinceMuns.map((m) => (
                    <div key={m.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-medium text-[#13233D]">{m.name}</span>{' '}
                        <span className="text-slate-500">({m.diplomaReferencia})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleMunStatus(m)}
                        className={`px-2 py-0.5 rounded font-medium ${
                          m.estado === 'Ativo'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {m.estado}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {catalogProvinceCommunes.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#13233D]">
                  Comunas em {getProvinceById(catProvinceId, sourceProvinces)?.name} (
                  {catalogProvinceCommunes.length})
                </div>
                <div className="max-h-32 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {catalogProvinceCommunes.map((c) => (
                    <div key={c.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-medium text-[#13233D]">{c.name}</span>{' '}
                        <span className="text-slate-500">
                          ({munMap.get(c.municipalityId) ?? c.municipalityId})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleCommuneStatus(c)}
                        className={`px-2 py-0.5 rounded font-medium ${
                          c.estado === 'Ativo'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {c.estado}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#13233D]">
                Histórico Imutável do Catálogo ({catalogLogs.length})
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
                {catalogLogs.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500">Sem registos de alterações.</div>
                ) : (
                  catalogLogs.slice(0, 20).map((log) => (
                    <div key={log.id} className="px-3 py-2 text-[11px] flex justify-between gap-2">
                      <span className="text-[#13233D] truncate">{log.resumo}</span>
                      <span className="font-mono text-slate-400 shrink-0">
                        {new Date(log.dataHora).toLocaleDateString('pt-AO')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
