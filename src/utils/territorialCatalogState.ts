import { TERRITORIAL_SEED_VERSION } from '../data/angolaGeography';
import { formatReadableSyncError } from '../services/firebase/errors';
import type { SyncMetadata } from '../types';

export type TerritorialCatalogSourceState =
  | 'remote'
  | 'local_fallback'
  | 'stale'
  | 'permission_error'
  | 'offline';

export type TerritorialCatalogSyncCode =
  | 'REMOTE_SYNCED'
  | 'LOCAL_FALLBACK'
  | 'AUTHORIZATION_ERROR'
  | 'CONNECTIVITY_ERROR';

export interface TerritorialCatalogResourceStatus {
  state: TerritorialCatalogSourceState;
  syncCode: TerritorialCatalogSyncCode;
  technicalErrorCode: 'AUTHORIZATION_ERROR' | 'CONNECTIVITY_ERROR' | null;
  usingFallbackSeed: boolean;
  remoteCount: number;
  effectiveCount: number;
  errorMessage: string | null;
}

export interface TerritorialCatalogTelemetry {
  provinces: TerritorialCatalogResourceStatus;
  municipalities: TerritorialCatalogResourceStatus;
  communes: TerritorialCatalogResourceStatus;
  overallState: TerritorialCatalogSourceState;
  overallSyncCode: TerritorialCatalogSyncCode;
  technicalErrorCode: 'AUTHORIZATION_ERROR' | 'CONNECTIVITY_ERROR' | null;
  usingLocalFallback: boolean;
}

export function mapCatalogStateToSyncCode(
  state: TerritorialCatalogSourceState
): TerritorialCatalogSyncCode {
  switch (state) {
    case 'remote':
      return 'REMOTE_SYNCED';
    case 'permission_error':
      return 'AUTHORIZATION_ERROR';
    case 'offline':
      return 'CONNECTIVITY_ERROR';
    case 'local_fallback':
    case 'stale':
      return 'LOCAL_FALLBACK';
  }
}

function extractRawErrorText(error: unknown): string {
  if (!error) return '';
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (typeof parsed.error === 'string') {
      return `${parsed.error} ${raw}`.toLowerCase();
    }
  } catch {
    // plain error string
  }
  return raw.toLowerCase();
}

export function isPermissionDeniedError(error: unknown): boolean {
  const text = extractRawErrorText(error);
  if (!text) return false;
  return (
    text.includes('permission-denied') ||
    text.includes('missing or insufficient permissions') ||
    text.includes('403') ||
    text.includes('permissão negada')
  );
}

export function isOfflineOrUnavailableError(error: unknown): boolean {
  if (isPermissionDeniedError(error)) return false;
  const text = extractRawErrorText(error);
  if (!text) return false;
  return (
    text.includes('unavailable') ||
    text.includes('client is offline') ||
    text.includes('offline') ||
    text.includes('network-request-failed') ||
    text.includes('sem ligação')
  );
}

export function resolveCatalogResourceState<
  T extends { versao?: string; syncMeta?: SyncMetadata },
