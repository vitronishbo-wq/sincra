import { AlertTriangle, Plus, Search, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { SyncBadge } from '../components/SyncBadge';
import {
  TargetResponsiblePicker,
  resolveTargetResponsiblePayload,
} from '../components/TargetResponsiblePicker';
import { UnitInlinePicker } from '../components/UnitInlinePicker';
import { getRepositories } from '../services/repositories';
import {
  MOVEMENT_TYPES,
  type ActorContext,
  type Asset,
  type Movement,
  type MovementType,
  type Municipality,
  type Personnel,
  type SectorCapabilities,
  type SecurityPolicy,
  type Unit,
} from '../types';
import { buildMovementsCsv, downloadCsvFile } from '../utils/csv';
import {
  REDACTED_NAME,
  containsExplicitNipPattern,
  formatOperationalCustodianLabel,
  getPersonnelOperationalCodename,
  isAuditorRole,
  maskPersonName,
} from '../utils/masking';
import { isCriticalMovementBlockedOffline, isUnitWithinScope } from '../utils/permissions';
import { formatUnitOptionLabel } from '../utils/unitCode';

interface MovementsPageProps {
  actor: ActorContext;
  movements: Movement[];
  assets: Asset[];
  units: Unit[];
  municipalities?: Municipality[];
  personnel: Personnel[];
  securityPolicies: SecurityPolicy[];
  capabilities: SectorCapabilities;
  isOnline: boolean;
  onError: (err: unknown) => void;
}

export function MovementsPage({
  actor,
  movements,
  assets,
  units,
  municipalities,
  personnel,
  securityPolicies,
  capabilities,
  isOnline,
  onError,
}: MovementsPageProps) {
  const repos = getRepositories();
  const canWrite =
    !isAuditorRole(actor.role) &&
    !capabilities.isLockdown &&
    Object.values(capabilities.canRegisterMovementTypes).some(Boolean);
  const unitMap = useMemo(
    () => new Map(units.map((u) => [u.id, formatUnitOptionLabel(u)])),
    [units]
  );

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [bemId, setBemId] = useState('');
  const [tipo, setTipo] = useState<MovementType>('Atribuição');
  const [unidadeDestinoId, setUnidadeDestinoId] = useState('');
  const [responsavelId, setResponsavelId] = useState('');
  const [responsavelValue, setResponsavelValue] = useState('');
  const [docReferencia, setDocReferencia] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const effectiveTipo = useMemo<MovementType>(() => {
    if (capabilities.canRegisterMovementTypes[tipo]) return tipo;
    const firstAllowed = MOVEMENT_TYPES.find((t) => capabilities.canRegisterMovementTypes[t]);
    return firstAllowed ?? 'Devolução';
  }, [capabilities.canRegisterMovementTypes, tipo]);

  const piiAllowed = capabilities.canViewPii && !isAuditorRole(actor.role);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (typeFilter !== 'ALL' && m.tipo !== typeFilter) return false;
      if (!q) return true;
      const origLabel = (unitMap.get(m.unidadeOrigemId) ?? m.unidadeOrigemId).toLowerCase();
      const destLabel = (unitMap.get(m.unidadeDestinoId) ?? m.unidadeDestinoId).toLowerCase();
      const recvOp = m.responsavelRecebedorId
        ? getPersonnelOperationalCodename(m.responsavelRecebedorId).toLowerCase()
        : '';
      const actorOp = m.registadoPorUid
        ? getPersonnelOperationalCodename(m.registadoPorUid).toLowerCase()
        : '';
      const baseMatch =
        m.bemNumeroSerie.toLowerCase().includes(q) ||
        m.docReferencia.toLowerCase().includes(q) ||
        m.tipo.toLowerCase().includes(q) ||
        origLabel.includes(q) ||
        destLabel.includes(q) ||
        (recvOp && recvOp.includes(q)) ||
        (actorOp && actorOp.includes(q));
      if (baseMatch) return true;
      if (piiAllowed) {
        return (
          m.responsavelRecebedorNome.toLowerCase().includes(q) ||
          m.registadoPorNome.toLowerCase().includes(q)
        );
      }
      return false;
    });
  }, [movements, piiAllowed, search, typeFilter, unitMap]);

  const activeAssets = useMemo(() => assets.filter((a) => a.estado !== 'Abatido'), [assets]);
  const activeScopedUnits = useMemo(
    () => units.filter((u) => u.estado === 'Ativa' && isUnitWithinScope(u, actor)),
    [actor, units]
  );
  const blockedOffline =
    (!isOnline && !capabilities.canUseOffline) ||
    isCriticalMovementBlockedOffline(effectiveTipo, isOnline);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;

    if (!capabilities.canRegisterMovementTypes[effectiveTipo]) {
      onError(
        `Política do sector (Nível ${capabilities.effectiveLevel}) não autoriza "${effectiveTipo}".`
      );
      return;
    }

    const selectedAsset = assets.find((a) => a.id === bemId);
    if (!selectedAsset) {
      onError('Selecione um bem válido.');
      return;
    }

    if (blockedOffline) {
      onError(`Operação "${effectiveTipo}" bloqueada em modo offline.`);
      return;
    }

    if (
      !piiAllowed &&
      (containsExplicitNipPattern(docReferencia) || containsExplicitNipPattern(observacoes))
    ) {
      onError('Dados civis ou NIP não são permitidos em campos operacionais neste sector.');
      return;
    }

    if (
      effectiveTipo === 'Abate' &&
      capabilities.requireDualCheckAbate &&
      docReferencia.trim().length < 4
    ) {
      onError('Abate em Nível 4 exige referência documental válida (mínimo 4 caracteres).');
      return;
    }

    const destId = effectiveTipo === 'Transferência' ? unidadeDestinoId : selectedAsset.unidadeId;
    const originUnit = units.find((u) => u.id === selectedAsset.unidadeId) ?? null;
    const destUnit = units.find((u) => u.id === destId) ?? null;

    let respId: string | null = null;
    let respNome = '';
    let respCargo = '';

    if (effectiveTipo === 'Transferência') {
      if (!destUnit) {
        onError('Selecione uma unidade de destino válida.');
        return;
      }
      respId = null;
      respNome = formatUnitOptionLabel(destUnit);
      respCargo = '';
    } else {
      const resolvedTarget = resolveTargetResponsiblePayload({
        targetValue: responsavelValue,
        selectedPersonId: responsavelId || null,
        personnel,
        units,
        canViewPii: capabilities.canViewPii,
        movementType: effectiveTipo,
      });
      respId = resolvedTarget.responsavelRecebedorId;
      respNome = resolvedTarget.responsavelRecebedorNome;
      respCargo = resolvedTarget.responsavelRecebedorCargo;
    }

    setSubmitting(true);
    try {
      await repos.movements.registerMovement(
        {
          tipo: effectiveTipo,
          bemId: selectedAsset.id,
          unidadeDestinoId: destId,
          responsavelRecebedorId: respId,
          responsavelRecebedorNome: respNome,
          responsavelRecebedorCargo: respCargo,
          docReferencia,
          observacoes,
        },
        selectedAsset,
        actor,
        isOnline,
        originUnit,
        destUnit,
        securityPolicies
      );
      setModalOpen(false);
      setBemId('');
      setUnidadeDestinoId('');
      setResponsavelId('');
      setResponsavelValue('');
      setDocReferencia('');
      setObservacoes('');
    } catch (err) {
      onError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = () => {
    if (!capabilities.canExportCsv) return;
    const csv = buildMovementsCsv(filtered, units, actor.role, capabilities.canViewPii);
    downloadCsvFile(`sincra_movimentacoes_${new Date().toISOString().slice(0, 10)}.csv`, csv);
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
              placeholder={
                piiAllowed
                  ? 'Nº Série, Doc. Referência, Responsável...'
                  : 'Nº Série, Doc. Referência, OP-...'
              }
              className="w-full min-h-[42px] rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filtrar Tipo"
            className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm bg-white"
          >
            <option value="ALL">Todos Tipos</option>
            {MOVEMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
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

          {canWrite && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="hidden md:inline-flex items-center gap-1.5 min-h-[42px] rounded-lg bg-[#182945] px-4 text-sm font-medium text-white hover:bg-[#1E3356] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Registar Movimento
            </button>
          )}
        </div>
      </div>

      {/* Lista compacta Mobile (320px+ zero overflow horizontal) */}
      <div className="md:hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        {filtered.length === 0 ? (
          <div className="py-8 px-4 text-center text-sm text-slate-500">
            Sem movimentações registadas.
          </div>
        ) : (
          filtered.map((m) => {
            const orig = unitMap.get(m.unidadeOrigemId) ?? m.unidadeOrigemId;
            const dest = unitMap.get(m.unidadeDestinoId) ?? m.unidadeDestinoId;
            return (
              <div key={m.id} className="p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {new Date(m.dataHora).toLocaleString('pt-AO', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </div>
                    <div className="text-sm font-semibold text-[#13233D] break-words">
                      {m.tipo} · <span className="font-mono text-xs">{m.bemNumeroSerie}</span>
                    </div>
                  </div>
                  <SyncBadge status={m.syncMeta.syncStatus} />
                </div>
                <div className="text-xs text-slate-600 break-words">
                  {orig === dest ? orig : `${orig} → ${dest}`}
                  {m.responsavelRecebedorNome || m.responsavelRecebedorId
                    ? ` · ${formatOperationalCustodianLabel(
                        m.responsavelRecebedorNome,
                        m.responsavelRecebedorId,
                        actor.role,
                        capabilities.canViewPii
                      )}`
                    : ''}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                  <span className="font-medium text-[#13233D]">{m.estadoBemResultante}</span>
                  <span className="font-mono">{m.docReferencia || '—'}</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Tabela Imutável Desktop (Zero editar/eliminar) */}
      <div className="hidden md:block rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
              <th className="py-3 px-4 whitespace-nowrap">Data/Hora</th>
              <th className="py-3 px-4 whitespace-nowrap">Tipo</th>
              <th className="py-3 px-4 whitespace-nowrap">Nº Série</th>
              <th className="py-3 px-4 whitespace-nowrap">Origem -&gt; Destino</th>
              <th className="py-3 px-4 whitespace-nowrap">Recebedor</th>
              <th className="py-3 px-4 whitespace-nowrap">Registado Por</th>
              <th className="py-3 px-4 whitespace-nowrap">Doc. Ref</th>
              <th className="py-3 px-4 whitespace-nowrap">Sincronização</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm text-[#1E293B]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500">
                  Sem movimentações registadas.
                </td>
              </tr>
            ) : (
              filtered.map((m) => {
                const orig = unitMap.get(m.unidadeOrigemId) ?? m.unidadeOrigemId;
                const dest = unitMap.get(m.unidadeDestinoId) ?? m.unidadeDestinoId;
                return (
                  <tr key={m.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono text-xs whitespace-nowrap tabular-nums">
                      {new Date(m.dataHora).toLocaleString('pt-AO', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-medium">{m.tipo}</td>
                    <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                      {m.bemNumeroSerie}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {orig === dest ? orig : `${orig} → ${dest}`}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {formatOperationalCustodianLabel(
                        m.responsavelRecebedorNome,
                        m.responsavelRecebedorId,
                        actor.role,
                        capabilities.canViewPii
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {isAuditorRole(actor.role)
                        ? REDACTED_NAME
                        : !capabilities.canViewPii
                          ? `${REDACTED_NAME} · ${getPersonnelOperationalCodename(m.registadoPorUid)}`
                          : maskPersonName(
                              m.registadoPorNome,
                              actor.role,
                              capabilities.canViewPii
                            )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs">
                      {m.docReferencia || '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <SyncBadge status={m.syncMeta.syncStatus} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {canWrite && (
        <div className="md:hidden fixed bottom-[76px] inset-x-3 z-30">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="w-full min-h-[48px] rounded-xl bg-[#13294B] text-white text-sm font-medium shadow-lg flex items-center justify-center gap-2"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Registar Movimento
          </button>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#13233D]">Registar Movimento</h2>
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Bem Associado</label>
                <select
                  required
                  value={bemId}
                  onChange={(e) => setBemId(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                >
                  <option value="">Selecionar Bem</option>
                  {activeAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.numeroSerie} · {a.categoria} ({a.estado})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tipo</label>
                  <select
                    value={effectiveTipo}
                    onChange={(e) => {
                      setTipo(e.target.value as MovementType);
                      setUnidadeDestinoId('');
                      setResponsavelId('');
                      setResponsavelValue('');
                    }}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {MOVEMENT_TYPES.map((t) => {
                      const blockedByPolicy = !capabilities.canRegisterMovementTypes[t];
                      const dis =
                        (!isOnline && !capabilities.canUseOffline) ||
                        isCriticalMovementBlockedOffline(t, isOnline);
                      return (
                        <option key={t} value={t} disabled={blockedByPolicy || dis}>
                          {t}
                          {blockedByPolicy ? ' (Restrito)' : dis ? ' (Offline)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {effectiveTipo === 'Transferência' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Unidade Destino
                    </label>
                    <UnitInlinePicker
                      required
                      value={unidadeDestinoId}
                      onChange={setUnidadeDestinoId}
                      units={activeScopedUnits}
                      allUnits={units}
                      municipalities={municipalities}
                      isOnline={isOnline}
                      emptyOption={{ value: '', label: 'Selecionar Unidade' }}
                      ariaLabel="Unidade Destino"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Responsável Recebedor
                    </label>
                    <TargetResponsiblePicker
                      value={responsavelValue}
                      selectedPersonId={responsavelId || null}
                      onChange={({ value, personId }) => {
                        setResponsavelValue(value);
                        setResponsavelId(personId ?? '');
                      }}
                      personnel={personnel}
                      units={units}
                      canViewPii={capabilities.canViewPii}
                      movementType={effectiveTipo}
                    />
                  </div>
                )}
              </div>

              {effectiveTipo === 'Abate' && capabilities.requireDualCheckAbate && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>Dupla Validação Documental (Nível 4):</strong> O abate definitivo
                    requer indicação de guia ou despacho oficial (mínimo 4 caracteres) e gera
                    registo de auditoria reforçada.
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Doc. Referência
                  {effectiveTipo === 'Abate' && capabilities.requireDualCheckAbate
                    ? ' (Obrigatório para Abate)'
                    : ''}
                </label>
                <input
                  type="text"
                  required={effectiveTipo === 'Abate' && capabilities.requireDualCheckAbate}
                  minLength={
                    effectiveTipo === 'Abate' && capabilities.requireDualCheckAbate ? 4 : undefined
                  }
                  value={docReferencia}
                  onChange={(e) => setDocReferencia(e.target.value)}
                  placeholder="Guia nº 2026/01"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                />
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
                disabled={submitting || blockedOffline}
                className="w-full min-h-[46px] rounded-lg bg-[#182945] text-sm font-medium text-white hover:bg-[#1E3356] disabled:opacity-50"
              >
                {submitting ? 'A registar...' : blockedOffline ? 'Bloqueado Offline' : 'Confirmar Registo'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
