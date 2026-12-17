import { createUserWithEmailAndPassword, sendEmailVerification } from 'firebase/auth';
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
  type DocumentData,
} from 'firebase/firestore';
import type {
  ActivateAccountWithTokenInput,
  ActivationCodePreview,
  ActivationCodeRegistryItem,
  ActorContext,
  CentralIdentityDirectoryEntry,
  CentralIdentityLookupResult,
  CreateActivationCodeInput,
  CredentialPublicKeyRecord,
  IZeroTrustRepository,
  IssuedActivationCodeResult,
  ProvinceId,
  RegisterTrustedDeviceInput,
  RevocationConfig,
  RevocationListEntry,
  RoleCode,
  ScopeMode,
  ScopeType,
  SnapshotCallbacks,
  SyncMetadata,
  TrustedDevice,
  UpsertCentralIdentityInput,
} from '../../../types';
import {
  containsExplicitNipPattern,
  getPersonnelOperationalCodename,
} from '../../../utils/masking';
import { getFirebaseServices } from '../../firebase/client';
import { OperationType, handleFirestoreError } from '../../firebase/errors';
import { writeOfflineZeroTrustCache } from '../../security/localDeviceIdentity';
import {
  generateActivationToken,
  normalizeActivationToken,
  sha256Hex,
} from '../../security/webCrypto';
import {
  appendAuditToBatch,
  buildUnitAncestorChain,
  extractSyncMetadata,
  fetchUnitSnapshot,
  timestampToIso,
} from './mappers';

export const MAX_ACTIVE_TRUSTED_DEVICES_PER_USER = 3;

const DEFAULT_CONFIG: RevocationConfig = {
  id: 'global',
  standardMaxAgeHours: 24,
  remoteMaxAgeHours: 72,
  updatedByUid: 'system',
  updatedAt: new Date(0).toISOString(),
};

function assertNationalAdminOnline(actor: ActorContext, actionLabel: string): void {
  if (actor.role !== 'ADMIN_NACIONAL' || actor.scopeMode !== 'NATIONAL') {
    throw new Error(`${actionLabel} exclusivo para ADMIN_NACIONAL com âmbito NATIONAL.`);
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(`${actionLabel} requer ligação activa ao servidor.`);
  }
}

