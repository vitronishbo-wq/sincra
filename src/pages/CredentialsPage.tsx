import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { getRepositories } from '../services/repositories';
import {
  getOrCreateLocalDeviceIdentity,
  readOfflineZeroTrustCache,
  type LocalDeviceDescriptor,
} from '../services/security/localDeviceIdentity';
import {
  buildJurisdictionalLookupIndex,
  executeTacticalLookup,
  readTacticalCacheMeta,
  writeTacticalCacheMeta,
  type JurisdictionalLookupIndex,
  type TacticalLookupResult,
} from '../services/security/tacticalLookupService';
import { verifyCarryCredentialOffline } from '../services/security/webCrypto';
import type {
  ActorContext,
  Asset,
  CredentialPublicKeyRecord,
  CredentialVerificationResult,
  Personnel,
  RevocationConfig,
  RevocationListEntry,
  TrustedDevice,
  Unit,
} from '../types';
import { isAuditorRole } from '../utils/masking';
import { formatUnitOptionLabel } from '../utils/unitCode';

interface CredentialsPageProps {
  actor: ActorContext;
  units: Unit[];
  assets: Asset[];
  personnel: Personnel[];
  canViewPii: boolean;
  credentialPublicKeys: CredentialPublicKeyRecord[];
  revocationList: RevocationListEntry[];
  revocationConfig: RevocationConfig;
  isOnline: boolean;
  onError: (err: unknown) => void;
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
}

