import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { OFFICIAL_PROVINCES_SEED, provinceIdToLegacyName } from '../../../data/angolaGeography';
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
  timestampToIso,
} from './mappers';

async function fetchMunicipalityUnits(db: Firestore, municipalityId: string): Promise<Unit[]> {
  const snap = await getDocs(
    query(collection(db, 'units'), where('municipalityId', '==', municipalityId))
  );
  return snap.docs.map((d) => mapUnitData(d.id, d.data(), extractSyncMetadata(d)));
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
      let ownUnit: Unit | null = null;
      let descendantUnits: Unit[] = [];
      let jurisdictionUnits: Unit[] = [];

      const emitMerged = () => {
        const merged = new Map<string, Unit>();
        if (ownUnit) merged.set(ownUnit.id, ownUnit);
        for (const d of descendantUnits) merged.set(d.id, d);
        for (const j of jurisdictionUnits) merged.set(j.id, j);
        cb.onData(Array.from(merged.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt')));
      };

      const unsubSelf = onSnapshot(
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
        (error) => {
          try {
            handleFirestoreError(error, OperationType.GET, `units/${anchorId}`, services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );

      const descQuery = query(
        colRef,
        where('ancestorIds', 'array-contains', anchorId),
        orderBy('nome', 'asc')
      );
      const unsubDesc = onSnapshot(
        descQuery,
        { includeMetadataChanges: true },
        (snapshot) => {
          descendantUnits = snapshot.docs.map((d) =>
            mapUnitData(d.id, d.data(), extractSyncMetadata(d))
          );
          emitMerged();
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'units', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );

      // Dupla Ancoragem: Comando Municipal acompanha órgãos executivos/SPCB ancorados ao território
      const jurQuery = query(
        colRef,
        where('jurisdictionCommandId', '==', anchorId),
        orderBy('nome', 'asc')
      );
      const unsubJur = onSnapshot(
        jurQuery,
        { includeMetadataChanges: true },
        (snapshot) => {
          jurisdictionUnits = snapshot.docs.map((d) =>
            mapUnitData(d.id, d.data(), extractSyncMetadata(d))
          );
          emitMerged();
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'units', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );

      return () => {
        unsubSelf();
        unsubDesc();
        unsubJur();
      };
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

      let primaryUnits: Unit[] = [];
      let legacyUnits: Unit[] = [];

      const emitMerged = () => {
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
      const unsubPrimary = onSnapshot(
        qPrimary,
        { includeMetadataChanges: true },
        (snapshot) => {
          primaryUnits = snapshot.docs.map((d) => mapUnitData(d.id, d.data(), extractSyncMetadata(d)));
          emitMerged();
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'units', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );

      let unsubLegacy = () => {};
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
            try {
              handleFirestoreError(error, OperationType.LIST, 'units', services.auth);
            } catch (wrapped) {
              cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
            }
          }
        );
      }

      return () => {
        unsubPrimary();
        unsubLegacy();
      };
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

    let resolvedParent = parentUnit ?? null;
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

    let resolvedJurUnit = jurisdictionCommandUnit ?? null;
    if (requestedJurId && (!resolvedJurUnit || resolvedJurUnit.id !== requestedJurId)) {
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

    const resolved = assertValidUnitTopology(input, {
      parentUnit: resolvedParent,
      jurisdictionCommandUnit: resolvedJurUnit,
      existingUnits: existingMunUnits,
    });

    const unitId = generateDocId('unit');
    const batch = writeBatch(services.db);

    const createdUnitPreview: Unit = {
      id: unitId,
      nome: input.nome.trim(),
      codigo: input.codigo.trim().toUpperCase(),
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
        resumo: `Nova unidade (${resolved.tipoUnidade} · ${resolved.branchType}): ${createdUnitPreview.nome} (${createdUnitPreview.codigo}) · ${resolved.provincia}`,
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

    let resolvedParent = parentUnit ?? null;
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

    let resolvedJurUnit = jurisdictionCommandUnit ?? null;
    if (requestedJurId && (!resolvedJurUnit || resolvedJurUnit.id !== requestedJurId)) {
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

    const resolved = assertValidUnitTopology(input, {
      unitId: input.id,
      parentUnit: resolvedParent,
      jurisdictionCommandUnit: resolvedJurUnit,
      existingUnits: existingMunUnits,
      allowLegacyCompatibility:
        prevUnit.tipoUnidade === input.tipoUnidade &&
        prevUnit.unidadeSuperiorId === (input.unidadeSuperiorId || null),
    });

    const updatedPreview: Unit = {
      ...prevUnit,
      nome: input.nome.trim(),
      codigo: input.codigo.trim().toUpperCase(),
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

    let migratedCount = 0;
    const CHUNK = 350;
    for (let i = 0; i < units.length; i += CHUNK) {
      const slice = units.slice(i, i + CHUNK);
      const batch = writeBatch(services.db);
      let chunkOps = 0;

      for (const u of slice) {
        const expectedAncestors = computeChain(u);
        const expectedProv = provinceIdToLegacyName(u.provinceId);
        const expectedBranch = inferDefaultBranchType(u.tipoUnidade, u.branchType);
        const needsUpdate =
          JSON.stringify(u.ancestorIds) !== JSON.stringify(expectedAncestors) ||
          u.provincia !== expectedProv ||
          !u.tipoUnidade ||
          u.branchType !== expectedBranch;

        if (needsUpdate) {
          batch.update(doc(services.db, 'units', u.id), {
            provincia: expectedProv,
            provinceId: u.provinceId,
            tipoUnidade: u.tipoUnidade ?? (u.unidadeSuperiorId ? 'ESQUADRA' : 'COMANDO_PROVINCIAL'),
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
          resumo: `Migração territorial compatível aplicada a ${chunkOps} unidade(s).`,
        });
        await batch.commit();
      }
    }

    return migratedCount;
  },
};
