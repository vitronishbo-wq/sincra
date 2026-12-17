import type {
  ActorContext,
  Asset,
  Personnel,
  RevocationConfig,
  Unit,
} from '../../types';
import { isAuditorRole } from '../../utils/masking';
import { isUnitWithinScope } from '../../utils/permissions';
import { formatUnitOptionLabel, getUnitCode } from '../../utils/unitCode';
import { sha256Hex } from './webCrypto';

const TACTICAL_CACHE_META_PREFIX = 'sincra_tactical_lookup_meta_v1:';

export interface TacticalCacheMeta {
  uid: string;
  syncedAt: string;
  scopeMode: ActorContext['scopeMode'];
  unitCount: number;
}

export interface TacticalUnitIndexEntry {
  id: string;
  unitCode: string;
  codigo: string;
  nome: string;
  label: string;
  provincia: string;
  tipoUnidade: Unit['tipoUnidade'];
  estado: Unit['estado'];
  searchFold: string;
}

export interface TacticalAssetIndexEntry {
  id: string;
  numeroSerie: string;
  categoria: string;
  marca: string;
  modelo: string;
  estado: Asset['estado'];
  armoryUnitId: string;
  armoryUnitCode: string;
  armoryLabel: string;
  custodianRef: string;
  searchFold: string;
}

export interface TacticalPersonnelIndexEntry {
  id: string;
  operationalRef: string;
  nipMasked: string;
  nipTokenHash: string;
  cargo: string;
  unitId: string;
  unitCode: string;
  unitLabel: string;
  estado: Personnel['estado'];
  searchFold: string;
}

export interface JurisdictionalLookupIndex {
  actorUid: string;
  scopeMode: ActorContext['scopeMode'];
  canMatchNip: boolean;
  builtAt: string;
  allowedUnitIds: string[];
  units: TacticalUnitIndexEntry[];
  assets: TacticalAssetIndexEntry[];
  personnel: TacticalPersonnelIndexEntry[];
}

export type TacticalLookupResolutionStatus =
  | 'IDLE'
  | 'FOUND'
  | 'NOT_FOUND_IN_LOCAL_CACHE'
  | 'NOT_EXISTENT';

export interface TacticalLookupResult {
  query: string;
  resolutionStatus: TacticalLookupResolutionStatus;
  statusLabel: string;
  statusDescription: string;
  cacheExpired: boolean;
  cacheAgeHours: number | null;
  revocationStale: boolean;
  revocationAgeHours: number | null;
  thresholdHours: number;
  unitMatches: TacticalUnitIndexEntry[];
  assetMatches: TacticalAssetIndexEntry[];
  personnelMatches: TacticalPersonnelIndexEntry[];
}

export function foldSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function maskNipValue(rawNip: string): string {
  const clean = rawNip.trim().toUpperCase();
  if (clean.length <= 3) return '***';
  return `${'*'.repeat(Math.min(6, Math.max(3, clean.length - 3)))}${clean.slice(-3)}`;
}

export async function hashNipToken(rawNip: string): Promise<string> {
  const normalized = foldSearchText(rawNip).replace(/[^A-Z0-9-]/g, '');
  return sha256Hex(`SINCRA_NIP:${normalized}`);
}

export function readTacticalCacheMeta(uid: string | null | undefined): TacticalCacheMeta | null {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${TACTICAL_CACHE_META_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TacticalCacheMeta>;
    if (typeof parsed.syncedAt !== 'string') return null;
    return {
      uid,
      syncedAt: parsed.syncedAt,
      scopeMode: parsed.scopeMode ?? 'EXACT',
      unitCount: typeof parsed.unitCount === 'number' ? parsed.unitCount : 0,
    };
  } catch {
    return null;
  }
}

