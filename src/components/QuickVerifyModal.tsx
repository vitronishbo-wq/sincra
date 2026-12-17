import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  QrCode,
  Search,
  Shield,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { readOfflineZeroTrustCache } from '../services/security/localDeviceIdentity';
import {
  buildJurisdictionalLookupIndex,
  executeTacticalLookup,
  readTacticalCacheMeta,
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
  Unit,
} from '../types';
import { isAuditorRole } from '../utils/masking';
import { formatUnitOptionLabel } from '../utils/unitCode';

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
}

interface QuickVerifyModalProps {
  open: boolean;
  onClose: () => void;
  actor: ActorContext;
  units: Unit[];
  assets: Asset[];
  personnel: Personnel[];
  canViewPii: boolean;
  credentialPublicKeys?: CredentialPublicKeyRecord[];
  revocationList?: RevocationListEntry[];
  revocationConfig?: RevocationConfig;
  isOnline: boolean;
  onError?: (err: unknown) => void;
}

const DEFAULT_REVOCATION_CONFIG: RevocationConfig = {
  id: 'global',
  standardMaxAgeHours: 24,
  remoteMaxAgeHours: 72,
  updatedByUid: 'system',
  updatedAt: new Date(0).toISOString(),
};

function looksLikeCredentialPayload(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.startsWith('SINCRA1.') || trimmed.startsWith('{');
}

