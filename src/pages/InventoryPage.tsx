import { Plus, Search, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../components/SyncBadge';
import { getRepositories } from '../services/repositories';
import {
  ASSET_STATUSES,
  type ActorContext,
  type Asset,
  type AssetStatus,
  type Personnel,
  type SectorCapabilities,
  type Unit,
} from '../types';
import { buildInventoryCsv, downloadCsvFile } from '../utils/csv';
import { maskPersonName } from '../utils/masking';
import { canManageUnits, canWriteInventory } from '../utils/permissions';

interface InventoryPageProps {
  actor: ActorContext;
  assets: Asset[];
  units: Unit[];
  personnel: Personnel[];
  capabilities: SectorCapabilities;
  onError: (err: unknown) => void;
}

export function InventoryPage({
  actor,
  assets,
  units,
  personnel,
  capabilities,
  onError,
}: InventoryPageProps) {
  const repos = getRepositories();
  const canCreate = canWriteInventory(actor.role) && capabilities.canCreateAssets;
  const canEdit = canWriteInventory(actor.role) && capabilities.canEditAssets;
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.nome])), [units]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [unitFilter, setUnitFilter] = useState<string>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Asset | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [numeroSerie, setNumeroSerie] = useState('');
  const [categoria, setCategoria] = useState('');
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('');
  const [dataAquisicao, setDataAquisicao] = useState(new Date().toISOString().slice(0, 10));
  const [unidadeId, setUnidadeId] = useState(actor.unidadeId);
  const [responsavelId, setResponsavelId] = useState<string>('');
  const [estado, setEstado] = useState<AssetStatus>('Em Arrecadação');
  const [observacoes, setObservacoes] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (statusFilter !== 'ALL' && a.estado !== statusFilter) return false;
      if (unitFilter !== 'ALL' && a.unidadeId !== unitFilter) return false;
      if (!q) return true;
      return (
        a.numeroSerie.toLowerCase().includes(q) ||
        a.categoria.toLowerCase().includes(q) ||
        a.marca.toLowerCase().includes(q) ||
        a.modelo.toLowerCase().includes(q)
      );
    });
  }, [assets, search, statusFilter, unitFilter]);

  const openCreate = () => {
    if (!canCreate) return;
    setEditing(null);
    setNumeroSerie('');
    setCategoria('');
    setMarca('');
    setModelo('');
    setDataAquisicao(new Date().toISOString().slice(0, 10));
    setUnidadeId(actor.unidadeId);
    setResponsavelId('');
    setEstado('Em Arrecadação');
    setObservacoes('');
    setModalOpen(true);
  };

  const openEdit = (asset: Asset) => {
    if (!canEdit) return;
    setEditing(asset);
    setNumeroSerie(asset.numeroSerie);
    setCategoria(asset.categoria);
    setMarca(asset.marca);
    setModelo(asset.modelo);
    setDataAquisicao(asset.dataAquisicao);
    setUnidadeId(asset.unidadeId);
    setResponsavelId(asset.responsavelAtualId ?? '');
    setEstado(asset.estado);
    setObservacoes(asset.observacoes);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (editing ? !canEdit : !canCreate) return;

    const chosenPerson = capabilities.canViewPii
      ? personnel.find((p) => p.id === responsavelId)
      : undefined;
    const effectiveUnitId = actor.scopeMode === 'EXACT' ? actor.unidadeId : unidadeId;
    const selectedUnit = units.find((u) => u.id === effectiveUnitId) ?? null;
    setSubmitting(true);
    try {
      const payload = {
        numeroSerie,
        categoria,
        marca,
        modelo,
        dataAquisicao,
        unidadeId: effectiveUnitId,
        responsavelAtualId: chosenPerson ? chosenPerson.id : null,
        responsavelAtualNome: chosenPerson ? chosenPerson.nomeCompleto : 'Arrecadação',
        estado,
        observacoes,
      };

      if (editing) {
        await repos.inventory.update({ ...payload, id: editing.id }, actor, selectedUnit);
      } else {
        await repos.inventory.create(payload, actor, selectedUnit);
      }
      setModalOpen(false);
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = () => {
    if (!capabilities.canExportCsv) return;
    const csv = buildInventoryCsv(filtered, units, actor.role, capabilities.canViewPii);
    downloadCsvFile(`sincra_inventario_${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar Nº Série, Marca..."
              className="w-full min-h-[42px] rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrar Estado"
            className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm bg-white"
          >
            <option value="ALL">Todos Estados</option>
            {ASSET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {actor.scopeMode !== 'EXACT' && (
            <select
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              aria-label="Filtrar Unidade"
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm bg-white"
            >
              <option value="ALL">Todas Unidades</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {capabilities.canExportCsv && (
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-[#13233D] hover:bg-slate-50 whitespace-nowrap"
            >
              Exportar CSV
            </button>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={openCreate}
              className="hidden md:inline-flex items-center gap-1.5 min-h-[42px] rounded-lg bg-[#182945] px-4 text-sm font-medium text-white hover:bg-[#1E3356] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Novo Bem
            </button>
          )}
        </div>
      </div>

      {/* Tabela única responsiva */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
              <th className="py-3 px-4 whitespace-nowrap">Nº Série</th>
              <th className="py-3 px-4 whitespace-nowrap">Categoria</th>
              <th className="py-3 px-4 whitespace-nowrap">Marca / Modelo</th>
              <th className="py-3 px-4 whitespace-nowrap">Unidade</th>
              <th className="py-3 px-4 whitespace-nowrap">Responsável</th>
              <th className="py-3 px-4 whitespace-nowrap">Estado</th>
              <th className="py-3 px-4 whitespace-nowrap">Sincronização</th>
              {canEdit && <th className="py-3 px-4 whitespace-nowrap text-right">Ação</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm text-[#1E293B]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canEdit ? 8 : 7} className="py-8 text-center text-slate-500">
                  Sem bens encontrados.
                </td>
              </tr>
            ) : (
              filtered.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 font-mono text-xs font-medium whitespace-nowrap">
                    {a.numeroSerie}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">{a.categoria}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {a.marca} · {a.modelo}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {unitMap.get(a.unidadeId) ?? a.unidadeId}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {maskPersonName(a.responsavelAtualNome, actor.role, capabilities.canViewPii)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">{a.estado}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <SyncBadge status={a.syncMeta.syncStatus} />
                  </td>
                  {canEdit && (
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      {a.estado !== 'Abatido' && (
                        <button
                          type="button"
                          onClick={() => openEdit(a)}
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

      {/* Botão flutuante ergonómico na zona do polegar em mobile */}
      {canCreate && (
        <div className="md:hidden fixed bottom-[76px] inset-x-3 z-30">
          <button
            type="button"
            onClick={openCreate}
            className="w-full min-h-[48px] rounded-xl bg-[#13294B] text-white text-sm font-medium shadow-lg flex items-center justify-center gap-2"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Novo Bem
          </button>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#13233D]">
                {editing ? 'Editar Bem' : 'Novo Bem'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nº Série</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editing && !canManageUnits(actor.role))}
                    value={numeroSerie}
                    onChange={(e) => setNumeroSerie(e.target.value)}
                    placeholder="SN-0001"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Categoria</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editing && !canManageUnits(actor.role))}
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    placeholder="Informática"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Marca</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editing && !canManageUnits(actor.role))}
                    value={marca}
                    onChange={(e) => setMarca(e.target.value)}
                    placeholder="Dell"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Modelo</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editing && !canManageUnits(actor.role))}
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    placeholder="Latitude 5440"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Data Aquisição
                  </label>
                  <input
                    type="date"
                    required
                    disabled={Boolean(editing && !canManageUnits(actor.role))}
                    value={dataAquisicao}
                    onChange={(e) => setDataAquisicao(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Unidade</label>
                  <select
                    value={actor.scopeMode === 'EXACT' ? actor.unidadeId : unidadeId}
                    disabled={actor.scopeMode === 'EXACT'}
                    onChange={(e) => setUnidadeId(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white disabled:bg-slate-50"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Responsável
                  </label>
                  <select
                    value={responsavelId}
                    disabled={!capabilities.canViewPii}
                    onChange={(e) => setResponsavelId(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white disabled:bg-slate-50"
                  >
                    <option value="">Arrecadação</option>
                    {capabilities.canViewPii &&
                      personnel
                        .filter((p) => p.estado === 'Ativo')
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nomeCompleto}
                          </option>
                        ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
                  <select
                    value={estado}
                    onChange={(e) => setEstado(e.target.value as AssetStatus)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {ASSET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Observações</label>
                <input
                  type="text"
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Observações"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-lg bg-[#182945] text-sm font-medium text-white hover:bg-[#1E3356] disabled:opacity-50"
              >
                {submitting ? 'A guardar...' : 'Guardar'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
