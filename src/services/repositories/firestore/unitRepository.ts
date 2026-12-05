import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import type {
  ActorContext,
  CreateUnitInput,
  IUnitRepository,
  SnapshotCallbacks,
  Unit,
  UpdateUnitInput,
} from '../../../types';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { appendAuditToBatch, extractSyncMetadata, generateDocId, timestampToIso } from './mappers';

export const firestoreUnitRepository: IUnitRepository = {
  subscribe(cb: SnapshotCallbacks<Unit>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const q = query(collection(services.db, 'units'), orderBy('nome', 'asc'));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items: Unit[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            nome: String(data.nome ?? ''),
            codigo: String(data.codigo ?? ''),
            provincia: data.provincia,
            unidadeSuperiorId: data.unidadeSuperiorId ?? null,
            estado: data.estado ?? 'Ativa',
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
            syncMeta: extractSyncMetadata(d),
          };
        });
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

  async create(input: CreateUnitInput, actor: ActorContext): Promise<string> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const unitId = generateDocId('unit');
    const batch = writeBatch(services.db);

    try {
      batch.set(doc(services.db, 'units', unitId), {
        nome: input.nome.trim(),
        codigo: input.codigo.trim().toUpperCase(),
        provincia: input.provincia,
        unidadeSuperiorId: input.unidadeSuperiorId || null,
        estado: input.estado,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'UNIT_CREATE',
        entidade: 'units',
        entidadeId: unitId,
        unidadeId: unitId,
        actor,
        resumo: `Nova unidade: ${input.nome.trim()} (${input.codigo.trim().toUpperCase()}) · ${input.provincia}`,
      });

      await batch.commit();
      return unitId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `units/${unitId}`, services.auth);
    }
  },

  async update(input: UpdateUnitInput, actor: ActorContext): Promise<void> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const batch = writeBatch(services.db);

    try {
      batch.update(doc(services.db, 'units', input.id), {
        nome: input.nome.trim(),
        codigo: input.codigo.trim().toUpperCase(),
        provincia: input.provincia,
        unidadeSuperiorId: input.unidadeSuperiorId || null,
        estado: input.estado,
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'UNIT_UPDATE',
        entidade: 'units',
        entidadeId: input.id,
        unidadeId: input.id,
        actor,
        resumo: `Atualização de unidade: ${input.nome.trim()} (${input.estado})`,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `units/${input.id}`, services.auth);
    }
  },
};