export function writeTacticalCacheMeta(
  actor: Pick<ActorContext, 'uid' | 'scopeMode'>,
  unitCount: number,
  syncedAt = new Date().toISOString()
): TacticalCacheMeta | null {
  if (typeof window === 'undefined') return null;
  const meta: TacticalCacheMeta = {
    uid: actor.uid,
    syncedAt,
    scopeMode: actor.scopeMode,
    unitCount,
  };
  try {
    window.localStorage.setItem(`${TACTICAL_CACHE_META_PREFIX}${actor.uid}`, JSON.stringify(meta));
    return meta;
  } catch {
    return null;
  }
}

export async function buildJurisdictionalLookupIndex(params: {
  actor: ActorContext;
  units: readonly Unit[];
  assets: readonly Asset[];
  personnel: readonly Personnel[];
  canViewPii: boolean;
}): Promise<JurisdictionalLookupIndex> {
  const { actor, units, assets, personnel, canViewPii } = params;
  const allowedUnits = units.filter((u) => isUnitWithinScope(u, actor));
  const unitById = new Map<string, Unit>(allowedUnits.map((u) => [u.id, u]));

  const unitEntries: TacticalUnitIndexEntry[] = allowedUnits.map((u) => {
    const unitCode = getUnitCode(u);
    const label = formatUnitOptionLabel(u);
    return {
      id: u.id,
      unitCode,
      codigo: u.codigo,
      nome: u.nome,
      label,
      provincia: u.provincia,
      tipoUnidade: u.tipoUnidade,
      estado: u.estado,
      searchFold: foldSearchText(`${unitCode} ${u.codigo} ${u.nome} ${u.provincia}`),
    };
  });

  const assetEntries: TacticalAssetIndexEntry[] = assets
    .filter((a) => unitById.has(a.unidadeId))
    .map((a) => {
      const armory = unitById.get(a.unidadeId)!;
      const armoryUnitCode = getUnitCode(armory);
      const armoryLabel = formatUnitOptionLabel(armory);
      return {
        id: a.id,
        numeroSerie: a.numeroSerie,
        categoria: a.categoria,
        marca: a.marca,
        modelo: a.modelo,
        estado: a.estado,
        armoryUnitId: armory.id,
        armoryUnitCode,
        armoryLabel,
        custodianRef: a.responsavelAtualNome,
        searchFold: foldSearchText(
          `${a.numeroSerie} ${a.categoria} ${a.marca} ${a.modelo} ${armoryUnitCode} ${armory.nome}`
        ),
      };
    });

  // NIP é PII protegido: auditores e sectores sem permissão PII não indexam nem consultam NIPs
  const canMatchNip = !isAuditorRole(actor.role) && canViewPii;
  const personnelEntries: TacticalPersonnelIndexEntry[] = canMatchNip
    ? await Promise.all(
        personnel
          .filter((p) => unitById.has(p.unidadeId))
          .map(async (p) => {
            const unit = unitById.get(p.unidadeId)!;
            const unitCode = getUnitCode(unit);
            const unitLabel = formatUnitOptionLabel(unit);
            const nipTokenHash = await hashNipToken(p.numeroMatricula);
            const operationalRef = `OP-${p.id.slice(-6).toUpperCase()}`;
            return {
              id: p.id,
              operationalRef,
              nipMasked: maskNipValue(p.numeroMatricula),
              nipTokenHash,
              cargo: p.cargo,
              unitId: unit.id,
              unitCode,
              unitLabel,
              estado: p.estado,
              searchFold: foldSearchText(`${operationalRef} ${p.cargo} ${unitCode} ${unit.nome}`),
            };
          })
      )
    : [];

  return {
    actorUid: actor.uid,
    scopeMode: actor.scopeMode,
    canMatchNip,
    builtAt: new Date().toISOString(),
    allowedUnitIds: allowedUnits.map((u) => u.id),
    units: unitEntries,
    assets: assetEntries,
    personnel: personnelEntries,
  };
}

function computeAgeHours(iso: string | null | undefined, nowMs: number): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, (nowMs - parsed) / 3_600_000);
}

