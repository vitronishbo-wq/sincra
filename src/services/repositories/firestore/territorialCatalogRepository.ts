import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  OFFICIAL_COMMUNES_SEED,
  OFFICIAL_MUNICIPALITIES_SEED,
  OFFICIAL_PROVINCES_SEED,
  TERRITORIAL_SEED_ORIGIN,
  TERRITORIAL_SEED_VERSION,
  assertValidOfficialCatalogSeed,
  slugifyTerritorialPart,
} from '../../../data/angolaGeography';
import type {
  ActorContext,
  Commune,
  CreateCommuneInput,
  CreateMunicipalityInput,
  CreateProvinceInput,
  ITerritorialCatalogRepository,
  Municipality,
  Province,
  ProvinceId,
  SnapshotCallbacks,
  TerritorialCatalogLog,
  UpdateCommuneInput,
  UpdateMunicipalityInput,
  UpdateProvinceInput,
} from '../../../types';
import { canManageTerritorialCatalog } from '../../../utils/permissions';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { appendAuditToBatch, extractSyncMetadata, generateDocId, timestampToIso } from './mappers';

function assertNationalAdmin(actor: ActorContext): void {
  if (!canManageTerritorialCatalog(actor)) {
    throw new Error(
      'Gestão do catálogo de Províncias, Municípios e Comunas restrita ao Administrador Nacional.'
    );
  }
}

