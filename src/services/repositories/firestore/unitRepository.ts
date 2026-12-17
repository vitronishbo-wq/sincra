import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  OFFICIAL_COMMUNES_SEED,
  OFFICIAL_MUNICIPALITIES_SEED,
  OFFICIAL_PROVINCES_SEED,
  normalizeProvinceId,
  provinceIdToLegacyName,
} from '../../../data/angolaGeography';
import type {
  ActorContext,
  Commune,
  CreateUnitInput,
  IUnitRepository,
  Municipality,
  Province,
  ProvinceId,
  ReparentUnitOptions,
  RepositoryScope,
  SnapshotCallbacks,
  Unit,
  UpdateUnitInput,
} from '../../../types';
import { canManageTerritorialCatalog, canManageUnits } from '../../../utils/permissions';
import {
  generateOrganicUnitCode,
  isValidUnitCode,
  normalizeUnitCode,
} from '../../../utils/unitCode';
import {
  assertValidUnitTopology,
  inferDefaultBranchType,
  isDualAnchoredUnitType,
  planSubtreeReparent,
} from '../../../utils/unitTopology';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import {
  appendAuditToBatch,
  buildUnitAncestorChain,
  extractSyncMetadata,
  fetchUnitSnapshot,
  generateDocId,
  mapUnitData,
} from './mappers';

async function fetchMunicipalityUnits(db: Firestore, municipalityId: string): Promise<Unit[]> {
  const snap = await getDocs(
    query(collection(db, 'units'), where('municipalityId', '==', municipalityId))
  );
  return snap.docs.map((d) => mapUnitData(d.id, d.data(), extractSyncMetadata(d)));
}

async function fetchProvinceUnits(db: Firestore, provinceId: ProvinceId): Promise<Unit[]> {
  const snap = await getDocs(
    query(collection(db, 'units'), where('provinceId', '==', provinceId))
  );
  return snap.docs.map((d) => mapUnitData(d.id, d.data(), extractSyncMetadata(d)));
}

async function isUnitCodeClaimed(db: Firestore, unitCode: string): Promise<boolean> {
  const regRef = doc(db, 'unit_code_registry', unitCode);
  try {
    const snap = await getDocFromServer(regRef);
    return snap.exists();
  } catch {
    const cachedSnap = await getDoc(regRef);
    return cachedSnap.exists();
  }
}

async function fetchTransitiveAncestorsForCycleCheck(
  db: Firestore,
  parentUnit: Unit | null,
  knownUnits: readonly Unit[] = []
): Promise<Unit[]> {
  if (!parentUnit || !parentUnit.unidadeSuperiorId) {
    return parentUnit ? [parentUnit, ...knownUnits] : [...knownUnits];
  }
  const map = new Map<string, Unit>(knownUnits.map((u) => [u.id, u]));
  map.set(parentUnit.id, parentUnit);
  let current: Unit | undefined = parentUnit;
  for (let hop = 0; hop < 12 && current?.unidadeSuperiorId; hop++) {
    const nextId = current.unidadeSuperiorId;
    if (map.has(nextId)) break;
    const snap = await fetchUnitSnapshot(db, nextId);
    if (!snap) break;
    map.set(snap.id, snap);
    current = snap;
  }
  return Array.from(map.values());
}

async function resolveCatalogRefsForUnitValidation(
  db: Firestore,
  provinceId: ProvinceId,
  municipalityId: string | null,
  communeId: string | null,
  preserveLegacyUnchanged?: {
    province: boolean;
    municipality: boolean;
    commune: boolean;
  }
): Promise<{
  provinces?: Province[];
  municipalities?: Municipality[];
  communes?: Commune[];
}> {
  const [provSnap, munSnap, comSnap] = await Promise.all([
    getDoc(doc(db, 'provinces', provinceId)),
    municipalityId ? getDoc(doc(db, 'municipalities', municipalityId)) : Promise.resolve(null),
    communeId ? getDoc(doc(db, 'communes', communeId)) : Promise.resolve(null),
  ]);

  let provinces: Province[] | undefined;
  if (provSnap.exists()) {
    const d = provSnap.data();
    provinces = [
      {
        id: provSnap.id,
        code: String(d.code ?? ''),
        name: String(d.name ?? ''),
        legacyName: String(d.legacyName ?? d.name ?? ''),
        capital: String(d.capital ?? ''),
        region: String(d.region ?? ''),
        estado: d.estado === 'Inativo' ? 'Inativo' : 'Ativo',
      },
    ];
  } else if (!provSnap.metadata.fromCache && !preserveLegacyUnchanged?.province) {
    throw new Error(`Província "${provinceId}" não consta do catálogo territorial dinâmico.`);
  } else {
    const seedProv = OFFICIAL_PROVINCES_SEED.find((p) => p.id === provinceId);
    if (seedProv) provinces = [seedProv];
  }

  let municipalities: Municipality[] | undefined;
  if (municipalityId && munSnap) {
    if (munSnap.exists()) {
      const d = munSnap.data();
      municipalities = [
        {
          id: munSnap.id,
          provinceId: String(d.provinceId ?? ''),
          name: String(d.name ?? ''),
          isProvincialSeat: Boolean(d.isProvincialSeat),
          diplomaReferencia: String(d.diplomaReferencia ?? ''),
          estado: d.estado === 'Inativo' ? 'Inativo' : 'Ativo',
        },
      ];
    } else if (!munSnap.metadata.fromCache && !preserveLegacyUnchanged?.municipality) {
      throw new Error('Município seleccionado não encontrado no catálogo oficial.');
    } else {
      const seedMun = OFFICIAL_MUNICIPALITIES_SEED.find((m) => m.id === municipalityId);
      if (seedMun) municipalities = [seedMun];
    }
  }

  let communes: Commune[] | undefined;
  if (communeId && comSnap) {
    if (comSnap.exists()) {
      const d = comSnap.data();
      communes = [
        {
          id: comSnap.id,
          municipalityId: String(d.municipalityId ?? ''),
          provinceId: String(d.provinceId ?? ''),
          name: String(d.name ?? ''),
          diplomaReferencia: String(d.diplomaReferencia ?? ''),
          estado: d.estado === 'Inativo' ? 'Inativo' : 'Ativo',
        },
      ];
    } else if (!comSnap.metadata.fromCache && !preserveLegacyUnchanged?.commune) {
      throw new Error('Comuna seleccionada não encontrada no catálogo oficial.');
    } else {
      const seedCom = OFFICIAL_COMMUNES_SEED.find((c) => c.id === communeId);
      if (seedCom) communes = [seedCom];
    }
  }

  return { provinces, municipalities, communes };
}