export async function executeTacticalLookup(
  index: JurisdictionalLookupIndex,
  rawQuery: string,
  options: {
    isOnline: boolean;
    cacheSyncedAt: string | null | undefined;
    lastRevocationSyncAt: string | null | undefined;
    isRemoteUnit: boolean;
    revocationConfig: Pick<RevocationConfig, 'standardMaxAgeHours' | 'remoteMaxAgeHours'>;
    nowMs?: number;
  }
): Promise<TacticalLookupResult> {
  const nowMs = options.nowMs ?? Date.now();
  const thresholdHours = options.isRemoteUnit
    ? options.revocationConfig.remoteMaxAgeHours
    : options.revocationConfig.standardMaxAgeHours;

  const cacheAgeHours = computeAgeHours(options.cacheSyncedAt, nowMs);
  const revocationAgeHours = computeAgeHours(options.lastRevocationSyncAt, nowMs);
  const cacheExpired = cacheAgeHours === null || cacheAgeHours > thresholdHours;
  const revocationStale = revocationAgeHours === null || revocationAgeHours > thresholdHours;

  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return {
      query: '',
      resolutionStatus: 'IDLE',
      statusLabel: 'Aguardando pesquisa',
      statusDescription:
        'Introduza o código orgânico da unidade, número de série ou código operacional.',
      cacheExpired,
      cacheAgeHours,
      revocationStale,
      revocationAgeHours,
      thresholdHours,
      unitMatches: [],
      assetMatches: [],
      personnelMatches: [],
    };
  }

  const folded = foldSearchText(trimmed);
  const queryNipHash = index.canMatchNip ? await hashNipToken(trimmed) : null;

  const unitMatches = index.units
    .filter((u) => u.searchFold.includes(folded))
    .slice(0, 12);

  const assetMatches = index.assets
    .filter((a) => a.searchFold.includes(folded))
    .slice(0, 15);

  const personnelMatches = index.canMatchNip
    ? index.personnel
        .filter(
          (p) =>
            (queryNipHash !== null && p.nipTokenHash === queryNipHash) ||
            p.searchFold.includes(folded)
        )
        .slice(0, 12)
    : [];

  const totalMatches =
    unitMatches.length + assetMatches.length + personnelMatches.length;

  if (totalMatches > 0) {
    return {
      query: trimmed,
      resolutionStatus: 'FOUND',
      statusLabel: `${totalMatches} registo(s) na jurisdição local`,
      statusDescription: cacheExpired || revocationStale
        ? 'Resultados provenientes da cache local da jurisdição; sincronize online assim que possível.'
        : 'Resultados confirmados dentro da jurisdição autorizada.',
      cacheExpired,
      cacheAgeHours,
      revocationStale,
      revocationAgeHours,
      thresholdHours,
      unitMatches,
      assetMatches,
      personnelMatches,
    };
  }

  const cannotProveNationalAbsence =
    !options.isOnline ||
    index.scopeMode !== 'NATIONAL' ||
    cacheExpired ||
    revocationStale;

  if (cannotProveNationalAbsence) {
    return {
      query: trimmed,
      resolutionStatus: 'NOT_FOUND_IN_LOCAL_CACHE',
      statusLabel: 'Não encontrado na cache local',
      statusDescription:
        index.scopeMode !== 'NATIONAL'
          ? 'O índice local contém apenas a sua jurisdição sincronizada (sem descarga nacional). O registo pode existir noutra província/unidade ou aguardar sincronização.'
          : 'Sem sincronização activa recente; não é possível afirmar inexistência nacional em modo offline ou com cache expirada.',
      cacheExpired,
      cacheAgeHours,
      revocationStale,
      revocationAgeHours,
      thresholdHours,
      unitMatches: [],
      assetMatches: [],
      personnelMatches: [],
    };
  }

  return {
    query: trimmed,
    resolutionStatus: 'NOT_EXISTENT',
    statusLabel: 'Inexistente',
    statusDescription:
      'Nenhum registo correspondente no âmbito nacional sincronizado e actualizado.',
    cacheExpired: false,
    cacheAgeHours,
    revocationStale: false,
    revocationAgeHours,
    thresholdHours,
    unitMatches: [],
    assetMatches: [],
    personnelMatches: [],
  };
}
