import { useEffect, useMemo, useRef, useState } from 'react';
import { formatReadableSyncError } from '../services/firebase/errors';
import { getRepositories } from '../services/repositories';
import type {
  ActorContext,
  AppUser,
  Asset,
  AuditLog,
  Commune,
  Movement,
  Municipality,
  NetworkSyncState,
  Personnel,
  PiiRecord,
  RepositoryScope,
  TerritorialCatalogLog,
  Unit,
} from '../types';
import {
  isAuditorRole,
  projectAssetForActor,
  projectAuditLogForActor,
  projectMovementForActor,
} from '../utils/masking';
import { canManageTerritorialCatalog, canManageUsers } from '../utils/permissions';
import { useOnlineStatus } from './useOnlineStatus';

export interface SincraDataState {
  units: Unit[];
  municipalities: Municipality[];
  communes: Commune[];
  catalogLogs: TerritorialCatalogLog[];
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
}

export function useSincraData(actor: ActorContext | null): SincraDataState {
  const repos = getRepositories();
  const isOnline = useOnlineStatus();

  const [units, setUnits] = useState<Unit[]>([]);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [communes, setCommunes] = useState<Commune[]>([]);
  const [catalogLogs, setCatalogLogs] = useState<TerritorialCatalogLog[]>([]);
  const [personnel, setPersonnel] = useState<Personnel[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [rawAssets, setRawAssets] = useState<Asset[]>([]);
  const [rawMovements, setRawMovements] = useState<Movement[]>([]);
  const [rawAuditLogs, setRawAuditLogs] = useState<AuditLog[]>([]);
  const [piiRecords, setPiiRecords] = useState<PiiRecord[]>([]);
  const [loading, setLoading] = useState(Boolean(actor));
  const [syncError, setSyncError] = useState<string | null>(null);

  const prevPendingAssetIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!actor) {
      setUnits([]);
      setMunicipalities([]);
      setCommunes([]);
      setCatalogLogs([]);
      setPersonnel([]);
      setUsers([]);
      setRawAssets([]);
      setRawMovements([]);
      setRawAuditLogs([]);
      setPiiRecords([]);
      setLoading(false);
      return;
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

    if (canManageTerritorialCatalog(actor)) {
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
    };
  }, [actor, repos]);

  const piiByEntityKey = useMemo(() => {
    const map = new Map<string, PiiRecord>();
    for (const rec of piiRecords) {
      map.set(`${rec.entityType}:${rec.entityId}`, rec);
    }
    return map;
  }, [piiRecords]);

  const assets = useMemo(() => {
    if (!actor) return rawAssets;
    return rawAssets.map((a) => projectAssetForActor(a, actor.role, piiByEntityKey));
  }, [actor, piiByEntityKey, rawAssets]);

  const movements = useMemo(() => {
    if (!actor) return rawMovements;
    return rawMovements.map((m) => projectMovementForActor(m, actor.role, piiByEntityKey));
  }, [actor, piiByEntityKey, rawMovements]);

  const auditLogs = useMemo(() => {
    if (!actor) return rawAuditLogs;
    return rawAuditLogs.map((l) => projectAuditLogForActor(l, actor.role, piiByEntityKey));
  }, [actor, piiByEntityKey, rawAuditLogs]);

  const pendingWritesCount = useMemo(() => {
    const countPending = <T extends { syncMeta?: { hasPendingWrites: boolean } }>(list: T[]) =>
      list.reduce((acc, item) => (item.syncMeta?.hasPendingWrites ? acc + 1 : acc), 0);

    return (
      countPending(units) +
      countPending(municipalities) +
      countPending(communes) +
      countPending(personnel) +
      countPending(users) +
      countPending(assets) +
      countPending(movements) +
      countPending(auditLogs)
    );
  }, [assets, auditLogs, communes, movements, municipalities, personnel, units, users]);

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

  const networkSyncState: NetworkSyncState = useMemo(() => {
    if (!isOnline) return 'Offline';
    if (pendingWritesCount > 0) return 'Sincronização Pendente';
    return 'Online';
  }, [isOnline, pendingWritesCount]);

  return {
    units,
    municipalities,
    communes,
    catalogLogs,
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
  };
}
