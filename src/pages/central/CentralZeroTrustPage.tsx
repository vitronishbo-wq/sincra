import {
  Check,
  Copy,
  KeyRound,
  Lock,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { UnitInlinePicker } from '../../components/UnitInlinePicker';
import { getRepositories } from '../../services/repositories';
import {
  getCentralSessionSigningKey,
  listCentralSessionSigningKeyVersions,
  storeCentralSessionSigningKey,
} from '../../services/security/localDeviceIdentity';
import { encodeQrMatrix } from '../../services/security/miniQrSvg';
import {
  buildOpaqueReference,
  exportPublicKeyJwk,
  generateEcdsaP256KeyPair,
  signCarryCredential,
} from '../../services/security/webCrypto';
import {
  CARRY_CREDENTIAL_PURPOSES,
  CARRY_CREDENTIAL_PURPOSE_LABELS,
  ROLE_LABELS,
  USER_ROLES,
  type ActivationCodeRegistryItem,
  type ActorContext,
  type Asset,
  type CarryCredentialPurpose,
  type CentralIdentityLookupResult,
  type CredentialPublicKeyRecord,
  type IssuedActivationCodeResult,
  type Municipality,
  type Province,
  type ProvinceId,
  type RevocationConfig,
  type RevocationListEntry,
  type RoleCode,
  type SignedCarryCredential,
  type TrustedDevice,
  type Unit,
} from '../../types';
import { defaultScopeForRole } from '../../utils/permissions';
import { formatUnitOptionLabel } from '../../utils/unitCode';

interface CentralZeroTrustPageProps {
  actor: ActorContext;
  units: Unit[];
  provinces: Province[];
  municipalities?: Municipality[];
  assets: Asset[];
  credentialPublicKeys: CredentialPublicKeyRecord[];
  revocationList: RevocationListEntry[];
  revocationConfig: RevocationConfig;
  isOnline?: boolean;
  onError: (err: unknown) => void;
}

type ZeroTrustTab = 'tokens' | 'directory' | 'credentials' | 'devices';

function QrSvgDisplay({ text }: { text: string }) {
  const matrix = useMemo(() => encodeQrMatrix(text), [text]);
  if (!matrix) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
        Payload excede capacidade QR compacta; utilize o token textual abaixo.
      </div>
    );
  }
  const n = matrix.length;
  const pad = 2;
  const viewSize = n + pad * 2;
  return (
    <svg
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      role="img"
      aria-label="Código QR da credencial de porte assinada"
      className="h-44 w-44 rounded-lg border border-slate-200 bg-white p-1"
      shapeRendering="crispEdges"
    >
      <rect width={viewSize} height={viewSize} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect key={`${r}-${c}`} x={c + pad} y={r + pad} width={1} height={1} fill="#0B1A33" />
          ) : null
        )
      )}
    </svg>
  );
}

