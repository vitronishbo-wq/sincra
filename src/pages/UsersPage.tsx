import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../components/SyncBadge';
import { UnitInlinePicker } from '../components/UnitInlinePicker';
import { OFFICIAL_PROVINCES_SEED, getProvinceById } from '../data/angolaGeography';
import {
  codenameToAuthEmail,
  normalizeCodename,
  suggestOperationalCodename,
  validateCodenameFormat,
} from '../services/auth/codenameAuth';
import {
  generateNonTrivialProvisionalPin6,
  validateShiftPinFormat,
} from '../services/auth/sentinelPin';
import { getRepositories } from '../services/repositories';
import {
  ROLE_LABELS,
  USER_STATUSES,
  type ActorContext,
  type AppUser,
  type IssuedActivationCodeResult,
  type Municipality,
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
  containsExplicitNipPattern,
  getPersonnelOperationalCodename,
  isAuditorRole,
  maskEmail,
} from '../utils/masking';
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
import { formatUnitOptionLabel, getUnitCode } from '../utils/unitCode';

interface UsersPageProps {
  actor: ActorContext;
  users: AppUser[];
  units: Unit[];
  provinces?: Province[];
  municipalities?: Municipality[];
  capabilities?: SectorCapabilities;
  allowCentralDirectoryPrebind?: boolean;
  isOnline: boolean;
  onError: (err: unknown) => void;
}

