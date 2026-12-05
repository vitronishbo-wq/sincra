import { Plus, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../components/SyncBadge';
import { getRepositories } from '../services/repositories';
import {
  USER_ROLES,
  USER_STATUSES,
  type ActorContext,
  type AppUser,
  type Unit,
  type UserRole,
  type UserStatus,
} from '../types';
import { canAdminModifyUser, canManageUsers } from '../utils/permissions';

interface UsersPageProps {
  actor: ActorContext;
  users: AppUser[];
  units: Unit[];
  isOnline: boolean;
  onError: (err: unknown) => void;
}

export function UsersPage({ actor, users, units, isOnline, onError }: UsersPageProps) {
  const repos = getRepositories();
  const isAdmin = canManageUsers(actor.role);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.nome])), [units]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('Operador');
  const [unidadeId, setUnidadeId] = useState(actor.unidadeId);
  const [estado, setEstado] = useState<UserStatus>('Ativo');

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Acesso restrito a Administradores.
      </div>
    );
  }

  const openCreate = () => {
    setEditing(null);
    setNome('');
    setEmail('');
    setPassword('');
    setRole('Operador');
    setUnidadeId(units[0]?.id ?? actor.unidadeId);
    setEstado('Ativo');
    setModalOpen(true);
  };

  const openEdit = (u: AppUser) => {
    const check = canAdminModifyUser(actor.uid, u.uid, actor.role);
    if (!check.allowed) {
      onError(check.reason ?? 'Operação bloqueada.');
      return;
    }
    setEditing(u);
    setNome(u.nome);
    setEmail(u.email);
    setPassword('');
    setRole(u.role);
    setUnidadeId(u.unidadeId);
    setEstado(u.estado);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      onError('Provisionamento de utilizadores requer ligação online.');
      return;
    }
    setSubmitting(true);
    try {
      if (editing) {
        await repos.users.updateUser(
          {
            uid: editing.uid,
            nome,
            role,
            unidadeId,
            estado,
          },
          actor
        );
      } else {
        await repos.users.provisionUser(
          {
            nome,
            email,
            password,
            role,
            unidadeId,
            estado,
          },
          actor
        );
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
        <div className="text-sm font-medium text-slate-700">Gestão Institucional de Utilizadores</div>
        <button
          type="button"
          disabled={!isOnline}
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg bg-[#13294B] px-4 text-sm font-medium text-white hover:bg-[#1B3966] disabled:opacity-50 shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Provisionar Utilizador
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
              <th className="py-3 px-4 whitespace-nowrap">Nome</th>
              <th className="py-3 px-4 whitespace-nowrap">Email</th>
              <th className="py-3 px-4 whitespace-nowrap">Perfil</th>
              <th className="py-3 px-4 whitespace-nowrap">Unidade</th>
              <th className="py-3 px-4 whitespace-nowrap">Estado</th>
              <th className="py-3 px-4 whitespace-nowrap">Sincronização</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm text-[#1E293B]">
            {users.map((u) => {
              const isSelf = u.uid === actor.uid;
              return (
                <tr key={u.uid} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 whitespace-nowrap font-medium">{u.nome}</td>
                  <td className="py-3 px-4 whitespace-nowrap font-mono text-xs">{u.email}</td>
                  <td className="py-3 px-4 whitespace-nowrap">{u.role}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {unitMap.get(u.unidadeId) ?? u.unidadeId}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">{u.estado}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <SyncBadge status={u.syncMeta.syncStatus} />
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-right">
                    {isSelf ? (
                      <span className="text-xs text-slate-400">Sessão Atual</span>
                    ) : (
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => openEdit(u)}
                        className="min-h-[36px] px-2.5 text-xs font-medium text-[#182945] hover:underline disabled:opacity-40"
                      >
                        Editar
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#13233D]">
                {editing ? 'Editar Utilizador' : 'Provisionar Utilizador'}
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
                  placeholder="Nome Completo"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              {!editing && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="operador@instituicao.ao"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Palavra-passe
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Perfil</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
                  <select
                    value={estado}
                    onChange={(e) => setEstado(e.target.value as UserStatus)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {USER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Unidade</label>
                <select
                  value={unidadeId}
                  onChange={(e) => setUnidadeId(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nome}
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