>(params: {
  remoteItems: readonly T[];
  seedItems: readonly T[];
  isOnline: boolean;
  error?: Error | null;
  expectedVersion?: string;
}): { items: T[]; status: TerritorialCatalogResourceStatus } {
  const {
    remoteItems,
    seedItems,
    isOnline,
    error = null,
    expectedVersion = TERRITORIAL_SEED_VERSION,
  } = params;

  const hasRemote = remoteItems.length > 0;
  const effectiveItems = hasRemote ? [...remoteItems] : [...seedItems];

  // Nunca mascarar 403 / permission-denied como offline; ativa seed local mantendo o erro técnico interno
  if (error && isPermissionDeniedError(error)) {
    return {
      items: effectiveItems,
      status: {
        state: 'permission_error',
        syncCode: 'AUTHORIZATION_ERROR',
        technicalErrorCode: 'AUTHORIZATION_ERROR',
        usingFallbackSeed: !hasRemote,
        remoteCount: remoteItems.length,
        effectiveCount: effectiveItems.length,
        errorMessage: formatReadableSyncError(error),
      },
    };
  }

  if (!isOnline || (error && isOfflineOrUnavailableError(error))) {
    return {
      items: effectiveItems,
      status: {
        state: 'offline',
        syncCode: 'CONNECTIVITY_ERROR',
        technicalErrorCode: 'CONNECTIVITY_ERROR',
        usingFallbackSeed: !hasRemote,
        remoteCount: remoteItems.length,
        effectiveCount: effectiveItems.length,
        errorMessage: error ? formatReadableSyncError(error) : null,
      },
    };
  }

  if (!hasRemote) {
    return {
      items: [...seedItems],
      status: {
        state: 'local_fallback',
        syncCode: 'LOCAL_FALLBACK',
        technicalErrorCode: null,
        usingFallbackSeed: true,
        remoteCount: 0,
        effectiveCount: seedItems.length,
        errorMessage: error ? formatReadableSyncError(error) : null,
      },
    };
  }

  const allFromCache = remoteItems.every((item) => item.syncMeta?.fromCache === true);
  const hasVersionMismatch = Boolean(
    expectedVersion &&
      remoteItems.some(
        (item) =>
          typeof item.versao === 'string' &&
          item.versao.trim().length > 0 &&
          item.versao !== expectedVersion
      )
  );

  if (allFromCache || hasVersionMismatch || Boolean(error)) {
    return {
      items: [...remoteItems],
      status: {
        state: 'stale',
        syncCode: 'LOCAL_FALLBACK',
        technicalErrorCode: null,
        usingFallbackSeed: false,
        remoteCount: remoteItems.length,
        effectiveCount: remoteItems.length,
        errorMessage: error ? formatReadableSyncError(error) : null,
      },
    };
  }

  return {
    items: [...remoteItems],
    status: {
      state: 'remote',
      syncCode: 'REMOTE_SYNCED',
      technicalErrorCode: null,
      usingFallbackSeed: false,
      remoteCount: remoteItems.length,
      effectiveCount: remoteItems.length,
      errorMessage: null,
    },
  };
}

export function resolveOverallCatalogState(
  states: readonly TerritorialCatalogSourceState[]
): TerritorialCatalogSourceState {
  if (states.includes('permission_error')) return 'permission_error';
  if (states.includes('offline')) return 'offline';
  if (states.includes('stale')) return 'stale';
  if (states.includes('local_fallback')) return 'local_fallback';
  return 'remote';
}

export function buildTerritorialCatalogTelemetry(params: {
  provinces: TerritorialCatalogResourceStatus;
  municipalities: TerritorialCatalogResourceStatus;
  communes: TerritorialCatalogResourceStatus;
}): TerritorialCatalogTelemetry {
  const resources = [params.provinces, params.municipalities, params.communes];
  const overallState = resolveOverallCatalogState(resources.map((r) => r.state));
  const technicalErrorCode: TerritorialCatalogTelemetry['technicalErrorCode'] = resources.some(
    (r) => r.technicalErrorCode === 'AUTHORIZATION_ERROR' || r.syncCode === 'AUTHORIZATION_ERROR'
  )
    ? 'AUTHORIZATION_ERROR'
    : resources.some(
          (r) =>
            r.technicalErrorCode === 'CONNECTIVITY_ERROR' || r.syncCode === 'CONNECTIVITY_ERROR'
        )
      ? 'CONNECTIVITY_ERROR'
      : null;

  const usingLocalFallback =
    overallState === 'local_fallback' ||
    overallState === 'stale' ||
    resources.some((r) => r.usingFallbackSeed);

  return {
    provinces: params.provinces,
    municipalities: params.municipalities,
    communes: params.communes,
    overallState,
    overallSyncCode: mapCatalogStateToSyncCode(overallState),
    technicalErrorCode,
    usingLocalFallback,
  };
}