export function QuickVerifyModal({
  open,
  onClose,
  actor,
  units,
  assets,
  personnel,
  canViewPii,
  credentialPublicKeys = [],
  revocationList = [],
  revocationConfig = DEFAULT_REVOCATION_CONFIG,
  isOnline,
  onError,
}: QuickVerifyModalProps) {
  const [queryInput, setQueryInput] = useState('');
  const [isRemoteUnit, setIsRemoteUnit] = useState(false);
  const [tacticalIndex, setTacticalIndex] = useState<JurisdictionalLookupIndex | null>(null);
  const [tacticalResult, setTacticalResult] = useState<TacticalLookupResult | null>(null);
  const [credentialResult, setCredentialResult] = useState<CredentialVerificationResult | null>(null);
  const [verifyingCredential, setVerifyingCredential] = useState(false);
  const [scanningCamera, setScanningCamera] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const offlineCache = useMemo(
    () => (open ? readOfflineZeroTrustCache() : { publicKeys: [], revocations: [], lastRevocationSyncAt: null }),
    [open]
  );
  const cacheMeta = useMemo(
    () => (open ? readTacticalCacheMeta(actor.uid) : null),
    [actor.uid, open]
  );
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const effectivePublicKeys =
    credentialPublicKeys.length > 0 ? credentialPublicKeys : offlineCache.publicKeys;
  const effectiveRevocations =
    revocationList.length > 0 ? revocationList : offlineCache.revocations;

  const supportsBarcodeDetector = useMemo(
    () =>
      typeof window !== 'undefined' &&
      'BarcodeDetector' in window &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia),
    []
  );

  const isNipRestricted = isAuditorRole(actor.role) || !canViewPii;

  const stopCameraScan = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanningCamera(false);
  };

  useEffect(() => {
    if (!open) {
      stopCameraScan();
      return;
    }
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (!open) return;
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
  }, [actor, assets, canViewPii, open, personnel, units]);

  useEffect(() => {
    if (!open) return;
    const trimmed = queryInput.trim();
    if (!trimmed) {
      setCredentialResult(null);
      if (tacticalIndex) {
        void executeTacticalLookup(tacticalIndex, '', {
          isOnline,
          cacheSyncedAt: cacheMeta?.syncedAt,
          lastRevocationSyncAt: offlineCache.lastRevocationSyncAt,
          isRemoteUnit,
          revocationConfig,
        }).then((res) => setTacticalResult(res));
      }
      return;
    }

    if (looksLikeCredentialPayload(trimmed)) {
      setTacticalResult(null);
      let active = true;
      setVerifyingCredential(true);
      void verifyCarryCredentialOffline({
        rawInput: trimmed,
        publicKeys: effectivePublicKeys,
        revocations: effectiveRevocations,
        lastRevocationSyncAt: offlineCache.lastRevocationSyncAt,
        isRemoteUnit,
        standardMaxAgeHours: revocationConfig.standardMaxAgeHours,
        remoteMaxAgeHours: revocationConfig.remoteMaxAgeHours,
      })
        .then((res) => {
          if (active) setCredentialResult(res);
        })
        .catch((err) => {
          onError?.(err);
        })
        .finally(() => {
          if (active) setVerifyingCredential(false);
        });
      return () => {
        active = false;
      };
    }

    setCredentialResult(null);
    if (!tacticalIndex) return;
    let active = true;
    void executeTacticalLookup(tacticalIndex, trimmed, {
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
    effectivePublicKeys,
    effectiveRevocations,
    isOnline,
    isRemoteUnit,
    offlineCache.lastRevocationSyncAt,
    onError,
    open,
    queryInput,
    revocationConfig,
    tacticalIndex,
  ]);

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
            setQueryInput(raw);
            stopCameraScan();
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
      onError?.(err);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-verify-title"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/55 md:p-4"
    >
      <button
        type="button"
        aria-label="Fechar janela de consulta rápida"
        onClick={onClose}
        className="fixed inset-0 cursor-default"
      />

      <div className="relative z-10 w-full md:max-w-lg rounded-t-2xl md:rounded-2xl border border-slate-200 bg-white shadow-2xl max-h-[88vh] flex flex-col pb-safe">
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-[#13294B]/10 text-[#13294B] flex items-center justify-center shrink-0">
              <QrCode className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="quick-verify-title" className="text-sm font-bold text-[#13233D] truncate">
                Consulta Rápida Offline
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {isNipRestricted
                  ? 'Nº Série Arma · Código Unidade · Porte SINCRA1 / QR'
                  : 'NIP · Nº Série Arma · Código Unidade · Porte SINCRA1 / QR'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar consulta rápida"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder={
                  isNipRestricted
                    ? 'Série da arma, OP-..., unitCode ou SINCRA1...'
                    : 'NIP, Nº Série, unitCode ou token SINCRA1...'
                }
                aria-label="Consultar NIP, Nº Série da arma, código ou token SINCRA1"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 pl-9 pr-10 text-sm font-mono text-[#13233D] placeholder:text-slate-400 focus:border-[#13294B] focus:outline-none"
              />
              {queryInput && (
                <button
                  type="button"
                  onClick={() => setQueryInput('')}
                  aria-label="Limpar consulta"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {supportsBarcodeDetector && (
              <button
                type="button"
                onClick={() => (scanningCamera ? stopCameraScan() : void startCameraScan())}
                aria-label={scanningCamera ? 'Parar leitura QR' : 'Ler QR com câmara'}
                className="min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#13233D] inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>{scanningCamera ? 'Parar' : 'QR'}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <label className="inline-flex items-center gap-2 min-h-[32px] text-slate-700">
              <input
                type="checkbox"
                checked={isRemoteUnit}
                onChange={(e) => setIsRemoteUnit(e.target.checked)}
              />
              <span>Unidade Remota ({revocationConfig.remoteMaxAgeHours}h)</span>
            </label>
            {tacticalIndex && (
              <span className="font-mono tabular-nums">
                {tacticalIndex.assets.length} arma(s) · {tacticalIndex.units.length} unidade(s)
              </span>
            )}
          </div>

          {scanningCamera && (
            <div className="rounded-xl overflow-hidden border border-slate-300 bg-black">
              <video ref={videoRef} className="w-full max-h-52 object-cover" muted playsInline />
            </div>
          )}

          {isNipRestricted && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span>
                NIP protegido neste perfil: consulta local limitada a séries de armamento, códigos
                de unidade e credenciais ECDSA.
              </span>
            </div>
          )}

          {verifyingCredential && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              A verificar assinatura criptográfica local (ECDSA P-256)...
            </div>
          )}

          {credentialResult && (
            <div
              role="status"
              className={`rounded-xl border p-3.5 space-y-2.5 ${
                credentialResult.status === 'VALID_SYNCED'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  : credentialResult.status === 'VALID_STALE_REVOCATIONS'
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-rose-300 bg-rose-50 text-rose-950'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {credentialResult.status === 'VALID_SYNCED' && (
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                )}
                {credentialResult.status === 'VALID_STALE_REVOCATIONS' && (
                  <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                )}
                {credentialResult.status === 'EXPIRED' && (
                  <AlertTriangle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" />
                )}
                {(credentialResult.status === 'REVOKED' ||
                  credentialResult.status === 'INVALID_SIGNATURE') && (
                  <XCircle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-bold flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {credentialResult.status === 'VALID_SYNCED' && 'Porte Válido (Sincronizado)'}
                      {credentialResult.status === 'VALID_STALE_REVOCATIONS' &&
                        `Porte Válido (Cache > ${credentialResult.thresholdHours}h)`}
                      {credentialResult.status === 'EXPIRED' && 'Credencial Expirada'}
                      {credentialResult.status === 'REVOKED' && 'Credencial Revogada'}
                      {credentialResult.status === 'INVALID_SIGNATURE' && 'Assinatura Inválida'}
                    </span>
                  </div>
                  <div className="text-xs mt-0.5">{credentialResult.reason}</div>
                </div>
              </div>

              {credentialResult.payload && (
                <dl className="grid grid-cols-2 gap-2 pt-2 border-t border-black/10 text-xs font-mono">
                  <div>
                    <dt className="text-[10px] opacity-70">Credencial</dt>
                    <dd className="font-semibold truncate">{credentialResult.payload.credentialId}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] opacity-70">Finalidade</dt>
                    <dd className="truncate">{credentialResult.payload.purpose}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] opacity-70">weaponRef</dt>
                    <dd className="truncate">{credentialResult.payload.weaponRef}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] opacity-70">holderRef</dt>
                    <dd className="truncate">{credentialResult.payload.holderRef}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] opacity-70">Unidade</dt>
                    <dd className="truncate">
                      {unitMap.has(credentialResult.payload.unitId)
                        ? formatUnitOptionLabel(unitMap.get(credentialResult.payload.unitId)!)
                        : credentialResult.payload.unitId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] opacity-70">Validade</dt>
                    <dd>{new Date(credentialResult.payload.expiresAt).toLocaleString('pt-AO')}</dd>
                  </div>
                </dl>
              )}
            </div>
          )}

          {tacticalResult && tacticalResult.resolutionStatus !== 'IDLE' && (
            <div className="space-y-3">
              <div
                role="status"
                className={`rounded-xl border p-3 text-xs flex items-start gap-2.5 ${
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
                  <div className="font-bold">{tacticalResult.statusLabel}</div>
                  <div className="mt-0.5">{tacticalResult.statusDescription}</div>
                </div>
              </div>

              {tacticalResult.assetMatches.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                    Armamento ({tacticalResult.assetMatches.length})
                  </div>
                  <div className="space-y-2">
                    {tacticalResult.assetMatches.map((asset) => (
                      <div
                        key={asset.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-[#13233D]">
                            {asset.numeroSerie}
                          </span>
                          <span className="rounded-md border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                            {asset.estado}
                          </span>
                        </div>
                        <div className="text-slate-700">
                          {asset.categoria} · {asset.marca} {asset.modelo}
                        </div>
                        <div className="font-mono text-[11px] text-[#13294B]">
                          {asset.armoryLabel} · Custódia: {asset.custodianRef}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tacticalResult.personnelMatches.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Efectivo / NIP ({tacticalResult.personnelMatches.length})
                  </div>
                  <div className="space-y-2">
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

              {tacticalResult.unitMatches.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Unidades ({tacticalResult.unitMatches.length})
                  </div>
                  <div className="space-y-2">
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