function appendSectorEsquadraIndexSync(
  db: Firestore,
  batch: ReturnType<typeof writeBatch>,
  municipalityId: string,
  provinceId: ProvinceId,
  postStateUnits: readonly Unit[]
): void {
  const activeEsquadraIds = postStateUnits
    .filter(
      (u) =>
        u.municipalityId === municipalityId &&
        u.tipoUnidade === 'ESQUADRA' &&
        u.estado === 'Ativa'
    )
    .map((u) => u.id)
    .sort();

  batch.set(doc(db, 'sector_esquadra_index', municipalityId), {
    municipalityId,
    provinceId,
    activeEsquadraIds,
    activeCount: activeEsquadraIds.length,
    updatedAt: serverTimestamp(),
  });
}

export const firestoreUnitRepository: IUnitRepository = {
  subscribe(scope: RepositoryScope, cb: SnapshotCallbacks<Unit>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'units');
    const anchorId = scope.scopeUnitId ?? scope.unidadeId;

    if (scope.scopeMode === 'EXACT' && anchorId) {
      return onSnapshot(
        doc(services.db, 'units', anchorId),
        { includeMetadataChanges: true },
        (snap) => {
          if (!snap.exists()) {
            cb.onData([]);
            return;
          }
          cb.onData([
            mapUnitData(snap.id, snap.data(), {
              hasPendingWrites: snap.metadata.hasPendingWrites,
              fromCache: snap.metadata.fromCache,
              syncStatus: snap.metadata.hasPendingWrites ? 'Pendente' : 'Confirmado',
            }),
          ]);
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.GET, `units/${anchorId}`, services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    if (scope.scopeMode !== 'NATIONAL' && scope.scopeType === 'UNIT' && anchorId) {
      let disposed = false;
      let fatalEmitted = false;
      let ownUnit: Unit | null = null;
      let descendantUnits: Unit[] = [];
      let jurisdictionUnits: Unit[] = [];
      let unsubSelf = () => {};
      let unsubDesc = () => {};
      let unsubJur = () => {};

      const cleanup = () => {
        if (disposed) return;
        disposed = true;
        unsubSelf();
        unsubDesc();
        unsubJur();
      };

      const emitMerged = () => {
        if (disposed) return;
        const merged = new Map<string, Unit>();
        if (ownUnit) merged.set(ownUnit.id, ownUnit);
        for (const d of descendantUnits) merged.set(d.id, d);
        for (const j of jurisdictionUnits) merged.set(j.id, j);
        cb.onData(Array.from(merged.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt')));
      };

      const emitFatal = (error: unknown, op: OperationType, path: string) => {
        if (disposed || fatalEmitted) return;
        fatalEmitted = true;
        cleanup();
        try {
          handleFirestoreError(error, op, path, services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      };

      unsubSelf = onSnapshot(
        doc(services.db, 'units', anchorId),
        { includeMetadataChanges: true },
        (snap) => {
          ownUnit = snap.exists()
            ? mapUnitData(snap.id, snap.data(), {
                hasPendingWrites: snap.metadata.hasPendingWrites,
                fromCache: snap.metadata.fromCache,
                syncStatus: snap.metadata.hasPendingWrites ? 'Pendente' : 'Confirmado',
              })
            : null;
          emitMerged();
        },
        (error) => emitFatal(error, OperationType.GET, `units/${anchorId}`)
      );

      const descQuery = query(
        colRef,
        where('ancestorIds', 'array-contains', anchorId),
        orderBy('nome', 'asc')
      );
      unsubDesc = onSnapshot(
        descQuery,
        { includeMetadataChanges: true },
        (snapshot) => {
          descendantUnits = snapshot.docs.map((d) =>
            mapUnitData(d.id, d.data(), extractSyncMetadata(d))
          );
          emitMerged();
        },
        (error) => emitFatal(error, OperationType.LIST, 'units')
      );

      // Dupla Ancoragem: Comando Municipal acompanha órgãos executivos/SPCB ancorados ao território
      const jurQuery = query(
        colRef,
        where('jurisdictionCommandId', '==', anchorId),
        orderBy('nome', 'asc')
      );
      unsubJur = onSnapshot(
        jurQuery,
        { includeMetadataChanges: true },
        (snapshot) => {
          jurisdictionUnits = snapshot.docs.map((d) =>
            mapUnitData(d.id, d.data(), extractSyncMetadata(d))
          );
          emitMerged();
        },
        (error) => emitFatal(error, OperationType.LIST, 'units')
      );

      return cleanup;
    }

    if (scope.scopeMode !== 'NATIONAL' && scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0) {
      const legacyProvNames = Array.from(
        new Set(
          scope.provinceIds.flatMap((pid) => {
            const prov = OFFICIAL_PROVINCES_SEED.find((p) => p.id === pid);
            const fallback = provinceIdToLegacyName(pid);
            return prov ? [prov.name, prov.legacyName, fallback] : [fallback];
          })
        )
      ).slice(0, 10);

      let disposed = false;
      let fatalEmitted = false;
      let primaryUnits: Unit[] = [];
      let legacyUnits: Unit[] = [];
      let primaryHealthy = false;
      let primaryErrored = false;
      let unsubPrimary = () => {};
      let unsubLegacy = () => {};

      const cleanup = () => {
        if (disposed) return;
        disposed = true;
        unsubPrimary();
        unsubLegacy();
      };

      const emitMerged = () => {
        if (disposed) return;
        const map = new Map<string, Unit>();
        for (const u of legacyUnits) map.set(u.id, u);
        for (const u of primaryUnits) map.set(u.id, u);
        cb.onData(Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt')));
      };

      const qPrimary = query(
        colRef,
        where('provinceId', 'in', scope.provinceIds.slice(0, 10)),
        orderBy('nome', 'asc')
      );
      unsubPrimary = onSnapshot(
        qPrimary,
        { includeMetadataChanges: true },
        (snapshot) => {
          primaryHealthy = true;
          primaryErrored = false;
          primaryUnits = snapshot.docs.map((d) => mapUnitData(d.id, d.data(), extractSyncMetadata(d)));
          emitMerged();
        },
        (error) => {
          primaryErrored = true;
          if (disposed || fatalEmitted) return;
          fatalEmitted = true;
          cleanup();
          try {
            handleFirestoreError(error, OperationType.LIST, 'units', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );

      if (legacyProvNames.length > 0) {
        const qLegacy = query(colRef, where('provincia', 'in', legacyProvNames));
        unsubLegacy = onSnapshot(
          qLegacy,
          { includeMetadataChanges: true },
          (snapshot) => {
            legacyUnits = snapshot.docs.map((d) =>
              mapUnitData(d.id, d.data(), extractSyncMetadata(d))
            );
            emitMerged();
          },
          (error) => {
            const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
            const isPerm = msg.includes('permission-denied') || msg.includes('missing or insufficient permissions');
            // Se a stream primária por provinceId já está saudável, erro de permissão em qLegacy indica
            // apenas documento antigo com provincia pré-Lei 14/24 e provinceId já migrado para outra província.
            if (isPerm && primaryHealthy && !primaryErrored) {
              unsubLegacy();
              return;
            }
            if (disposed || fatalEmitted) return;
            fatalEmitted = true;
            cleanup();
            try {
              handleFirestoreError(error, OperationType.LIST, 'units', services.auth);
            } catch (wrapped) {
              cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
            }
          }
        );
      }

      return cleanup;
    }

    const q = query(colRef, orderBy('nome', 'asc'));

    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: Unit[] = snapshot.docs.map((d) =>
          mapUnitData(d.id, d.data(), extractSyncMetadata(d))
        );
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'units', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async create(
    input: CreateUnitInput,
    actor: ActorContext,
    parentUnit?: Unit | null,
    jurisdictionCommandUnit?: Unit | null
  ): Promise<string> {
    if (!canManageUnits(actor.role)) {
      throw new Error('Apenas Administradores podem registar unidades orgânicas.');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    let resolvedParent =
      input.unidadeSuperiorId && parentUnit && parentUnit.id === input.unidadeSuperiorId
        ? parentUnit
        : null;
    if (input.unidadeSuperiorId && !resolvedParent) {
      resolvedParent = await fetchUnitSnapshot(services.db, input.unidadeSuperiorId);
      if (!resolvedParent) {
        throw new Error('Unidade superior seleccionada não foi encontrada.');
      }
    }

    const requestedJurId =
      input.jurisdictionCommandId ??
      input.delegacaoMunicipalId ??
      (isDualAnchoredUnitType(input.tipoUnidade) && resolvedParent?.tipoUnidade === 'COMANDO_MUNICIPAL'
        ? resolvedParent.id
        : null);

    let resolvedJurUnit =
      requestedJurId && jurisdictionCommandUnit && jurisdictionCommandUnit.id === requestedJurId
        ? jurisdictionCommandUnit
        : null;
    if (requestedJurId && !resolvedJurUnit) {
      resolvedJurUnit =
        resolvedParent && resolvedParent.id === requestedJurId
          ? resolvedParent
          : await fetchUnitSnapshot(services.db, requestedJurId);
      if (!resolvedJurUnit) {
        throw new Error('Delegação / Comando Municipal de jurisdição não encontrado.');
      }
    }

    const probeMunicipalityId =
      resolvedJurUnit?.municipalityId ??
      resolvedParent?.municipalityId ??
      input.municipalityId ??
      null;

    const existingMunUnits =
      probeMunicipalityId &&
      (input.tipoUnidade === 'POSTO_POLICIAL' ||
        input.tipoUnidade === 'ESQUADRA' ||
        input.tipoUnidade === 'COMANDO_MUNICIPAL')
        ? await fetchMunicipalityUnits(services.db, probeMunicipalityId)
        : undefined;

    const prelim = assertValidUnitTopology(input, {
      parentUnit: resolvedParent,
      jurisdictionCommandUnit: resolvedJurUnit,
      existingUnits: existingMunUnits,
    });

    const catalogRefs = await resolveCatalogRefsForUnitValidation(
      services.db,
      prelim.provinceId,
      prelim.municipalityId,
      prelim.communeId
    );

    const resolved = assertValidUnitTopology(input, {
      parentUnit: resolvedParent,
      jurisdictionCommandUnit: resolvedJurUnit,
      existingUnits: existingMunUnits,
      provinces: catalogRefs.provinces,
      municipalities: catalogRefs.municipalities,
      communes: catalogRefs.communes,
    });

    const provUnits = await fetchProvinceUnits(services.db, resolved.provinceId);
    const reservedSet = new Set<string>();
    for (const u of provUnits) {
      if (u.unitCode) reservedSet.add(u.unitCode);
      if (u.codigo) reservedSet.add(normalizeUnitCode(u.codigo));
    }

    let unitCode = input.unitCode ? normalizeUnitCode(input.unitCode) : '';
    if (unitCode) {
      if (!isValidUnitCode(unitCode)) {
        throw new Error(
          `Código orgânico inválido ("${unitCode}"). Utilize o padrão PROV-MUN-TIPO-SEQ (ex: HUA-CAA-ESQ01).`
        );
      }
      if (await isUnitCodeClaimed(services.db, unitCode)) {
        throw new Error(
          `Código orgânico "${unitCode}" já está atribuído a outra unidade em /unit_code_registry.`
        );
      }
    } else {
      for (let attempt = 0; attempt < 25; attempt++) {
        const candidate = generateOrganicUnitCode({
          provinceId: resolved.provinceId,
          municipalityId: resolved.municipalityId,
          tipoUnidade: resolved.tipoUnidade,
          nome: input.nome,
          branchType: resolved.branchType,
          existingUnits: provUnits,
          reservedCodes: reservedSet,
          provinces: catalogRefs.provinces,
          municipalities: catalogRefs.municipalities,
        });
        if (!(await isUnitCodeClaimed(services.db, candidate))) {
          unitCode = candidate;
          break;
        }
        reservedSet.add(candidate);
      }
      if (!unitCode) {
        throw new Error('Não foi possível reservar um código orgânico único. Tente novamente.');
      }
    }

    const unitId = generateDocId('unit');
    const batch = writeBatch(services.db);

    const createdUnitPreview: Unit = {
      id: unitId,
      nome: input.nome.trim(),
      codigo: input.codigo.trim().toUpperCase() || unitCode,
      unitCode,
      provincia: resolved.provincia,
      provinceId: resolved.provinceId,
      tipoUnidade: resolved.tipoUnidade,
      branchType: resolved.branchType,
      municipalityId: resolved.municipalityId,
      communeId: resolved.communeId,
      unidadeSuperiorId: resolved.unidadeSuperiorId,
      ancestorIds: resolved.ancestorIds,
      jurisdictionCommandId: resolved.jurisdictionCommandId,
      delegacaoMunicipalId: resolved.delegacaoMunicipalId,
      coordenadas: input.coordenadas ?? null,
      estado: input.estado,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      syncMeta: { hasPendingWrites: true, fromCache: false, syncStatus: 'Pendente' },
    };

    try {
      batch.set(doc(services.db, 'units', unitId), {
        nome: createdUnitPreview.nome,
        codigo: createdUnitPreview.codigo,
        unitCode,
        provincia: resolved.provincia,
        provinceId: resolved.provinceId,
        tipoUnidade: resolved.tipoUnidade,
        branchType: resolved.branchType,
        municipalityId: resolved.municipalityId,
        communeId: resolved.communeId,
        unidadeSuperiorId: resolved.unidadeSuperiorId,
        ancestorIds: resolved.ancestorIds,
        jurisdictionCommandId: resolved.jurisdictionCommandId,
        delegacaoMunicipalId: resolved.delegacaoMunicipalId,
        coordenadas: input.coordenadas ?? null,
        estado: input.estado,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'unit_code_registry', unitCode), {
        unitCode,
        unitId,
        provinceId: resolved.provinceId,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
      });

      if (
        resolved.municipalityId &&
        (resolved.tipoUnidade === 'ESQUADRA' ||
          resolved.tipoUnidade === 'POSTO_POLICIAL' ||
          resolved.tipoUnidade === 'COMANDO_MUNICIPAL')
      ) {
        const postUnits = [...(existingMunUnits ?? []), createdUnitPreview];
        appendSectorEsquadraIndexSync(
          services.db,
          batch,
          resolved.municipalityId,
          resolved.provinceId,
          postUnits
        );
      }

      appendAuditToBatch(services.db, batch, {
        acao: 'UNIT_CREATE',
        entidade: 'units',
        entidadeId: unitId,
        unidadeId: unitId,
        provinceId: resolved.provinceId,
        unidadeAncestorIds: buildUnitAncestorChain(createdUnitPreview),
        actor,
        resumo: `Nova unidade (${resolved.tipoUnidade} · ${resolved.branchType}): [${unitCode}] — ${createdUnitPreview.nome} · ${resolved.provincia}`,
      });

      await batch.commit();
      return unitId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `units/${unitId}`, services.auth);
    }
  },

  async update(
    input: UpdateUnitInput,
    actor: ActorContext,
    parentUnit?: Unit | null,
    jurisdictionCommandUnit?: Unit | null
  ): Promise<void> {
    if (!canManageUnits(actor.role)) {
      throw new Error('Apenas Administradores podem editar unidades orgânicas.');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    if (input.unidadeSuperiorId === input.id) {
      throw new Error('Uma unidade não pode ser superior de si mesma.');
    }

    const prevSnap = await getDoc(doc(services.db, 'units', input.id));
    if (!prevSnap.exists()) {
      throw new Error('Unidade alvo não encontrada.');
    }
    const prevUnit = mapUnitData(prevSnap.id, prevSnap.data());

    let resolvedParent =
      input.unidadeSuperiorId && parentUnit && parentUnit.id === input.unidadeSuperiorId
        ? parentUnit
        : null;
    if (input.unidadeSuperiorId && !resolvedParent) {
      resolvedParent = await fetchUnitSnapshot(services.db, input.unidadeSuperiorId);
      if (!resolvedParent) {
        throw new Error('Unidade superior seleccionada não foi encontrada.');
      }
    }

    const requestedJurId =
      input.jurisdictionCommandId ??
      input.delegacaoMunicipalId ??
      (isDualAnchoredUnitType(input.tipoUnidade) && resolvedParent?.tipoUnidade === 'COMANDO_MUNICIPAL'
        ? resolvedParent.id
        : null);

    let resolvedJurUnit =
      requestedJurId && jurisdictionCommandUnit && jurisdictionCommandUnit.id === requestedJurId
        ? jurisdictionCommandUnit
        : null;
    if (requestedJurId && !resolvedJurUnit) {
      resolvedJurUnit =
        resolvedParent && resolvedParent.id === requestedJurId
          ? resolvedParent
          : await fetchUnitSnapshot(services.db, requestedJurId);
      if (!resolvedJurUnit) {
        throw new Error('Delegação / Comando Municipal de jurisdição não encontrado.');
      }
    }

    const probeMunicipalityId =
      resolvedJurUnit?.municipalityId ??
      resolvedParent?.municipalityId ??
      input.municipalityId ??
      prevUnit.municipalityId ??
      null;

    const existingMunUnits =
      probeMunicipalityId &&
      (input.tipoUnidade === 'POSTO_POLICIAL' ||
        input.tipoUnidade === 'ESQUADRA' ||
        prevUnit.tipoUnidade === 'ESQUADRA' ||
        input.tipoUnidade === 'COMANDO_MUNICIPAL')
        ? await fetchMunicipalityUnits(services.db, probeMunicipalityId)
        : undefined;

    const cycleCheckUnits = await fetchTransitiveAncestorsForCycleCheck(
      services.db,
      resolvedParent,
      existingMunUnits ?? []
    );

    const allowLegacyCompatibility =
      prevUnit.tipoUnidade === input.tipoUnidade &&
      prevUnit.unidadeSuperiorId === (input.unidadeSuperiorId || null);

    const prelim = assertValidUnitTopology(input, {
      unitId: input.id,
      parentUnit: resolvedParent,
      jurisdictionCommandUnit: resolvedJurUnit,
      existingUnits: cycleCheckUnits,
      allowLegacyCompatibility,
    });

    const catalogRefs = await resolveCatalogRefsForUnitValidation(
      services.db,
      prelim.provinceId,
      prelim.municipalityId,
      prelim.communeId,
      {
        province: allowLegacyCompatibility && prelim.provinceId === normalizeProvinceId(prevUnit.provinceId || prevUnit.provincia),
        municipality: allowLegacyCompatibility && prelim.municipalityId === prevUnit.municipalityId,
        commune: allowLegacyCompatibility && prelim.communeId === prevUnit.communeId,
      }
    );

    const resolved = assertValidUnitTopology(input, {
      unitId: input.id,
      parentUnit: resolvedParent,
      jurisdictionCommandUnit: resolvedJurUnit,
      existingUnits: cycleCheckUnits,
      provinces: catalogRefs.provinces,
      municipalities: catalogRefs.municipalities,
      communes: catalogRefs.communes,
      allowLegacyCompatibility,
    });

    const requestedUnitCode = input.unitCode ? normalizeUnitCode(input.unitCode) : '';
    let nextUnitCode = prevUnit.unitCode;
    let needsRegistryClaim = false;

    if (prevUnit.unitCode) {
      if (requestedUnitCode && requestedUnitCode !== prevUnit.unitCode) {
        throw new Error(
          `O código orgânico "${prevUnit.unitCode}" é imutável após activação da unidade.`
        );
      }
      nextUnitCode = prevUnit.unitCode;
    } else if (requestedUnitCode) {
      if (!isValidUnitCode(requestedUnitCode)) {
        throw new Error(
          `Código orgânico inválido ("${requestedUnitCode}"). Utilize o padrão PROV-MUN-TIPO-SEQ.`
        );
      }
      if (await isUnitCodeClaimed(services.db, requestedUnitCode)) {
        throw new Error(
          `Código orgânico "${requestedUnitCode}" já está atribuído a outra unidade.`
        );
      }
      nextUnitCode = requestedUnitCode;
      needsRegistryClaim = true;
    }

    const updatedPreview: Unit = {
      ...prevUnit,
      nome: input.nome.trim(),
      codigo: input.codigo.trim().toUpperCase() || nextUnitCode || prevUnit.codigo,
      unitCode: nextUnitCode,
      provincia: resolved.provincia,
      provinceId: resolved.provinceId,
      tipoUnidade: resolved.tipoUnidade,
      branchType: resolved.branchType,
      municipalityId: resolved.municipalityId,
      communeId: resolved.communeId,
      unidadeSuperiorId: resolved.unidadeSuperiorId,
      ancestorIds: resolved.ancestorIds,
      jurisdictionCommandId: resolved.jurisdictionCommandId,
      delegacaoMunicipalId: resolved.delegacaoMunicipalId,
      coordenadas: input.coordenadas ?? null,
      estado: input.estado,
    };

    const batch = writeBatch(services.db);

    try {
      batch.update(doc(services.db, 'units', input.id), {
        nome: updatedPreview.nome,
        codigo: updatedPreview.codigo,
        ...(nextUnitCode ? { unitCode: nextUnitCode } : {}),
        provincia: resolved.provincia,
        provinceId: resolved.provinceId,
        tipoUnidade: resolved.tipoUnidade,
        branchType: resolved.branchType,
        municipalityId: resolved.municipalityId,
        communeId: resolved.communeId,
        unidadeSuperiorId: resolved.unidadeSuperiorId,
        ancestorIds: resolved.ancestorIds,
        jurisdictionCommandId: resolved.jurisdictionCommandId,
        delegacaoMunicipalId: resolved.delegacaoMunicipalId,
        coordenadas: input.coordenadas ?? null,
        estado: input.estado,
        updatedAt: serverTimestamp(),
      });

      if (needsRegistryClaim && nextUnitCode) {
        batch.set(doc(services.db, 'unit_code_registry', nextUnitCode), {
          unitCode: nextUnitCode,
          unitId: input.id,
          provinceId: resolved.provinceId,
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
        });
      }

      const touchedMunIds = Array.from(
        new Set(
          [prevUnit.municipalityId, resolved.municipalityId].filter(
            (m): m is string => Boolean(m)
          )
        )
      );

      for (const munId of touchedMunIds) {
        if (
          resolved.tipoUnidade === 'ESQUADRA' ||
          prevUnit.tipoUnidade === 'ESQUADRA' ||
          resolved.tipoUnidade === 'POSTO_POLICIAL'
        ) {
          const munUnits =
            munId === probeMunicipalityId && existingMunUnits
              ? existingMunUnits
              : await fetchMunicipalityUnits(services.db, munId);
          const merged = munUnits.map((u) => (u.id === input.id ? updatedPreview : u));
          if (!merged.some((u) => u.id === input.id) && updatedPreview.municipalityId === munId) {
            merged.push(updatedPreview);
          }
          appendSectorEsquadraIndexSync(services.db, batch, munId, resolved.provinceId, merged);
        }
      }

      appendAuditToBatch(services.db, batch, {
        acao: 'UNIT_UPDATE',
        entidade: 'units',
        entidadeId: input.id,
        unidadeId: input.id,
        provinceId: resolved.provinceId,
        unidadeAncestorIds: buildUnitAncestorChain(updatedPreview),
        actor,
        resumo: `Atualização de unidade: ${updatedPreview.nome} (${input.estado})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `units/${input.id}`, services.auth);
    }
  },

  async reparentUnitSubtree(
    unitId: string,
    newParentId: string | null,
    actor: ActorContext,
    options?: ReparentUnitOptions
  ): Promise<{ updatedUnits: number }> {
    if (!canManageUnits(actor.role)) {
      throw new Error('Apenas Administradores podem reorganizar a topologia orgânica.');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const unitsSnap =
      actor.scopeMode === 'NATIONAL'
        ? await getDocs(collection(services.db, 'units'))
        : actor.scopeType === 'PROVINCE' && actor.provinceIds.length > 0
          ? await getDocs(
              query(
                collection(services.db, 'units'),
                where('provinceId', 'in', actor.provinceIds.slice(0, 10))
              )
            )
          : await getDocs(
              query(
                collection(services.db, 'units'),
                where('provinceId', '==', actor.provinceIds[0] ?? 'luanda')
              )
            );

    const allUnits = unitsSnap.docs.map((d) =>
      mapUnitData(d.id, d.data(), extractSyncMetadata(d))
    );

    const [provsSnap, munsSnap, comsSnap] = await Promise.all([
      getDocs(collection(services.db, 'provinces')),
      getDocs(collection(services.db, 'municipalities')),
      getDocs(collection(services.db, 'communes')),
    ]);

    const provinces: Province[] = provsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        code: String(data.code ?? ''),
        name: String(data.name ?? ''),
        legacyName: String(data.legacyName ?? data.name ?? ''),
        capital: String(data.capital ?? ''),
        region: String(data.region ?? ''),
        estado: data.estado === 'Inativo' ? 'Inativo' : 'Ativo',
      };
    });
    const municipalities: Municipality[] = munsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        provinceId: String(data.provinceId ?? ''),
        name: String(data.name ?? ''),
        isProvincialSeat: Boolean(data.isProvincialSeat),
        diplomaReferencia: String(data.diplomaReferencia ?? ''),
        estado: data.estado === 'Inativo' ? 'Inativo' : 'Ativo',
      };
    });
    const communes: Commune[] = comsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        municipalityId: String(data.municipalityId ?? ''),
        provinceId: String(data.provinceId ?? ''),
        name: String(data.name ?? ''),
        diplomaReferencia: String(data.diplomaReferencia ?? ''),
        estado: data.estado === 'Inativo' ? 'Inativo' : 'Ativo',
      };
    });

    const plan = planSubtreeReparent({
      unitId,
      newParentId,
      allUnits,
      newJurisdictionCommandId: options?.newJurisdictionCommandId,
      provinces: provinces.length > 0 ? provinces : undefined,
      municipalities: municipalities.length > 0 ? municipalities : undefined,
      communes: communes.length > 0 ? communes : undefined,
    });

    if (plan.affectedUnits.length + plan.touchedMunicipalityIds.length > 420) {
      throw new Error(
        'A subárvore seleccionada excede o limite atómico de uma única transacção (420 operações). Reorganize subunidades por escalão.'
      );
    }

    const batch = writeBatch(services.db);
    const rootItem = plan.affectedUnits[0];

    try {
      for (const item of plan.affectedUnits) {
        batch.update(doc(services.db, 'units', item.id), {
          provincia: item.next.provincia,
          provinceId: item.next.provinceId,
          branchType: item.next.branchType ?? inferDefaultBranchType(item.next.tipoUnidade),
          municipalityId: item.next.municipalityId,
          communeId: item.next.communeId,
          unidadeSuperiorId: item.next.unidadeSuperiorId,
          ancestorIds: item.next.ancestorIds,
          jurisdictionCommandId: item.next.jurisdictionCommandId ?? null,
          delegacaoMunicipalId: item.next.delegacaoMunicipalId ?? null,
          updatedAt: serverTimestamp(),
        });
      }

      for (const munId of plan.touchedMunicipalityIds) {
        const sampleUnit = plan.postStateUnits.find((u) => u.municipalityId === munId);
        const provId = sampleUnit?.provinceId ?? rootItem.next.provinceId;
        appendSectorEsquadraIndexSync(services.db, batch, munId, provId, plan.postStateUnits);
      }

      appendAuditToBatch(services.db, batch, {
        acao: 'UNIT_REPARENT',
        entidade: 'units',
        entidadeId: rootItem.id,
        unidadeId: rootItem.id,
        provinceId: rootItem.next.provinceId,
        unidadeAncestorIds: buildUnitAncestorChain(rootItem.next),
        actor,
        resumo: `Reorganização orgânica atómica de "${rootItem.next.nome}" e ${Math.max(0, plan.affectedUnits.length - 1)} descendente(s) -> superior ${newParentId ?? 'RAIZ'}`,
      });

      await batch.commit();
      return { updatedUnits: plan.affectedUnits.length };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `units/${unitId}`, services.auth);
    }
  },

  async migrateLegacyUnits(units: Unit[], actor: ActorContext): Promise<number> {
    if (!canManageTerritorialCatalog(actor)) {
      throw new Error('Apenas o Administrador Nacional pode executar a migração de unidades.');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const byId = new Map<string, Unit>(units.map((u) => [u.id, u]));
    const computeChain = (unit: Unit, visited = new Set<string>()): string[] => {
      if (!unit.unidadeSuperiorId || visited.has(unit.id)) return [];
      const parent = byId.get(unit.unidadeSuperiorId);
      if (!parent) return [];
      visited.add(unit.id);
      return [...computeChain(parent, visited), parent.id];
    };

    const [regSnap, provSnap, munSnap] = await Promise.all([
      getDocs(collection(services.db, 'unit_code_registry')),
      getDocs(collection(services.db, 'provinces')),
      getDocs(collection(services.db, 'municipalities')),
    ]);

    const reservedCodes = new Set<string>();
    regSnap.docs.forEach((d) => {
      const norm = normalizeUnitCode(d.id);
      if (norm) reservedCodes.add(norm);
    });
    for (const u of units) {
      if (u.unitCode) reservedCodes.add(normalizeUnitCode(u.unitCode));
    }

    const provinces: Province[] = provSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        code: String(data.code ?? ''),
        name: String(data.name ?? ''),
        legacyName: String(data.legacyName ?? data.name ?? ''),
        capital: String(data.capital ?? ''),
        region: String(data.region ?? ''),
        estado: data.estado === 'Inativo' ? 'Inativo' : 'Ativo',
      };
    });
    const municipalities: Municipality[] = munSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        provinceId: String(data.provinceId ?? ''),
        name: String(data.name ?? ''),
        isProvincialSeat: Boolean(data.isProvincialSeat),
        diplomaReferencia: String(data.diplomaReferencia ?? ''),
        estado: data.estado === 'Inativo' ? 'Inativo' : 'Ativo',
      };
    });

    let migratedCount = 0;
    const CHUNK = 150;
    for (let i = 0; i < units.length; i += CHUNK) {
      const slice = units.slice(i, i + CHUNK);
      const batch = writeBatch(services.db);
      let chunkOps = 0;

      for (const u of slice) {
        const expectedAncestors = computeChain(u);
        const expectedProv = provinceIdToLegacyName(u.provinceId);
        const expectedBranch = inferDefaultBranchType(u.tipoUnidade, u.branchType);
        const resolvedTipo =
          u.tipoUnidade ?? (u.unidadeSuperiorId ? 'ESQUADRA' : 'COMANDO_PROVINCIAL');
        const needsOrganicCode = !u.unitCode;
        const needsTopologySync =
          JSON.stringify(u.ancestorIds) !== JSON.stringify(expectedAncestors) ||
          u.provincia !== expectedProv ||
          !u.tipoUnidade ||
          u.branchType !== expectedBranch;

        if (needsOrganicCode || needsTopologySync) {
          let assignedUnitCode = u.unitCode;
          if (needsOrganicCode) {
            assignedUnitCode = generateOrganicUnitCode({
              provinceId: u.provinceId,
              municipalityId: u.municipalityId,
              tipoUnidade: resolvedTipo,
              nome: u.nome,
              branchType: expectedBranch,
              existingUnits: units,
              reservedCodes,
              provinces: provinces.length > 0 ? provinces : undefined,
              municipalities: municipalities.length > 0 ? municipalities : undefined,
              excludeUnitId: u.id,
            });
            reservedCodes.add(assignedUnitCode);

            batch.set(doc(services.db, 'unit_code_registry', assignedUnitCode), {
              unitCode: assignedUnitCode,
              unitId: u.id,
              provinceId: u.provinceId,
              createdByUid: actor.uid,
              createdAt: serverTimestamp(),
            });
          }

          batch.update(doc(services.db, 'units', u.id), {
            ...(needsOrganicCode && assignedUnitCode ? { unitCode: assignedUnitCode } : {}),
            provincia: expectedProv,
            provinceId: u.provinceId,
            tipoUnidade: resolvedTipo,
            branchType: expectedBranch,
            municipalityId: u.municipalityId ?? null,
            communeId: u.communeId ?? null,
            ancestorIds: expectedAncestors,
            jurisdictionCommandId: u.jurisdictionCommandId ?? null,
            delegacaoMunicipalId: u.delegacaoMunicipalId ?? u.jurisdictionCommandId ?? null,
            coordenadas: u.coordenadas ?? null,
            updatedAt: serverTimestamp(),
          });
          migratedCount += 1;
          chunkOps += 1;
        }
      }

      if (chunkOps > 0) {
        appendAuditToBatch(services.db, batch, {
          acao: 'UNIT_MIGRATE',
          entidade: 'units',
          entidadeId: 'migration_lei_14_24',
          unidadeId: actor.unidadeId,
          provinceId: 'luanda',
          actor,
          resumo: `Migração orgânica/territorial idempotente aplicada a ${chunkOps} unidade(s).`,
        });
        await batch.commit();
      }
    }

    return migratedCount;
  },
};
