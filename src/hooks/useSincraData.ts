import { useEffect, useMemo, useRef, useState } from 'react';
import { formatReadableSyncError } from '../services/firebase/errors';
import { getRepositories } from '../services/repositories';
import type {
  ActorContext,
  AppUser,
  Asset,
  AuditLog,
  Movement,
  NetworkSyncState,
  Personnel,
  Unit,
} from '../types';
import { useOnlineStatus } from './useOnlineStatus';

export interface SincraDataState {
  units: Unit[];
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
  const [personnel, setPersonnel] = useState<Personnel[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(Boolean(actor));
  const [syncError, setSyncError] = useState<string | null>(null);

  const prevPendingAssetIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!actor) {
      setUnits([]);
      setPersonnel([]);
      setUsers([]);
      setAssets([]);
      setMovements([]);
      setAuditLogs([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const scope = { role: actor.role, unidadeId: actor.unidadeId };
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
      repos.units.subscribe({
        onData: (items) => {
          setUnits(items);
          markLoaded('units');
        },
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.inventory.subscribe(scope, {
        onData: (items) => {
          setAssets(items);
          markLoaded('assets');
        },
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.movements.subscribe(scope, {
        onData: (items) => {
          setMovements(items);
          markLoaded('movements');
        },
        onError: handleSubError,
      })
    );

    unsubs.push(
      repos.audit.subscribe(scope, {
        onData: (items) => {
          setAuditLogs(items);
          markLoaded('audit');
        },
        onError: handleSubError,
      })
    );

    if (actor.role !== 'Auditor') {
      unsubs.push(
        repos.personnel.subscribe(scope, {
          onData: setPersonnel,
          onError: handleSubError,
        })
      );
    } else {
      setPersonnel([]);
    }

    if (actor.role === 'Administrador') {
      unsubs.push(
        repos.users.subscribeAll({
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

  const pendingWritesCount = useMemo(() => {
    const countPending = <T extends { syncMeta: { hasPendingWrites: boolean } }>(list: T[]) =>
      list.reduce((acc, item) => (item.syncMeta.hasPendingWrites ? acc + 1 : acc), 0);

    return (
      countPending(units) +
      countPending(personnel) +
      countPending(users) +
      countPending(assets) +
      countPending(movements) +
      countPending(auditLogs)
    );
  }, [assets, auditLogs, movements, personnel, units, users]);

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
