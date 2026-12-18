import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatReadableSyncError, logFirestoreErrorOnce } from '../services/firebase/errors';
import {
  CONTINGENCY_UPDATED_EVENT,
  dismissAnalyzedContingencyEntry,
  markContingencyRejected,
  preservePendingMovementsToContingency,
  readContingencyQueue,
  removeSyncedContingencyEntry,
  type ContingencyEntry,
} from '../services/offline/contingencyQueue';
import {
  OFFICIAL_COMMUNES_SEED,
  OFFICIAL_MUNICIPALITIES_SEED,
  OFFICIAL_PROVINCES_SEED,
  TERRITORIAL_SEED_VERSION,
} from '../data/angolaGeography';
import { getRepositories } from '../services/repositories';
import type {
  ActorContext,
  AppUser,
  Asset,
  AuditLog,
  Commune,
  CredentialPublicKeyRecord,
  IncidentRouting,
  Movement,
  Municipality,
  NetworkSyncState,
  Personnel,
  PiiRecord,
  Province,
  RepositoryScope,
  RevocationConfig,
  RevocationListEntry,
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
  projectPersonnelForActor,
  projectUserForActor,
} from '../utils/masking';
import {
  canManageTerritorialCatalog,
  canReadUsersScope,
  evaluateEffectiveCapabilities,
} from '../utils/permissions';
import {
  buildTerritorialCatalogTelemetry,
  isPermissionDeniedError,
  resolveCatalogResourceState,
  type TerritorialCatalogTelemetry,
} from '../utils/territorialCatalogState';
import { useOnlineStatus } from './useOnlineStatus';

export interface SincraDataState {
  units: Unit[];
  provinces: Province[];
  municipalities: Municipality[];
  communes: Commune[];
  catalogStatus: TerritorialCatalogTelemetry;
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
  credentialPublicKeys: CredentialPublicKeyRecord[];
  revocationList: RevocationListEntry[];
  revocationConfig: RevocationConfig;
  loading: boolean;
  policiesLoaded: boolean;
  policiesRestricted: boolean;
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
  const [rawMunicipalities, setRawMunicipalities] = useState<Municipality[]>([]);
  const [rawCommunes, setRawCommunes] = useState<Commune[]>([]);
  const [catalogErrors, setCatalogErrors] = useState<{
    provinces: Error | null;
    municipalities: Error | null;
    communes: Error | null;
  }>({
    provinces: null,
    municipalities: null,
    communes: null,
  });
  const [catalogLogs, setCatalogLogs] = useState<TerritorialCatalogLog[]>([]);
  const [securityPolicies, setSecurityPolicies] = useState<SecurityPolicy[]>([]);
  const [incidents, setIncidents] = useState<SecurityIncident[]>([]);
  const [incidentRoutings, setIncidentRoutings] = useState<IncidentRouting[]>([]);
  const [rawPersonnel, setRawPersonnel] = useState<Personnel[]>([]);
  const [rawUsers, setRawUsers] = useState<AppUser[]>([]);
  const [rawAssets, setRawAssets] = useState<Asset[]>([]);
  const [rawMovements, setRawMovements] = useState<Movement[]>([]);
  const [rawAuditLogs, setRawAuditLogs] = useState<AuditLog[]>([]);
  const [piiRecords, setPiiRecords] = useState<PiiRecord[]>([]);
  const [credentialPublicKeys, setCredentialPublicKeys] = useState<CredentialPublicKeyRecord[]>([]);
  const [revocationList, setRevocationList] = useState<RevocationListEntry[]>([]);
  const [revocationConfig, setRevocationConfig] = useState<RevocationConfig>({
    id: 'global',
    standardMaxAgeHours: 24,
    remoteMaxAgeHours: 72,
    updatedByUid: 'system',
    updatedAt: new Date(0).toISOString(),
  });
  const [contingencyEntries, setContingencyEntries] = useState<ContingencyEntry[]>(() =>
    actor ? readContingencyQueue(actor.uid) : []
  );
  const [loading, setLoading] = useState(Boolean(actor));
  const [policiesLoaded, setPoliciesLoaded] = useState(false);
  const [policiesRestricted, setPoliciesRestricted] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const prevPendingAssetIdsRef = useRef<Set<string>>(new Set());
  const prevPendingMovementsRef = useRef<Map<string, Movement>>(new Map());
  const catalogFallbackLockedRef = useRef<{
    actorUid: string | null;
    provinces: Error | null;
    municipalities: Error | null;
    communes: Error | null;
  }>({
    actorUid: null,
    provinces: null,
    municipalities: null,
    communes: null,
  });
  const permissionDeniedLatchRef = useRef<{
    actorUid: string | null;
    keys: Set<string>;
  }>({
    actorUid: null,
    keys: new Set(),
  });

