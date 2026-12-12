import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatReadableSyncError } from '../services/firebase/errors';
import {
  CONTINGENCY_UPDATED_EVENT,
  dismissAnalyzedContingencyEntry,
  markContingencyRejected,
  preservePendingMovementsToContingency,
  readContingencyQueue,
  removeSyncedContingencyEntry,
  type ContingencyEntry,
} from '../services/offline/contingencyQueue';
import { OFFICIAL_PROVINCES_SEED } from '../data/angolaGeography';
import { getRepositories } from '../services/repositories';
import type {
  ActorContext,
  AppUser,
  Asset,
  AuditLog,
  Commune,
  IncidentRouting,
  Movement,
  Municipality,
  NetworkSyncState,
  Personnel,
  PiiRecord,
  Province,
  RepositoryScope,
  SectorCapabilities,
  SecurityIncident,
  SecurityPolicy,
  TerritorialCatalogLog,
  Unit,
} from '../types';
import {
  isAuditorRole,
  projectAssetForActor,
  projectAuditLogForActor,
  projectMovementForActor,
} from '../utils/masking';
import {
  canManageTerritorialCatalog,
  canManageUsers,
  evaluateEffectiveCapabilities,
} from '../utils/permissions';
import { useOnlineStatus } from './useOnlineStatus';

export interface SincraDataState {
  units: Unit[];
  provinces: Province[];
  municipalities: Municipality[];
  communes: Commune[];
  catalogLogs: TerritorialCatalogLog[];
  securityPolicies: SecurityPolicy[];
  incidents: SecurityIncident[];
  incidentRoutings: IncidentRouting[];
  sectorCapabilities: SectorCapabilities;
  personnel: Personnel[];
  users: AppUser[];
  assets: Asset[];
  movements: Movement[];
  auditLogs: AuditLog[];
  loading: boolean;
  syncError: string | null;
  clearSyncError: () => void;
  reportError: (err: unknown) => void;
  isOnline: boolean;
  pendingWritesCount: number;
  networkSyncState: NetworkSyncState;
  contingencyEntries: ContingencyEntry[];
  dismissContingencyEntry: (id: string) => void;
}

