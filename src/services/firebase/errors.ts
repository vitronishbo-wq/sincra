import type { Auth } from 'firebase/auth';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  authInstance?: Auth | null
): FirestoreErrorInfo {
  const user = authInstance?.currentUser ?? null;
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  authInstance?: Auth | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path, authInstance);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatReadableSyncError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    const msg = parsed.error ?? raw;
    if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
      return `Permissão negada em "${parsed.path ?? 'recurso'}". Verifique o perfil, unidade e verificação de email.`;
    }
    if (msg.includes('unavailable') || msg.includes('offline')) {
      return 'Sem ligação ao servidor Firebase. Alterações compatíveis permanecem em fila local.';
    }
    return `Erro de sincronização (${parsed.operationType ?? 'operação'}): ${msg}`;
  } catch {
    if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
      return 'Permissão negada pelo servidor. Verifique o perfil e unidade autorizada.';
    }
    if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
      return 'Credenciais inválidas ou conta inexistente. No primeiro acesso, utilize "Setup Inicial (1.º Admin)".';
    }
    if (raw.includes('auth/operation-not-allowed')) {
      return 'Método Email/Password desativado na Consola Firebase (Authentication → Sign-in method).';
    }
    if (raw.includes('auth/network-request-failed')) {
      return 'Falha de rede ao contactar Firebase Auth.';
    }
    if (raw.includes('auth/email-already-in-use')) {
      return 'Este endereço de email já se encontra registado.';
    }
    if (raw.includes('auth/weak-password')) {
      return 'A palavra-passe deve conter pelo menos 6 caracteres.';
    }
    if (raw.includes('auth/too-many-requests')) {
      return 'Demasiadas tentativas falhadas. Aguarde alguns minutos.';
    }
    return raw;
  }
}