  const actorUid = actor?.uid ?? null;
  const actorRole = actor?.role ?? null;
  const actorRawRole = actor?.rawRole ?? null;
  const actorUnidadeId = actor?.unidadeId ?? null;
  const actorScopeType = actor?.scopeType ?? null;
  const actorScopeMode = actor?.scopeMode ?? null;
  const actorScopeUnitId = actor?.scopeUnitId ?? null;
  const actorProvinceIdsKey = actor?.provinceIds.join(',') ?? '';

  const stableScope = useMemo<RepositoryScope | null>(() => {
    if (!actorUid || !actorRole || !actorUnidadeId || !actorScopeType || !actorScopeMode) {
      return null;
    }
    return {
      role: actorRole,
      unidadeId: actorUnidadeId,
      scopeType: actorScopeType,
      scopeMode: actorScopeMode,
      scopeUnitId: actorScopeUnitId,
      provinceIds: actorProvinceIdsKey
        ? (actorProvinceIdsKey.split(',') as ActorContext['provinceIds'])
        : [],
    };
  }, [
    actorProvinceIdsKey,
    actorRole,
    actorScopeMode,
    actorScopeType,
    actorScopeUnitId,
    actorUid,
    actorUnidadeId,
  ]);

  const canSubscribeCatalogLogs =
    mode === 'central' &&
    actorRole !== null &&
    actorScopeMode !== null &&
    actorScopeType !== null &&
    canManageTerritorialCatalog({
      role: actorRole,
      scopeMode: actorScopeMode,
      scopeType: actorScopeType,
    });

  const canSubscribeUsers =
    actorRole !== null &&
    actorRawRole !== null &&
    actorScopeMode !== null &&
    canReadUsersScope({
      role: actorRole,
      rawRole: actorRawRole,
      scopeMode: actorScopeMode,
    });

