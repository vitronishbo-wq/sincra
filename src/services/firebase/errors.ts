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

const RECENT_LOG_CACHE = new Map<string, number>();
const LOG_DEDUP_WINDOW_MS = 10_000;

export function logFirestoreErrorOnce(error: unknown): void {
  const raw = error instanceof Error ? error.message : String(error);
  let key = raw;
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    key = `${parsed.operationType ?? 'op'}:${parsed.path ?? 'root'}:${parsed.error ?? raw}`;
  } catch {
    // usa raw como chave
  }
  const now = Date.now();
  const prev = RECENT_LOG_CACHE.get(key) ?? 0;
  if (now - prev < LOG_DEDUP_WINDOW_MS) {
    return;
  }
  RECENT_LOG_CACHE.set(key, now);
  if (RECENT_LOG_CACHE.size > 100) {
    const oldestKey = RECENT_LOG_CACHE.keys().next().value;
    if (oldestKey) RECENT_LOG_CACHE.delete(oldestKey);
  }
  console.error('Firestore Error: ', raw);
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  authInstance?: Auth | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path, authInstance);
  throw new Error(JSON.stringify(errInfo));
}

const RESOURCE_DISPLAY_LABELS: Record<string, string> = {
  inventory: 'Inventário',
  movements: 'Movimentações',
  personnel: 'Responsáveis',
  users: 'Utilizadores',
  units: 'Unidades Orgânicas',
  provinces: 'Províncias',
  municipalities: 'Municípios',
  communes: 'Comunas',
  security_policies: 'Políticas Sectoriais',
  incidents: 'Ocorrências',
  incident_routings: 'Encaminhamento de Ocorrências',
  audit_logs: 'Auditoria',
  pii_records: 'Dados Protegidos (PII)',
  central_identity_directory: 'Directório Central de Identidade',
  activation_codes: 'Códigos de Activação',
  credential_keys: 'Chaves de Credenciais',
  revocation_list: 'Lista de Revogação',
  credential_config: 'Configuração de Credenciais',
  trusted_devices: 'Dispositivos Confiáveis',
  territorial_catalog_logs: 'Registo do Catálogo Territorial',
  unit_code_registry: 'Registo de Códigos Orgânicos',
};

function formatHumanResourceLabel(path: string | null | undefined): string {
  if (!path) return 'recurso autorizado';
  const rootSegment = path.replace(/^\/+/, '').split('/')[0]?.trim() ?? '';
  if (!rootSegment) return 'recurso autorizado';
  return RESOURCE_DISPLAY_LABELS[rootSegment] ?? 'módulo solicitado';
}

export function formatReadableSyncError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    const msg = parsed.error ?? raw;
    if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
      const label = formatHumanResourceLabel(parsed.path);
      return `Acesso restringido em "${label}". Verifique o perfil, unidade atribuída e estado da conta.`;
    }
    if (msg.includes('unavailable') || msg.includes('offline')) {
      return 'Sem ligação ao servidor Firebase. Alterações compatíveis permanecem em fila local.';
    }
    return `Erro de sincronização (${parsed.operationType ?? 'operação'}): ${msg}`;
  } catch {
    if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
      return 'Acesso restringido pelo servidor. Verifique o perfil, unidade autorizada e estado da conta.';
    }
    if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
      return 'Credenciais inválidas ou conta inexistente. Verifique o email e a palavra-passe institucionais.';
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