export function CentralZeroTrustPage({
  actor,
  units,
  provinces,
  municipalities,
  assets,
  credentialPublicKeys,
  revocationList,
  revocationConfig,
  isOnline,
  onError,
}: CentralZeroTrustPageProps) {
  const repos = getRepositories();
  const [tab, setTab] = useState<ZeroTrustTab>('tokens');

  // --- Tokens de Activação ---
  const [registry, setRegistry] = useState<ActivationCodeRegistryItem[]>([]);
  const [targetLabel, setTargetLabel] = useState('');
  const [tokUnitId, setTokUnitId] = useState(units[0]?.id ?? actor.unidadeId);
  const [tokRole, setTokRole] = useState<RoleCode>('OPERADOR');
  const [tokExpiresHours, setTokExpiresHours] = useState(24);
  const [tokProvinceIds, setTokProvinceIds] = useState<ProvinceId[]>([]);
  const [issuingToken, setIssuingToken] = useState(false);
  const [onceTokenResult, setOnceTokenResult] = useState<IssuedActivationCodeResult | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  // --- Dicionário Central ---
  const [lookupUid, setLookupUid] = useState('');
  const [lookupMotivo, setLookupMotivo] = useState('');
  const [lookupResult, setLookupResult] = useState<CentralIdentityLookupResult | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [dirUid, setDirUid] = useState('');
  const [dirNomeCivil, setDirNomeCivil] = useState('');
  const [dirNip, setDirNip] = useState('');
  const [dirUnitId, setDirUnitId] = useState(units[0]?.id ?? actor.unidadeId);
  const [dirRole, setDirRole] = useState<RoleCode>('OPERADOR');
  const [dirAlias, setDirAlias] = useState('');
  const [dirMotivo, setDirMotivo] = useState('');
  const [savingDir, setSavingDir] = useState(false);

  // --- Credenciais Offline & Revogação ---
  const [sessionKeyVersions, setSessionKeyVersions] = useState<string[]>([]);
  const [selectedKeyVersion, setSelectedKeyVersion] = useState('');
  const [generatingKey, setGeneratingKey] = useState(false);
  const [stdMaxHours, setStdMaxHours] = useState(revocationConfig.standardMaxAgeHours);
  const [remMaxHours, setRemMaxHours] = useState(revocationConfig.remoteMaxAgeHours);
  const [savingConfig, setSavingConfig] = useState(false);
  const [credAssetId, setCredAssetId] = useState(assets[0]?.id ?? '');
  const [credHolderSeed, setCredHolderSeed] = useState('');
  const [credUnitId, setCredUnitId] = useState(units[0]?.id ?? actor.unidadeId);
  const [credPurpose, setCredPurpose] = useState<CarryCredentialPurpose>('PORTE_SERVICO');
  const [credValidDays, setCredValidDays] = useState(30);
  const [signedCredential, setSignedCredential] = useState<SignedCarryCredential | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);
  const [revokeCredId, setRevokeCredId] = useState('');
  const [revokeCredReason, setRevokeCredReason] = useState('');
  const [revokeCredUnitId, setRevokeCredUnitId] = useState(units[0]?.id ?? actor.unidadeId);
  const [revokingCred, setRevokingCred] = useState(false);

  // --- Dispositivos Confiáveis ---
  const [devices, setDevices] = useState<TrustedDevice[]>([]);
  const [deviceFilterUid, setDeviceFilterUid] = useState('');
  const [revokingDeviceId, setRevokingDeviceId] = useState<string | null>(null);

  useEffect(() => {
    setStdMaxHours(revocationConfig.standardMaxAgeHours);
    setRemMaxHours(revocationConfig.remoteMaxAgeHours);
  }, [revocationConfig.remoteMaxAgeHours, revocationConfig.standardMaxAgeHours]);

  useEffect(() => {
    void listCentralSessionSigningKeyVersions().then((versions) => {
      setSessionKeyVersions(versions);
      if (versions.length > 0 && !selectedKeyVersion) {
        setSelectedKeyVersion(versions[0]);
      }
    });
  }, [selectedKeyVersion]);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    const unsubReg = repos.zeroTrust.subscribeActivationRegistry({
      onData: setRegistry,
      onError: (err) => onErrorRef.current(err),
    });
    const unsubDev = repos.zeroTrust.subscribeAllDevices({
      onData: setDevices,
      onError: (err) => onErrorRef.current(err),
    });
    return () => {
      unsubReg();
      unsubDev();
    };
  }, [repos]);

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  useEffect(() => {
    const unit = unitMap.get(tokUnitId);
    if (unit && tokProvinceIds.length === 0) {
      setTokProvinceIds([unit.provinceId]);
    }
  }, [tokProvinceIds.length, tokUnitId, unitMap]);

  const handleIssueToken = async (e: FormEvent) => {
    e.preventDefault();
    setIssuingToken(true);
    try {
      const defScope = defaultScopeForRole(tokRole);
      const selectedTokUnit = unitMap.get(tokUnitId);
      const unitProv = selectedTokUnit?.provinceId ?? 'luanda';
      const issued = await repos.zeroTrust.issueActivationCode(
        {
          targetLabel,
          unidadeId: tokUnitId,
          ...(selectedTokUnit?.unitCode ? { unitCode: selectedTokUnit.unitCode } : {}),
          role: tokRole,
          scopeType: defScope.scopeType,
          scopeMode: defScope.scopeMode,
          scopeUnitId: defScope.scopeMode === 'NATIONAL' ? null : tokUnitId,
          provinceIds:
            defScope.scopeMode === 'NATIONAL'
              ? []
              : tokProvinceIds.length > 0
                ? tokProvinceIds
                : [unitProv],
          expiresInHours: tokExpiresHours,
        },
        actor
      );
      setOnceTokenResult(issued);
      setCopiedToken(false);
      setTargetLabel('');
    } catch (err) {
      onError(err);
    } finally {
      setIssuingToken(false);
    }
  };

  const handleRevokeToken = async (tokenHash: string) => {
    try {
      await repos.zeroTrust.revokeActivationCode(tokenHash, actor);
    } catch (err) {
      onError(err);
    }
  };

  const handleLookupDirectory = async (e: FormEvent) => {
    e.preventDefault();
    setLookingUp(true);
    try {
      const res = await repos.zeroTrust.lookupCentralIdentity(lookupUid, lookupMotivo, actor);
      setLookupResult(res);
    } catch (err) {
      onError(err);
    } finally {
      setLookingUp(false);
    }
  };

  const handleSaveDirectory = async (e: FormEvent) => {
    e.preventDefault();
    setSavingDir(true);
    try {
      await repos.zeroTrust.upsertCentralIdentity(
        {
          uid: dirUid,
          nomeCivil: dirNomeCivil,
          numeroNip: dirNip,
          unidadeId: dirUnitId,
          role: dirRole,
          sessionAlias: dirAlias,
          motivo: dirMotivo,
        },
        actor
      );
      setDirMotivo('');
    } catch (err) {
      onError(err);
    } finally {
      setSavingDir(false);
    }
  };

  const handleGenerateSigningKey = async () => {
    setGeneratingKey(true);
    try {
      const keyVersion = `kv_${Date.now().toString(36)}`;
      const pair = await generateEcdsaP256KeyPair({ extractable: false });
      const jwk = await exportPublicKeyJwk(pair.publicKey);
      await storeCentralSessionSigningKey(keyVersion, pair.privateKey, jwk);
      await repos.zeroTrust.publishCredentialPublicKey(
        {
          keyVersion,
          algorithm: 'ECDSA_P256_SHA256',
          jwk,
          active: true,
          createdByUid: actor.uid,
        },
        actor
      );
      const versions = await listCentralSessionSigningKeyVersions();
      setSessionKeyVersions(versions);
      setSelectedKeyVersion(keyVersion);
    } catch (err) {
      onError(err);
    } finally {
      setGeneratingKey(false);
    }
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await repos.zeroTrust.updateRevocationConfig(
        { standardMaxAgeHours: stdMaxHours, remoteMaxAgeHours: remMaxHours },
        actor
      );
    } catch (err) {
      onError(err);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSignCarryCredential = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const keyEntry = await getCentralSessionSigningKey(selectedKeyVersion);
      if (!keyEntry) {
        throw new Error(
          'Gere ou seleccione uma chave privada ECDSA P-256 na sessão actual do ADMIN_NACIONAL.'
        );
      }
      const asset = assets.find((a) => a.id === credAssetId);
      const weaponRef = await buildOpaqueReference(
        'ARM',
        asset ? `${asset.id}:${asset.numeroSerie}` : credAssetId || 'PATRIMONIO'
      );
      const holderRef = await buildOpaqueReference('PRT', credHolderSeed || actor.uid);
      const now = new Date();
      const expires = new Date(now.getTime() + Math.max(1, credValidDays) * 86_400_000);
      const credentialId = `CRED-${Date.now().toString(36).toUpperCase()}-${Math.random()
        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`;

      const signed = await signCarryCredential(
        {
          credentialId,
          weaponRef,
          holderRef,
          unitId: credUnitId,
          issuedAt: now.toISOString(),
          expiresAt: expires.toISOString(),
          keyVersion: keyEntry.keyVersion,
          purpose: credPurpose,
        },
        keyEntry.privateKey
      );
      setSignedCredential(signed);
      setRevokeCredId(credentialId);
      setCopiedCred(false);
    } catch (err) {
      onError(err);
    }
  };

  const handleRevokeCredential = async (e: FormEvent) => {
    e.preventDefault();
    setRevokingCred(true);
    try {
      await repos.zeroTrust.revokeCredential(
        {
          credentialId: revokeCredId,
          reason: revokeCredReason,
          unitId: revokeCredUnitId,
        },
        actor
      );
      setRevokeCredReason('');
    } catch (err) {
      onError(err);
    } finally {
      setRevokingCred(false);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    setRevokingDeviceId(deviceId);
    try {
      await repos.zeroTrust.revokeDevice(
        deviceId,
        'Revogação remota pelo Comando Central',
        actor
      );
    } catch (err) {
      onError(err);
    } finally {
      setRevokingDeviceId(null);
    }
  };

  const filteredDevices = useMemo(() => {
    const q = deviceFilterUid.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter(
      (d) =>
        d.uid.toLowerCase().includes(q) ||
        d.label.toLowerCase().includes(q) ||
        d.deviceId.toLowerCase().includes(q)
    );
  }, [deviceFilterUid, devices]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#13233D]">
            Zero Trust · Identidade, Credenciais Assinadas e Dispositivos
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Provisionamento sem enumeração, Dicionário Central auditado, assinatura ECDSA P-256
            offline e revogação remota de terminais.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex flex-wrap gap-1.5">
          {(
            [
              { id: 'tokens', label: 'Tokens Únicos', icon: KeyRound },
              { id: 'directory', label: 'Dicionário Central', icon: UserCheck },
              { id: 'credentials', label: 'Credenciais ECDSA', icon: QrCode },
              { id: 'devices', label: 'Dispositivos', icon: Smartphone },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#0B1A33] text-amber-200 border-[#0B1A33]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: TOKENS DE ACTIVACAO UNICOS */}
      {tab === 'tokens' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#13233D]">
                Emitir Token de Activação (160 bits)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                O código em claro é exibido uma única vez; o Firestore armazena apenas o hash
                SHA-256 sem listagem pública.
              </p>
            </div>

            {onceTokenResult && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-950">
                    Token Emitido (Exibição Única)
                  </span>
                  <button
                    type="button"
                    onClick={() => setOnceTokenResult(null)}
                    className="text-[11px] font-semibold text-amber-900 hover:underline"
                  >
                    Ocultar agora
                  </button>
                </div>
                <div className="rounded-lg border border-amber-200 bg-white px-3 py-2.5 font-mono text-xs font-bold text-[#13233D] break-all select-all">
                  {onceTokenResult.rawToken}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-amber-900">
                  <span className="font-mono">
                    Hash: {onceTokenResult.tokenHash.slice(0, 12).toUpperCase()}…
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(onceTokenResult.rawToken);
                      setCopiedToken(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-950 hover:bg-amber-100"
                  >
                    {copiedToken ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedToken ? 'Copiado' : 'Copiar Token'}
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={(e) => void handleIssueToken(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Identificador Operacional / Rótulo (sem PII civil)
                </label>
                <input
                  type="text"
                  required
                  value={targetLabel}
                  onChange={(e) => setTargetLabel(e.target.value)}
                  placeholder="Ex.: Posto Caála · Turno A"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Perfil</label>
                  <select
                    value={tokRole}
                    onChange={(e) => setTokRole(e.target.value as RoleCode)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Validade (Horas)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={tokExpiresHours}
                    onChange={(e) => setTokExpiresHours(Number(e.target.value) || 24)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Unidade Vinculada
                </label>
                <UnitInlinePicker
                  value={tokUnitId}
                  onChange={(nextId) => {
                    setTokUnitId(nextId);
                    const pId = unitMap.get(nextId)?.provinceId;
                    if (pId) setTokProvinceIds([pId]);
                  }}
                  units={units}
                  provinces={provinces}
                  municipalities={municipalities}
                  isOnline={isOnline}
                  ariaLabel="Unidade Vinculada"
                />
              </div>

              {defaultScopeForRole(tokRole).scopeMode !== 'NATIONAL' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Província de Competência
                  </label>
                  <select
                    value={tokProvinceIds[0] ?? unitMap.get(tokUnitId)?.provinceId ?? 'luanda'}
                    onChange={(e) => setTokProvinceIds([e.target.value as ProvinceId])}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {provinces.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="submit"
                disabled={issuingToken}
                className="w-full min-h-[44px] rounded-lg bg-[#0B1A33] hover:bg-[#13294B] text-sm font-semibold text-white disabled:opacity-50"
              >
                {issuingToken ? 'A gerar token criptográfico...' : 'Gerar Token de Uso Único'}
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#13233D]">
                Registo de Emissões (Hashes SHA-256)
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {registry.length} registo(s)
              </span>
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
                  <th className="py-2.5 px-3">Fingerprint</th>
                  <th className="py-2.5 px-3">Destinatário / Unidade</th>
                  <th className="py-2.5 px-3">Perfil</th>
                  <th className="py-2.5 px-3">Expira</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-3 text-right">Acção</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {registry.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Nenhum token de activação emitido nesta sessão/base.
                    </td>
                  </tr>
                ) : (
                  registry.map((item) => {
                    const expired = Date.parse(item.expiraEm) <= Date.now();
                    const statusLabel = item.revoked
                      ? 'Revogado'
                      : item.used
                        ? 'Consumido'
                        : expired
                          ? 'Expirado'
                          : 'Activo';
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#13233D]">
                          {item.tokenFingerprint}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[#13233D]">{item.targetLabel}</div>
                          <div className="text-[11px] text-slate-500">
                            {unitMap.get(item.unidadeId)
                              ? formatUnitOptionLabel(unitMap.get(item.unidadeId)!)
                              : item.unitCode
                                ? `[${item.unitCode}] — ${item.unidadeId}`
                                : item.unidadeId}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">{ROLE_LABELS[item.role]}</td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                          {new Date(item.expiraEm).toLocaleString('pt-AO')}
                        </td>
                        <td className="py-2.5 px-3 font-semibold">
                          <span
                            className={
                              statusLabel === 'Activo'
                                ? 'text-emerald-700'
                                : statusLabel === 'Consumido'
                                  ? 'text-slate-600'
                                  : 'text-rose-700'
                            }
                          >
                            {statusLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {!item.used && !item.revoked && !expired ? (
                            <button
                              type="button"
                              onClick={() => void handleRevokeToken(item.id)}
                              className="min-h-[34px] px-2.5 rounded border border-rose-200 text-rose-700 font-semibold hover:bg-rose-50"
                            >
                              Revogar
                            </button>
                          ) : (
                            <span className="text-slate-400 font-mono">
                              {item.usedByUid ? `UID:${item.usedByUid.slice(0, 8)}` : '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* TAB 2: DICIONARIO CENTRAL DE IDENTIDADE */}
      {tab === 'directory' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#13233D]">
                Consulta Pontual Auditada (/central_identity_directory)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Consultas em massa bloqueadas no servidor. Toda leitura exige UID exacto e motivo
                auditável gravado em <span className="font-mono">audit_logs</span>.
              </p>
            </div>

            <form onSubmit={(e) => void handleLookupDirectory(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  UID do Utilizador
                </label>
                <input
                  type="text"
                  required
                  value={lookupUid}
                  onChange={(e) => setLookupUid(e.target.value)}
                  placeholder="Ex.: dev_operador_esq1 ou UID Firebase"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Motivo / Justificação Obrigatória (mín. 8 caracteres)
                </label>
                <textarea
                  required
                  minLength={8}
                  rows={2}
                  value={lookupMotivo}
                  onChange={(e) => setLookupMotivo(e.target.value)}
                  placeholder="Ex.: Verificação de processo disciplinar n.º 2026/04"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={lookingUp}
                className="w-full min-h-[44px] rounded-lg bg-[#0B1A33] hover:bg-[#13294B] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                {lookingUp ? 'A auditar e consultar...' : 'Registar Motivo e Consultar'}
              </button>
            </form>

            {lookupResult && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                  <span>Auditoria: {lookupResult.auditLogId}</span>
                  <span>{new Date(lookupResult.checkedAt).toLocaleTimeString('pt-AO')}</span>
                </div>
                {lookupResult.entry ? (
                  <dl className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <dt className="text-slate-500">Nome Civil</dt>
                      <dd className="font-bold text-[#13233D]">{lookupResult.entry.nomeCivil}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">NIP / Matrícula</dt>
                      <dd className="font-mono font-bold text-[#13233D]">
                        {lookupResult.entry.numeroNip}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Pseudónimo Sessão</dt>
                      <dd className="font-mono text-slate-700">
                        {lookupResult.entry.sessionAlias}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Unidade</dt>
                      <dd className="text-slate-700">
                        {unitMap.get(lookupResult.entry.unidadeId)
                          ? formatUnitOptionLabel(unitMap.get(lookupResult.entry.unidadeId)!)
                          : lookupResult.entry.unidadeId}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <div className="text-amber-800 font-medium">
                    Nenhum registo civil/NIP encontrado para este UID (consulta auditada).
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#13233D]">
                Vincular Identidade Civil / NIP ao Dicionário Central
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Mantém o NIP e nome civil fora das colecções operacionais e logs públicos.
              </p>
            </div>
            <form onSubmit={(e) => void handleSaveDirectory(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">UID</label>
                  <input
                    type="text"
                    required
                    value={dirUid}
                    onChange={(e) => setDirUid(e.target.value)}
                    placeholder="UID do utilizador"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NIP</label>
                  <input
                    type="text"
                    required
                    value={dirNip}
                    onChange={(e) => setDirNip(e.target.value)}
                    placeholder="NIP-000000"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome Civil Completo
                </label>
                <input
                  type="text"
                  required
                  value={dirNomeCivil}
                  onChange={(e) => setDirNomeCivil(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unidade</label>
                  <UnitInlinePicker
                    value={dirUnitId}
                    onChange={setDirUnitId}
                    units={units}
                    provinces={provinces}
                    municipalities={municipalities}
                    isOnline={isOnline}
                    ariaLabel="Unidade do Dicionário Central"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pseudónimo Base
                  </label>
                  <input
                    type="text"
                    value={dirAlias}
                    onChange={(e) => setDirAlias(e.target.value)}
                    placeholder="OP-XXXX-XXXX"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Perfil</label>
                  <select
                    value={dirRole}
                    onChange={(e) => setDirRole(e.target.value as RoleCode)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Motivo da Gravação
                  </label>
                  <input
                    type="text"
                    required
                    minLength={8}
                    value={dirMotivo}
                    onChange={(e) => setDirMotivo(e.target.value)}
                    placeholder="Ex.: Cadastro inicial NIP"
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingDir}
                className="w-full min-h-[44px] rounded-lg border border-[#13294B] bg-white hover:bg-slate-50 text-sm font-semibold text-[#13294B] disabled:opacity-50"
              >
                {savingDir ? 'A gravar com auditoria...' : 'Guardar no Dicionário Central'}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* TAB 3: CREDENCIAIS ECDSA P-256 & REVOGACOES */}
      {tab === 'credentials' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#13233D]">
                  Chave Privada de Sessão (ECDSA P-256)
                </h3>
                <p className="text-xs text-slate-500">
                  Privada não-extraível na sessão central; apenas a JWK pública é sincronizada.
                </p>
              </div>
              <button
                type="button"
                disabled={generatingKey}
                onClick={() => void handleGenerateSigningKey()}
                className="min-h-[38px] px-3 rounded-lg bg-[#0B1A33] text-xs font-semibold text-white hover:bg-[#13294B] shrink-0 disabled:opacity-50"
              >
                {generatingKey ? 'A gerar...' : 'Nova Chave P-256'}
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
              <div className="font-semibold text-[#13233D]">
                Chaves Públicas Publicadas ({credentialPublicKeys.length})
              </div>
              {credentialPublicKeys.length === 0 ? (
                <div className="text-slate-500">Nenhuma chave pública publicada ainda.</div>
              ) : (
                <ul className="space-y-1 font-mono text-[11px]">
                  {credentialPublicKeys.map((k) => (
                    <li key={k.keyVersion} className="flex items-center justify-between">
                      <span>
                        {k.keyVersion} · {sessionKeyVersions.includes(k.keyVersion) ? 'Sessão Activa' : 'Só Verificação'}
                      </span>
                      <span className={k.active ? 'text-emerald-700' : 'text-slate-400'}>
                        {k.active ? 'ACTIVA' : 'INACTIVA'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <form onSubmit={(e) => void handleSaveConfig(e)} className="pt-2 border-t border-slate-200 space-y-2.5">
              <div className="text-xs font-bold text-[#13233D]">
                Limiares Offline da Lista de Revogações
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Padrão (Horas)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={72}
                    value={stdMaxHours}
                    onChange={(e) => setStdMaxHours(Number(e.target.value) || 24)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Unidades Remotas (Horas)
                  </label>
                  <input
                    type="number"
                    min={stdMaxHours}
                    max={168}
                    value={remMaxHours}
                    onChange={(e) => setRemMaxHours(Number(e.target.value) || 72)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingConfig}
                className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#13233D]"
              >
                {savingConfig ? 'A actualizar...' : 'Guardar Limiares (24h / 72h)'}
              </button>
            </form>

            <form onSubmit={(e) => void handleRevokeCredential(e)} className="pt-2 border-t border-slate-200 space-y-2.5">
              <div className="text-xs font-bold text-rose-800">
                Revogar Credencial Emitida
              </div>
              <input
                type="text"
                required
                value={revokeCredId}
                onChange={(e) => setRevokeCredId(e.target.value)}
                placeholder="ID da Credencial (CRED-...)"
                className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs font-mono"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  minLength={4}
                  value={revokeCredReason}
                  onChange={(e) => setRevokeCredReason(e.target.value)}
                  placeholder="Motivo da revogação"
                  className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs"
                />
                <UnitInlinePicker
                  value={revokeCredUnitId}
                  onChange={setRevokeCredUnitId}
                  units={units}
                  provinces={provinces}
                  municipalities={municipalities}
                  isOnline={isOnline}
                  ariaLabel="Unidade da Revogação"
                />
              </div>
              <button
                type="submit"
                disabled={revokingCred}
                className="w-full min-h-[38px] rounded-lg bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white"
              >
                {revokingCred ? 'A revogar...' : 'Publicar Revogação Compacta'}
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#13233D]">
                Emitir Credencial de Porte Verificável Offline
              </h3>
              <p className="text-xs text-slate-500">
                Payload mínimo opaco (sem NIP ou base nacional): weaponRef, holderRef, unitId,
                validade, keyVersion e finalidade.
              </p>
            </div>

            <form onSubmit={(e) => void handleSignCarryCredential(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chave de Assinatura Activa
                </label>
                <select
                  value={selectedKeyVersion}
                  onChange={(e) => setSelectedKeyVersion(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-xs font-mono bg-white"
                >
                  {sessionKeyVersions.length === 0 ? (
                    <option value="">Gere uma chave P-256 à esquerda</option>
                  ) : (
                    sessionKeyVersions.map((kv) => (
                      <option key={kv} value={kv}>
                        {kv}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Finalidade
                </label>
                <select
                  value={credPurpose}
                  onChange={(e) => setCredPurpose(e.target.value as CarryCredentialPurpose)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-xs bg-white"
                >
                  {CARRY_CREDENTIAL_PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {CARRY_CREDENTIAL_PURPOSE_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bem / Armamento (gera weaponRef opaco)
                </label>
                <select
                  value={credAssetId}
                  onChange={(e) => setCredAssetId(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-xs bg-white"
                >
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.numeroSerie} · {a.marca} {a.modelo}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Referência do Portador (UID / Alias opaco)
                </label>
                <input
                  type="text"
                  required
                  value={credHolderSeed}
                  onChange={(e) => setCredHolderSeed(e.target.value)}
                  placeholder="UID ou pseudónimo do agente"
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unidade</label>
                <UnitInlinePicker
                  value={credUnitId}
                  onChange={setCredUnitId}
                  units={units}
                  provinces={provinces}
                  municipalities={municipalities}
                  isOnline={isOnline}
                  ariaLabel="Unidade da Credencial"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Validade (Dias)
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={credValidDays}
                  onChange={(e) => setCredValidDays(Number(e.target.value) || 30)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={sessionKeyVersions.length === 0}
                  className="w-full min-h-[42px] rounded-lg bg-[#13294B] hover:bg-[#1B3966] text-xs font-semibold text-white disabled:opacity-50"
                >
                  Assinar Credencial ECDSA P-256
                </button>
              </div>
            </form>

            {signedCredential && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 flex flex-col sm:flex-row items-center gap-4">
                <QrSvgDisplay text={signedCredential.compactToken} />
                <div className="min-w-0 flex-1 space-y-2 text-xs">
                  <div className="font-bold text-[#13233D] flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    <span>{signedCredential.payload.credentialId}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[11px] font-mono text-slate-700">
                    <span>weaponRef: {signedCredential.payload.weaponRef}</span>
                    <span>holderRef: {signedCredential.payload.holderRef}</span>
                    <span>keyVersion: {signedCredential.payload.keyVersion}</span>
                    <span>exp: {new Date(signedCredential.payload.expiresAt).toLocaleDateString('pt-AO')}</span>
                  </div>
                  <div className="rounded border border-slate-200 bg-white p-2 font-mono text-[10px] break-all max-h-20 overflow-y-auto select-all">
                    {signedCredential.compactToken}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(signedCredential.compactToken);
                      setCopiedCred(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1A33] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {copiedCred ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCred ? 'Token Copiado' : 'Copiar Token Compacto'}
                  </button>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-[#13233D] mb-2">
                Revogações Activas ({revocationList.length})
              </div>
              {revocationList.length === 0 ? (
                <div className="text-xs text-slate-500">Sem credenciais revogadas.</div>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto text-xs">
                  {revocationList.map((r) => (
                    <div
                      key={r.credentialId}
                      className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-1.5"
                    >
                      <span className="font-mono font-semibold text-rose-900">
                        {r.credentialId}
                      </span>
                      <span className="text-rose-800 truncate max-w-[260px]">{r.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: DISPOSITIVOS CONFIAVEIS */}
      {tab === 'devices' && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#13233D]">
                Dispositivos Confiáveis Registados ({devices.length})
              </h3>
              <p className="text-xs text-slate-500">
                A revogação remota bloqueia o acesso na próxima sincronização sem apagar filas
                pendentes em <span className="font-mono">contingencyQueue</span>.
              </p>
            </div>
            <input
              type="search"
              value={deviceFilterUid}
              onChange={(e) => setDeviceFilterUid(e.target.value)}
              placeholder="Filtrar por UID ou etiqueta..."
              className="min-h-[38px] w-full sm:w-64 rounded-lg border border-slate-300 px-3 text-xs"
            />
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-[#13233D]">
                <th className="py-2.5 px-4">Terminal / Etiqueta</th>
                <th className="py-2.5 px-4">UID</th>
                <th className="py-2.5 px-4">Impressão Chave</th>
                <th className="py-2.5 px-4">Última Actividade</th>
                <th className="py-2.5 px-4">Estado</th>
                <th className="py-2.5 px-4 text-right">Acção</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Nenhum dispositivo confiável registado até ao momento.
                  </td>
                </tr>
              ) : (
                filteredDevices.map((d) => (
                  <tr key={d.deviceId} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#13233D]">{d.label}</div>
                      <div className="font-mono text-[11px] text-slate-500">{d.deviceId}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono">{d.uid}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">
                      {d.publicKeyFingerprint}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                      {new Date(d.lastSeen).toLocaleString('pt-AO')}
                    </td>
                    <td className="py-2.5 px-4 font-semibold">
                      {d.status === 'ACTIVE' ? (
                        <span className="text-emerald-700 inline-flex items-center gap-1">
                          <ShieldCheck className="h-3.5 w-3.5" /> ACTIVO
                        </span>
                      ) : (
                        <span className="text-rose-700 inline-flex items-center gap-1">
                          <Lock className="h-3.5 w-3.5" /> REVOGADO
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {d.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          disabled={revokingDeviceId === d.deviceId}
                          onClick={() => void handleRevokeDevice(d.deviceId)}
                          className="min-h-[34px] px-3 rounded border border-rose-200 text-rose-700 font-semibold hover:bg-rose-50 disabled:opacity-40"
                        >
                          {revokingDeviceId === d.deviceId ? 'A revogar...' : 'Revogar'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-rose-700">
                          {d.revokedReason || 'Bloqueado'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
