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
  updateDoc,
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
  containsExplicitNipPattern,
  getPersonnelOperationalCodename,
  isAuditorRole,
  isOperationalCodename,
} from '../../../utils/masking';
import {
  canAdminModifyUser,
  canManageUsers,
  validateUserScopeAssignment,
} from '../../../utils/permissions';
import {
  codenameToAuthEmail,
  deriveCodenameAuthPassword,
  normalizeCodenameSlug,
  validateCodenameFormat,
} from '../../auth/codenameAuth';
import { validateShiftPinFormat } from '../../auth/sentinelPin';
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
  const rawEstado = typeof data.estado === 'string' ? data.estado : null;
  const rawStatus = typeof data.status === 'string' ? data.status : null;
  const isBlockedOrInactive =
    data.revoked === true ||
    data.suspended === true ||
    data.blocked === true ||
    data.disabled === true ||
    data.active === false ||
    (rawEstado !== null && rawEstado !== 'Ativo') ||
    (rawStatus !== null && rawStatus !== 'Ativo') ||
    (rawEstado === null && rawStatus === null);
  const estado: AppUser['estado'] = isBlockedOrInactive ? 'Bloqueado' : 'Ativo';
  return {
    uid,
    nome: String(data.nome ?? ''),
    email: String(data.email ?? ''),
    authMethod:
      data.authMethod === 'GOOGLE_EMAIL' ||
      data.authMethod === 'EMAIL_PASSWORD' ||
      data.authMethod === 'CODENAME_PIN'
        ? data.authMethod
        : undefined,
    codename: typeof data.codename === 'string' ? data.codename : undefined,
    mustChangePin: data.mustChangePin === true,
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
    rawEstado,
    rawStatus,
    revoked: data.revoked === true,
    suspended: data.suspended === true,
    blocked: data.blocked === true,
    disabled: data.disabled === true,
    active: data.active === false ? false : true,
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
    let disposed = false;
    let fatalEmitted = false;
    let primaryItems: AppUser[] = [];
    let legacyAnchorItems: AppUser[] = [];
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
      const map = new Map<string, AppUser>();
      for (const u of legacyAnchorItems) map.set(u.uid, u);
      for (const u of primaryItems) map.set(u.uid, u);
      cb.onData(Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt')));
    };

    const onErr = (error: unknown) => {
      if (disposed || fatalEmitted) return;
      fatalEmitted = true;
      cleanup();
      try {
        handleFirestoreError(error, OperationType.LIST, 'users', services.auth);
      } catch (wrapped) {
        cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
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

    unsubPrimary = onSnapshot(
      primaryQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        primaryItems = snapshot.docs.map((d) => mapUserDoc(d.id, d.data(), extractSyncMetadata(d)));
        emitMerged();
      },
      onErr
    );

    unsubLegacy = onSnapshot(
      legacyQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        legacyAnchorItems = snapshot.docs.map((d) =>
          mapUserDoc(d.id, d.data(), extractSyncMetadata(d))
        );
        emitMerged();
      },
      onErr
    );

    return cleanup;
  },

  async provisionUser(
    input: ProvisionUserInput,
    actor: ActorContext,
    options?: { canViewPii?: boolean }
  ): Promise<string> {
    if (!canManageUsers(actor.role)) {
      throw new Error('Apenas Administradores podem provisionar utilizadores.');
    }
    if (isAuditorRole(actor.role) || options?.canViewPii === false) {
      throw new Error('Provisionamento nominal bloqueado pela política de sigilo PII deste sector.');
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

    const isCodenamePin = input.authMethod === 'CODENAME_PIN';
    let canonicalCodename = '';
    let codenameSlug = '';
    let authEmail = input.email.trim().toLowerCase();
    let authPassword = input.password;

    if (isCodenamePin) {
      if (actor.role !== 'ADMIN_NACIONAL' || actor.scopeMode !== 'NATIONAL') {
        throw new Error('A criação de contas operacionais por Codinome + PIN é exclusiva do SuperAdmin (ADMIN_NACIONAL).');
      }
      if (input.role === 'ADMIN_NACIONAL' || input.role === 'AUDITOR_NACIONAL') {
        throw new Error('Contas nacionais requerem autenticação Google institucional verificada.');
      }
      const codeCheck = validateCodenameFormat(input.codename ?? input.nome);
      if (!codeCheck.valid) {
        throw new Error(codeCheck.reason ?? 'Codinome operacional inválido.');
      }
      const pinCheck = validateShiftPinFormat(input.provisionalPin6 ?? input.password);
      if (!pinCheck.valid) {
        throw new Error(pinCheck.reason ?? 'PIN provisório de 6 dígitos inválido.');
      }
      canonicalCodename = codeCheck.canonical;
      codenameSlug = normalizeCodenameSlug(canonicalCodename);
      const existingCodenameSnap = await getDoc(doc(services.db, 'codename_registry', codenameSlug));
      if (existingCodenameSnap.exists()) {
        throw new Error(`O codinome "${canonicalCodename}" já está atribuído a outro operador.`);
      }
      const provisionalPin = input.provisionalPin6 ?? input.password;
      authEmail = codenameToAuthEmail(canonicalCodename);
      authPassword = await deriveCodenameAuthPassword(canonicalCodename, provisionalPin);
    }

    const createdUid = await withProvisioningAuth(async (secondaryAuth) => {
      const cred = await createUserWithEmailAndPassword(
        secondaryAuth,
        authEmail,
        authPassword
      );
      if (!isCodenamePin) {
        await sendEmailVerification(cred.user);
      }
      const uid = cred.user.uid;
      await signOut(secondaryAuth);
      return uid;
    });

    const unidadeAncestorIds = buildUnitAncestorChain(targetUnit);
    const effectiveScopeUnitId =
      input.scopeMode === 'NATIONAL' ? null : input.scopeUnitId ?? input.unidadeId;
    const batch = writeBatch(services.db);

    const isNationalProvisioner =
      actor.role === 'ADMIN_NACIONAL' && actor.scopeMode === 'NATIONAL';
    const operationalAlias = isCodenamePin
      ? canonicalCodename
      : getPersonnelOperationalCodename(createdUid);
    const civilNome = input.nome.trim();
    const civilNip = (input.numeroNip?.trim() || 'PENDENTE').toUpperCase();
    const hasCivilIdentity =
      !isCodenamePin ||
      (Boolean(civilNome) && civilNome !== canonicalCodename && !isOperationalCodename(civilNome)) ||
      Boolean(input.numeroNip?.trim());

    try {
      if (isNationalProvisioner && hasCivilIdentity) {
        const dirAuditId = appendAuditToBatch(services.db, batch, {
          acao: 'DIRECTORY_UPSERT',
          entidade: 'central_identity_directory',
          entidadeId: createdUid,
          unidadeId: input.unidadeId,
          provinceId: targetUnit.provinceId,
          unidadeAncestorIds,
          actor,
          resumo: `Registo Dicionário Central UID=${createdUid} · Motivo: ${(input.motivo?.trim() || 'Provisionamento administrativo').slice(0, 140)}`,
        });

        batch.set(doc(services.db, 'central_identity_directory', createdUid), {
          uid: createdUid,
          nomeCivil: civilNome || canonicalCodename,
          numeroNip: civilNip,
          unidadeId: input.unidadeId,
          role: input.role,
          sessionAlias: operationalAlias,
          updatedByUid: actor.uid,
          lastAuditLogId: dirAuditId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const auditLogId = appendAuditToBatch(services.db, batch, {
        acao: 'USER_PROVISION',
        entidade: 'users',
        entidadeId: createdUid,
        unidadeId: input.unidadeId,
        provinceId: targetUnit.provinceId,
        unidadeAncestorIds,
        actor,
        resumo: `Provisionado: ${operationalAlias} (${input.role})`,
      });

      if (isCodenamePin) {
        batch.set(doc(services.db, 'codename_registry', codenameSlug), {
          codename: canonicalCodename,
          codenameSlug,
          uid: createdUid,
          unidadeId: input.unidadeId,
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
        });
      }

      batch.set(doc(services.db, 'users', createdUid), {
        uid: createdUid,
        nome: isNationalProvisioner ? operationalAlias : civilNome,
        email: authEmail,
        ...(isCodenamePin
          ? {
              authMethod: 'CODENAME_PIN',
              codename: canonicalCodename,
              mustChangePin: input.mustChangePin ?? true,
            }
          : {}),
        role: input.role,
        unidadeId: input.unidadeId,
        ...(isNationalProvisioner && hasCivilIdentity ? { centralIdentityRef: createdUid } : {}),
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

  async updateUser(
    input: UpdateUserInput,
    actor: ActorContext,
    options?: { canViewPii?: boolean }
  ): Promise<void> {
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

    const canHandlePii = !isAuditorRole(actor.role) && options?.canViewPii !== false;
    const unidadeAncestorIds = buildUnitAncestorChain(targetUnit);
    const effectiveScopeUnitId =
      input.scopeMode === 'NATIONAL' ? null : input.scopeUnitId ?? input.unidadeId;
    const batch = writeBatch(services.db);

    const shouldUpdateNome =
      canHandlePii &&
      Boolean(input.nome.trim()) &&
      !isOperationalCodename(input.nome) &&
      !containsExplicitNipPattern(input.nome);

    try {
      const targetDisplayRef = shouldUpdateNome
        ? input.nome.trim()
        : getPersonnelOperationalCodename(input.uid);
      const auditLogId = appendAuditToBatch(services.db, batch, {
        acao: 'USER_UPDATE',
        entidade: 'users',
        entidadeId: input.uid,
        unidadeId: input.unidadeId,
        provinceId: targetUnit.provinceId,
        unidadeAncestorIds,
        actor,
        canViewPii: canHandlePii,
        resumo: `Atualização de utilizador: ${targetDisplayRef} -> ${input.role} (${input.estado})`,
      });

      batch.update(doc(services.db, 'users', input.uid), {
        ...(shouldUpdateNome ? { nome: input.nome.trim() } : {}),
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

  async completeCodenamePinSetup(uid: string): Promise<void> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');
    try {
      await updateDoc(doc(services.db, 'users', uid), {
        mustChangePin: false,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`, services.auth);
    }
  },
};
