import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  OFFICIAL_PROVINCES_SEED,
  TERRITORIAL_SEED_ORIGIN,
  TERRITORIAL_SEED_VERSION,
  normalizeProvinceId,
  provinceIdToLegacyName,
} from '../../../data/angolaGeography';
import type { BootstrapAdminInput, BootstrapStatus, IBootstrapRepository } from '../../../types';
import { generateOrganicUnitCode } from '../../../utils/unitCode';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { appendAuditToBatch, generateDocId } from './mappers';

export const firestoreBootstrapRepository: IBootstrapRepository = {
  async getBootstrapStatus(): Promise<BootstrapStatus> {
    const services = getFirebaseServices();
    if (!services) return { initialized: false };

    const path = 'system/bootstrap';
    try {
      const snap = await getDoc(doc(services.db, 'system', 'bootstrap'));
      if (!snap.exists()) {
        return { initialized: false };
      }
      const data = snap.data();
      return {
        initialized: Boolean(data.initialized),
        firstAdminUid: typeof data.firstAdminUid === 'string' ? data.firstAdminUid : undefined,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path, services.auth);
    }
  },

  async initializeFirstAdmin(input: BootstrapAdminInput): Promise<void> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const firstUnitId = generateDocId('unit');
    const provinceId = normalizeProvinceId(input.provincia);
    const provincia = provinceIdToLegacyName(provinceId);
    const seedProv =
      OFFICIAL_PROVINCES_SEED.find((p) => p.id === provinceId) ?? OFFICIAL_PROVINCES_SEED[4];
    const unitCode = generateOrganicUnitCode({
      provinceId,
      municipalityId: null,
      tipoUnidade: 'COMANDO_NACIONAL',
      nome: input.unidadeNome,
      branchType: 'DELEGACAO_MININT',
      provinces: OFFICIAL_PROVINCES_SEED,
    });
    const nowIso = new Date().toISOString();
    const batch = writeBatch(services.db);

    try {
      batch.set(doc(services.db, 'provinces', provinceId), {
        code: seedProv.code,
        name: seedProv.name,
        legacyName: seedProv.legacyName,
        capital: seedProv.capital,
        region: seedProv.region,
        diplomaReferencia: seedProv.diplomaReferencia ?? 'Lei n.º 14/24',
        origem: TERRITORIAL_SEED_ORIGIN,
        versao: TERRITORIAL_SEED_VERSION,
        dataImportacao: nowIso,
        estado: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'units', firstUnitId), {
        nome: input.unidadeNome.trim(),
        codigo: input.unidadeCodigo.trim().toUpperCase() || unitCode,
        unitCode,
        provincia,
        provinceId,
        tipoUnidade: 'COMANDO_NACIONAL',
        branchType: 'DELEGACAO_MININT',
        municipalityId: null,
        communeId: null,
        unidadeSuperiorId: null,
        ancestorIds: [],
        jurisdictionCommandId: null,
        delegacaoMunicipalId: null,
        coordenadas: null,
        estado: 'Ativa',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'unit_code_registry', unitCode), {
        unitCode,
        unitId: firstUnitId,
        provinceId,
        createdByUid: input.uid,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'users', input.uid), {
        uid: input.uid,
        nome: input.nome.trim(),
        email: input.email.trim().toLowerCase(),
        role: 'ADMIN_NACIONAL',
        unidadeId: firstUnitId,
        scopeType: 'NATIONAL',
        scopeMode: 'NATIONAL',
        scopeUnitId: null,
        provinceIds: [],
        unidadeAncestorIds: [firstUnitId],
        estado: 'Ativo',
        status: 'Ativo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(services.db, 'system', 'bootstrap'), {
        initialized: true,
        firstAdminUid: input.uid,
        firstUnitId,
        createdAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'BOOTSTRAP_ADMIN',
        entidade: 'system',
        entidadeId: 'bootstrap',
        unidadeId: firstUnitId,
        provinceId,
        unidadeAncestorIds: [firstUnitId],
        actor: {
          uid: input.uid,
          nome: input.nome.trim(),
          email: input.email.trim().toLowerCase(),
          role: 'ADMIN_NACIONAL',
          rawRole: 'ADMIN_NACIONAL',
          isLegacyCompat: false,
          unidadeId: firstUnitId,
          scopeType: 'NATIONAL',
          scopeMode: 'NATIONAL',
          scopeUnitId: null,
          provinceIds: [],
        },
        resumo: `Configuração inicial (Administrador Nacional): ${input.nome.trim()} (${input.unidadeNome.trim()})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'system/bootstrap', services.auth);
    }
  },
};