  useEffect(() => {
    if (!actorUid || !stableScope) {
      setUnits([]);
      setRawProvinces([]);
      setRawMunicipalities([]);
      setRawCommunes([]);
      setCatalogErrors({ provinces: null, municipalities: null, communes: null });
      setCatalogLogs([]);
      setSecurityPolicies([]);
      setIncidents([]);
      setIncidentRoutings([]);
      setRawPersonnel([]);
      setRawUsers([]);
      setRawAssets([]);
      setRawMovements([]);
      setRawAuditLogs([]);
      setPiiRecords([]);
      setPoliciesLoaded(false);
      setPoliciesRestricted(false);
      setCredentialPublicKeys([]);
      setRevocationList([]);
      setContingencyEntries([]);
      prevPendingAssetIdsRef.current.clear();
      prevPendingMovementsRef.current.clear();
      catalogFallbackLockedRef.current = {
        actorUid: null,
        provinces: null,
        municipalities: null,
        communes: null,
      };
      permissionDeniedLatchRef.current = { actorUid: null, keys: new Set() };
      setLoading(false);
      return;
    }

    if (permissionDeniedLatchRef.current.actorUid !== actorUid) {
      permissionDeniedLatchRef.current = { actorUid, keys: new Set() };
    }

    setPoliciesLoaded(false);
    setPoliciesRestricted(false);
    setContingencyEntries(readContingencyQueue(actorUid));
    const refreshQueue = () => setContingencyEntries(readContingencyQueue(actorUid));
    if (typeof window !== 'undefined') {
      window.addEventListener(CONTINGENCY_UPDATED_EVENT, refreshQueue);
      window.addEventListener('storage', refreshQueue);
    }

    setLoading(true);
    const scope = stableScope;
    let active = true;

    let loadedFlags = {
      units: false,
      assets: false,
      movements: false,
      audit: false,
    };

    const markLoaded = (key: keyof typeof loadedFlags) => {
      if (!active) return;
      loadedFlags = { ...loadedFlags, [key]: true };
      if (loadedFlags.units && loadedFlags.assets && loadedFlags.movements && loadedFlags.audit) {
        setLoading(false);
      }
    };

    const handleSubError = (err: Error) => {
      if (!active) return;
      logFirestoreErrorOnce(err);
      setSyncError(formatReadableSyncError(err));
      setLoading(false);
    };

    const unsubs: (() => void)[] = [];

    const subscribeLatched = (
      latchKey: string,
      register: (onErrorWrapped: (err: Error) => void) => () => void,
      onError: (err: Error) => void,
      onAlreadyLatched?: () => void
    ) => {
      if (permissionDeniedLatchRef.current.keys.has(latchKey)) {
        onAlreadyLatched?.();
        return;
      }
      let disposed = false;
      let immediateDenied = false;
      let unsub: (() => void) | null = null;
      const cleanup = () => {
        if (disposed) return;
        disposed = true;
        if (unsub) {
          const fn = unsub;
          unsub = null;
          fn();
        }
      };
      unsub = register((err: Error) => {
        if (disposed) return;
        if (isPermissionDeniedError(err)) {
          permissionDeniedLatchRef.current.keys.add(latchKey);
          immediateDenied = true;
          cleanup();
        }
        onError(err);
      });
      if (immediateDenied || !active) {
        cleanup();
        return;
      }
      unsubs.push(cleanup);
    };

    subscribeLatched(
      'units',
      (onErr) =>
        repos.units.subscribe(scope, {
          onData: (items) => {
            if (!active) return;
            setUnits(items);
            markLoaded('units');
          },
          onError: onErr,
        }),
      (err) => {
        markLoaded('units');
        handleSubError(err);
      },
      () => markLoaded('units')
    );

    subscribeLatched(
      'security_policies',
      (onErr) =>
        repos.policies.subscribeAll({
          onData: (items) => {
            if (!active) return;
            setSecurityPolicies(items);
            setPoliciesRestricted(false);
            setPoliciesLoaded(true);
          },
          onError: onErr,
        }),
      (err) => {
        if (!active) return;
        if (isPermissionDeniedError(err)) {
          setPoliciesRestricted(true);
        }
        setPoliciesLoaded(true);
        handleSubError(err);
      },
      () => {
        setPoliciesRestricted(true);
        setPoliciesLoaded(true);
      }
    );

    subscribeLatched(
      'incidents',
      (onErr) =>
        repos.incidents.subscribe(scope, {
          onData: (items) => {
            if (active) setIncidents(items);
          },
          onError: onErr,
        }),
      handleSubError
    );

    // Encaminhamentos de incidentes apenas são consumidos no Painel Central
    if (mode === 'central') {
      subscribeLatched(
        'incident_routings',
        (onErr) =>
          repos.incidents.subscribeRoutings(scope, {
            onData: (items) => {
              if (active) setIncidentRoutings(items);
            },
            onError: onErr,
          }),
        handleSubError,
        () => setIncidentRoutings([])
      );
    } else {
      setIncidentRoutings([]);
    }

    if (catalogFallbackLockedRef.current.actorUid !== actorUid) {
      catalogFallbackLockedRef.current = {
        actorUid,
        provinces: null,
        municipalities: null,
        communes: null,
      };
    }

    const handleCatalogError =
      (key: 'provinces' | 'municipalities' | 'communes') => (err: Error) => {
        if (!active) return;
        setCatalogErrors((prev) => ({ ...prev, [key]: err }));
        if (key === 'provinces') {
          if (isPermissionDeniedError(err)) {
            catalogFallbackLockedRef.current.provinces = err;
            setRawProvinces([]);
          }
          // Fallback silencioso imediato para OFFICIAL_PROVINCES_SEED sem banner de aviso nem erro de consola
          return;
        }
        if (key === 'municipalities' || key === 'communes') {
          if (isPermissionDeniedError(err)) {
            catalogFallbackLockedRef.current[key] = err;
            if (key === 'municipalities') {
              setRawMunicipalities([]);
            } else {
              setRawCommunes([]);
            }
          }
          // Fallback silencioso para seed local oficial sem banner vermelho bloqueante
          return;
        }
      };

    if (catalogFallbackLockedRef.current.provinces) {
      setRawProvinces([]);
      setCatalogErrors((prev) => ({
        ...prev,
        provinces: catalogFallbackLockedRef.current.provinces,
      }));
    } else {
      subscribeLatched(
        'provinces',
        (onErr) =>
          repos.catalog.subscribeProvinces({
            onData: (items) => {
              if (!active) return;
              setRawProvinces(items);
              setCatalogErrors((prev) => (prev.provinces ? { ...prev, provinces: null } : prev));
            },
            onError: onErr,
          }),
        handleCatalogError('provinces'),
        () => {
          setRawProvinces([]);
          setCatalogErrors((prev) => ({
            ...prev,
            provinces: catalogFallbackLockedRef.current.provinces ?? prev.provinces,
          }));
        }
      );
    }

    if (catalogFallbackLockedRef.current.municipalities) {
      setRawMunicipalities([]);
      setCatalogErrors((prev) => ({
        ...prev,
        municipalities: catalogFallbackLockedRef.current.municipalities,
      }));
    } else {
      subscribeLatched(
        'municipalities',
        (onErr) =>
          repos.catalog.subscribeMunicipalities({
            onData: (items) => {
              if (!active) return;
              setRawMunicipalities(items);
              setCatalogErrors((prev) =>
                prev.municipalities ? { ...prev, municipalities: null } : prev
              );
            },
            onError: onErr,
          }),
        handleCatalogError('municipalities'),
        () => {
          setRawMunicipalities([]);
          setCatalogErrors((prev) => ({
            ...prev,
            municipalities:
              catalogFallbackLockedRef.current.municipalities ?? prev.municipalities,
          }));
        }
      );
    }

    if (catalogFallbackLockedRef.current.communes) {
      setRawCommunes([]);
      setCatalogErrors((prev) => ({
        ...prev,
        communes: catalogFallbackLockedRef.current.communes,
      }));
    } else {
      subscribeLatched(
        'communes',
        (onErr) =>
          repos.catalog.subscribeCommunes({
            onData: (items) => {
              if (!active) return;
              setRawCommunes(items);
              setCatalogErrors((prev) => (prev.communes ? { ...prev, communes: null } : prev));
            },
            onError: onErr,
          }),
        handleCatalogError('communes'),
        () => {
          setRawCommunes([]);
          setCatalogErrors((prev) => ({
            ...prev,
            communes: catalogFallbackLockedRef.current.communes ?? prev.communes,
          }));
        }
      );
    }

    if (canSubscribeCatalogLogs) {
      subscribeLatched(
        'territorial_catalog_logs',
        (onErr) =>
          repos.catalog.subscribeLogs({
            onData: (items) => {
              if (active) setCatalogLogs(items);
            },
            onError: onErr,
          }),
        handleSubError
      );
    } else {
      setCatalogLogs([]);
    }

    subscribeLatched(
      'inventory',
      (onErr) =>
        repos.inventory.subscribe(scope, {
          onData: (items) => {
            if (!active) return;
            setRawAssets(items);
            markLoaded('assets');
          },
          onError: onErr,
        }),
      (err) => {
        markLoaded('assets');
        handleSubError(err);
      },
      () => markLoaded('assets')
    );

    subscribeLatched(
      'movements',
      (onErr) =>
        repos.movements.subscribe(scope, {
          onData: (items) => {
            if (!active) return;
            setRawMovements(items);
            markLoaded('movements');
          },
          onError: onErr,
        }),
      (err) => {
        markLoaded('movements');
        handleSubError(err);
      },
      () => markLoaded('movements')
    );

    subscribeLatched(
      'audit_logs',
      (onErr) =>
        repos.audit.subscribe(scope, {
          onData: (items) => {
            if (!active) return;
            setRawAuditLogs(items);
            markLoaded('audit');
          },
          onError: onErr,
        }),
      (err) => {
        markLoaded('audit');
        handleSubError(err);
      },
      () => markLoaded('audit')
    );

    subscribeLatched(
      'credential_keys',
      (onErr) =>
        repos.zeroTrust.subscribePublicKeys({
          onData: (items) => {
            if (active) setCredentialPublicKeys(items);
          },
          onError: onErr,
        }),
      () => {
        // Usa cache local se ainda não existir chave publicada ou sem permissão
      }
    );

    subscribeLatched(
      'revocation_list',
      (onErr) =>
        repos.zeroTrust.subscribeRevocations({
          onData: (items) => {
            if (active) setRevocationList(items);
          },
          onError: onErr,
        }),
      () => {
        // Usa cache local quando offline ou sem permissão
      }
    );

    unsubs.push(
      repos.zeroTrust.subscribeRevocationConfig((cfg) => {
        if (active) setRevocationConfig(cfg);
      })
    );

    return () => {
      active = false;
      unsubs.forEach((u) => u());
      if (typeof window !== 'undefined') {
        window.removeEventListener(CONTINGENCY_UPDATED_EVENT, refreshQueue);
        window.removeEventListener('storage', refreshQueue);
      }
    };
  }, [actorUid, canSubscribeCatalogLogs, mode, repos, stableScope]);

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