export function CredentialsPage({
  actor,
  units,
  assets,
  personnel,
  canViewPii,
  credentialPublicKeys,
  revocationList,
  revocationConfig,
  isOnline,
  onError,
}: CredentialsPageProps) {
  const repos = getRepositories();
  const [tokenInput, setTokenInput] = useState('');
  const [isRemoteUnit, setIsRemoteUnit] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<CredentialVerificationResult | null>(null);

  const [scanningCamera, setScanningCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [localDevice, setLocalDevice] = useState<LocalDeviceDescriptor | null>(null);
  const [userDevices, setUserDevices] = useState<TrustedDevice[]>([]);
  const [offlineCache, setOfflineCache] = useState(() => readOfflineZeroTrustCache());
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Lookup Táctico Jurisdicional (Offline / 1-handed mobile)
  const [lookupQuery, setLookupQuery] = useState('');
  const [tacticalIndex, setTacticalIndex] = useState<JurisdictionalLookupIndex | null>(null);
  const [tacticalResult, setTacticalResult] = useState<TacticalLookupResult | null>(null);
  const [cacheMeta, setCacheMeta] = useState(() => readTacticalCacheMeta(actor.uid));

  const supportsBarcodeDetector = useMemo(
    () =>
      typeof window !== 'undefined' &&
      'BarcodeDetector' in window &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia),
    []
  );

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  useEffect(() => {
    void getOrCreateLocalDeviceIdentity().then(setLocalDevice);
    setOfflineCache(readOfflineZeroTrustCache());
  }, [credentialPublicKeys, revocationList, revocationConfig]);

  useEffect(() => {
    if (isOnline && units.length > 0) {
      const updated = writeTacticalCacheMeta(actor, units.length);
      if (updated) setCacheMeta(updated);
    } else {
      setCacheMeta(readTacticalCacheMeta(actor.uid));
    }
  }, [actor, isOnline, units.length]);

  useEffect(() => {
    let active = true;
    void buildJurisdictionalLookupIndex({
      actor,
      units,
      assets,
      personnel,
      canViewPii,
    }).then((idx) => {
      if (active) setTacticalIndex(idx);
    });
    return () => {
      active = false;
    };
  }, [actor, assets, canViewPii, personnel, units]);

  useEffect(() => {
    if (!tacticalIndex) return;
    let active = true;
    void executeTacticalLookup(tacticalIndex, lookupQuery, {
      isOnline,
      cacheSyncedAt: cacheMeta?.syncedAt,
      lastRevocationSyncAt: offlineCache.lastRevocationSyncAt,
      isRemoteUnit,
      revocationConfig,
    }).then((res) => {
      if (active) setTacticalResult(res);
    });
    return () => {
      active = false;
    };
  }, [
    cacheMeta?.syncedAt,
    isOnline,
    isRemoteUnit,
    lookupQuery,
    offlineCache.lastRevocationSyncAt,
    revocationConfig,
    tacticalIndex,
  ]);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    const unsub = repos.zeroTrust.subscribeDevicesForUid(actor.uid, {
      onData: setUserDevices,
      onError: (err) => onErrorRef.current(err),
    });
    return () => unsub();
  }, [actor.uid, repos]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const effectivePublicKeys =
    credentialPublicKeys.length > 0 ? credentialPublicKeys : offlineCache.publicKeys;
  const effectiveRevocations =
    revocationList.length > 0 ? revocationList : offlineCache.revocations;

  const runVerification = async (rawValue: string) => {
    setVerifying(true);
    try {
      const cacheSnapshot = readOfflineZeroTrustCache();
      const res = await verifyCarryCredentialOffline({
        rawInput: rawValue,
        publicKeys: effectivePublicKeys,
        revocations: effectiveRevocations,
        lastRevocationSyncAt: cacheSnapshot.lastRevocationSyncAt,
        isRemoteUnit,
        standardMaxAgeHours: revocationConfig.standardMaxAgeHours,
        remoteMaxAgeHours: revocationConfig.remoteMaxAgeHours,
      });
      setResult(res);
    } catch (err) {
      onError(err);
    } finally {
      setVerifying(false);
    }
  };

  const handleVerifySubmit = async (e: FormEvent) => {
    e.preventDefault();
    await runVerification(tokenInput);
  };

  const stopCameraScan = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanningCamera(false);
  };

  const startCameraScan = async () => {
    if (!supportsBarcodeDetector) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanningCamera(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const DetectorCtor = (
        window as unknown as {
          BarcodeDetector: new (opts: { formats: string[] }) => BarcodeDetectorLike;
        }
      ).BarcodeDetector;
      const detector = new DetectorCtor({ formats: ['qr_code'] });

      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          const raw = codes.find((c) => typeof c.rawValue === 'string' && c.rawValue.length > 0)
            ?.rawValue;
          if (raw) {
            setTokenInput(raw);
            stopCameraScan();
            await runVerification(raw);
            return;
          }
        } catch {
          // frame skip
        }
        if (streamRef.current) {
          requestAnimationFrame(() => void tick());
        }
      };
      requestAnimationFrame(() => void tick());
    } catch (err) {
      stopCameraScan();
      onError(err);
    }
  };

  const handleSelfRevokeDevice = async (deviceId: string) => {
    if (!isOnline) {
      onError('A revogação remota requer ligação online.');
      return;
    }
    setRevokingId(deviceId);
    try {
      await repos.zeroTrust.revokeDevice(deviceId, 'Revogação solicitada pelo operador', actor);
    } catch (err) {
      onError(err);
    } finally {
      setRevokingId(null);
    }
  };

  const isNipRestricted = isAuditorRole(actor.role) || !canViewPii;

  return (
    <div className="space-y-4">
      {/* Cabeçalho Operacional + Pseudónimo de Sessão */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#13233D]">
            Verificação Offline, Lookup Jurisdicional & Dispositivo
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Validação criptográfica local (ECDSA P-256) e pesquisa táctica restrita aos dados já
            autorizados para a sua jurisdição (sem descarga nacional).
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs shrink-0">
          <div className="text-[11px] text-slate-500">Pseudónimo desta Sessão</div>
          <div className="font-mono font-bold text-[#13233D]">
            {actor.sessionAlias ?? 'OP-SESSÃO'}
          </div>
        </div>
      </div>

      {/* Lookup Táctico Offline Restrito à Jurisdição (1 mão / mobile-first) */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#13233D] flex items-center gap-2">
              <Search className="h-4 w-4 text-[#13294B]" aria-hidden="true" />
              Lookup Táctico Offline (Jurisdição Local)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Consulte por <span className="font-mono">unitCode</span> (ex: HUA-CAA-ESQ01),{' '}
              <span className="font-mono">Nº de Série</span> de armamento ou código operacional.
            </p>
          </div>
          {tacticalIndex && (
            <div className="text-[11px] font-mono tabular-nums text-slate-500">
              {tacticalIndex.units.length} unidade(s) · {tacticalIndex.assets.length} arma(s) ·{' '}
              {tacticalIndex.canMatchNip ? `${tacticalIndex.personnel.length} efectivo(s)` : 'NIP protegido'}
            </div>
          )}
        </div>

        {(tacticalResult?.cacheExpired || tacticalResult?.revocationStale) && (
          <div
            role="alert"
            className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2.5"
          >
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold">
                Cache local ou lista de revogações expirada (&gt; {tacticalResult.thresholdHours}h)
              </div>
              <div className="text-[11px]">
                {tacticalResult.cacheExpired
                  ? `Última sincronização da jurisdição ${
                      cacheMeta?.syncedAt
                        ? `há ${Math.round(tacticalResult.cacheAgeHours ?? 0)}h`
                        : 'não registada'
                    }. `
                  : ''}
                {tacticalResult.revocationStale
                  ? `Revogações ${
                      offlineCache.lastRevocationSyncAt
                        ? `há ${Math.round(tacticalResult.revocationAgeHours ?? 0)}h`
                        : 'sem sincronização'
                    }. `
                  : ''}
                Ligue-se à rede institucional para revalidar antes de decisões definitivas.
              </div>
            </div>
          </div>
        )}

        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              placeholder={
                isNipRestricted
                  ? 'Ex: HUA-CAA-ESQ01, série da arma ou OP-...'
                  : 'Ex: HUA-CAA-ESQ01, série da arma, OP-... ou NIP exacto'
              }
              aria-label="Pesquisa táctica offline na jurisdição"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 pl-10 pr-10 text-sm font-mono focus:border-[#13294B] focus:outline-none"
            />
            {lookupQuery && (
              <button
                type="button"
                onClick={() => setLookupQuery('')}
                aria-label="Limpar pesquisa"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {isNipRestricted && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <span>
              NIP protegido (PII): este perfil ou sector consulta apenas códigos de unidade,
              números de série e referências operacionais.
            </span>
          </div>
        )}

        {tacticalResult && tacticalResult.resolutionStatus !== 'IDLE' && (
          <div className="space-y-3">
            <div
              role="status"
              className={`rounded-xl border p-3.5 text-xs flex items-start gap-2.5 ${
                tacticalResult.resolutionStatus === 'FOUND'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : tacticalResult.resolutionStatus === 'NOT_FOUND_IN_LOCAL_CACHE'
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-rose-200 bg-rose-50 text-rose-950'
              }`}
            >
              {tacticalResult.resolutionStatus === 'FOUND' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : tacticalResult.resolutionStatus === 'NOT_FOUND_IN_LOCAL_CACHE' ? (
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold text-sm">{tacticalResult.statusLabel}</div>
                <div className="mt-0.5">{tacticalResult.statusDescription}</div>
              </div>
            </div>

            {tacticalResult.assetMatches.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5" />
                  Armamento / Série ({tacticalResult.assetMatches.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {tacticalResult.assetMatches.map((asset) => (
                    <div
                      key={asset.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-sm text-[#13233D]">
                          {asset.numeroSerie}
                        </span>
                        <span className="rounded-md border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                          {asset.estado}
                        </span>
                      </div>
                      <div className="text-slate-700">
                        {asset.categoria} · {asset.marca} {asset.modelo}
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-500">Armaria / Unidade Detentora</div>
                        <div className="font-mono font-semibold text-[#13294B]">
                          {asset.armoryLabel}
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Custódia actual: <span className="font-semibold">{asset.custodianRef}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tacticalResult.unitMatches.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5" />
                  Unidades na Jurisdição ({tacticalResult.unitMatches.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {tacticalResult.unitMatches.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1"
                    >
                      <div className="font-mono font-bold text-[#13233D]">{u.label}</div>
                      <div className="text-slate-600">
                        {u.tipoUnidade} · {u.provincia} · {u.estado}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tacticalResult.personnelMatches.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5" />
                  Efectivo Autorizado ({tacticalResult.personnelMatches.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {tacticalResult.personnelMatches.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#13233D]">
                          {p.operationalRef} · NIP {p.nipMasked}
                        </span>
                        <span className="rounded-md border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px]">
                          {p.estado}
                        </span>
                      </div>
                      <div className="text-slate-700">{p.cargo}</div>
                      <div className="font-mono text-[11px] text-[#13294B]">{p.unitLabel}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Verificador Rápido Mobile/Operacional */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#13233D]">
              Leitor / Verificador de Credencial de Porte
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {effectivePublicKeys.length} chave(s) · {effectiveRevocations.length} revogação(ões) em
              cache
            </span>
          </div>

          <form onSubmit={(e) => void handleVerifySubmit(e)} className="space-y-3">
            <div>
              <label
                htmlFor="cred-token-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Token SINCRA1 ou Payload JSON Assinado
              </label>
              <textarea
                id="cred-token-input"
                rows={3}
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="SINCRA1.eyJjcmVkZW50aWFsSWQ... ou cole o JSON assinado"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 min-h-[36px]">
                <input
                  type="checkbox"
                  checked={isRemoteUnit}
                  onChange={(e) => setIsRemoteUnit(e.target.checked)}
                />
                <span>
                  Unidade Remota (tolerância {revocationConfig.remoteMaxAgeHours}h em vez de{' '}
                  {revocationConfig.standardMaxAgeHours}h)
                </span>
              </label>

              {offlineCache.lastRevocationSyncAt && (
                <span className="text-[11px] font-mono tabular-nums text-slate-500 flex items-center gap-1">
                  <RefreshCw className="h-3 w-3" />
                  Sync: {new Date(offlineCache.lastRevocationSyncAt).toLocaleString('pt-AO')}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="submit"
                disabled={verifying}
                className="flex-1 min-h-[46px] rounded-lg bg-[#13294B] hover:bg-[#1B3966] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {verifying ? 'A verificar ECDSA...' : 'Verificar Credencial'}
              </button>

              {supportsBarcodeDetector && (
                <button
                  type="button"
                  onClick={() => (scanningCamera ? stopCameraScan() : void startCameraScan())}
                  className="min-h-[46px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#13233D] inline-flex items-center justify-center gap-2"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  {scanningCamera ? 'Parar Câmara' : 'Ler QR (Câmara)'}
                </button>
              )}
            </div>
          </form>

          {scanningCamera && (
            <div className="rounded-lg overflow-hidden border border-slate-300 bg-black">
              <video ref={videoRef} className="w-full max-h-60 object-cover" muted playsInline />
            </div>
          )}

          {result && (
            <div
              role="status"
              className={`rounded-xl border p-4 space-y-2.5 ${
                result.status === 'VALID_SYNCED'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  : result.status === 'VALID_STALE_REVOCATIONS'
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-rose-300 bg-rose-50 text-rose-950'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {result.status === 'VALID_SYNCED' && (
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                )}
                {result.status === 'VALID_STALE_REVOCATIONS' && (
                  <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                )}
                {result.status === 'EXPIRED' && (
                  <AlertTriangle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" />
                )}
                {(result.status === 'REVOKED' || result.status === 'INVALID_SIGNATURE') && (
                  <XCircle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-sm font-bold">
                    {result.status === 'VALID_SYNCED' && 'Assinatura Válida (Sincronizada)'}
                    {result.status === 'VALID_STALE_REVOCATIONS' &&
                      `Assinatura Válida (Revogação Desactualizada > ${result.thresholdHours}h)`}
                    {result.status === 'EXPIRED' && 'Credencial Expirada'}
                    {result.status === 'REVOKED' && 'Credencial Revogada'}
                    {result.status === 'INVALID_SIGNATURE' && 'Assinatura Inválida'}
                  </div>
                  <div className="text-xs mt-0.5">{result.reason}</div>
                </div>
              </div>

              {result.payload && (
                <dl className="grid grid-cols-2 gap-2 pt-2 border-t border-black/10 text-xs font-mono">
                  <div>
                    <dt className="text-[11px] opacity-70">Credencial</dt>
                    <dd className="font-semibold">{result.payload.credentialId}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] opacity-70">Finalidade</dt>
                    <dd>{result.payload.purpose}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] opacity-70">weaponRef (Opaco)</dt>
                    <dd>{result.payload.weaponRef}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] opacity-70">holderRef (Opaco)</dt>
                    <dd>{result.payload.holderRef}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] opacity-70">Unidade</dt>
                    <dd>
                      {unitMap.has(result.payload.unitId)
                        ? formatUnitOptionLabel(unitMap.get(result.payload.unitId)!)
                        : result.payload.unitId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] opacity-70">Validade</dt>
                    <dd>{new Date(result.payload.expiresAt).toLocaleString('pt-AO')}</dd>
                  </div>
                </dl>
              )}
            </div>
          )}
        </section>

        {/* Gestão do Dispositivo Confiável Actual */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <Smartphone className="h-5 w-5 text-[#13294B] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-[#13233D]">
                Dispositivo Confiável Actual
              </h3>
              <p className="text-xs text-slate-500">
                Par de chaves ECDSA local. A revogação não elimina a fila offline em{' '}
                <span className="font-mono">contingencyQueue</span>.
              </p>
            </div>
          </div>

          {localDevice && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
              <div className="font-semibold text-[#13233D]">{localDevice.label}</div>
              <div className="font-mono text-[11px] text-slate-600">
                ID: {localDevice.deviceId}
              </div>
              <div className="font-mono text-[11px] text-slate-600">
                Chave: {localDevice.publicKeyFingerprint}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-bold text-[#13233D]">
              Terminais Associados à Conta ({userDevices.length}/3)
            </div>
            {userDevices.length === 0 ? (
              <div className="text-xs text-slate-500">
                Registo de dispositivo sincronizado ao ficar online.
              </div>
            ) : (
              <div className="space-y-2">
                {userDevices.map((d) => {
                  const isCurrent = localDevice?.deviceId === d.deviceId;
                  return (
                    <div
                      key={d.deviceId}
                      className="rounded-lg border border-slate-200 p-3 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#13233D] truncate">
                          {d.label} {isCurrent ? '(Este Terminal)' : ''}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {d.publicKeyFingerprint} · {d.status === 'ACTIVE' ? 'ACTIVO' : 'REVOGADO'}
                        </div>
                      </div>
                      {d.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          disabled={!isOnline || revokingId === d.deviceId}
                          onClick={() => void handleSelfRevokeDevice(d.deviceId)}
                          className="min-h-[38px] px-3 rounded-lg border border-rose-200 text-rose-700 font-semibold hover:bg-rose-50 disabled:opacity-40 shrink-0"
                        >
                          {revokingId === d.deviceId ? 'A revogar...' : 'Revogar'}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-semibold shrink-0">
                          <Lock className="h-3.5 w-3.5" /> Bloqueado
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-950 flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Se este terminal for revogado remotamente, o acesso é bloqueado na próxima
              sincronização preservando quaisquer movimentos locais pendentes.
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
