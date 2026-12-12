import { Plus, Shield, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../components/SyncBadge';
import { OFFICIAL_PROVINCES_SEED } from '../data/angolaGeography';
import { getRepositories } from '../services/repositories';
import {
  ROLE_LABELS,
  USER_STATUSES,
  type ActorContext,
  type AppUser,
  type Province,
  type ProvinceId,
  type RoleCode,
  type ScopeMode,
  type ScopeType,
  type SectorCapabilities,
  type Unit,
  type UserStatus,
} from '../types';
import {
  canAdminModifyUser,
  canManageUsers,
  defaultScopeForRole,
  getAllowedProvinceIds,
  getAssignableRolesForCreator,
  isRoleWithinPolicyCeiling,
  isUnitWithinScope,
  resolveTerritorialScope,
} from '../utils/permissions';

interface UsersPageProps {
  actor: ActorContext;
  users: AppUser[];
  units: Unit[];
  provinces?: Province[];
  capabilities?: SectorCapabilities;
  isOnline: boolean;
  onError: (err: unknown) => void;
}

export function UsersPage({
  actor,
  users,
  units,
  provinces,
  capabilities,
  isOnline,
  onError,
}: UsersPageProps) {
  const repos = getRepositories();
  const sourceProvinces = useMemo(
    () => (provinces && provinces.length > 0 ? provinces : OFFICIAL_PROVINCES_SEED),
    [provinces]
  );
  const isAdmin = canManageUsers(actor.role);
  const assignableRoles = useMemo(() => {
    const base = getAssignableRolesForCreator(actor);
    if (!capabilities) return base;
    if (actor.role === 'ADMIN_NACIONAL' && actor.scopeMode === 'NATIONAL') return base;
    return base.filter((r) => isRoleWithinPolicyCeiling(r, capabilities.maxAssignableRole));
  }, [actor, capabilities]);

  const canManageInSector =
    isAdmin &&
    (capabilities ? capabilities.canManageUsersInSector : true) &&
    assignableRoles.length > 0;

  const allowedProvinces = useMemo(() => getAllowedProvinceIds(actor), [actor]);
  const scopedUnits = useMemo(
    () => units.filter((u) => isUnitWithinScope(u, actor)),
    [actor, units]
  );
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<RoleCode>(assignableRoles[0] ?? 'OPERADOR');
  const [unidadeId, setUnidadeId] = useState(actor.unidadeId);
  const [scopeType, setScopeType] = useState<ScopeType>('UNIT');
  const [scopeMode, setScopeMode] = useState<ScopeMode>('EXACT');
  const [provinceIds, setProvinceIds] = useState<ProvinceId[]>(actor.provinceIds);
  const [estado, setEstado] = useState<UserStatus>('Ativo');

  const availableProvinceList = useMemo(() => {
    if (allowedProvinces === 'ALL') return sourceProvinces;
    return sourceProvinces.filter((p) => allowedProvinces.includes(p.id));
  }, [allowedProvinces, sourceProvinces]);

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Acesso restrito a Administradores.
      </div>
    );
  }

  const syncDefaultsForRole = (nextRole: RoleCode, targetUnitId: string) => {
    const def = defaultScopeForRole(nextRole);
    setRole(nextRole);
    setScopeType(def.scopeType);
    setScopeMode(def.scopeMode);
    if (def.scopeMode === 'NATIONAL') {
      setProvinceIds([]);
    } else {
      const unitProv = unitMap.get(targetUnitId)?.provinceId ?? actor.provinceIds[0] ?? 'luanda';
      setProvinceIds([unitProv]);
    }
  };

  const openCreate = () => {
    if (!canManageInSector) return;
    const firstRole =
      (assignableRoles.includes('OPERADOR') ? 'OPERADOR' : assignableRoles[0]) ?? 'OPERADOR';
    const firstUnitId = scopedUnits[0]?.id ?? actor.unidadeId;
    setEditing(null);
    setNome('');
    setEmail('');
    setPassword('');
    setUnidadeId(firstUnitId);
    setEstado('Ativo');
    syncDefaultsForRole(firstRole, firstUnitId);
    setModalOpen(true);
  };

  const openEdit = (u: AppUser) => {
    if (!canManageInSector) return;
    const check = canAdminModifyUser(actor.uid, u.uid, actor.role);
    if (!check.allowed) {
      onError(check.reason ?? 'Operação bloqueada.');
      return;
    }
    const targetUnit = unitMap.get(u.unidadeId);
    const resolved = resolveTerritorialScope(u, targetUnit?.provinceId);
    setEditing(u);
    setNome(u.nome);
    setEmail(u.email);
    setPassword('');
    const nextRole = assignableRoles.includes(resolved.role)
      ? resolved.role
      : assignableRoles[0] ?? 'OPERADOR';
    setRole(nextRole);
    setUnidadeId(u.unidadeId);
    setScopeType(resolved.scopeType);
    setScopeMode(resolved.scopeMode);
    setProvinceIds(resolved.provinceIds);
    setEstado(u.estado);
    setModalOpen(true);
  };

  const toggleProvince = (pid: ProvinceId) => {
    setProvinceIds((prev) =>
      prev.includes(pid) ? prev.filter((item) => item !== pid) : [...prev, pid]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageInSector) return;
    if (!isOnline) {
      onError('Provisionamento de utilizadores requer ligação online.');
      return;
    }

    const effectiveScopeUnitId = scopeMode === 'NATIONAL' ? null : unidadeId;
    const effectiveProvinces =
      scopeMode === 'NATIONAL'
        ? []
        : provinceIds.length > 0
          ? provinceIds
          : unitMap.get(unidadeId)
            ? [unitMap.get(unidadeId)!.provinceId]
            : actor.provinceIds;

    setSubmitting(true);
    try {
      if (editing) {
        await repos.users.updateUser(
          {
            uid: editing.uid,
            nome,
            role,
            unidadeId,
            scopeType,
            scopeMode,
            scopeUnitId: effectiveScopeUnitId,
            provinceIds: effectiveProvinces,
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
            scopeType,
            scopeMode,
            scopeUnitId: effectiveScopeUnitId,
            provinceIds: effectiveProvinces,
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
        <div>
          <div className="text-sm font-semibold text-[#13233D]">
            Gestão Territorial de Utilizadores
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {capabilities && !capabilities.canManageUsersInSector
              ? capabilities.isLockdown
                ? 'Provisionamento suspenso: sector sob Lockdown de emergência.'
                : 'Em Nível 1 (Contenção), o provisionamento local de contas encontra-se suspenso.'
              : actor.isLegacyCompat && actor.scopeMode === 'EXACT'
                ? 'Conta legada restrita à unidade original (EXACT). Atribuição territorial aguarda revisão do Administrador Nacional.'
                : `O seu perfil (${ROLE_LABELS[actor.role]}) apenas pode atribuir perfis até ao tecto da política do sector (${ROLE_LABELS[capabilities?.maxAssignableRole ?? 'ADMIN_PROVINCIAL']}).`}
          </div>
        </div>
        {canManageInSector && (
          <button
            type="button"
            disabled={!isOnline}
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg bg-[#13294B] px-4 text-sm font-medium text-white hover:bg-[#1B3966] disabled:opacity-50 shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Provisionar Utilizador
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
              <th className="py-3 px-4 whitespace-nowrap">Nome</th>
              <th className="py-3 px-4 whitespace-nowrap">Email</th>
              <th className="py-3 px-4 whitespace-nowrap">Perfil</th>
              <th className="py-3 px-4 whitespace-nowrap">Âmbito Territorial</th>
              <th className="py-3 px-4 whitespace-nowrap">Unidade</th>
              <th className="py-3 px-4 whitespace-nowrap">Estado</th>
              <th className="py-3 px-4 whitespace-nowrap">Sincronização</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Acção</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm text-[#1E293B]">
            {users.map((u) => {
              const isSelf = u.uid === actor.uid;
              const uUnit = unitMap.get(u.unidadeId);
              const resolved = resolveTerritorialScope(u, uUnit?.provinceId);
              const scopeSummary =
                resolved.scopeMode === 'NATIONAL'
                  ? 'Nacional'
                  : resolved.scopeType === 'PROVINCE'
                    ? `Provincial (${resolved.provinceIds.join(', ') || '—'})`
                    : resolved.scopeMode === 'SUBTREE'
                      ? 'Sub-árvore Unidade'
                      : 'Unidade Exacta';

              return (
                <tr key={u.uid} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 whitespace-nowrap font-medium">{u.nome}</td>
                  <td className="py-3 px-4 whitespace-nowrap font-mono text-xs">{u.email}</td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                    {ROLE_LABELS[resolved.role]}
                    {resolved.isLegacyCompat && (
                      <span className="ml-1.5 text-[10px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                        Legado
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600">
                    {scopeSummary}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">{uUnit?.nome ?? u.unidadeId}</td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">{u.estado}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <SyncBadge status={u.syncMeta.syncStatus} />
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-right">
                    {isSelf ? (
                      <span className="text-xs text-slate-400">Sessão Actual</span>
                    ) : canManageInSector ? (
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => openEdit(u)}
                        className="min-h-[36px] px-2.5 text-xs font-medium text-[#182945] hover:underline disabled:opacity-40"
                      >
                        Editar
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">Só-leitura</span>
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
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#13233D] flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#13294B]" aria-hidden="true" />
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Perfil</label>
                  <select
                    value={role}
                    onChange={(e) => syncDefaultsForRole(e.target.value as RoleCode, unidadeId)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Unidade de Referência
                </label>
                <select
                  value={unidadeId}
                  onChange={(e) => {
                    const nextUnitId = e.target.value;
                    setUnidadeId(nextUnitId);
                    if (scopeMode !== 'NATIONAL') {
                      const prov = unitMap.get(nextUnitId)?.provinceId;
                      if (prov && provinceIds.length === 0) {
                        setProvinceIds([prov]);
                      }
                    }
                  }}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  {scopedUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nome} ({u.provincia})
                    </option>
                  ))}
                </select>
              </div>

              {scopeMode !== 'NATIONAL' && scopeType === 'PROVINCE' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="text-xs font-semibold text-[#13233D]">
                    Províncias da Competência
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                    {availableProvinceList.map((p) => (
                      <label key={p.id} className="inline-flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={provinceIds.includes(p.id)}
                          onChange={() => toggleProvince(p.id)}
                        />
                        <span className="truncate">{p.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-sm font-medium text-white hover:bg-[#1B3966] disabled:opacity-50"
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
