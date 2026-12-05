import { Plus, Search, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../components/SyncBadge';
import { getRepositories } from '../services/repositories';
import {
  ANGOLA_PROVINCES,
  UNIT_STATUSES,
  type ActorContext,
  type AngolaProvince,
  type Unit,
  type UnitStatus,
} from '../types';
import { canManageUnits } from '../utils/permissions';

interface UnitsPageProps {
  actor: ActorContext;
  units: Unit[];
  onError: (err: unknown) => void;
}

export function UnitsPage({ actor, units, onError }: UnitsPageProps) {
  const repos = getRepositories();
  const canEdit = canManageUnits(actor.role);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.nome])), [units]);

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Unit | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [nome, setNome] = useState('');
  const [codigo, setCodigo] = useState('');
  const [provincia, setProvincia] = useState<AngolaProvince>('Luanda');
  const [unidadeSuperiorId, setUnidadeSuperiorId] = useState<string>('');
  const [estado, setEstado] = useState<UnitStatus>('Ativa');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return units;
    return units.filter(
      (u) =>
        u.nome.toLowerCase().includes(q) ||
        u.codigo.toLowerCase().includes(q) ||
        u.provincia.toLowerCase().includes(q)
    );
  }, [search, units]);

  const openCreate = () => {
    setEditing(null);
    setNome('');
    setCodigo('');
    setProvincia('Luanda');
    setUnidadeSuperiorId('');
    setEstado('Ativa');
    setModalOpen(true);
  };

  const openEdit = (u: Unit) => {
    setEditing(u);
    setNome(u.nome);
    setCodigo(u.codigo);
    setProvincia(u.provincia);
    setUnidadeSuperiorId(u.unidadeSuperiorId ?? '');
    setEstado(u.estado);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

    setSubmitting(true);
    try {
      const payload = {
        nome,
        codigo,
        provincia,
        unidadeSuperiorId: unidadeSuperiorId || null,
        estado,
      };
      if (editing) {
        await repos.units.update({ ...payload, id: editing.id }, actor);
      } else {
        await repos.units.create(payload, actor);
      }
      setModalOpen(false);
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nome, Código, Província..."
            className="w-full min-h-[42px] rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
          />
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg bg-[#182945] px-4 text-sm font-medium text-white hover:bg-[#1E3356]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nova Unidade
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
              <th className="py-3 px-4 whitespace-nowrap">Nome</th>
              <th className="py-3 px-4 whitespace-nowrap">Código</th>
              <th className="py-3 px-4 whitespace-nowrap">Província</th>
              <th className="py-3 px-4 whitespace-nowrap">Unidade Superior</th>
              <th className="py-3 px-4 whitespace-nowrap">Estado</th>
              <th className="py-3 px-4 whitespace-nowrap">Sincronização</th>
              {canEdit && <th className="py-3 px-4 whitespace-nowrap text-right">Ação</th>}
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
                <tr key={u.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 whitespace-nowrap font-medium">{u.nome}</td>
                  <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{u.codigo}</td>
                  <td className="py-3 px-4 whitespace-nowrap">{u.provincia}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {u.unidadeSuperiorId ? unitMap.get(u.unidadeSuperiorId) ?? '—' : '—'}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">{u.estado}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <SyncBadge status={u.syncMeta.syncStatus} />
                  </td>
                  {canEdit && (
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="min-h-[36px] px-2.5 text-xs font-medium text-[#182945] hover:underline"
                      >
                        Editar
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#13233D]">
                {editing ? 'Editar Unidade' : 'Nova Unidade'}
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
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nome</label>
                <input
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="1ª Esquadra"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Código</label>
                  <input
                    type="text"
                    required
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value)}
                    placeholder="ESQ-01"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Província</label>
                  <select
                    value={provincia}
                    onChange={(e) => setProvincia(e.target.value as AngolaProvince)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {ANGOLA_PROVINCES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Unidade Superior
                  </label>
                  <select
                    value={unidadeSuperiorId}
                    onChange={(e) => setUnidadeSuperiorId(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    <option value="">Nenhuma</option>
                    {units
                      .filter((u) => !editing || u.id !== editing.id)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nome}
                        </option>
                      ))}
                  </select>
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
