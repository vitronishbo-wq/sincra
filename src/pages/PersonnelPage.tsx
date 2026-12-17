import { Plus, Search, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../components/SyncBadge';
import { getRepositories } from '../services/repositories';
import {
  PERSONNEL_STATUSES,
  type ActorContext,
  type Personnel,
  type PersonnelStatus,
  type SectorCapabilities,
  type Unit,
} from '../types';
import { buildPersonnelCsv, downloadCsvFile } from '../utils/csv';
import { isAuditorRole } from '../utils/masking';
import { canWritePersonnel } from '../utils/permissions';
import { formatUnitOptionLabel } from '../utils/unitCode';

interface PersonnelPageProps {
  actor: ActorContext;
  personnel: Personnel[];
  units: Unit[];
  capabilities: SectorCapabilities;
  onError: (err: unknown) => void;
}

export function PersonnelPage({
  actor,
  personnel,
  units,
  capabilities,
  onError,
}: PersonnelPageProps) {
  const repos = getRepositories();
  const canWrite = canWritePersonnel(actor.role) && capabilities.canManagePersonnel;
  const unitMap = useMemo(
    () => new Map(units.map((u) => [u.id, formatUnitOptionLabel(u)])),
    [units]
  );

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Personnel | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [nomeCompleto, setNomeCompleto] = useState('');
  const [numeroMatricula, setNumeroMatricula] = useState('');
  const [cargo, setCargo] = useState('');
  const [unidadeId, setUnidadeId] = useState(actor.unidadeId);
  const [estado, setEstado] = useState<PersonnelStatus>('Ativo');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return personnel;
    return personnel.filter(
      (p) =>
        p.nomeCompleto.toLowerCase().includes(q) ||
        p.numeroMatricula.toLowerCase().includes(q) ||
        p.cargo.toLowerCase().includes(q)
    );
  }, [personnel, search]);

  if (isAuditorRole(actor.role) || !capabilities.canViewPii) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        {isAuditorRole(actor.role)
          ? 'Dados nominais ocultos ao perfil Auditor (Sigilo PII).'
          : 'Dados nominais ocultos pela política de contenção / sigilo PII deste sector.'}
      </div>
    );
  }

  const openCreate = () => {
    if (!canWrite) return;
    setEditing(null);
    setNomeCompleto('');
    setNumeroMatricula('');
    setCargo('');
    setUnidadeId(actor.unidadeId);
    setEstado('Ativo');
    setModalOpen(true);
  };

  const openEdit = (p: Personnel) => {
    if (!canWrite) return;
    setEditing(p);
    setNomeCompleto(p.nomeCompleto);
    setNumeroMatricula(p.numeroMatricula);
    setCargo(p.cargo);
    setUnidadeId(p.unidadeId);
    setEstado(p.estado);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;

    const effectiveUnitId = actor.scopeMode === 'EXACT' ? actor.unidadeId : unidadeId;
    const selectedUnit = units.find((u) => u.id === effectiveUnitId) ?? null;
    setSubmitting(true);
    try {
      const payload = {
        nomeCompleto,
        numeroMatricula,
        cargo,
        unidadeId: effectiveUnitId,
        estado,
      };
      if (editing) {
        await repos.personnel.update({ ...payload, id: editing.id }, actor, selectedUnit, {
          canViewPii: capabilities.canViewPii,
        });
      } else {
        await repos.personnel.create(payload, actor, selectedUnit, {
          canViewPii: capabilities.canViewPii,
        });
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
    const csv = buildPersonnelCsv(filtered, units, actor.role, capabilities.canViewPii);
    downloadCsvFile(`sincra_responsaveis_${new Date().toISOString().slice(0, 10)}.csv`, csv);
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
            placeholder="Nome, Matrícula, Cargo..."
            className="w-full min-h-[42px] rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {capabilities.canExportCsv && (
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-[#13233D] hover:bg-slate-50"
            >
              Exportar CSV
            </button>
          )}

          {canWrite && (
            <button
              type="button"
              onClick={openCreate}
              className="hidden md:inline-flex items-center gap-1.5 min-h-[42px] rounded-lg bg-[#182945] px-4 text-sm font-medium text-white hover:bg-[#1E3356]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Novo Responsável
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
              <th className="py-3 px-4 whitespace-nowrap">Nome Completo</th>
              <th className="py-3 px-4 whitespace-nowrap">Nº Matrícula</th>
              <th className="py-3 px-4 whitespace-nowrap">Cargo/Função</th>
              <th className="py-3 px-4 whitespace-nowrap">Unidade</th>
              <th className="py-3 px-4 whitespace-nowrap">Estado</th>
              <th className="py-3 px-4 whitespace-nowrap">Sincronização</th>
              {canWrite && <th className="py-3 px-4 whitespace-nowrap text-right">Ação</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm text-[#1E293B]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canWrite ? 7 : 6} className="py-8 text-center text-slate-500">
                  Sem responsáveis registados.
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 whitespace-nowrap font-medium">{p.nomeCompleto}</td>
                  <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                    {p.numeroMatricula}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">{p.cargo}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {unitMap.get(p.unidadeId) ?? p.unidadeId}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">{p.estado}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <SyncBadge status={p.syncMeta.syncStatus} />
                  </td>
                  {canWrite && (
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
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

      {canWrite && (
        <div className="md:hidden fixed bottom-[76px] inset-x-3 z-30">
          <button
            type="button"
            onClick={openCreate}
            className="w-full min-h-[48px] rounded-xl bg-[#13294B] text-white text-sm font-medium shadow-lg flex items-center justify-center gap-2"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Novo Responsável
          </button>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#13233D]">
                {editing ? 'Editar Responsável' : 'Novo Responsável'}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  required
                  value={nomeCompleto}
                  onChange={(e) => setNomeCompleto(e.target.value)}
                  placeholder="Nome Completo"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nº Matrícula
                  </label>
                  <input
                    type="text"
                    required
                    value={numeroMatricula}
                    onChange={(e) => setNumeroMatricula(e.target.value)}
                    placeholder="MAT-001"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
                  <select
                    value={estado}
                    onChange={(e) => setEstado(e.target.value as PersonnelStatus)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {PERSONNEL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cargo/Função
                </label>
                <input
                  type="text"
                  required
                  value={cargo}
                  onChange={(e) => setCargo(e.target.value)}
                  placeholder="Chefe de Secção"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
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
                      {formatUnitOptionLabel(u)}
                    </option>
                  ))}
                </select>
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
