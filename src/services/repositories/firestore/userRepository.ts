import { createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type {
  ActorContext,
  AppUser,
  IUserRepository,
  ProvinceId,
  ProvisionUserInput,
  RepositoryScope,
  SnapshotCallbacks,
  SyncMetadata,
  UpdateUserInput,
} from '../../../types';
import {
  canAdminModifyUser,
  canManageUsers,
  validateUserScopeAssignment,
} from '../../../utils/permissions';
import { getFirebaseServices, withProvisioningAuth } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import {
  appendAuditToBatch,
  buildUnitAncestorChain,
  extractSyncMetadata,
  fetchUnitSnapshot,
  timestampToIso,
} from './mappers';

function mapUserDoc(uid: string, data: DocumentData, syncMeta: SyncMetadata): AppUser {
  const estado = (data.status ?? data.estado ?? 'Ativo') as AppUser['estado'];
  return {
    uid,
    nome: String(data.nome ?? ''),
    email: String(data.email ?? ''),
    role: data.role,
    unidadeId: String(data.unidadeId ?? ''),
    scopeType: data.scopeType,
    scopeMode: data.scopeMode,
    scopeUnitId:
      typeof data.scopeUnitId === 'string' && data.scopeUnitId.length > 0
        ? data.scopeUnitId
        : data.scopeUnitId === null
          ? null
          : undefined,
    provinceIds: Array.isArray(data.provinceIds)
      ? (data.provinceIds.map(String) as ProvinceId[])
      : undefined,
    status: estado,
    estado,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    syncMeta,
  };
}

export const firestoreUserRepository: IUserRepository = {
  async getByUid(uid: string, options?: { fromServer?: boolean }): Promise<AppUser | null> {
    const services = getFirebaseServices();
    if (!services) return null;

    const path = `users/${uid}`;
    try {
      const ref = doc(services.db, 'users', uid);
      const snap = options?.fromServer ? await getDocFromServer(ref) : await getDoc(ref);
      if (!snap.exists()) return null;
      return mapUserDoc(snap.id, snap.data(), {
        hasPendingWrites: snap.metadata.hasPendingWrites,
        fromCache: snap.metadata.fromCache,
        syncStatus: snap.metadata.hasPendingWrites ? 'Pendente' : 'Confirmado',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path, services.auth);
    }
  },

  subscribeScoped(scope: RepositoryScope, cb: SnapshotCallbacks<AppUser>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }

    const colRef = collection(services.db, 'users');
    const anchorId = scope.scopeUnitId ?? scope.unidadeId;

    if (scope.scopeMode === 'NATIONAL') {
      const q = query(colRef, orderBy('nome', 'asc'));
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => {
          cb.onData(snapshot.docs.map((d) => mapUserDoc(d.id, d.data(), extractSyncMetadata(d))));
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'users', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    if (scope.scopeMode === 'EXACT' || !anchorId) {
      const q = query(colRef, where('unidadeId', '==', anchorId), orderBy('nome', 'asc'));
      return onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => {
          cb.onData(snapshot.docs.map((d) => mapUserDoc(d.id, d.data(), extractSyncMetadata(d))));
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'users', services.auth);
          } catch (wrapped) {
            cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      );
    }

    // SUBTREE ou PROVINCE: junta resultados indexados com utilizadores legados da unidade âncora
    let primaryItems: AppUser[] = [];
    let legacyAnchorItems: AppUser[] = [];

    const emitMerged = () => {
      const map = new Map<string, AppUser>();
      for (const u of legacyAnchorItems) map.set(u.uid, u);
      for (const u of primaryItems) map.set(u.uid, u);
      cb.onData(Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt')));
    };

    const primaryQuery =
      scope.scopeType === 'PROVINCE' && scope.provinceIds.length > 0
        ? query(
            colRef,
            where('provinceIds', 'array-contains-any', scope.provinceIds.slice(0, 10)),
            orderBy('nome', 'asc')
          )
        : query(
            colRef,
            where('unidadeAncestorIds', 'array-contains', anchorId),
            orderBy('nome', 'asc')
          );

    const legacyQuery = query(colRef, where('unidadeId', '==', anchorId), orderBy('nome', 'asc'));

    const unsubPrimary = onSnapshot(
      primaryQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        primaryItems = snapshot.docs.map((d) => mapUserDoc(d.id, d.data(), extractSyncMetadata(d)));
        emitMerged();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'users', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const unsubLegacy = onSnapshot(
      legacyQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        legacyAnchorItems = snapshot.docs.map((d) =>
          mapUserDoc(d.id, d.data(), extractSyncMetadata(d))
        );
        emitMerged();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'users', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    return () => {
      unsubPrimary();
      unsubLegacy();
    };
  },

  async provisionUser(input: ProvisionUserInput, actor: ActorContext): Promise<string> {
    if (!canManageUsers(actor.role)) {
      throw new Error('Apenas Administradores podem provisionar utilizadores.');
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Provisionamento de utilizadores requer ligação ativa ao servidor.');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const targetUnit = await fetchUnitSnapshot(services.db, input.unidadeId);
    if (!targetUnit) {
      throw new Error('A unidade seleccionada não existe.');
    }

    const effectiveProvinceIds: ProvinceId[] =
      input.scopeMode === 'NATIONAL'
        ? []
        : input.provinceIds.length > 0
          ? input.provinceIds
          : [targetUnit.provinceId];

    const scopeCheck = validateUserScopeAssignment(
      actor,
      input.role,
      input.scopeType,
      input.scopeMode,
      effectiveProvinceIds,
      targetUnit
    );
    if (!scopeCheck.allowed) {
      throw new Error(scopeCheck.reason ?? 'Âmbito territorial inválido.');
    }

    const createdUid = await withProvisioningAuth(async (secondaryAuth) => {
      const cred = await createUserWithEmailAndPassword(
        secondaryAuth,
        input.email.trim().toLowerCase(),
        input.password
      );
      await sendEmailVerification(cred.user);
      const uid = cred.user.uid;
      await signOut(secondaryAuth);
      return uid;
    });

    const unidadeAncestorIds = buildUnitAncestorChain(targetUnit);
    const effectiveScopeUnitId =
      input.scopeMode === 'NATIONAL' ? null : input.scopeUnitId ?? input.unidadeId;
    const batch = writeBatch(services.db);

    try {
      const auditLogId = appendAuditToBatch(services.db, batch, {
        acao: 'USER_PROVISION',
        entidade: 'users',
        entidadeId: createdUid,
        unidadeId: input.unidadeId,
        provinceId: targetUnit.provinceId,
        unidadeAncestorIds,
        actor,
        resumo: `Provisionado: ${input.nome.trim()} (${input.role})`,
      });

      batch.set(doc(services.db, 'users', createdUid), {
        uid: createdUid,
        nome: input.nome.trim(),
        email: input.email.trim().toLowerCase(),
        role: input.role,
        unidadeId: input.unidadeId,
        scopeType: input.scopeType,
        scopeMode: input.scopeMode,
        scopeUnitId: effectiveScopeUnitId,
        provinceIds: effectiveProvinceIds,
        unidadeAncestorIds,
        estado: input.estado,
        status: input.estado,
        lastAuditLogId: auditLogId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      return createdUid;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${createdUid}`, services.auth);
    }
  },

  async updateUser(input: UpdateUserInput, actor: ActorContext): Promise<void> {
    const check = canAdminModifyUser(actor.uid, input.uid, actor.role);
    if (!check.allowed) {
      throw new Error(check.reason ?? 'Operação não autorizada.');
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Alteração de privilégios requer ligação ativa ao servidor.');
    }

    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const targetUnit = await fetchUnitSnapshot(services.db, input.unidadeId);
    if (!targetUnit) {
      throw new Error('A unidade seleccionada não existe.');
    }

    const effectiveProvinceIds: ProvinceId[] =
      input.scopeMode === 'NATIONAL'
        ? []
        : input.provinceIds.length > 0
          ? input.provinceIds
          : [targetUnit.provinceId];

    const scopeCheck = validateUserScopeAssignment(
      actor,
      input.role,
      input.scopeType,
      input.scopeMode,
      effectiveProvinceIds,
      targetUnit
    );
    if (!scopeCheck.allowed) {
      throw new Error(scopeCheck.reason ?? 'Âmbito territorial inválido.');
    }

    const unidadeAncestorIds = buildUnitAncestorChain(targetUnit);
    const effectiveScopeUnitId =
      input.scopeMode === 'NATIONAL' ? null : input.scopeUnitId ?? input.unidadeId;
    const batch = writeBatch(services.db);

    try {
      const auditLogId = appendAuditToBatch(services.db, batch, {
        acao: 'USER_UPDATE',
        entidade: 'users',
        entidadeId: input.uid,
        unidadeId: input.unidadeId,
        provinceId: targetUnit.provinceId,
        unidadeAncestorIds,
        actor,
        resumo: `Atualização de utilizador: ${input.nome.trim()} -> ${input.role} (${input.estado})`,
      });

      batch.update(doc(services.db, 'users', input.uid), {
        nome: input.nome.trim(),
        role: input.role,
        unidadeId: input.unidadeId,
        scopeType: input.scopeType,
        scopeMode: input.scopeMode,
        scopeUnitId: effectiveScopeUnitId,
        provinceIds: effectiveProvinceIds,
        unidadeAncestorIds,
        estado: input.estado,
        status: input.estado,
        lastAuditLogId: auditLogId,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${input.uid}`, services.auth);
    }
  },
};