function mapActivationRegistry(
  id: string,
  data: DocumentData,
  syncMeta: SyncMetadata
): ActivationCodeRegistryItem {
  return {
    id,
    tokenFingerprint: String(data.tokenFingerprint ?? id.slice(0, 8).toUpperCase()),
    targetLabel: String(data.targetLabel ?? ''),
    unidadeId: String(data.unidadeId ?? ''),
    unitCode: typeof data.unitCode === 'string' && data.unitCode.length > 0 ? data.unitCode : undefined,
    centralIdentityRef:
      typeof data.centralIdentityRef === 'string' && data.centralIdentityRef.length > 0
        ? data.centralIdentityRef
        : null,
    role: data.role as RoleCode,
    scopeType: data.scopeType as ScopeType,
    scopeMode: data.scopeMode as ScopeMode,
    scopeUnitId:
      typeof data.scopeUnitId === 'string' && data.scopeUnitId.length > 0
        ? data.scopeUnitId
        : null,
    provinceIds: Array.isArray(data.provinceIds)
      ? (data.provinceIds.map(String) as ProvinceId[])
      : [],
    expiraEm: timestampToIso(data.expiraEm),
    revoked: Boolean(data.revoked),
    used: Boolean(data.used),
    usedByUid:
      typeof data.usedByUid === 'string' && data.usedByUid.length > 0
        ? data.usedByUid
        : null,
    createdByUid: String(data.createdByUid ?? ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    syncMeta,
  };
}

function mapPublicKeyRecord(
  id: string,
  data: DocumentData,
  syncMeta: SyncMetadata
): CredentialPublicKeyRecord {
  return {
    keyVersion: String(data.keyVersion ?? id),
    algorithm: 'ECDSA_P256_SHA256',
    jwk: (data.jwk ?? {}) as JsonWebKey,
    active: data.active !== false,
    createdByUid: String(data.createdByUid ?? ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    syncMeta,
  };
}

function mapRevocationEntry(
  id: string,
  data: DocumentData,
  syncMeta: SyncMetadata
): RevocationListEntry {
  return {
    credentialId: String(data.credentialId ?? id),
    revoked: Boolean(data.revoked),
    reason: String(data.reason ?? ''),
    unitId: String(data.unitId ?? ''),
    revokedByUid: String(data.revokedByUid ?? ''),
    revokedAt: timestampToIso(data.revokedAt),
    syncMeta,
  };
}

function mapTrustedDevice(
  id: string,
  data: DocumentData,
  syncMeta: SyncMetadata
): TrustedDevice {
  return {
    deviceId: String(data.deviceId ?? id),
    uid: String(data.uid ?? ''),
    label: String(data.label ?? ''),
    publicKeyFingerprint: String(data.publicKeyFingerprint ?? ''),
    publicKeyJwk: (data.publicKeyJwk ?? {}) as JsonWebKey,
    status: data.status === 'REVOKED' ? 'REVOKED' : 'ACTIVE',
    revokedReason:
      typeof data.revokedReason === 'string' && data.revokedReason.length > 0
        ? data.revokedReason
        : null,
    lastSeen: timestampToIso(data.lastSeen),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    syncMeta,
  };
}

export const firestoreZeroTrustRepository: IZeroTrustRepository = {
  subscribeActivationRegistry(cb: SnapshotCallbacks<ActivationCodeRegistryItem>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }
    const q = query(
      collection(services.db, 'activation_code_registry'),
      orderBy('createdAt', 'desc')
    );
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        cb.onData(snap.docs.map((d) => mapActivationRegistry(d.id, d.data(), extractSyncMetadata(d))));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'activation_code_registry', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async issueActivationCode(
    input: CreateActivationCodeInput,
    actor: ActorContext
  ): Promise<IssuedActivationCodeResult> {
    assertNationalAdminOnline(actor, 'Emissão de token de activação');
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const targetUnit = await fetchUnitSnapshot(services.db, input.unidadeId);
    if (!targetUnit) {
      throw new Error('Unidade de destino não encontrada.');
    }

    const { rawToken, canonicalToken } = generateActivationToken();
    const tokenHash = await sha256Hex(canonicalToken);
    const tokenFingerprint = tokenHash.slice(0, 8).toUpperCase();
    const expiresHours = Math.max(1, Math.min(168, Math.round(input.expiresInHours || 24)));
    const expiraDate = new Date(Date.now() + expiresHours * 3_600_000);
    const effectiveProvinceIds: ProvinceId[] =
      input.scopeMode === 'NATIONAL'
        ? []
        : input.provinceIds.length > 0
          ? input.provinceIds
          : [targetUnit.provinceId];
    const effectiveScopeUnitId =
      input.scopeMode === 'NATIONAL' ? null : input.scopeUnitId ?? input.unidadeId;
    if (containsExplicitNipPattern(input.targetLabel) || containsExplicitNipPattern(input.sessionAlias)) {
      throw new Error('Rótulo ou pseudónimo operacional não pode conter NIP ou matrícula civil.');
    }
    const boundUnitCode = input.unitCode || targetUnit.unitCode || undefined;
    const targetLabel =
      input.targetLabel.trim() ||
      `${input.role} · [${boundUnitCode || targetUnit.codigo || targetUnit.id}] — ${targetUnit.nome}`;

    const hasIdentityInput = Boolean(input.nomeCivil?.trim() || input.numeroNip?.trim());
    let centralIdentityRef: string | null = null;
    if (hasIdentityInput) {
      if ((input.nomeCivil?.trim().length ?? 0) < 2) {
        throw new Error('Informe o nome civil completo para vincular ao Dicionário Central.');
      }
      if ((input.numeroNip?.trim().length ?? 0) < 2) {
        throw new Error('Informe o NIP válido para vincular ao Dicionário Central.');
      }
      if ((input.motivo?.trim().length ?? 0) < 8) {
        throw new Error('Justificação auditável obrigatória (mín. 8 caracteres) para vínculo de identidade.');
      }
      centralIdentityRef = `pend_${tokenHash.slice(0, 20)}`;
    }

    const batch = writeBatch(services.db);
    try {
      const codeRef = doc(services.db, 'activation_codes', tokenHash);
      const regRef = doc(services.db, 'activation_code_registry', tokenHash);

      if (centralIdentityRef) {
        const dirAuditId = appendAuditToBatch(services.db, batch, {
          acao: 'DIRECTORY_UPSERT',
          entidade: 'central_identity_directory',
          entidadeId: centralIdentityRef,
          unidadeId: input.unidadeId,
          provinceId: targetUnit.provinceId,
          unidadeAncestorIds: buildUnitAncestorChain(targetUnit),
          actor,
          resumo: `Pré-vínculo Dicionário Central REF=${centralIdentityRef} ([${boundUnitCode || targetUnit.codigo}]) · Motivo: ${input.motivo!.trim().slice(0, 140)}`,
        });
        batch.set(doc(services.db, 'central_identity_directory', centralIdentityRef), {
          uid: centralIdentityRef,
          nomeCivil: input.nomeCivil!.trim(),
          numeroNip: input.numeroNip!.trim().toUpperCase(),
          unidadeId: input.unidadeId,
          role: input.role,
          sessionAlias: input.sessionAlias?.trim() || `OP-${tokenFingerprint.slice(0, 6)}`,
          updatedByUid: actor.uid,
          lastAuditLogId: dirAuditId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const sharedFields = {
        unidadeId: input.unidadeId,
        ...(boundUnitCode ? { unitCode: boundUnitCode } : {}),
        ...(centralIdentityRef ? { centralIdentityRef } : {}),
        role: input.role,
        scopeType: input.scopeType,
        scopeMode: input.scopeMode,
        scopeUnitId: effectiveScopeUnitId,
        provinceIds: effectiveProvinceIds,
        expiraEm: expiraDate,
        revoked: false,
        used: false,
        usedByUid: null,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      batch.set(codeRef, {
        ...sharedFields,
        tokenHash,
      });

      batch.set(regRef, {
        ...sharedFields,
        tokenFingerprint,
        targetLabel,
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'TOKEN_ISSUE',
        entidade: 'activation_codes',
        entidadeId: tokenHash,
        unidadeId: input.unidadeId,
        provinceId: targetUnit.provinceId,
        unidadeAncestorIds: buildUnitAncestorChain(targetUnit),
        actor,
        resumo: `Token único emitido (${tokenFingerprint} · ${input.role} · [${boundUnitCode || targetUnit.codigo}] · expira em ${expiresHours}h).`,
      });

      await batch.commit();
      const nowIso = new Date().toISOString();
      return {
        rawToken,
        tokenHash,
        registryItem: {
          id: tokenHash,
          tokenFingerprint,
          targetLabel,
          unidadeId: input.unidadeId,
          unitCode: boundUnitCode,
          centralIdentityRef,
          role: input.role,
          scopeType: input.scopeType,
          scopeMode: input.scopeMode,
          scopeUnitId: effectiveScopeUnitId,
          provinceIds: effectiveProvinceIds,
          expiraEm: expiraDate.toISOString(),
          revoked: false,
          used: false,
          usedByUid: null,
          createdByUid: actor.uid,
          createdAt: nowIso,
          updatedAt: nowIso,
          syncMeta: { hasPendingWrites: false, fromCache: false, syncStatus: 'Confirmado' },
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `activation_codes/${tokenHash}`, services.auth);
    }
  },

  async revokeActivationCode(tokenHash: string, actor: ActorContext): Promise<void> {
    assertNationalAdminOnline(actor, 'Revogação de token de activação');
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const batch = writeBatch(services.db);
    try {
      batch.update(doc(services.db, 'activation_codes', tokenHash), {
        revoked: true,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(services.db, 'activation_code_registry', tokenHash), {
        revoked: true,
        updatedAt: serverTimestamp(),
      });
      appendAuditToBatch(services.db, batch, {
        acao: 'TOKEN_REVOKE',
        entidade: 'activation_codes',
        entidadeId: tokenHash,
        unidadeId: actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Token de activação revogado (${tokenHash.slice(0, 8).toUpperCase()}).`,
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `activation_codes/${tokenHash}`, services.auth);
    }
  },

  async verifyActivationTokenByRaw(rawToken: string): Promise<ActivationCodePreview> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const canonical = normalizeActivationToken(rawToken);
    if (canonical.length < 24) {
      throw new Error('Token de activação inválido (comprimento insuficiente).');
    }
    const tokenHash = await sha256Hex(canonical);

    try {
      const snap = await getDocFromServer(doc(services.db, 'activation_codes', tokenHash));
      if (!snap.exists()) {
        throw new Error('Token de activação inexistente, expirado ou já revogado.');
      }
      const data = snap.data();
      if (data.used || data.revoked) {
        throw new Error('Este token de activação já foi utilizado ou revogado.');
      }
      const expiraIso = timestampToIso(data.expiraEm);
      if (Date.parse(expiraIso) <= Date.now()) {
        throw new Error('Este token de activação já expirou.');
      }
      return {
        tokenHash,
        unidadeId: String(data.unidadeId),
        unitCode: typeof data.unitCode === 'string' && data.unitCode.length > 0 ? data.unitCode : undefined,
        centralIdentityRef:
          typeof data.centralIdentityRef === 'string' && data.centralIdentityRef.length > 0
            ? data.centralIdentityRef
            : null,
        role: data.role as RoleCode,
        scopeType: data.scopeType as ScopeType,
        scopeMode: data.scopeMode as ScopeMode,
        scopeUnitId:
          typeof data.scopeUnitId === 'string' && data.scopeUnitId.length > 0
            ? data.scopeUnitId
            : null,
        provinceIds: Array.isArray(data.provinceIds)
          ? (data.provinceIds.map(String) as ProvinceId[])
          : [],
        expiraEm: expiraIso,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `activation_codes/${tokenHash}`, services.auth);
    }
  },

  async activateAccountWithToken(
    input: ActivateAccountWithTokenInput
  ): Promise<{ uid: string; email: string | null; emailVerified: boolean }> {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const preview = await this.verifyActivationTokenByRaw(input.rawToken);
    const unit = await fetchUnitSnapshot(services.db, preview.unidadeId);
    if (!unit) {
      throw new Error('A unidade vinculada ao token já não existe.');
    }

    const cred = await createUserWithEmailAndPassword(
      services.auth,
      input.email.trim().toLowerCase(),
      input.password
    );
    const uid = cred.user.uid;
    const unidadeAncestorIds = buildUnitAncestorChain(unit);
    const batch = writeBatch(services.db);

    try {
      const boundUnitCode = preview.unitCode || unit.unitCode || undefined;
      const operationalAlias = getPersonnelOperationalCodename(uid);
      batch.set(doc(services.db, 'users', uid), {
        uid,
        nome: operationalAlias,
        email: input.email.trim().toLowerCase(),
        role: preview.role,
        unidadeId: preview.unidadeId,
        ...(boundUnitCode ? { unitCode: boundUnitCode } : {}),
        ...(preview.centralIdentityRef ? { centralIdentityRef: preview.centralIdentityRef } : {}),
        scopeType: preview.scopeType,
        scopeMode: preview.scopeMode,
        scopeUnitId: preview.scopeUnitId,
        provinceIds: preview.provinceIds,
        unidadeAncestorIds,
        estado: 'Ativo',
        status: 'Ativo',
        activationTokenHash: preview.tokenHash,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(services.db, 'activation_codes', preview.tokenHash), {
        used: true,
        usedByUid: uid,
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(services.db, 'activation_code_registry', preview.tokenHash), {
        used: true,
        usedByUid: uid,
        updatedAt: serverTimestamp(),
      });

      appendAuditToBatch(services.db, batch, {
        acao: 'TOKEN_CONSUME',
        entidade: 'activation_codes',
        entidadeId: preview.tokenHash,
        unidadeId: preview.unidadeId,
        provinceId: unit.provinceId,
        unidadeAncestorIds,
        canViewPii: false,
        actor: {
          uid,
          nome: operationalAlias,
          email: input.email.trim().toLowerCase(),
          role: preview.role,
          rawRole: preview.role,
          isLegacyCompat: false,
          unidadeId: preview.unidadeId,
          scopeType: preview.scopeType,
          scopeMode: preview.scopeMode,
          scopeUnitId: preview.scopeUnitId,
          provinceIds: preview.provinceIds,
        },
        resumo: `Conta activada por token único (${preview.tokenHash.slice(0, 8).toUpperCase()} · [${boundUnitCode || unit.codigo}]).`,
      });

      await batch.commit();
      await sendEmailVerification(cred.user);

      return {
        uid,
        email: cred.user.email,
        emailVerified: cred.user.emailVerified,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`, services.auth);
    }
  },

  async lookupCentralIdentity(
    targetUid: string,
    motivo: string,
    actor: ActorContext
  ): Promise<CentralIdentityLookupResult> {
    assertNationalAdminOnline(actor, 'Consulta ao Dicionário Central de Identidade');
    const cleanUid = targetUid.trim();
    const cleanMotivo = motivo.trim();
    if (!cleanUid) {
      throw new Error('Informe o UID do utilizador a consultar.');
    }
    if (cleanMotivo.length < 8) {
      throw new Error('Motivo/justificação obrigatória com pelo menos 8 caracteres.');
    }

    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    // Gravação auditada obrigatória ANTES da leitura do dicionário
    const auditBatch = writeBatch(services.db);
    let auditLogId = '';
    try {
      auditLogId = appendAuditToBatch(services.db, auditBatch, {
        acao: 'DIRECTORY_ACCESS',
        entidade: 'central_identity_directory',
        entidadeId: cleanUid,
        unidadeId: actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Consulta Dicionário Central UID=${cleanUid} · Motivo: ${cleanMotivo.slice(0, 180)}`,
      });
      await auditBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `audit_logs/${auditLogId}`, services.auth);
    }

    try {
      const snap = await getDocFromServer(
        doc(services.db, 'central_identity_directory', cleanUid)
      );
      if (!snap.exists()) {
        return {
          entry: null,
          auditLogId,
          checkedAt: new Date().toISOString(),
        };
      }
      const d = snap.data();
      const entry: CentralIdentityDirectoryEntry = {
        uid: snap.id,
        nomeCivil: String(d.nomeCivil ?? ''),
        numeroNip: String(d.numeroNip ?? ''),
        unidadeId: String(d.unidadeId ?? ''),
        role: d.role as RoleCode,
        sessionAlias: String(d.sessionAlias ?? ''),
        updatedByUid: String(d.updatedByUid ?? ''),
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
      };
      return {
        entry,
        auditLogId,
        checkedAt: new Date().toISOString(),
      };
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.GET,
        `central_identity_directory/${cleanUid}`,
        services.auth
      );
    }
  },

  async upsertCentralIdentity(
    input: UpsertCentralIdentityInput,
    actor: ActorContext
  ): Promise<void> {
    assertNationalAdminOnline(actor, 'Actualização do Dicionário Central de Identidade');
    if (input.motivo.trim().length < 8) {
      throw new Error('Justificação auditável obrigatória (mín. 8 caracteres).');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const batch = writeBatch(services.db);
    try {
      const ref = doc(services.db, 'central_identity_directory', input.uid.trim());
      const existing = await getDoc(ref);
      const auditLogId = appendAuditToBatch(services.db, batch, {
        acao: 'DIRECTORY_UPSERT',
        entidade: 'central_identity_directory',
        entidadeId: input.uid.trim(),
        unidadeId: input.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId, input.unidadeId],
        actor,
        resumo: `Registo Dicionário Central UID=${input.uid.trim()} · Motivo: ${input.motivo.trim().slice(0, 160)}`,
      });

      const payload = {
        uid: input.uid.trim(),
        nomeCivil: input.nomeCivil.trim(),
        numeroNip: input.numeroNip.trim(),
        unidadeId: input.unidadeId,
        role: input.role,
        sessionAlias: input.sessionAlias.trim() || 'OP-PENDENTE',
        updatedByUid: actor.uid,
        lastAuditLogId: auditLogId,
        updatedAt: serverTimestamp(),
      };

      if (existing.exists()) {
        batch.update(ref, payload);
      } else {
        batch.set(ref, { ...payload, createdAt: serverTimestamp() });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `central_identity_directory/${input.uid}`,
        services.auth
      );
    }
  },

  subscribePublicKeys(cb: SnapshotCallbacks<CredentialPublicKeyRecord>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }
    const q = query(collection(services.db, 'credential_keys'), orderBy('createdAt', 'desc'));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const items = snap.docs.map((d) =>
          mapPublicKeyRecord(d.id, d.data(), extractSyncMetadata(d))
        );
        writeOfflineZeroTrustCache({ publicKeys: items });
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'credential_keys', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async publishCredentialPublicKey(
    record: Omit<CredentialPublicKeyRecord, 'createdAt' | 'updatedAt' | 'syncMeta'>,
    actor: ActorContext
  ): Promise<void> {
    assertNationalAdminOnline(actor, 'Publicação de chave pública de credenciais');
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const batch = writeBatch(services.db);
    try {
      const ref = doc(services.db, 'credential_keys', record.keyVersion);
      const existing = await getDoc(ref);
      const auditLogId = appendAuditToBatch(services.db, batch, {
        acao: 'CREDENTIAL_KEY_PUBLISH',
        entidade: 'credential_keys',
        entidadeId: record.keyVersion,
        unidadeId: actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Chave pública ECDSA P-256 ${record.keyVersion} (${record.active ? 'Ativa' : 'Inativa'}).`,
      });

      const payload = {
        keyVersion: record.keyVersion,
        algorithm: 'ECDSA_P256_SHA256',
        jwk: record.jwk,
        active: record.active,
        createdByUid: actor.uid,
        lastAuditLogId: auditLogId,
        updatedAt: serverTimestamp(),
      };
      if (existing.exists()) {
        batch.update(ref, payload);
      } else {
        batch.set(ref, { ...payload, createdAt: serverTimestamp() });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `credential_keys/${record.keyVersion}`,
        services.auth
      );
    }
  },

  subscribeRevocations(cb: SnapshotCallbacks<RevocationListEntry>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }
    const q = query(collection(services.db, 'revocation_list'), orderBy('revokedAt', 'desc'));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const items = snap.docs.map((d) =>
          mapRevocationEntry(d.id, d.data(), extractSyncMetadata(d))
        );
        const fromServer = !snap.metadata.fromCache;
        writeOfflineZeroTrustCache({
          revocations: items,
          ...(fromServer ? { lastRevocationSyncAt: new Date().toISOString() } : {}),
        });
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'revocation_list', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async revokeCredential(
    input: { credentialId: string; reason: string; unitId: string },
    actor: ActorContext
  ): Promise<void> {
    assertNationalAdminOnline(actor, 'Revogação de credencial de porte');
    if (input.reason.trim().length < 4) {
      throw new Error('Informe o motivo da revogação da credencial.');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const cleanId = input.credentialId.trim();
    const batch = writeBatch(services.db);
    try {
      const ref = doc(services.db, 'revocation_list', cleanId);
      const existing = await getDoc(ref);
      const auditLogId = appendAuditToBatch(services.db, batch, {
        acao: 'CREDENTIAL_REVOKE',
        entidade: 'revocation_list',
        entidadeId: cleanId,
        unidadeId: input.unitId || actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId, input.unitId || actor.unidadeId],
        actor,
        resumo: `Credencial ${cleanId} revogada: ${input.reason.trim().slice(0, 140)}`,
      });

      const payload = {
        credentialId: cleanId,
        revoked: true,
        reason: input.reason.trim(),
        unitId: input.unitId || actor.unidadeId,
        revokedByUid: actor.uid,
        lastAuditLogId: auditLogId,
        revokedAt: serverTimestamp(),
      };
      if (existing.exists()) {
        batch.update(ref, payload);
      } else {
        batch.set(ref, payload);
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `revocation_list/${cleanId}`, services.auth);
    }
  },

  async getRevocationConfig(): Promise<RevocationConfig> {
    const services = getFirebaseServices();
    if (!services) return DEFAULT_CONFIG;
    try {
      const snap = await getDoc(doc(services.db, 'credential_config', 'global'));
      if (!snap.exists()) return DEFAULT_CONFIG;
      const d = snap.data();
      const cfg: RevocationConfig = {
        id: 'global',
        standardMaxAgeHours: Number(d.standardMaxAgeHours ?? 24),
        remoteMaxAgeHours: Number(d.remoteMaxAgeHours ?? 72),
        updatedByUid: String(d.updatedByUid ?? 'system'),
        updatedAt: timestampToIso(d.updatedAt),
      };
      writeOfflineZeroTrustCache({ config: cfg });
      return cfg;
    } catch {
      return DEFAULT_CONFIG;
    }
  },

  subscribeRevocationConfig(cb: (config: RevocationConfig) => void) {
    const services = getFirebaseServices();
    if (!services) {
      cb(DEFAULT_CONFIG);
      return () => {};
    }
    return onSnapshot(
      doc(services.db, 'credential_config', 'global'),
      { includeMetadataChanges: true },
      (snap) => {
        if (!snap.exists()) {
          cb(DEFAULT_CONFIG);
          return;
        }
        const d = snap.data();
        const cfg: RevocationConfig = {
          id: 'global',
          standardMaxAgeHours: Number(d.standardMaxAgeHours ?? 24),
          remoteMaxAgeHours: Number(d.remoteMaxAgeHours ?? 72),
          updatedByUid: String(d.updatedByUid ?? 'system'),
          updatedAt: timestampToIso(d.updatedAt),
          syncMeta: {
            hasPendingWrites: snap.metadata.hasPendingWrites,
            fromCache: snap.metadata.fromCache,
            syncStatus: snap.metadata.hasPendingWrites ? 'Pendente' : 'Confirmado',
          },
        };
        writeOfflineZeroTrustCache({ config: cfg });
        cb(cfg);
      },
      () => {
        cb(DEFAULT_CONFIG);
      }
    );
  },

  async updateRevocationConfig(
    input: { standardMaxAgeHours: number; remoteMaxAgeHours: number },
    actor: ActorContext
  ): Promise<void> {
    assertNationalAdminOnline(actor, 'Configuração de tolerância offline de revogação');
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const standard = Math.max(1, Math.min(72, Math.round(input.standardMaxAgeHours)));
    const remote = Math.max(standard, Math.min(168, Math.round(input.remoteMaxAgeHours)));
    const batch = writeBatch(services.db);
    try {
      const ref = doc(services.db, 'credential_config', 'global');
      const existing = await getDoc(ref);
      const auditLogId = appendAuditToBatch(services.db, batch, {
        acao: 'CREDENTIAL_CONFIG_UPDATE',
        entidade: 'credential_keys',
        entidadeId: 'global',
        unidadeId: actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Janela offline revogações: padrão ${standard}h · unidades remotas ${remote}h.`,
      });

      const payload = {
        id: 'global',
        standardMaxAgeHours: standard,
        remoteMaxAgeHours: remote,
        updatedByUid: actor.uid,
        lastAuditLogId: auditLogId,
        updatedAt: serverTimestamp(),
      };
      if (existing.exists()) {
        batch.update(ref, payload);
      } else {
        batch.set(ref, payload);
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'credential_config/global', services.auth);
    }
  },

  subscribeDevicesForUid(uid: string, cb: SnapshotCallbacks<TrustedDevice>) {
    const services = getFirebaseServices();
    if (!services || !uid) {
      cb.onData([]);
      return () => {};
    }
    const q = query(collection(services.db, 'trusted_devices'), where('uid', '==', uid));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const items = snap.docs
          .map((d) => mapTrustedDevice(d.id, d.data(), extractSyncMetadata(d)))
          .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
        cb.onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'trusted_devices', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  subscribeAllDevices(cb: SnapshotCallbacks<TrustedDevice>) {
    const services = getFirebaseServices();
    if (!services) {
      cb.onData([]);
      return () => {};
    }
    const q = query(collection(services.db, 'trusted_devices'), orderBy('lastSeen', 'desc'));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        cb.onData(snap.docs.map((d) => mapTrustedDevice(d.id, d.data(), extractSyncMetadata(d))));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'trusted_devices', services.auth);
        } catch (wrapped) {
          cb.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  },

  async registerOrHeartbeatDevice(
    input: RegisterTrustedDeviceInput,
    actor?: ActorContext
  ): Promise<TrustedDevice> {
    const services = getFirebaseServices();
    if (!services) {
      throw new Error('Firebase não configurado.');
    }

    const ref = doc(services.db, 'trusted_devices', input.deviceId);
    const snap = await getDocFromServer(ref);
    if (snap.exists()) {
      const existing = mapTrustedDevice(snap.id, snap.data(), {
        hasPendingWrites: snap.metadata.hasPendingWrites,
        fromCache: snap.metadata.fromCache,
        syncStatus: snap.metadata.hasPendingWrites ? 'Pendente' : 'Confirmado',
      });
      if (existing.status === 'REVOKED') {
        return existing;
      }
      const batch = writeBatch(services.db);
      batch.update(ref, {
        label: input.label,
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return {
        ...existing,
        label: input.label,
        lastSeen: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    // Novo dispositivo: verifica limite por utilizador
    const maxDevices = input.maxActiveDevices ?? MAX_ACTIVE_TRUSTED_DEVICES_PER_USER;
    const activeQuery = query(
      collection(services.db, 'trusted_devices'),
      where('uid', '==', input.uid),
      where('status', '==', 'ACTIVE')
    );
    const activeSnap = await getDocs(activeQuery);
    if (activeSnap.size >= maxDevices) {
      throw new Error(
        `Limite de dispositivos confiáveis atingido (${activeSnap.size}/${maxDevices}). Revogue um terminal antigo antes de registar este dispositivo.`
      );
    }

    const batch = writeBatch(services.db);
    try {
      batch.set(ref, {
        deviceId: input.deviceId,
        uid: input.uid,
        label: input.label,
        publicKeyFingerprint: input.publicKeyFingerprint,
        publicKeyJwk: input.publicKeyJwk,
        status: 'ACTIVE',
        revokedReason: null,
        lastSeen: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (actor) {
        appendAuditToBatch(services.db, batch, {
          acao: 'DEVICE_REGISTER',
          entidade: 'trusted_devices',
          entidadeId: input.deviceId,
          unidadeId: actor.unidadeId,
          provinceId: actor.provinceIds[0] ?? 'luanda',
          unidadeAncestorIds: [actor.unidadeId],
          actor,
          resumo: `Dispositivo registado: ${input.label} (${input.publicKeyFingerprint}).`,
        });
      }
      await batch.commit();
      const nowIso = new Date().toISOString();
      return {
        deviceId: input.deviceId,
        uid: input.uid,
        label: input.label,
        publicKeyFingerprint: input.publicKeyFingerprint,
        publicKeyJwk: input.publicKeyJwk,
        status: 'ACTIVE',
        revokedReason: null,
        lastSeen: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
        syncMeta: { hasPendingWrites: false, fromCache: false, syncStatus: 'Confirmado' },
      };
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `trusted_devices/${input.deviceId}`,
        services.auth
      );
    }
  },

  async revokeDevice(deviceId: string, reason: string, actor: ActorContext): Promise<void> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Revogação de dispositivo requer ligação activa ao servidor.');
    }
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase não configurado.');

    const cleanReason = reason.trim() || 'Revogação administrativa';
    const ref = doc(services.db, 'trusted_devices', deviceId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error('Dispositivo não encontrado.');
    }
    const targetUid = String(snap.data().uid ?? '');
    if (actor.role !== 'ADMIN_NACIONAL' && targetUid !== actor.uid) {
      throw new Error('Apenas o próprio utilizador ou o Administrador Nacional pode revogar este dispositivo.');
    }

    const batch = writeBatch(services.db);
    try {
      batch.update(ref, {
        status: 'REVOKED',
        revokedReason: cleanReason,
        updatedAt: serverTimestamp(),
      });
      appendAuditToBatch(services.db, batch, {
        acao: 'DEVICE_REVOKE',
        entidade: 'trusted_devices',
        entidadeId: deviceId,
        unidadeId: actor.unidadeId,
        provinceId: actor.provinceIds[0] ?? 'luanda',
        unidadeAncestorIds: [actor.unidadeId],
        actor,
        resumo: `Dispositivo ${deviceId} (UID ${targetUid}) revogado: ${cleanReason.slice(0, 140)}`,
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `trusted_devices/${deviceId}`, services.auth);
    }
  },
};