  const canViewPii = sectorCapabilities.canViewPii;
  const canViewPiiRef = useRef(canViewPii);
  canViewPiiRef.current = canViewPii;

  // Sanitiza imediatamente estado em memória caso canViewPii passe a false sem re-subscrever listeners
  useEffect(() => {
    if (!actorRole || canViewPii) return;
    setRawPersonnel((prev) =>
      prev.length === 0 ? prev : prev.map((p) => projectPersonnelForActor(p, actorRole, false))
    );
    setRawUsers((prev) =>
      prev.length === 0 ? prev : prev.map((u) => projectUserForActor(u, actorRole, false))
    );
  }, [actorRole, canViewPii]);

  // Subscrição estável de /personnel (não reinicia ao carregar políticas)
  useEffect(() => {
    if (!actorUid || !stableScope) return;
    const scope = stableScope;

    if (isAuditorRole(scope.role)) {
      setRawPersonnel([]);
      return;
    }
    if (permissionDeniedLatchRef.current.keys.has('personnel')) {
      return;
    }

    let active = true;
    let disposed = false;
    let immediateDenied = false;
    let unsub: (() => void) | null = null;
    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      if (unsub) {
        const fn = unsub;
        unsub = null;
        fn();
      }
    };

    unsub = repos.personnel.subscribe(scope, {
      onData: (items) => {
        if (!active || disposed) return;
        setRawPersonnel(
          canViewPiiRef.current
            ? items
            : items.map((p) => projectPersonnelForActor(p, scope.role, false))
        );
      },
      onError: (err) => {
        if (!active || disposed) return;
        if (isPermissionDeniedError(err)) {
          permissionDeniedLatchRef.current.keys.add('personnel');
          immediateDenied = true;
          cleanup();
        }
        logFirestoreErrorOnce(err);
        setSyncError(formatReadableSyncError(err));
      },
    });

    if (immediateDenied) cleanup();
    return () => {
      active = false;
      cleanup();
    };
  }, [actorUid, repos, stableScope]);

  // Subscrição de /users scoped (não reinicia ao carregar políticas)
  useEffect(() => {
    if (!actorUid || !stableScope) return;
    const scope = stableScope;

    if (!canSubscribeUsers) {
      setRawUsers([]);
      return;
    }
    if (permissionDeniedLatchRef.current.keys.has('users')) {
      return;
    }

    let active = true;
    let disposed = false;
    let immediateDenied = false;
    let unsub: (() => void) | null = null;
    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      if (unsub) {
        const fn = unsub;
        unsub = null;
        fn();
      }
    };

    unsub = repos.users.subscribeScoped(scope, {
      onData: (items) => {
        if (!active || disposed) return;
        setRawUsers(
          canViewPiiRef.current
            ? items
            : items.map((u) => projectUserForActor(u, scope.role, false))
        );
      },
      onError: (err) => {
        if (!active || disposed) return;
        if (isPermissionDeniedError(err)) {
          permissionDeniedLatchRef.current.keys.add('users');
          immediateDenied = true;
          cleanup();
        }
        logFirestoreErrorOnce(err);
        setSyncError(formatReadableSyncError(err));
      },
    });

    if (immediateDenied) cleanup();
    return () => {
      active = false;
      cleanup();
    };
  }, [actorUid, canSubscribeUsers, repos, stableScope]);

  // Subscrição estrita a /pii_records: quando canViewPii === false ou Auditor, nunca carrega /pii_records
  useEffect(() => {
    if (!actorUid || !stableScope) return;
    const scope = stableScope;

    if (isAuditorRole(scope.role)) {
      setPiiRecords([]);
      return;
    }

    if (policiesLoaded && canViewPii) {
      if (permissionDeniedLatchRef.current.keys.has('pii_records')) {
        return;
      }
      let active = true;
      let disposed = false;
      let immediateDenied = false;
      let unsub: (() => void) | null = null;
      const cleanup = () => {
        if (disposed) return;
        disposed = true;
        if (unsub) {
          const fn = unsub;
          unsub = null;
          fn();
        }
      };

      unsub = repos.pii.subscribe(scope, {
        onData: (items) => {
          if (active && !disposed) setPiiRecords(items);
        },
        onError: (err) => {
          if (!active || disposed) return;
          if (isPermissionDeniedError(err)) {
            permissionDeniedLatchRef.current.keys.add('pii_records');
            immediateDenied = true;
            cleanup();
          }
          logFirestoreErrorOnce(err);
          setSyncError(formatReadableSyncError(err));
        },
      });

      if (immediateDenied) cleanup();
      return () => {
        active = false;
        cleanup();
      };
    } else {
      setPiiRecords([]);
    }
  }, [actorUid, canViewPii, policiesLoaded, repos, stableScope]);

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

  const personnel = useMemo(() => {
    if (!actor) return rawPersonnel;
    return rawPersonnel.map((p) =>
      projectPersonnelForActor(p, actor.role, sectorCapabilities.canViewPii)
    );
  }, [actor, rawPersonnel, sectorCapabilities.canViewPii]);

  const users = useMemo(() => {
    if (!actor) return rawUsers;
    return rawUsers.map((u) =>
      projectUserForActor(u, actor.role, sectorCapabilities.canViewPii)
    );
  }, [actor, rawUsers, sectorCapabilities.canViewPii]);

  const provincesResolved = useMemo(
    () =>
      resolveCatalogResourceState({
        remoteItems: rawProvinces,
        seedItems: OFFICIAL_PROVINCES_SEED,
        isOnline,
        error: catalogErrors.provinces,
        expectedVersion: TERRITORIAL_SEED_VERSION,
      }),
    [catalogErrors.provinces, isOnline, rawProvinces]
  );

  const municipalitiesResolved = useMemo(
    () =>
      resolveCatalogResourceState({
        remoteItems: rawMunicipalities,
        seedItems: OFFICIAL_MUNICIPALITIES_SEED,
        isOnline,
        error: catalogErrors.municipalities,
        expectedVersion: TERRITORIAL_SEED_VERSION,
      }),
    [catalogErrors.municipalities, isOnline, rawMunicipalities]
  );

  const communesResolved = useMemo(
    () =>
      resolveCatalogResourceState({
        remoteItems: rawCommunes,
        seedItems: OFFICIAL_COMMUNES_SEED,
        isOnline,
        error: catalogErrors.communes,
        expectedVersion: TERRITORIAL_SEED_VERSION,
      }),
    [catalogErrors.communes, isOnline, rawCommunes]
  );

  const catalogStatus = useMemo(
    () =>
      buildTerritorialCatalogTelemetry({
        provinces: provincesResolved.status,
        municipalities: municipalitiesResolved.status,
        communes: communesResolved.status,
      }),
    [communesResolved.status, municipalitiesResolved.status, provincesResolved.status]
  );

  const provinces = provincesResolved.items;
  const municipalities = municipalitiesResolved.items;
  const communes = communesResolved.items;

  const pendingWritesCount = useMemo(() => {
    const countPending = <T extends { syncMeta?: { hasPendingWrites: boolean } }>(list: T[]) =>
      list.reduce((acc, item) => (item.syncMeta?.hasPendingWrites ? acc + 1 : acc), 0);

    return (
      countPending(units) +
      countPending(rawProvinces) +
      countPending(rawMunicipalities) +
      countPending(rawCommunes) +
      countPending(securityPolicies) +
      countPending(incidents) +
      countPending(incidentRoutings) +
      countPending(rawPersonnel) +
      countPending(rawUsers) +
      countPending(assets) +
      countPending(movements) +
      countPending(auditLogs)
    );
  }, [
    assets,
    auditLogs,
    incidentRoutings,
    incidents,
    movements,
    rawCommunes,
    rawMunicipalities,
    rawPersonnel,
    rawProvinces,
    rawUsers,
    securityPolicies,
    units,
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

  const clearSyncError = useCallback(() => {
    setSyncError(null);
  }, []);

  const reportError = useCallback((err: unknown) => {
    logFirestoreErrorOnce(err);
    setSyncError(formatReadableSyncError(err));
  }, []);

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
    catalogStatus,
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
    credentialPublicKeys,
    revocationList,
    revocationConfig,
    loading,
    policiesLoaded,
    policiesRestricted,
    syncError,
    clearSyncError,
    reportError,
    isOnline,
    pendingWritesCount,
    networkSyncState,
    contingencyEntries,
    dismissContingencyEntry,
  };
}