export function useSincraData(
  actor: ActorContext | null,
  mode: 'operational' | 'central' = 'operational'
): SincraDataState {
  const repos = getRepositories();
  const isOnline = useOnlineStatus();

  const [units, setUnits] = useState<Unit[]>([]);
  const [rawProvinces, setRawProvinces] = useState<Province[]>([]);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [communes, setCommunes] = useState<Commune[]>([]);
  const [catalogLogs, setCatalogLogs] = useState<TerritorialCatalogLog[]>([]);
  const [securityPolicies, setSecurityPolicies] = useState<SecurityPolicy[]>([]);
  const [incidents, setIncidents] = useState<SecurityIncident[]>([]);
  const [incidentRoutings, setIncidentRoutings] = useState<IncidentRouting[]>([]);
  const [personnel, setPersonnel] = useState<Personnel[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [rawAssets, setRawAssets] = useState<Asset[]>([]);
  const [rawMovements, setRawMovements] = useState<Movement[]>([]);
  const [rawAuditLogs, setRawAuditLogs] = useState<AuditLog[]>([]);
  const [piiRecords, setPiiRecords] = useState<PiiRecord[]>([]);
  const [contingencyEntries, setContingencyEntries] = useState<ContingencyEntry[]>(() =>
    actor ? readContingencyQueue(actor.uid) : []
  );
  const [loading, setLoading] = useState(Boolean(actor));
  const [syncError, setSyncError] = useState<string | null>(null);

  const prevPendingAssetIdsRef = useRef<Set<string>>(new Set());
  const prevPendingMovementsRef = useRef<Map<string, Movement>>(new Map());

  useEffect(() => {
    if (!actor) {
      setUnits([]);
      setRawProvinces([]);
      setMunicipalities([]);
      setCommunes([]);
      setCatalogLogs([]);
      setSecurityPolicies([]);
      setIncidents([]);
      setIncidentRoutings([]);
      setPersonnel([]);
      setUsers([]);
      setRawAssets([]);
      setRawMovements([]);
      setRawAuditLogs([]);
      setPiiRecords([]);
      setContingencyEntries([]);
      prevPendingAssetIdsRef.current.clear();
      prevPendingMovementsRef.current.clear();
      setLoading(false);
      return;
    }
    setContingencyEntries(readContingencyQueue(actor.uid));
    const refreshQueue = () => setContingencyEntries(readContingencyQueue(actor.uid));
    if (typeof window !== 'undefined') {
      window.addEventListener(CONTINGENCY_UPDATED_EVENT, refreshQueue);
      window.addEventListener('storage', refreshQueue);
    }

    setLoading(true);
    const scope: RepositoryScope = {
      role: actor.role,
      unidadeId: actor.unidadeId,
      scopeType: actor.scopeType,
      scopeMode: actor.scopeMode,
      scopeUnitId: actor.scopeUnitId,
      provinceIds: actor.provinceIds,
    };

    let loadedFlags = {
      units: false,
      assets: false,
      movements: false,
      audit: false,
    };

    const markLoaded = (key: keyof typeof loadedFlags) => {
      loadedFlags = { ...loadedFlags, [key]: true };
      if (loadedFlags.units && loadedFlags.assets && loadedFlags.movements && loadedFlags.audit) {
        setLoading(false);
      }
    };

    const handleSubError = (err: Error) => {
      setSyncError(formatReadableSyncError(err));
      setLoading(false);
    };

    const unsubs: (() => void)[] = [];

    unsubs.push(
      repos.units.subscribe(scope, {
        onData: (items) => {
          setUnits(items);
          markLoaded('units');
        },
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.policies.subscribeAll({
        onData: setSecurityPolicies,
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.incidents.subscribe(scope, {
        onData: setIncidents,
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.incidents.subscribeRoutings(scope, {
        onData: setIncidentRoutings,
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.catalog.subscribeProvinces({
        onData: setRawProvinces,
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.catalog.subscribeMunicipalities({
        onData: setMunicipalities,
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.catalog.subscribeCommunes({
        onData: setCommunes,
        onError: handleSubError,
      })
    );

    if (mode === 'central' && canManageTerritorialCatalog(actor)) {
      unsubs.push(
        repos.catalog.subscribeLogs({
          onData: setCatalogLogs,
          onError: handleSubError,
        })
      );
    } else {
      setCatalogLogs([]);
    }

    unsubs.push(
      repos.inventory.subscribe(scope, {
        onData: (items) => {
          setRawAssets(items);
          markLoaded('assets');
        },
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.movements.subscribe(scope, {
        onData: (items) => {
          setRawMovements(items);
          markLoaded('movements');
        },
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.audit.subscribe(scope, {
        onData: (items) => {
          setRawAuditLogs(items);
          markLoaded('audit');
        },
        onError: handleSubError,
      })
    );

    if (!isAuditorRole(actor.role)) {
      unsubs.push(
        repos.personnel.subscribe(scope, {
          onData: setPersonnel,
          onError: handleSubError,
        })
      );
      unsubs.push(
        repos.pii.subscribe(scope, {
          onData: setPiiRecords,
          onError: handleSubError,
        })
      );
    } else {
      setPersonnel([]);
      setPiiRecords([]);
    }

    if (canManageUsers(actor.role)) {
      unsubs.push(
        repos.users.subscribeScoped(scope, {
          onData: setUsers,
          onError: handleSubError,
        })
      );
    } else {
      setUsers([]);
    }

    return () => {
      unsubs.forEach((u) => u());
      if (typeof window !== 'undefined') {
        window.removeEventListener(CONTINGENCY_UPDATED_EVENT, refreshQueue);
        window.removeEventListener('storage', refreshQueue);
      }
    };
  }, [actor, mode, repos]);

  const actorUnit = useMemo(() => {
    if (!actor) return null;
    const targetId = actor.scopeUnitId ?? actor.unidadeId;
    return units.find((u) => u.id === targetId) ?? null;
  }, [actor, units]);

  const sectorCapabilities = useMemo(() => {
    return evaluateEffectiveCapabilities(
      actor,
      actorUnit ?? (actor ? { unitId: actor.unidadeId, provinceId: actor.provinceIds[0] ?? null } : null),
      securityPolicies,
      { centralCommandBypass: mode === 'central' }
    );
  }, [actor, actorUnit, mode, securityPolicies]);

  const piiByEntityKey = useMemo(() => {
    const map = new Map<string, PiiRecord>();
    for (const rec of piiRecords) {
      map.set(`${rec.entityType}:${rec.entityId}`, rec);
    }
    return map;
  }, [piiRecords]);

  const assets = useMemo(() => {
    if (!actor) return rawAssets;
    return rawAssets.map((a) =>
      projectAssetForActor(a, actor.role, piiByEntityKey, sectorCapabilities.canViewPii)
    );
  }, [actor, piiByEntityKey, rawAssets, sectorCapabilities.canViewPii]);

  const movements = useMemo(() => {
    if (!actor) return rawMovements;
    return rawMovements.map((m) =>
      projectMovementForActor(m, actor.role, piiByEntityKey, sectorCapabilities.canViewPii)
    );
  }, [actor, piiByEntityKey, rawMovements, sectorCapabilities.canViewPii]);

  const auditLogs = useMemo(() => {
    if (!actor) return rawAuditLogs;
    return rawAuditLogs.map((l) =>
      projectAuditLogForActor(l, actor.role, piiByEntityKey, sectorCapabilities.canViewPii)
    );
  }, [actor, piiByEntityKey, rawAuditLogs, sectorCapabilities.canViewPii]);

  const provinces = useMemo(() => {
    if (rawProvinces.length > 0) return rawProvinces;
    return [...OFFICIAL_PROVINCES_SEED];
  }, [rawProvinces]);

  const pendingWritesCount = useMemo(() => {
    const countPending = <T extends { syncMeta?: { hasPendingWrites: boolean } }>(list: T[]) =>
      list.reduce((acc, item) => (item.syncMeta?.hasPendingWrites ? acc + 1 : acc), 0);

    return (
      countPending(units) +
      countPending(rawProvinces) +
      countPending(municipalities) +
      countPending(communes) +
      countPending(securityPolicies) +
      countPending(incidents) +
      countPending(incidentRoutings) +
      countPending(personnel) +
      countPending(users) +
      countPending(assets) +
      countPending(movements) +
      countPending(auditLogs)
    );
  }, [
    assets,
    auditLogs,
    communes,
    incidentRoutings,
    incidents,
    movements,
    municipalities,
    personnel,
    rawProvinces,
    securityPolicies,
    units,
    users,
  ]);

  // Revalida no servidor os bens que acabaram de sair da fila pendente ao sincronizar
  useEffect(() => {
    if (!actor || !isOnline) return;

    const currentPendingIds = new Set(
      assets.filter((a) => a.syncMeta.hasPendingWrites).map((a) => a.id)
    );

    const syncedIds: string[] = [];
    prevPendingAssetIdsRef.current.forEach((id) => {
      if (!currentPendingIds.has(id)) {
        syncedIds.push(id);
      }
    });

    prevPendingAssetIdsRef.current = currentPendingIds;

    if (syncedIds.length > 0) {
      syncedIds.slice(0, 5).forEach((assetId) => {
        void repos.inventory.revalidateFromServer(assetId).catch((err) => {
          setSyncError(formatReadableSyncError(err));
        });
      });
    }
  }, [actor, assets, isOnline, repos]);

  // Reconcilia movimentações pendentes com a fila de contingência isolada por UID
  // e detecta rollback automático do SDK após rejeição por Lockdown/Política na reconexão (inclusive após reinício do browser)
  useEffect(() => {
    if (!actor) return;

    const currentPending = new Map<string, Movement>();
    const rawById = new Map<string, Movement>();
    let hasServerSnapshot = false;
    for (const m of rawMovements) {
      rawById.set(m.id, m);
      if (!m.syncMeta.fromCache) {
        hasServerSnapshot = true;
      }
      if (m.registadoPorUid === actor.uid && m.syncMeta.hasPendingWrites) {
        currentPending.set(m.id, m);
      }
    }

    if (currentPending.size > 0) {
      preservePendingMovementsToContingency(actor.uid, Array.from(currentPending.values()));
    }

    prevPendingMovementsRef.current.forEach((prevMov, movId) => {
      if (currentPending.has(movId)) return;
      const nowInRaw = rawById.get(movId);
      if (nowInRaw && !nowInRaw.syncMeta.hasPendingWrites) {
        removeSyncedContingencyEntry(actor.uid, movId);
      } else if (!nowInRaw && isOnline) {
        const status = sectorCapabilities.isLockdown ? 'REJECTED_LOCKDOWN' : 'REJECTED_POLICY';
        const reason = sectorCapabilities.isLockdown
          ? `Movimento ${prevMov.bemNumeroSerie} rejeitado após activação de Lockdown (${sectorCapabilities.lockdownReason}).`
          : `Movimento ${prevMov.bemNumeroSerie} rejeitado pela política do sector na reconexão.`;
        markContingencyRejected(actor.uid, movId, status, reason);
        setSyncError(reason);
      }
    });

    // Reconciliação pós-reinício: entradas preservadas antes do fecho do navegador
    if (!loading && isOnline && hasServerSnapshot) {
      const storedEntries = readContingencyQueue(actor.uid);
      const nowMs = Date.now();
      for (const entry of storedEntries) {
        if (entry.lockedForAutoReplay) continue;
        const nowInRaw = rawById.get(entry.id);
        if (nowInRaw && !nowInRaw.syncMeta.hasPendingWrites) {
          removeSyncedContingencyEntry(actor.uid, entry.id);
          continue;
        }
        const entryAgeMs = nowMs - Date.parse(entry.timestamp);
        const isPreExistingOfflineEntry =
          entry.status === 'PRESERVED_UNSYNCED' ||
          (!Number.isNaN(entryAgeMs) && entryAgeMs > 10_000);
        if (!nowInRaw && !currentPending.has(entry.id) && isPreExistingOfflineEntry) {
          const status = sectorCapabilities.isLockdown ? 'REJECTED_LOCKDOWN' : 'REJECTED_POLICY';
          const reason = sectorCapabilities.isLockdown
            ? `Movimento ${entry.payload.bemNumeroSerie} rejeitado após activação de Lockdown (${sectorCapabilities.lockdownReason}).`
            : `Movimento ${entry.payload.bemNumeroSerie} rejeitado pelo servidor após reconexão.`;
          markContingencyRejected(actor.uid, entry.id, status, reason);
          setSyncError(reason);
        }
      }
    }

    prevPendingMovementsRef.current = currentPending;
    setContingencyEntries(readContingencyQueue(actor.uid));
  }, [
    actor,
    isOnline,
    loading,
    rawMovements,
    sectorCapabilities.isLockdown,
    sectorCapabilities.lockdownReason,
  ]);

  const dismissContingencyEntry = useCallback(
    (id: string) => {
      if (!actor) return;
      dismissAnalyzedContingencyEntry(actor.uid, id);
      setContingencyEntries(readContingencyQueue(actor.uid));
    },
    [actor]
  );

  const networkSyncState: NetworkSyncState = useMemo(() => {
    if (!isOnline) return 'Offline';
    if (pendingWritesCount > 0) return 'Sincronização Pendente';
    return 'Online';
  }, [isOnline, pendingWritesCount]);

  return {
    units,
    provinces,
    municipalities,
    communes,
    catalogLogs,
    securityPolicies,
    incidents,
    incidentRoutings,
    sectorCapabilities,
    personnel,
    users,
    assets,
    movements,
    auditLogs,
    loading,
    syncError,
    clearSyncError: () => setSyncError(null),
    reportError: (err: unknown) => setSyncError(formatReadableSyncError(err)),
    isOnline,
    pendingWritesCount,
    networkSyncState,
    contingencyEntries,
    dismissContingencyEntry,
  };
}