export function UsersPage({
  actor,
  users,
  units,
  provinces,
  municipalities,
  capabilities,
  allowCentralDirectoryPrebind = false,
  isOnline,
  onError,
}: UsersPageProps) {
  const repos = getRepositories();
  const sourceProvinces = useMemo(
    () => (provinces && provinces.length > 0 ? provinces : OFFICIAL_PROVINCES_SEED),
    [provinces]
  );
  const isAdmin = canManageUsers(actor.role);
  const isNationalAdmin = actor.role === 'ADMIN_NACIONAL' && actor.scopeMode === 'NATIONAL';
  const canViewPii = !isAuditorRole(actor.role) && (capabilities ? capabilities.canViewPii : true);
  const canUseCentralDirectory =
    allowCentralDirectoryPrebind && isNationalAdmin && canViewPii;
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

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showProvisionDetails, setShowProvisionDetails] = useState(false);

  const [provisionMode, setProvisionMode] = useState<'CODENAME_PIN' | 'TOKEN'>('CODENAME_PIN');
  const [codename, setCodename] = useState('');
  const [provisionalPin6, setProvisionalPin6] = useState('');
  const [issuedCreds, setIssuedCreds] = useState<{
    codename: string;
    pin6: string;
    unitLabel: string;
    roleLabel: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const [nome, setNome] = useState('');
  const [targetLabel, setTargetLabel] = useState('');
  const [nomeCivil, setNomeCivil] = useState('');
  const [numeroNip, setNumeroNip] = useState('');
  const [sessionAlias, setSessionAlias] = useState('');
  const [motivo, setMotivo] = useState('');
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [issuedToken, setIssuedToken] = useState<IssuedActivationCodeResult | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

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

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const uUnit = unitMap.get(u.unidadeId);
      const resolved = resolveTerritorialScope(u, uUnit?.provinceId);
      const opCode = (u.codename || getPersonnelOperationalCodename(u.uid)).toLowerCase();
      const unitLabel = uUnit ? formatUnitOptionLabel(uUnit).toLowerCase() : u.unidadeId.toLowerCase();
      const roleLabel = ROLE_LABELS[resolved.role].toLowerCase();
      const statusLabel = u.estado.toLowerCase();
      if (canViewPii) {
        return (
          u.nome.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          opCode.includes(q) ||
          roleLabel.includes(q) ||
          statusLabel.includes(q) ||
          unitLabel.includes(q)
        );
      }
      return (
        opCode.includes(q) ||
        roleLabel.includes(q) ||
        statusLabel.includes(q) ||
        unitLabel.includes(q)
      );
    });
  }, [users, search, canViewPii, unitMap]);

  const selectedUnit = unitMap.get(unidadeId);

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
    const firstUnitProv = unitMap.get(firstUnitId)?.provinceId ?? 'OP';
    setEditing(null);
    setProvisionMode('CODENAME_PIN');
    setShowProvisionDetails(false);
    setCodename(suggestOperationalCodename(firstUnitProv.slice(0, 3)));
    setProvisionalPin6(generateNonTrivialProvisionalPin6());
    setIssuedCreds(null);
    setCopiedCreds(false);
    setNome('');
    setTargetLabel('');
    setNomeCivil('');
    setNumeroNip('');
    setSessionAlias('');
    setMotivo('');
    setExpiresInHours(24);
    setIssuedToken(null);
    setCopiedToken(false);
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
    setShowProvisionDetails(false);
    setNome(canViewPii ? u.nome : getPersonnelOperationalCodename(u.uid));
    setIssuedToken(null);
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

  const hasIdentityPrebind =
    canUseCentralDirectory && Boolean(nomeCivil.trim() || numeroNip.trim());

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageInSector) return;
    if (!isOnline) {
      onError('Operação requer ligação online ao servidor.');
      return;
    }

    if (!editing && (containsExplicitNipPattern(targetLabel) || containsExplicitNipPattern(sessionAlias))) {
      onError('O rótulo ou pseudónimo operacional não pode conter NIP ou matrícula civil.');
      return;
    }

    if (!editing && hasIdentityPrebind) {
      if (nomeCivil.trim().length < 2 || numeroNip.trim().length < 2 || motivo.trim().length < 8) {
        setShowProvisionDetails(true);
        onError(
          'Para pré-vincular ao Dicionário Central, preencha Nome Civil, NIP e Motivo (mín. 8 caracteres).'
        );
        return;
      }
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
            nome: canViewPii ? nome : getPersonnelOperationalCodename(editing.uid),
            role,
            unidadeId,
            scopeType,
            scopeMode,
            scopeUnitId: effectiveScopeUnitId,
            provinceIds: effectiveProvinces,
            estado,
          },
          actor,
          { canViewPii }
        );
        setModalOpen(false);
      } else if (provisionMode === 'CODENAME_PIN') {
        if (!isNationalAdmin) {
          throw new Error(
            'A criação de contas operacionais por Codinome + PIN é exclusiva do ADMIN_NACIONAL.'
          );
        }
        const codeCheck = validateCodenameFormat(codename);
        if (!codeCheck.valid) {
          throw new Error(codeCheck.reason ?? 'Codinome operacional inválido.');
        }
        const pinCheck = validateShiftPinFormat(provisionalPin6);
        if (!pinCheck.valid) {
          throw new Error(pinCheck.reason ?? 'PIN provisório de 6 dígitos inválido.');
        }
        await repos.users.provisionUser(
          {
            nome: canUseCentralDirectory && nomeCivil.trim() ? nomeCivil.trim() : codeCheck.canonical,
            ...(canUseCentralDirectory && numeroNip.trim() ? { numeroNip: numeroNip.trim() } : {}),
            ...(canUseCentralDirectory && motivo.trim() ? { motivo: motivo.trim() } : {}),
            email: codenameToAuthEmail(codeCheck.canonical),
            password: provisionalPin6,
            authMethod: 'CODENAME_PIN',
            codename: codeCheck.canonical,
            provisionalPin6,
            mustChangePin: true,
            role,
            unidadeId,
            scopeType,
            scopeMode,
            scopeUnitId: effectiveScopeUnitId,
            provinceIds: effectiveProvinces,
            estado: 'Ativo',
          },
          actor,
          { canViewPii }
        );
        setIssuedCreds({
          codename: codeCheck.canonical,
          pin6: provisionalPin6,
          unitLabel: selectedUnit ? formatUnitOptionLabel(selectedUnit) : unidadeId,
          roleLabel: ROLE_LABELS[role],
        });
        setCopiedCreds(false);
        setCodename(suggestOperationalCodename(selectedUnit?.provinceId.slice(0, 3) ?? 'OP'));
        setProvisionalPin6(generateNonTrivialProvisionalPin6());
        setNomeCivil('');
        setNumeroNip('');
        setMotivo('');
      } else {
        if (!isNationalAdmin) {
          throw new Error(
            'A emissão de tokens únicos de activação é exclusiva do ADMIN_NACIONAL.'
          );
        }
        const boundCode = selectedUnit?.unitCode;
        const issued = await repos.zeroTrust.issueActivationCode(
          {
            targetLabel: targetLabel.trim(),
            unidadeId,
            ...(boundCode ? { unitCode: boundCode } : {}),
            role,
            scopeType,
            scopeMode,
            scopeUnitId: effectiveScopeUnitId,
            provinceIds: effectiveProvinces,
            expiresInHours,
            ...(canUseCentralDirectory && nomeCivil.trim() ? { nomeCivil: nomeCivil.trim() } : {}),
            ...(canUseCentralDirectory && numeroNip.trim() ? { numeroNip: numeroNip.trim() } : {}),
            ...(sessionAlias.trim() ? { sessionAlias: sessionAlias.trim() } : {}),
            ...(canUseCentralDirectory && motivo.trim() ? { motivo: motivo.trim() } : {}),
          },
          actor
        );
        setIssuedToken(issued);
        setCopiedToken(false);
        setTargetLabel('');
        setNomeCivil('');
        setNumeroNip('');
        setSessionAlias('');
        setMotivo('');
      }
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const inheritedProvinceLabel =
    scopeMode === 'NATIONAL'
      ? 'Nacional'
      : selectedUnit
        ? getProvinceById(selectedUnit.provinceId, sourceProvinces)?.name ?? selectedUnit.provincia
        : '—';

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
                : `Provisionamento de operativos por Codinome + PIN provisório (6 dígitos) ou Token Único (${ROLE_LABELS[actor.role]}).`}
          </div>
        </div>
        {canManageInSector && isNationalAdmin && (
          <button
            type="button"
            disabled={!isOnline}
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg bg-[#13294B] px-4 text-sm font-medium text-white hover:bg-[#1B3966] disabled:opacity-50 shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Criar Operativo / Acesso
          </button>
        )}
      </div>

      {isAdmin && !isNationalAdmin && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
          Novas contas operacionais são provisionadas exclusivamente pelo Comando Central (<span className="font-mono">ADMIN_NACIONAL</span>).
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            canViewPii
              ? 'Pesquisar por nome, email, OP-... ou unidade'
              : 'Pesquisar por referência OP-..., perfil ou unidade'
          }
          aria-label="Pesquisar utilizadores"
          className="w-full sm:max-w-sm min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
        />
        <span className="text-xs font-medium text-slate-500 tabular-nums shrink-0">
          {filteredUsers.length} registo(s)
        </span>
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
            {filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500">
                  Sem utilizadores correspondentes.
                </td>
              </tr>
            ) : (
              filteredUsers.map((u) => {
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
                  <td className="py-3 px-4 whitespace-nowrap font-medium">
                    {canViewPii
                      ? u.nome
                      : u.codename || getPersonnelOperationalCodename(u.uid)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap font-mono text-xs">
                    {maskEmail(u.email, actor.role, canViewPii)}
                  </td>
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
                  <td className="py-3 px-4 whitespace-nowrap text-xs">
                    {uUnit ? formatUnitOptionLabel(uUnit) : u.unidadeId}
                  </td>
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
            })
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#13233D] flex items-center gap-2">
                {editing ? (
                  <Shield className="h-4 w-4 text-[#13294B]" aria-hidden="true" />
                ) : (
                  <KeyRound className="h-4 w-4 text-[#13294B]" aria-hidden="true" />
                )}
                {editing ? 'Editar Utilizador' : 'Provisionar Operativo / Acesso'}
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => {
                  setIssuedCreds(null);
                  setIssuedToken(null);
                  setModalOpen(false);
                }}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {!editing && isNationalAdmin && (
              <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setProvisionMode('CODENAME_PIN')}
                  className={`min-h-[38px] rounded-md text-xs font-semibold transition-colors ${
                    provisionMode === 'CODENAME_PIN'
                      ? 'bg-[#13294B] text-white shadow-sm'
                      : 'text-slate-600 hover:text-[#13233D]'
                  }`}
                >
                  Codinome + PIN (6 dígitos)
                </button>
                <button
                  type="button"
                  onClick={() => setProvisionMode('TOKEN')}
                  className={`min-h-[38px] rounded-md text-xs font-semibold transition-colors ${
                    provisionMode === 'TOKEN'
                      ? 'bg-[#13294B] text-white shadow-sm'
                      : 'text-slate-600 hover:text-[#13233D]'
                  }`}
                >
                  Token de Activação
                </button>
              </div>
            )}

            {!editing && provisionMode === 'CODENAME_PIN' && issuedCreds && (
              <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-950">
                    Credenciais Iniciais Criadas (Exibição Única)
                  </span>
                  <button
                    type="button"
                    onClick={() => setIssuedCreds(null)}
                    className="min-h-[36px] px-2 text-xs font-semibold text-emerald-900 hover:underline"
                  >
                    Ocultar
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-emerald-200 bg-white px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">Codinome</div>
                    <div className="font-mono text-sm font-bold text-[#13233D] select-all">
                      {issuedCreds.codename}
                    </div>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-white px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      PIN Provisório
                    </div>
                    <div className="font-mono text-sm font-bold tracking-[0.25em] text-[#13233D] select-all">
                      {issuedCreds.pin6}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-900">
                  <span>
                    {issuedCreds.roleLabel} · {issuedCreds.unitLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(
                        `SINCRA — Codinome: ${issuedCreds.codename} | PIN Provisório: ${issuedCreds.pin6}`
                      );
                      setCopiedCreds(true);
                    }}
                    className="inline-flex items-center gap-1 min-h-[38px] rounded-md border border-emerald-300 bg-white px-3 py-1 font-semibold text-emerald-950 hover:bg-emerald-100"
                  >
                    {copiedCreds ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCreds ? 'Copiado' : 'Copiar Credenciais'}
                  </button>
                </div>
                <p className="text-[11px] text-emerald-900">
                  Na 1.ª entrada, o operador autenticará com este codinome + PIN provisório e definirá o seu PIN pessoal de 6 dígitos.
                </p>
              </div>
            )}

            {!editing && provisionMode === 'TOKEN' && issuedToken && (
              <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-950">
                    Token Único Emitido (Exibição Única)
                  </span>
                  <button
                    type="button"
                    onClick={() => setIssuedToken(null)}
                    className="min-h-[44px] px-2 text-xs font-semibold text-amber-900 hover:underline"
                  >
                    Ocultar
                  </button>
                </div>
                <div className="rounded-lg border border-amber-200 bg-white px-3 py-2.5 font-mono text-xs font-bold text-[#13233D] break-all select-all">
                  {issuedToken.rawToken}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900">
                  <span className="font-mono">
                    Unidade: {issuedToken.registryItem.unitCode ?? issuedToken.registryItem.unidadeId} · Hash:{' '}
                    {issuedToken.tokenHash.slice(0, 10).toUpperCase()}…
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(issuedToken.rawToken);
                      setCopiedToken(true);
                    }}
                    className="inline-flex items-center gap-1 min-h-[44px] rounded-md border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-950 hover:bg-amber-100"
                  >
                    {copiedToken ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedToken ? 'Copiado' : 'Copiar Token'}
                  </button>
                </div>
                <p className="text-[11px] text-amber-900">
                  Entregue este código ao operador para activar a conta própria em segurança (sem criação manual de senha).
                </p>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
              {editing ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {canViewPii ? 'Nome' : 'Identificador Operacional (Sigilo PII)'}
                  </label>
                  <input
                    type="text"
                    required={canViewPii}
                    readOnly={!canViewPii}
                    disabled={!canViewPii}
                    value={nome}
                    onChange={(e) => {
                      if (canViewPii) setNome(e.target.value);
                    }}
                    placeholder="Nome Completo"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50 disabled:font-mono"
                  />
                </div>
              ) : !isNationalAdmin ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Provisionamento de contas requer perfil{' '}
                    <span className="font-mono font-semibold">ADMIN_NACIONAL</span>.
                  </span>
                </div>
              ) : provisionMode === 'CODENAME_PIN' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Codinome Operacional
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setCodename(
                            suggestOperationalCodename(selectedUnit?.provinceId.slice(0, 3) ?? 'OP')
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#13294B] hover:underline"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Gerar
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      value={codename}
                      onChange={(e) => setCodename(normalizeCodename(e.target.value))}
                      placeholder="OP-LUA-01"
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-mono uppercase"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="block text-xs font-medium text-slate-700">
                        PIN Provisório (6 dígitos)
                      </label>
                      <button
                        type="button"
                        onClick={() => setProvisionalPin6(generateNonTrivialProvisionalPin6())}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#13294B] hover:underline"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Novo PIN
                      </button>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={provisionalPin6}
                      onChange={(e) => setProvisionalPin6(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="849201"
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-mono tracking-[0.25em]"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rótulo Operacional (sem PII civil)
                  </label>
                  <input
                    type="text"
                    required
                    value={targetLabel}
                    onChange={(e) => setTargetLabel(e.target.value)}
                    placeholder="Ex.: Operador Turno A · Caála"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              )}

              <div className={editing ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Perfil</label>
                  <select
                    value={role}
                    onChange={(e) => syncDefaultsForRole(e.target.value as RoleCode, unidadeId)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {(editing || provisionMode === 'TOKEN'
                      ? assignableRoles
                      : assignableRoles.filter(
                          (r) => r !== 'ADMIN_NACIONAL' && r !== 'AUDITOR_NACIONAL'
                        )
                    ).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                {editing && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
                    <select
                      value={estado}
                      onChange={(e) => setEstado(e.target.value as UserStatus)}
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                    >
                      {USER_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Unidade Orgânica Vinculada
                </label>
                <UnitInlinePicker
                  value={unidadeId}
                  onChange={(nextUnitId) => {
                    setUnidadeId(nextUnitId);
                    if (scopeMode !== 'NATIONAL') {
                      const prov = unitMap.get(nextUnitId)?.provinceId;
                      if (prov) {
                        setProvinceIds([prov]);
                      }
                    }
                  }}
                  units={scopedUnits}
                  allUnits={units}
                  provinces={sourceProvinces}
                  municipalities={municipalities}
                  isOnline={isOnline}
                  ariaLabel="Unidade Orgânica Vinculada"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-[#13233D]">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Código:
                  </span>
                  <span className="font-mono font-semibold">
                    [{selectedUnit ? getUnitCode(selectedUnit) : unidadeId}]
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-[#13233D]">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Província (Herdado):
                  </span>
                  <span className="font-semibold">{inheritedProvinceLabel}</span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-[#13233D]">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Âmbito:
                  </span>
                  <span className="font-mono font-semibold">{scopeMode}</span>
                </div>
              </div>

              {scopeMode !== 'NATIONAL' && scopeType === 'PROVINCE' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="text-xs font-semibold text-[#13233D]">
                    Províncias da Competência
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                    {availableProvinceList.map((p) => (
                      <label key={p.id} className="inline-flex items-center gap-1.5 text-xs min-h-[32px]">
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

              {!editing && isNationalAdmin && (
                <div className="pt-1">
                  <button
                    type="button"
                    aria-expanded={showProvisionDetails}
                    onClick={() => setShowProvisionDetails((prev) => !prev)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 text-xs font-semibold text-[#13233D] flex items-center justify-between gap-2"
                  >
                    <span>{showProvisionDetails ? '− Ocultar Detalhes' : '+ Detalhes'}</span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-normal text-slate-500">
                      {hasIdentityPrebind
                        ? 'Pré-vínculo civil activo'
                        : canUseCentralDirectory
                          ? `Validade ${expiresInHours}h · Pseudónimo e Dicionário`
                          : `Validade ${expiresInHours}h · Pseudónimo`}
                      {showProvisionDetails ? (
                        <ChevronUp className="h-4 w-4 text-slate-500" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
                      )}
                    </span>
                  </button>

                  {showProvisionDetails && (
                    <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Validade (Horas)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={168}
                            value={expiresInHours}
                            onChange={(e) => setExpiresInHours(Number(e.target.value) || 24)}
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Pseudónimo Sessão (Opcional)
                          </label>
                          <input
                            type="text"
                            value={sessionAlias}
                            onChange={(e) => setSessionAlias(e.target.value)}
                            placeholder="Auto (OP-XXXXXX)"
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono"
                          />
                        </div>
                      </div>

                      {canUseCentralDirectory && (
                        <div className="space-y-2.5 pt-2 border-t border-slate-200">
                          <div className="text-xs font-semibold text-[#13233D]">
                            Pré-Vínculo ao Dicionário Central (/central_identity_directory — Opcional)
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Nome Civil Completo
                              </label>
                              <input
                                type="text"
                                value={nomeCivil}
                                onChange={(e) => setNomeCivil(e.target.value)}
                                placeholder="Nome civil reservado"
                                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                NIP / Matrícula
                              </label>
                              <input
                                type="text"
                                value={numeroNip}
                                onChange={(e) => setNumeroNip(e.target.value)}
                                placeholder="NIP-000000"
                                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono"
                              />
                            </div>
                          </div>
                          {hasIdentityPrebind && (
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Motivo Auditável do Pré-Vínculo (mín. 8 caracteres)
                              </label>
                              <input
                                type="text"
                                minLength={8}
                                value={motivo}
                                onChange={(e) => setMotivo(e.target.value)}
                                placeholder="Ex.: Ordem de serviço n.º 42/2026 — colocação na unidade"
                                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || (!editing && !isNationalAdmin)}
                className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-sm font-medium text-white hover:bg-[#1B3966] disabled:opacity-50"
              >
                {submitting
                  ? 'A processar...'
                  : editing
                    ? 'Guardar Alterações'
                    : provisionMode === 'CODENAME_PIN'
                      ? 'Criar Operativo com PIN Provisório'
                      : 'Emitir Token de Uso Único'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