export const firestoreTerritorialCatalogRepository: ITerritorialCatalogRepository = {
  subscribeProvinces(cb: SnapshotCallbacks<Province>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const q = collection(services.db, 'provinces');
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: Province[] = snapshot.docs
          .map((d): Province => {
            const data = d.data();
            return {
              id: d.id,
              code: String(data.code ?? '').toUpperCase(),
              name: String(data.name ?? ''),
              legacyName: String(data.legacyName ?? data.name ?? ''),
              capital: String(data.capital ?? ''),
              region: String(data.region ?? ''),
              diplomaReferencia: String(data.diplomaReferencia ?? 'Lei n.º 14/24'),
              origem: typeof data.origem === 'string' ? data.origem : undefined,
              versao: typeof data.versao === 'string' ? data.versao : undefined,
              dataImportacao: typeof data.dataImportacao === 'string' ? data.dataImportacao : undefined,
              estado: data.estado === 'Inativo' ? 'Inativo' : 'Ativo',
              createdAt: timestampToIso(data.createdAt),
              updatedAt: timestampToIso(data.updatedAt),
              syncMeta: extractSyncMetadata(d),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'pt'));
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'provinces', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  subscribeMunicipalities(cb: SnapshotCallbacks<Municipality>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const q = collection(services.db, 'municipalities');
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: Municipality[] = snapshot.docs
          .map((d): Municipality => {
            const data = d.data();
            return {
              id: d.id,
              provinceId: data.provinceId as ProvinceId,
              name: String(data.name ?? ''),
              isProvincialSeat: Boolean(data.isProvincialSeat),
              diplomaReferencia: String(data.diplomaReferencia ?? 'Lei n.º 14/24'),
              origem: typeof data.origem === 'string' ? data.origem : undefined,
              versao: typeof data.versao === 'string' ? data.versao : undefined,
              dataImportacao: typeof data.dataImportacao === 'string' ? data.dataImportacao : undefined,
              estado: data.estado === 'Inativo' ? 'Inativo' : 'Ativo',
              createdAt: timestampToIso(data.createdAt),
              updatedAt: timestampToIso(data.updatedAt),
              syncMeta: extractSyncMetadata(d),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'pt'));
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'municipalities', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  subscribeCommunes(cb: SnapshotCallbacks<Commune>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const q = collection(services.db, 'communes');
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: Commune[] = snapshot.docs
          .map((d): Commune => {
            const data = d.data();
            return {
              id: d.id,
              municipalityId: String(data.municipalityId ?? ''),
              provinceId: data.provinceId as ProvinceId,
              name: String(data.name ?? ''),
              diplomaReferencia: String(data.diplomaReferencia ?? 'Lei n.º 14/24'),
              origem: typeof data.origem === 'string' ? data.origem : undefined,
              versao: typeof data.versao === 'string' ? data.versao : undefined,
              dataImportacao: typeof data.dataImportacao === 'string' ? data.dataImportacao : undefined,
              estado: data.estado === 'Inativo' ? 'Inativo' : 'Ativo',
              createdAt: timestampToIso(data.createdAt),
              updatedAt: timestampToIso(data.updatedAt),
              syncMeta: extractSyncMetadata(d),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'pt'));
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'communes', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  subscribeLogs(cb: SnapshotCallbacks<TerritorialCatalogLog>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const q = query(
      collection(services.db, 'territorial_catalog_logs'),
      orderBy('createdAt', 'desc')
    );
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: TerritorialCatalogLog[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            acao: data.acao,
            entidade: data.entidade,
            entidadeId: String(data.entidadeId ?? ''),
            provinceId: data.provinceId as ProvinceId,
            actorUid: String(data.actorUid ?? ''),
            actorRole: String(data.actorRole ?? ''),
            diplomaReferencia: String(data.diplomaReferencia ?? ''),
            origem: typeof data.origem === 'string' ? data.origem : undefined,
            versao: typeof data.versao === 'string' ? data.versao : undefined,
            dataImportacao: typeof data.dataImportacao === 'string' ? data.dataImportacao : undefined,
            resumo: String(data.resumo ?? ''),
            dataHora: String(data.dataHora ?? ''),
            createdAt: timestampToIso(data.createdAt),
            syncMeta: extractSyncMetadata(d),
          };
        });
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(
            error,
            OperationType.LIST,
            'territorial_catalog_logs',
            services.auth
          );
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async createProvince(input: CreateProvinceInput, actor: ActorContext): Promise<string> {
    assertNationalAdmin(actor);
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const cleanName = input.name.trim();
    const cleanCode = input.code.trim().toUpperCase();
    const cleanCapital = input.capital.trim();
    const cleanRegion = input.region.trim();
    const cleanDiploma = input.diplomaReferencia.trim();
    if (!cleanName || cleanCode.length < 2 || !cleanCapital || !cleanDiploma) {
      throw new Error('Preencha nome, código (2-5 letras), capital e diploma legal da província.');
    }

    const provId = input.id?.trim()
      ? slugifyTerritorialPart(input.id)
      : slugifyTerritorialPart(cleanName);
    const legacyName = (input.legacyName?.trim() || cleanName).slice(0, 80);
    const logId = generateDocId('catlog');
    const nowIso = new Date().toISOString();
    const batch = writeBatch(services.db);

    try {
      const origem = input.origem?.trim() || TERRITORIAL_SEED_ORIGIN;
      const versao = input.versao?.trim() || TERRITORIAL_SEED_VERSION;

      batch.set(doc(services.db, 'provinces', provId), {
        code: cleanCode,
        name: cleanName,
        legacyName,
        capital: cleanCapital,
        region: cleanRegion || 'Nacional',
        diplomaReferencia: cleanDiploma,
        origem,
        versao,
        dataImportacao: nowIso,
        estado: input.estado,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'territorial_catalog_logs', logId), {
        acao: 'PROVINCE_CREATE',
        entidade: 'provinces',
        entidadeId: provId,
        provinceId: provId,
        actorUid: actor.uid,
        actorRole: actor.role,
        diplomaReferencia: cleanDiploma,
        origem,
        versao,
        dataImportacao: nowIso,
        resumo: `Província oficial registada: ${cleanName} [${cleanCode}] (${cleanDiploma})`,
        dataHora: nowIso,
        createdAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'PROVINCE_CREATE',
        entidade: 'provinces',
        entidadeId: provId,
        unidadeId: actor.unidadeId,
        provinceId: provId,
        actor,
        resumo: `Catálogo territorial: província ${cleanName} (${cleanDiploma})`,
      });

      await batch.commit();
      return provId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `provinces/${provId}`, services.auth);
    }
  },

  async updateProvince(input: UpdateProvinceInput, actor: ActorContext): Promise<void> {
    assertNationalAdmin(actor);
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const cleanName = input.name.trim();
    const cleanCode = input.code.trim().toUpperCase();
    const cleanCapital = input.capital.trim();
    const cleanRegion = input.region.trim();
    const cleanDiploma = input.diplomaReferencia.trim();
    if (!cleanName || cleanCode.length < 2 || !cleanCapital || !cleanDiploma) {
      throw new Error('Preencha nome, código, capital e diploma legal da província.');
    }

    const logId = generateDocId('catlog');
    const nowIso = new Date().toISOString();
    const batch = writeBatch(services.db);

    try {
      batch.update(doc(services.db, 'provinces', input.id), {
        code: cleanCode,
        name: cleanName,
        legacyName: (input.legacyName?.trim() || cleanName).slice(0, 80),
        capital: cleanCapital,
        region: cleanRegion || 'Nacional',
        diplomaReferencia: cleanDiploma,
        estado: input.estado,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'territorial_catalog_logs', logId), {
        acao: 'PROVINCE_UPDATE',
        entidade: 'provinces',
        entidadeId: input.id,
        provinceId: input.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        diplomaReferencia: cleanDiploma,
        resumo: `Província actualizada: ${cleanName} (${input.estado} · ${cleanDiploma})`,
        dataHora: nowIso,
        createdAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'PROVINCE_UPDATE',
        entidade: 'provinces',
        entidadeId: input.id,
        unidadeId: actor.unidadeId,
        provinceId: input.id,
        actor,
        resumo: `Catálogo territorial: província ${cleanName} (${input.estado})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `provinces/${input.id}`, services.auth);
    }
  },

  async createMunicipality(input: CreateMunicipalityInput, actor: ActorContext): Promise<string> {
    assertNationalAdmin(actor);
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const cleanName = input.name.trim();
    const cleanDiploma = input.diplomaReferencia.trim();
    if (!cleanDiploma) {
      throw new Error('É obrigatório indicar o diploma ou referência legal oficial.');
    }

    const munId = `${input.provinceId}__${slugifyTerritorialPart(cleanName)}`;
    const logId = generateDocId('catlog');
    const nowIso = new Date().toISOString();
    const batch = writeBatch(services.db);

    try {
      const origem = input.origem?.trim() || TERRITORIAL_SEED_ORIGIN;
      const versao = input.versao?.trim() || TERRITORIAL_SEED_VERSION;

      batch.set(doc(services.db, 'municipalities', munId), {
        provinceId: input.provinceId,
        name: cleanName,
        isProvincialSeat: input.isProvincialSeat,
        diplomaReferencia: cleanDiploma,
        origem,
        versao,
        dataImportacao: nowIso,
        estado: input.estado,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'territorial_catalog_logs', logId), {
        acao: 'MUNICIPALITY_CREATE',
        entidade: 'municipalities',
        entidadeId: munId,
        provinceId: input.provinceId,
        actorUid: actor.uid,
        actorRole: actor.role,
        diplomaReferencia: cleanDiploma,
        origem,
        versao,
        dataImportacao: nowIso,
        resumo: `Município oficial registado: ${cleanName} (${cleanDiploma})`,
        dataHora: nowIso,
        createdAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'MUNICIPALITY_CREATE',
        entidade: 'municipalities',
        entidadeId: munId,
        unidadeId: actor.unidadeId,
        provinceId: input.provinceId,
        actor,
        resumo: `Catálogo territorial: município ${cleanName} (${cleanDiploma})`,
      });

      await batch.commit();
      return munId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `municipalities/${munId}`, services.auth);
    }
  },

  async updateMunicipality(input: UpdateMunicipalityInput, actor: ActorContext): Promise<void> {
    assertNationalAdmin(actor);
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const cleanName = input.name.trim();
    const cleanDiploma = input.diplomaReferencia.trim();
    if (!cleanDiploma) {
      throw new Error('É obrigatório indicar o diploma ou referência legal oficial.');
    }

    const logId = generateDocId('catlog');
    const nowIso = new Date().toISOString();
    const batch = writeBatch(services.db);

    try {
      batch.update(doc(services.db, 'municipalities', input.id), {
        name: cleanName,
        isProvincialSeat: input.isProvincialSeat,
        diplomaReferencia: cleanDiploma,
        estado: input.estado,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'territorial_catalog_logs', logId), {
        acao: 'MUNICIPALITY_UPDATE',
        entidade: 'municipalities',
        entidadeId: input.id,
        provinceId: input.provinceId,
        actorUid: actor.uid,
        actorRole: actor.role,
        diplomaReferencia: cleanDiploma,
        resumo: `Município actualizado: ${cleanName} (${input.estado} · ${cleanDiploma})`,
        dataHora: nowIso,
        createdAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'MUNICIPALITY_UPDATE',
        entidade: 'municipalities',
        entidadeId: input.id,
        unidadeId: actor.unidadeId,
        provinceId: input.provinceId,
        actor,
        resumo: `Catálogo territorial: município ${cleanName} (${input.estado})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `municipalities/${input.id}`, services.auth);
    }
  },

  async createCommune(input: CreateCommuneInput, actor: ActorContext): Promise<string> {
    assertNationalAdmin(actor);
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const cleanName = input.name.trim();
    const cleanDiploma = input.diplomaReferencia.trim();
    if (!cleanDiploma) {
      throw new Error('É obrigatório indicar o diploma ou referência legal oficial.');
    }

    const comId = `${input.municipalityId}__${slugifyTerritorialPart(cleanName)}`;
    const logId = generateDocId('catlog');
    const nowIso = new Date().toISOString();
    const batch = writeBatch(services.db);

    try {
      const origem = input.origem?.trim() || TERRITORIAL_SEED_ORIGIN;
      const versao = input.versao?.trim() || TERRITORIAL_SEED_VERSION;

      batch.set(doc(services.db, 'communes', comId), {
        municipalityId: input.municipalityId,
        provinceId: input.provinceId,
        name: cleanName,
        diplomaReferencia: cleanDiploma,
        origem,
        versao,
        dataImportacao: nowIso,
        estado: input.estado,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'territorial_catalog_logs', logId), {
        acao: 'COMMUNE_CREATE',
        entidade: 'communes',
        entidadeId: comId,
        provinceId: input.provinceId,
        actorUid: actor.uid,
        actorRole: actor.role,
        diplomaReferencia: cleanDiploma,
        origem,
        versao,
        dataImportacao: nowIso,
        resumo: `Comuna oficial registada: ${cleanName} (${cleanDiploma})`,
        dataHora: nowIso,
        createdAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'COMMUNE_CREATE',
        entidade: 'communes',
        entidadeId: comId,
        unidadeId: actor.unidadeId,
        provinceId: input.provinceId,
        actor,
        resumo: `Catálogo territorial: comuna ${cleanName} (${cleanDiploma})`,
      });

      await batch.commit();
      return comId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `communes/${comId}`, services.auth);
    }
  },

  async updateCommune(input: UpdateCommuneInput, actor: ActorContext): Promise<void> {
    assertNationalAdmin(actor);
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const cleanName = input.name.trim();
    const cleanDiploma = input.diplomaReferencia.trim();
    if (!cleanDiploma) {
      throw new Error('É obrigatório indicar o diploma ou referência legal oficial.');
    }

    const logId = generateDocId('catlog');
    const nowIso = new Date().toISOString();
    const batch = writeBatch(services.db);

    try {
      batch.update(doc(services.db, 'communes', input.id), {
        name: cleanName,
        diplomaReferencia: cleanDiploma,
        estado: input.estado,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'territorial_catalog_logs', logId), {
        acao: 'COMMUNE_UPDATE',
        entidade: 'communes',
        entidadeId: input.id,
        provinceId: input.provinceId,
        actorUid: actor.uid,
        actorRole: actor.role,
        diplomaReferencia: cleanDiploma,
        resumo: `Comuna actualizada: ${cleanName} (${input.estado} · ${cleanDiploma})`,
        dataHora: nowIso,
        createdAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'COMMUNE_UPDATE',
        entidade: 'communes',
        entidadeId: input.id,
        unidadeId: actor.unidadeId,
        provinceId: input.provinceId,
        actor,
        resumo: `Catálogo territorial: comuna ${cleanName} (${input.estado})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `communes/${input.id}`, services.auth);
    }
  },

  async seedOfficialCatalog(
    actor: ActorContext
  ): Promise<{ provinces: number; municipalities: number; communes: number }> {
    assertNationalAdmin(actor);
    assertValidOfficialCatalogSeed();

    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    try {
      const nowIso = new Date().toISOString();
      const [existingProvsSnap, existingMunsSnap, existingComsSnap] = await Promise.all([
        getDocs(collection(services.db, 'provinces')),
        getDocs(collection(services.db, 'municipalities')),
        getDocs(collection(services.db, 'communes')),
      ]);

      const existingProvsMap = new Map(existingProvsSnap.docs.map((d) => [d.id, d.data()]));
      const existingMunsMap = new Map(existingMunsSnap.docs.map((d) => [d.id, d.data()]));
      const existingComsMap = new Map(existingComsSnap.docs.map((d) => [d.id, d.data()]));

      const missingProvs = OFFICIAL_PROVINCES_SEED.filter((p) => !existingProvsMap.has(p.id));
      const metadataBackfillProvs = OFFICIAL_PROVINCES_SEED.filter((p) => {
        const existing = existingProvsMap.get(p.id);
        return (
          existing &&
          (existing.versao !== TERRITORIAL_SEED_VERSION ||
            !existing.origem ||
            !existing.dataImportacao ||
            !existing.diplomaReferencia)
        );
      });

      const missingMuns = OFFICIAL_MUNICIPALITIES_SEED.filter((m) => !existingMunsMap.has(m.id));
      const metadataBackfillMuns = OFFICIAL_MUNICIPALITIES_SEED.filter((m) => {
        const existing = existingMunsMap.get(m.id);
        return (
          existing &&
          (existing.versao !== TERRITORIAL_SEED_VERSION ||
            !existing.origem ||
            !existing.dataImportacao)
        );
      });

      const missingComs = OFFICIAL_COMMUNES_SEED.filter((c) => !existingComsMap.has(c.id));
      const metadataBackfillComs = OFFICIAL_COMMUNES_SEED.filter((c) => {
        const existing = existingComsMap.get(c.id);
        return (
          existing &&
          (existing.versao !== TERRITORIAL_SEED_VERSION ||
            !existing.origem ||
            !existing.dataImportacao)
        );
      });

      const operations: Array<() => Promise<void>> = [];
      const CHUNK_SIZE = 400;

      if (missingProvs.length > 0) {
        operations.push(async () => {
          const batch = writeBatch(services.db);
          for (const prov of missingProvs) {
            batch.set(doc(services.db, 'provinces', prov.id), {
              code: prov.code,
              name: prov.name,
              legacyName: prov.legacyName,
              capital: prov.capital,
              region: prov.region,
              diplomaReferencia: prov.diplomaReferencia ?? 'Lei n.º 14/24',
              origem: prov.origem ?? TERRITORIAL_SEED_ORIGIN,
              versao: prov.versao ?? TERRITORIAL_SEED_VERSION,
              dataImportacao: nowIso,
              estado: prov.estado ?? 'Ativo',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        });
      }

      if (metadataBackfillProvs.length > 0) {
        operations.push(async () => {
          const batch = writeBatch(services.db);
          for (const prov of metadataBackfillProvs) {
            batch.update(doc(services.db, 'provinces', prov.id), {
              diplomaReferencia: prov.diplomaReferencia ?? 'Lei n.º 14/24',
              origem: prov.origem ?? TERRITORIAL_SEED_ORIGIN,
              versao: prov.versao ?? TERRITORIAL_SEED_VERSION,
              dataImportacao: nowIso,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        });
      }

      for (let i = 0; i < missingMuns.length; i += CHUNK_SIZE) {
        const chunk = missingMuns.slice(i, i + CHUNK_SIZE);
        operations.push(async () => {
          const batch = writeBatch(services.db);
          for (const mun of chunk) {
            batch.set(doc(services.db, 'municipalities', mun.id), {
              provinceId: mun.provinceId,
              name: mun.name,
              isProvincialSeat: mun.isProvincialSeat,
              diplomaReferencia: mun.diplomaReferencia,
              origem: mun.origem ?? TERRITORIAL_SEED_ORIGIN,
              versao: mun.versao ?? TERRITORIAL_SEED_VERSION,
              dataImportacao: nowIso,
              estado: mun.estado,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        });
      }

      for (let i = 0; i < metadataBackfillMuns.length; i += CHUNK_SIZE) {
        const chunk = metadataBackfillMuns.slice(i, i + CHUNK_SIZE);
        operations.push(async () => {
          const batch = writeBatch(services.db);
          for (const mun of chunk) {
            batch.update(doc(services.db, 'municipalities', mun.id), {
              origem: mun.origem ?? TERRITORIAL_SEED_ORIGIN,
              versao: mun.versao ?? TERRITORIAL_SEED_VERSION,
              dataImportacao: nowIso,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        });
      }

      for (let i = 0; i < missingComs.length; i += CHUNK_SIZE) {
        const chunk = missingComs.slice(i, i + CHUNK_SIZE);
        operations.push(async () => {
          const batch = writeBatch(services.db);
          for (const com of chunk) {
            batch.set(doc(services.db, 'communes', com.id), {
              municipalityId: com.municipalityId,
              provinceId: com.provinceId,
              name: com.name,
              diplomaReferencia: com.diplomaReferencia,
              origem: com.origem ?? TERRITORIAL_SEED_ORIGIN,
              versao: com.versao ?? TERRITORIAL_SEED_VERSION,
              dataImportacao: nowIso,
              estado: com.estado,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        });
      }

      for (let i = 0; i < metadataBackfillComs.length; i += CHUNK_SIZE) {
        const chunk = metadataBackfillComs.slice(i, i + CHUNK_SIZE);
        operations.push(async () => {
          const batch = writeBatch(services.db);
          for (const com of chunk) {
            batch.update(doc(services.db, 'communes', com.id), {
              origem: com.origem ?? TERRITORIAL_SEED_ORIGIN,
              versao: com.versao ?? TERRITORIAL_SEED_VERSION,
              dataImportacao: nowIso,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        });
      }

      for (const run of operations) {
        await run();
      }

      if (
        missingProvs.length > 0 ||
        metadataBackfillProvs.length > 0 ||
        missingMuns.length > 0 ||
        missingComs.length > 0 ||
        metadataBackfillMuns.length > 0 ||
        metadataBackfillComs.length > 0
      ) {
        const logBatch = writeBatch(services.db);
        const logId = generateDocId('catlog');
        logBatch.set(doc(services.db, 'territorial_catalog_logs', logId), {
          acao: 'CATALOG_SEED',
          entidade: 'provinces',
          entidadeId: 'lei_14_24',
          provinceId: 'luanda',
          actorUid: actor.uid,
          actorRole: actor.role,
          diplomaReferencia: 'Lei n.º 14/24',
          origem: TERRITORIAL_SEED_ORIGIN,
          versao: TERRITORIAL_SEED_VERSION,
          dataImportacao: nowIso,
          resumo: `Carga oficial Lei 14/24 (v${TERRITORIAL_SEED_VERSION}): +${missingProvs.length} províncias, +${missingMuns.length} municípios, +${missingComs.length} comunas`,
          dataHora: nowIso,
          createdAt: serverTimestamp(),
        });
        appendAuditToBatch(services.db, logBatch, {
          acao: 'CATALOG_SEED',
          entidade: 'provinces',
          entidadeId: 'lei_14_24',
          unidadeId: actor.unidadeId,
          provinceId: 'luanda',
          actor,
          resumo: `Sementeira oficial Lei 14/24 (${TERRITORIAL_SEED_VERSION}): ${missingProvs.length} províncias, ${missingMuns.length} municípios e ${missingComs.length} comunas`,
        });
        await logBatch.commit();
      }

      return {
        provinces: missingProvs.length,
        municipalities: missingMuns.length,
        communes: missingComs.length,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'provinces/seed', services.auth);
    }
  },
};
