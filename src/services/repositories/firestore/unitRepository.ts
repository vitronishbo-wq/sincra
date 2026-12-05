import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { PROVINCE_BY_ID, provinceIdToLegacyName } from '../../../data/angolaGeography';
import type {
  ActorContext,
  CreateUnitInput,
  IUnitRepository,
  RepositoryScope,
  SnapshotCallbacks,
  Unit,
  UpdateUnitInput,
} from '../../../types';
import { canManageTerritorialCatalog, computeUnitAncestorIds } from '../../../utils/permissions';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import {
  appendAuditToBatch,
  extractSyncMetadata,
  fetchUnitSnapshot,
  generateDocId,
  mapUnitData,
} from './mappers';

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

      const emitMerged = () => {
        const merged = new Map<string, Unit>();
        if (ownUnit) merged.set(ownUnit.id, ownUnit);
        for (const d of descendantUnits) merged.set(d.id, d);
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

      return () => {
        unsubSelf();
        unsubDesc();
      };
    }

    if (scope.scopeMode !== 'NATIONAL' && scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0) {
      const legacyProvNames = Array.from(
        new Set(
          scope.provinceIds.flatMap((pid) => {
            const prov = PROVINCE_BY_ID.get(pid);
            return prov ? [prov.name, prov.legacyName] : [];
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
    parentUnit?: Unit | null
  ): Promise<string> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    let resolvedParent = parentUnit ?? null;
    if (input.unidadeSuperiorId && !resolvedParent) {
      resolvedParent = await fetchUnitSnapshot(services.db, input.unidadeSuperiorId);
      if (!resolvedParent) {
        throw new Error('Unidade superior seleccionada não foi encontrada.');
      }
    }

    const ancestorIds = computeUnitAncestorIds(resolvedParent);
    const unitId = generateDocId('unit');
    const provincia = provinceIdToLegacyName(input.provinceId);
    const batch = writeBatch(services.db);

    try {
      batch.set(doc(services.db, 'units', unitId), {
        nome: input.nome.trim(),
        codigo: input.codigo.trim().toUpperCase(),
        provincia,
        provinceId: input.provinceId,
        tipoUnidade: input.tipoUnidade,
        municipalityId: input.municipalityId || null,
        communeId: input.communeId || null,
        unidadeSuperiorId: input.unidadeSuperiorId || null,
        ancestorIds,
        coordenadas: input.coordenadas ?? null,
        estado: input.estado,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'UNIT_CREATE',
        entidade: 'units',
        entidadeId: unitId,
        unidadeId: unitId,
        provinceId: input.provinceId,
        unidadeAncestorIds: [...ancestorIds, unitId],
        actor,
        resumo: `Nova unidade (${input.tipoUnidade}): ${input.nome.trim()} (${input.codigo.trim().toUpperCase()}) · ${provincia}`,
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
    parentUnit?: Unit | null
  ): Promise<void> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    if (input.unidadeSuperiorId === input.id) {
      throw new Error('Uma unidade não pode ser superior de si mesma.');
    }

    let resolvedParent = parentUnit ?? null;
    if (input.unidadeSuperiorId && !resolvedParent) {
      resolvedParent = await fetchUnitSnapshot(services.db, input.unidadeSuperiorId);
      if (!resolvedParent) {
        throw new Error('Unidade superior seleccionada não foi encontrada.');
      }
    }

    const ancestorIds = computeUnitAncestorIds(resolvedParent);
    if (ancestorIds.includes(input.id)) {
      throw new Error('Ciclo hierárquico inválido: a unidade superior não pode descender desta unidade.');
    }

    const provincia = provinceIdToLegacyName(input.provinceId);
    const batch = writeBatch(services.db);

    try {
      batch.update(doc(services.db, 'units', input.id), {
        nome: input.nome.trim(),
        codigo: input.codigo.trim().toUpperCase(),
        provincia,
        provinceId: input.provinceId,
        tipoUnidade: input.tipoUnidade,
        municipalityId: input.municipalityId || null,
        communeId: input.communeId || null,
        unidadeSuperiorId: input.unidadeSuperiorId || null,
        ancestorIds,
        coordenadas: input.coordenadas ?? null,
        estado: input.estado,
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'UNIT_UPDATE',
        entidade: 'units',
        entidadeId: input.id,
        unidadeId: input.id,
        provinceId: input.provinceId,
        unidadeAncestorIds: [...ancestorIds, input.id],
        actor,
        resumo: `Atualização de unidade: ${input.nome.trim()} (${input.estado})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `units/${input.id}`, services.auth);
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
        const needsUpdate =
          JSON.stringify(u.ancestorIds) !== JSON.stringify(expectedAncestors) ||
          u.provincia !== expectedProv ||
          !u.tipoUnidade;

        if (needsUpdate) {
          batch.update(doc(services.db, 'units', u.id), {
            provincia: expectedProv,
            provinceId: u.provinceId,
            tipoUnidade: u.tipoUnidade ?? (u.unidadeSuperiorId ? 'ESQUADRA' : 'COMANDO_PROVINCIAL'),
            municipalityId: u.municipalityId ?? null,
            communeId: u.communeId ?? null,
            ancestorIds: expectedAncestors,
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
