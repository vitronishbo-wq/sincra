import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
  ShieldCheck,
  Terminal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { ANGOLA_PROJECTED_PROVINCES, ANGOLA_VIEWBOX } from '../data/angolaVectorMapData';
import type { AuthPhase, AuthProgressStage } from '../hooks/useSincraAuth';
import {
  CONTINGENCY_UPDATED_EVENT,
  inspectTerminalContingencySummary,
} from '../services/offline/contingencyQueue';
import {
  ANGOLA_PROVINCES,
  ROLE_LABELS,
  SCOPE_MODE_LABELS,
  type ActivateAccountWithTokenInput,
  type ActivationCodePreview,
  type AngolaProvince,
  type RoleCode,
} from '../types';

interface LoginPageProps {
  phase: AuthPhase;
  authStage?: AuthProgressStage;
  authEmail: string | null;
  error: string | null;
  initialCodename?: string | null;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignInWithGoogle?: () => Promise<void>;
  onSignInWithCodenamePin?: (codename: string, pin6: string) => Promise<void>;
  onSendPasswordReset: (email: string) => Promise<void>;
  onRegisterBootstrap: (email: string, password: string) => Promise<void>;
  onCompleteBootstrap: (input: {
    nome: string;
    unidadeNome: string;
    unidadeCodigo: string;
    provincia: AngolaProvince;
  }) => Promise<void>;
  onResendVerification: () => Promise<void>;
  onRecheckVerification: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onVerifyActivationToken?: (rawToken: string) => Promise<ActivationCodePreview>;
  onActivateWithToken?: (input: ActivateAccountWithTokenInput) => Promise<void>;
  onDevQuickLogin?: (
    code: string,
    panel: 'central' | 'operational',
    role: RoleCode
  ) => Promise<boolean>;
}

type GatewayViewMode = 'login' | 'reset' | 'bootstrap_signup' | 'token_activate';
type LoginTab = 'operative' | 'central';

function SincraCrest({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 44" fill="none" aria-hidden="true" className={className}>
      <path
        d="M20 2L35 7.5V20.5C35 30.2 28.6 38.4 20 42C11.4 38.4 5 30.2 5 20.5V7.5L20 2Z"
        fill="#0F203D"
        stroke="#EAB308"
        strokeWidth="2.2"
      />
      <path d="M20 5.5L31.5 9.8V20.2C31.5 28 26.5 34.8 20 38V5.5Z" fill="#B91C1C" />
      <path d="M20 5.5L8.5 9.8V20.2C8.5 28 13.5 34.8 20 38V5.5Z" fill="#13294B" />
      <path
        d="M20 11.5L22.35 16.45L27.8 17.15L23.8 20.95L24.82 26.35L20 23.7L15.18 26.35L16.2 20.95L12.2 17.15L17.65 16.45L20 11.5Z"
        fill="#FACC15"
      />
    </svg>
  );
}

function GoogleLogoSvg() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

const STAGE_MESSAGES: Record<AuthProgressStage, string> = {
  idle: '',
  authenticating: 'A autenticar credenciais institucionais...',
  verifying_profile: 'A validar perfil, vínculo territorial e estado...',
  syncing_policy: 'A sincronizar política de segurança do sector...',
};

export function LoginPage({
  phase,
  authStage = 'idle',
  authEmail,
  error,
  initialCodename,
  onSignIn,
  onSignInWithGoogle,
  onSignInWithCodenamePin,
  onSendPasswordReset,
  onRegisterBootstrap,
  onCompleteBootstrap,
  onResendVerification,
  onRecheckVerification,
  onSignOut,
  onVerifyActivationToken,
  onActivateWithToken,
  onDevQuickLogin,
}: LoginPageProps) {
  const [viewMode, setViewMode] = useState<GatewayViewMode>('login');
  const [loginTab, setLoginTab] = useState<LoginTab>('operative');
  const [showCentralEmailFallback, setShowCentralEmailFallback] = useState(false);

  const [codename, setCodename] = useState(() => (initialCodename ?? '').toUpperCase());
  const [pinDigits, setPinDigits] = useState<string[]>(['', '', '', '', '', '']);
  const pinInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  const [rawToken, setRawToken] = useState('');
  const [tokenPreview, setTokenPreview] = useState<ActivationCodePreview | null>(null);
  const [tokenValidating, setTokenValidating] = useState(false);
  const [activateNome, setActivateNome] = useState('');

  const [adminNome, setAdminNome] = useState('');
  const [unidadeNome, setUnidadeNome] = useState('');
  const [unidadeCodigo, setUnidadeCodigo] = useState('');
  const [provincia, setProvincia] = useState<AngolaProvince>('Luanda');

  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const [devCode, setDevCode] = useState('');
  const [devPanel, setDevPanel] = useState<'central' | 'operational'>('central');
  const [devRole, setDevRole] = useState<RoleCode>('ADMIN_NACIONAL');
  const [devSubmitting, setDevSubmitting] = useState(false);
  const [hoveredProvinceId, setHoveredProvinceId] = useState<string | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [contingencySummary, setContingencySummary] = useState(() =>
    inspectTerminalContingencySummary()
  );

  useEffect(() => {
    if (initialCodename) {
      setCodename(initialCodename.toUpperCase());
      setLoginTab('operative');
      setViewMode('login');
      setPinDigits(['', '', '', '', '', '']);
      setTimeout(() => pinInputRefs.current[0]?.focus(), 40);
    }
  }, [initialCodename]);

  useEffect(() => {
    const refreshNetwork = () => setIsOnline(navigator.onLine);
    const refreshContingency = () => setContingencySummary(inspectTerminalContingencySummary());

    window.addEventListener('online', refreshNetwork);
    window.addEventListener('offline', refreshNetwork);
    window.addEventListener(CONTINGENCY_UPDATED_EVENT, refreshContingency);
    window.addEventListener('storage', refreshContingency);
    return () => {
      window.removeEventListener('online', refreshNetwork);
      window.removeEventListener('offline', refreshNetwork);
      window.removeEventListener(CONTINGENCY_UPDATED_EVENT, refreshContingency);
      window.removeEventListener('storage', refreshContingency);
    };
  }, []);

  const activeError = error || localError;
  const stageMessage = authStage !== 'idle' ? STAGE_MESSAGES[authStage] : '';

  const handlePasswordKeyEvent = (e: KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const switchViewMode = (nextMode: GatewayViewMode) => {
    setViewMode(nextMode);
    setLocalError(null);
    setInfoMessage(null);
    setPassword('');
    setShowPassword(false);
    setCapsLockOn(false);
    setRawToken('');
    setTokenPreview(null);
    setActivateNome('');
    setPinDigits(['', '', '', '', '', '']);
  };

  const submitCodenamePin = async (codeValue: string, pinValue: string) => {
    if (!onSignInWithCodenamePin || submitting) return;
    if (!codeValue.trim()) {
      setLocalError('Introduza o seu codinome operacional.');
      return;
    }
    if (!/^\d{6}$/.test(pinValue)) {
      setLocalError('Introduza os 6 dígitos do PIN.');
      return;
    }
    setLocalError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await onSignInWithCodenamePin(codeValue.trim().toUpperCase(), pinValue);
    } catch {
      setPinDigits(['', '', '', '', '', '']);
      pinInputRefs.current[0]?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCodenamePinFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitCodenamePin(codename, pinDigits.join(''));
  };

  const handlePinDigitChange = (index: number, rawValue: string) => {
    const clean = rawValue.replace(/\D/g, '');
    if (!clean) {
      const next = [...pinDigits];
      next[index] = '';
      setPinDigits(next);
      return;
    }
    const next = [...pinDigits];
    next[index] = clean[clean.length - 1];
    setPinDigits(next);
    setLocalError(null);

    if (index < 5) {
      pinInputRefs.current[index + 1]?.focus();
    } else if (next.every((d) => d.length === 1) && codename.trim().length >= 3) {
      void submitCodenamePin(codename, next.join(''));
    }
  };

  const handlePinKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !pinDigits[index] && index > 0) {
      pinInputRefs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      pinInputRefs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      pinInputRefs.current[index + 1]?.focus();
    }
  };

  const handlePinPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setPinDigits(next);
    setLocalError(null);
    if (pasted.length === 6 && codename.trim().length >= 3) {
      void submitCodenamePin(codename, pasted);
    } else {
      pinInputRefs.current[Math.min(5, pasted.length)]?.focus();
    }
  };

  const handleGoogleSignIn = async () => {
    if (!onSignInWithGoogle || submitting) return;
    setLocalError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await onSignInWithGoogle();
    } catch {
      // Erro tratado por useSincraAuth
    } finally {
      setSubmitting(false);
    }
  };

  const handleValidateActivationToken = async (e: FormEvent) => {
    e.preventDefault();
    if (!onVerifyActivationToken) return;
    setLocalError(null);
    setInfoMessage(null);
    setTokenValidating(true);
    try {
      const preview = await onVerifyActivationToken(rawToken.trim());
      setTokenPreview(preview);
    } catch (err) {
      setTokenPreview(null);
      setLocalError(err instanceof Error ? err.message : 'Token de activação inválido ou expirado.');
    } finally {
      setTokenValidating(false);
    }
  };

  const handleActivateWithTokenSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onActivateWithToken || !tokenPreview) return;
    setLocalError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await onActivateWithToken({
        rawToken: rawToken.trim(),
        nome: activateNome.trim(),
        email: email.trim(),
        password,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Não foi possível concluir a activação.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      if (viewMode === 'bootstrap_signup') {
        await onRegisterBootstrap(email, password);
      } else if (viewMode === 'reset') {
        await onSendPasswordReset(email);
        setInfoMessage(
          'Se o endereço institucional estiver registado, receberá instruções de recuperação no seu email.'
        );
      } else {
        await onSignIn(email, password);
      }
    } catch {
      // Erro tratado e formatado pelo hook useSincraAuth
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await onCompleteBootstrap({
        nome: adminNome,
        unidadeNome,
        unidadeCodigo,
        provincia,
      });
    } catch {
      // Erro propagado via prop `error`
    } finally {
      setSubmitting(false);
    }
  };

  const handleDevSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!import.meta.env.DEV || !onDevQuickLogin) return;
    setLocalError(null);
    setDevSubmitting(true);
    try {
      await onDevQuickLogin(devCode, devPanel, devPanel === 'central' ? 'ADMIN_NACIONAL' : devRole);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Código de acesso DEV inválido.');
    } finally {
      setDevSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#07101F] text-slate-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Coluna Esquerda — Presença Arquitectónica & Cartografia Nacional */}
      <aside className="relative bg-[#0B1A33] text-white lg:col-span-6 flex flex-col justify-between px-6 py-6 sm:px-10 sm:py-8 lg:px-12 lg:py-10 overflow-hidden border-b lg:border-b-0 lg:border-r border-[#162C52]">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.08]"
        >
          <defs>
            <pattern id="sincra-grid" width="36" height="36" patternUnits="userSpaceOnUse">
              <path d="M 36 0 L 0 0 0 36" fill="none" stroke="#93C5FD" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#sincra-grid)" />
        </svg>

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <SincraCrest className="h-9 w-9 shrink-0" />
            <div>
              <div className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-none">
                SINCRA
              </div>
              <div className="mt-1 text-xs text-slate-300 font-medium">
                Controlo Patrimonial Institucional
              </div>
            </div>
          </div>

          <div className="hidden sm:block text-right text-[11px] text-slate-400 font-mono tabular-nums">
            República de Angola
          </div>
        </div>

        <div className="relative z-10 hidden md:flex flex-col items-center justify-center my-6">
          <div className="w-full max-w-[360px] lg:max-w-[400px]">
            <svg
              viewBox={ANGOLA_VIEWBOX}
              role="img"
              aria-label="Mapa territorial oficial das 21 províncias de Angola"
              className="w-full h-auto drop-shadow-[0_10px_28px_rgba(2,6,23,0.55)] select-none"
            >
              {ANGOLA_PROJECTED_PROVINCES.map((prov) => {
                const isHovered = hoveredProvinceId === prov.provinceId;
                return (
                  <g
                    key={prov.provinceId}
                    onMouseEnter={() => setHoveredProvinceId(prov.provinceId)}
                    onMouseLeave={() =>
                      setHoveredProvinceId((prev) => (prev === prov.provinceId ? null : prev))
                    }
                  >
                    <path
                      d={prov.pathD}
                      fill={
                        isHovered
                          ? '#2563EB'
                          : prov.isCapital
                            ? '#214A87'
                            : '#163563'
                      }
                      fillOpacity={isHovered ? 0.92 : prov.isCapital ? 0.95 : 0.88}
                      stroke={isHovered ? '#F8FAFC' : prov.isCapital ? '#FACC15' : '#93C5FD'}
                      strokeOpacity={isHovered ? 0.98 : prov.isCapital ? 0.9 : 0.58}
                      strokeWidth={isHovered ? '1.6' : prov.isCapital ? '1.4' : '1.05'}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      className="transition-colors duration-150 cursor-pointer"
                    >
                      <title>{`${prov.name} (${prov.code}) · Capital: ${prov.capital}`}</title>
                    </path>
                    <text
                      x={prov.center[0]}
                      y={prov.center[1] + 2.2}
                      textAnchor="middle"
                      fontSize={prov.provinceId === 'luanda' ? 5.2 : 6.4}
                      fontWeight={prov.isCapital || isHovered ? 700 : 600}
                      fill={isHovered || prov.isCapital ? '#FFFFFF' : '#DBEAFE'}
                      opacity={isHovered || prov.isCapital ? 0.95 : 0.72}
                      pointerEvents="none"
                    >
                      {prov.code}
                    </text>
                  </g>
                );
              })}
              {ANGOLA_PROJECTED_PROVINCES.filter((p) => p.isCapital).map((cap) => (
                <g key={`${cap.provinceId}-beacon`} pointerEvents="none">
                  <circle cx={cap.center[0] - 4.5} cy={cap.center[1] - 5.5} r="4.5" fill="#FACC15" opacity="0.28" />
                  <circle cx={cap.center[0] - 4.5} cy={cap.center[1] - 5.5} r="2" fill="#FACC15" />
                </g>
              ))}
            </svg>
            <div className="mt-2 text-center text-[11px] font-mono text-blue-200/80 h-4 truncate">
              {(() => {
                const active = hoveredProvinceId
                  ? ANGOLA_PROJECTED_PROVINCES.find((p) => p.provinceId === hoveredProvinceId)
                  : null;
                return active
                  ? `${active.name} (${active.code}) · Capital: ${active.capital}`
                  : '21 Províncias · Divisão Administrativa (Lei n.º 14/24)';
              })()}
            </div>
          </div>
          <div className="mt-4 text-center max-w-md">
            <h1 className="font-display text-xl lg:text-2xl font-bold tracking-tight text-white text-balance">
              Plataforma unificada de gestão e rastreabilidade patrimonial
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
              Operação territorial por comando, esquadra e unidade com registo auditável e
              protecção offline em contingência.
            </p>
          </div>
        </div>

        <div className="relative z-10 hidden lg:grid grid-cols-3 gap-6 pt-5 border-t border-white/10 text-xs">
          <div>
            <div className="font-semibold text-white">21 Províncias</div>
            <div className="mt-0.5 text-slate-400 leading-relaxed">
              Competência estrita por jurisdição e unidade
            </div>
          </div>
          <div>
            <div className="font-semibold text-white">Auditoria Imutável</div>
            <div className="mt-0.5 text-slate-400 leading-relaxed">
              Rastreio integral de movimentações e abates
            </div>
          </div>
          <div>
            <div className="font-semibold text-white">Modo Contingência</div>
            <div className="mt-0.5 text-slate-400 leading-relaxed">
              Preservação local isolada por utilizador
            </div>
          </div>
        </div>
      </aside>

      {/* Coluna Direita — Portal de Autenticação (Visual Escuro Coeso com Terminal Sentinela) */}
      <main className="lg:col-span-6 flex flex-col items-center justify-center p-5 sm:p-8 lg:p-12 bg-[#07101F]">
        <div className="w-full max-w-[440px] space-y-5">
          {/* Barra de Contexto Pré-Autenticação (Sem PII) */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 px-0.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-[#0C172B] px-3 py-1 font-medium">
              {isOnline ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span className="text-slate-200">Ligação Online</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  <span className="text-amber-300 font-semibold">Terminal Sem Rede</span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-slate-300">Acesso Autorizado</span>
            </div>

            {contingencySummary.hasPending && (
              <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-300">
                {contingencySummary.pendingCount} pendente(s) neste terminal
              </span>
            )}
          </div>

          {contingencySummary.hasPending && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100 leading-relaxed flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Este terminal contém{' '}
                <strong className="tabular-nums text-white">{contingencySummary.pendingCount}</strong>{' '}
                registo(s) em fila de contingência offline. Autentique com a conta proprietária para
                concluir a sincronização segura.
              </span>
            </div>
          )}

          {!isOnline && (
            <div className="rounded-xl border border-slate-700 bg-[#0C172B] px-4 py-3 text-xs text-slate-300 leading-relaxed flex items-start gap-2.5">
              <WifiOff className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Sem ligação à internet. A autenticação inicial requer conectividade ao servidor para
                validar credenciais e política do sector.
              </span>
            </div>
          )}

          {/* Superfície Principal Elevada */}
          <section className="rounded-2xl border border-slate-700/80 bg-[#0C172B] p-6 sm:p-7 shadow-2xl">
            {activeError && (
              <div
                role="alert"
                className="mb-5 rounded-lg border border-rose-400/40 bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-200 flex items-start gap-2"
              >
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{activeError}</span>
              </div>
            )}

            {infoMessage && (
              <div className="mb-5 rounded-lg border border-emerald-400/35 bg-emerald-950/50 px-3.5 py-2.5 text-xs font-medium text-emerald-200 flex items-start gap-2">
                <CheckCircle2
                  className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{infoMessage}</span>
              </div>
            )}

            {phase === 'unconfigured' && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">
                    Ambiente não configurado
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Defina as variáveis Firebase no ficheiro <span className="font-mono">.env</span>{' '}
                    para activar a autenticação.
                  </p>
                </div>
                <div className="rounded-lg border border-slate-700 bg-[#07101F] p-3.5 font-mono text-[11px] text-slate-300 space-y-1">
                  <div>VITE_FIREBASE_API_KEY</div>
                  <div>VITE_FIREBASE_AUTH_DOMAIN</div>
                  <div>VITE_FIREBASE_PROJECT_ID</div>
                  <div>VITE_FIREBASE_APP_ID</div>
                </div>
              </div>
            )}

            {phase === 'loading' && (
              <div className="py-10 text-center space-y-2.5">
                <div className="mx-auto h-6 w-6 rounded-full border-2 border-[#EA580C] border-t-transparent animate-spin" />
                <div className="text-sm font-medium text-slate-200">
                  {stageMessage || 'A verificar sessão institucional...'}
                </div>
              </div>
            )}

            {(phase === 'unauthenticated' || phase === 'blocked') && (
              <>
                <div className="mb-5">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-white text-balance">
                    {viewMode === 'reset'
                      ? 'Recuperar acesso'
                      : viewMode === 'bootstrap_signup'
                        ? 'Provisionamento Inicial'
                        : viewMode === 'token_activate'
                          ? 'Activar Conta Institucional'
                          : 'Aceder ao Terminal'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    {viewMode === 'reset'
                      ? 'Introduza o seu email institucional para receber instruções seguras de reposição.'
                      : viewMode === 'bootstrap_signup'
                        ? 'Registo único do 1.º Administrador Nacional (bloqueado automaticamente após inicialização).'
                        : viewMode === 'token_activate'
                          ? 'Valide o token único de uso exclusivo emitido pelo Comando Central.'
                          : loginTab === 'operative'
                            ? 'Operativos: entre com o Codinome e o PIN numérico de 6 dígitos.'
                            : 'Administração Central: entre com a Conta Google institucional.'}
                  </p>
                </div>

                {viewMode === 'login' && (
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-700/80 bg-[#07101F] p-1 mb-5">
                    <button
                      type="button"
                      onClick={() => {
                        setLoginTab('operative');
                        setLocalError(null);
                      }}
                      className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                        loginTab === 'operative'
                          ? 'bg-[#162C52] text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Operativo (Codinome)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginTab('central');
                        setLocalError(null);
                      }}
                      className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                        loginTab === 'central'
                          ? 'bg-[#162C52] text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Admin Central (Google)
                    </button>
                  </div>
                )}

                {viewMode === 'login' && loginTab === 'operative' ? (
                  <form onSubmit={(e) => void handleCodenamePinFormSubmit(e)} className="space-y-4">
                    <div>
                      <label
                        htmlFor="sincra-login-codename"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Codinome Operacional
                      </label>
                      <input
                        id="sincra-login-codename"
                        type="text"
                        required
                        autoFocus={!initialCodename}
                        autoComplete="username"
                        value={codename}
                        onChange={(e) =>
                          setCodename(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                        }
                        placeholder="OP-LUA-01"
                        className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#07101F] px-3.5 text-sm font-mono uppercase tracking-wide text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#3B82F6]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sincra-login-pin-0"
                        className="block text-xs font-medium text-slate-300 mb-2"
                      >
                        PIN de Acesso (6 dígitos)
                      </label>
                      <div className="grid grid-cols-6 gap-2">
                        {pinDigits.map((digit, index) => (
                          <input
                            key={index}
                            id={`sincra-login-pin-${index}`}
                            ref={(el) => {
                              pinInputRefs.current[index] = el;
                            }}
                            type="password"
                            inputMode="numeric"
                            maxLength={1}
                            aria-label={`Dígito ${index + 1} do PIN`}
                            value={digit}
                            onChange={(e) => handlePinDigitChange(index, e.target.value)}
                            onKeyDown={(e) => handlePinKeyDown(index, e)}
                            onPaste={handlePinPaste}
                            className="h-12 w-full rounded-xl border border-slate-700 bg-[#07101F] text-center font-mono text-lg text-white focus:border-[#3B82F6] focus:outline-none focus:ring-2 focus:ring-blue-500/25 transition-colors"
                          />
                        ))}
                      </div>
                    </div>

                    {stageMessage && (
                      <div
                        aria-live="polite"
                        className="rounded-lg border border-slate-700 bg-[#07101F] px-3 py-2 text-xs font-medium text-slate-200 flex items-center gap-2.5"
                      >
                        <span className="h-3.5 w-3.5 rounded-full border-2 border-[#EA580C] border-t-transparent animate-spin shrink-0" />
                        <span>{stageMessage}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting || !codename.trim() || pinDigits.some((d) => !d)}
                      className="w-full min-h-[48px] rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-55 transition-colors shadow-lg shadow-orange-950/30"
                    >
                      <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{submitting ? 'A validar terminal...' : 'Entrar no Terminal'}</span>
                    </button>

                    {onVerifyActivationToken && onActivateWithToken && (
                      <button
                        type="button"
                        onClick={() => switchViewMode('token_activate')}
                        className="w-full min-h-[42px] rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-white/5 hover:text-white flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Activar conta com Token</span>
                      </button>
                    )}
                  </form>
                ) : viewMode === 'login' && loginTab === 'central' ? (
                  <div className="space-y-4">
                    {onSignInWithGoogle && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleGoogleSignIn()}
                        className="w-full min-h-[48px] rounded-xl bg-white hover:bg-slate-100 text-sm font-semibold text-[#13233D] flex items-center justify-center gap-2.5 transition-colors disabled:opacity-55 shadow-md"
                      >
                        <GoogleLogoSvg />
                        <span>
                          {submitting ? 'A autenticar com Google...' : 'Entrar com Conta Google'}
                        </span>
                      </button>
                    )}

                    {stageMessage && (
                      <div
                        aria-live="polite"
                        className="rounded-lg border border-slate-700 bg-[#07101F] px-3 py-2 text-xs font-medium text-slate-200 flex items-center gap-2.5"
                      >
                        <span className="h-3.5 w-3.5 rounded-full border-2 border-[#EA580C] border-t-transparent animate-spin shrink-0" />
                        <span>{stageMessage}</span>
                      </div>
                    )}

                    <div className="pt-1 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => setShowCentralEmailFallback((prev) => !prev)}
                        className="w-full flex items-center justify-between py-2 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
                      >
                        <span>Acesso alternativo por Email Institucional</span>
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${
                            showCentralEmailFallback ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {showCentralEmailFallback && (
                        <form onSubmit={(e) => void handleLoginSubmit(e)} className="mt-3 space-y-3.5">
                          <div>
                            <label
                              htmlFor="sincra-login-email"
                              className="block text-xs font-medium text-slate-300 mb-1.5"
                            >
                              Email Institucional
                            </label>
                            <input
                              id="sincra-login-email"
                              type="email"
                              required
                              autoComplete="email"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="utilizador@instituicao.ao"
                              className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#07101F] px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#3B82F6]"
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <label
                                htmlFor="sincra-login-password"
                                className="block text-xs font-medium text-slate-300"
                              >
                                Palavra-passe
                              </label>
                              <button
                                type="button"
                                onClick={() => switchViewMode('reset')}
                                className="text-xs font-medium text-blue-300 hover:underline rounded px-1 whitespace-nowrap"
                              >
                                Esqueceu a palavra-passe?
                              </button>
                            </div>
                            <div className="relative">
                              <input
                                id="sincra-login-password"
                                type={showPassword ? 'text' : 'password'}
                                required
                                minLength={6}
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                onKeyDown={handlePasswordKeyEvent}
                                onKeyUp={handlePasswordKeyEvent}
                                placeholder="••••••••"
                                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#07101F] pl-3.5 pr-11 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#3B82F6]"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPassword((prev) => !prev)}
                                aria-label={
                                  showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'
                                }
                                className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-white"
                              >
                                {showPassword ? (
                                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <Eye className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                            {capsLockOn && (
                              <p className="mt-1.5 text-[11px] font-medium text-amber-300">
                                Atenção: tecla Caps Lock (Maiúsculas) activada.
                              </p>
                            )}
                          </div>

                          <button
                            type="submit"
                            disabled={submitting}
                            className="w-full min-h-[44px] rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-55 transition-colors"
                          >
                            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{submitting ? 'A validar acesso...' : 'Entrar com Email'}</span>
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                ) : viewMode === 'token_activate' ? (
                  <div className="space-y-4">
                    {!tokenPreview ? (
                      <form onSubmit={(e) => void handleValidateActivationToken(e)} className="space-y-4">
                        <div>
                          <label
                            htmlFor="sincra-activation-token"
                            className="block text-xs font-medium text-slate-300 mb-1.5"
                          >
                            Token de Activação Único
                          </label>
                          <input
                            id="sincra-activation-token"
                            type="text"
                            required
                            autoFocus
                            value={rawToken}
                            onChange={(e) => setRawToken(e.target.value)}
                            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                            className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#07101F] px-3.5 text-sm font-mono uppercase text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#3B82F6]"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={tokenValidating || !rawToken.trim()}
                          className="w-full min-h-[46px] rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                        >
                          <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{tokenValidating ? 'A validar token...' : 'Validar Token Único'}</span>
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={(e) => void handleActivateWithTokenSubmit(e)} className="space-y-4">
                        <div className="rounded-lg border border-emerald-400/35 bg-emerald-950/40 p-3 text-xs space-y-1 text-emerald-100">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-emerald-300">Token válido e vinculado</span>
                            <button
                              type="button"
                              onClick={() => {
                                setTokenPreview(null);
                                setLocalError(null);
                              }}
                              className="text-[11px] font-semibold text-blue-300 hover:underline"
                            >
                              Trocar token
                            </button>
                          </div>
                          <div>
                            <strong>Perfil:</strong> {ROLE_LABELS[tokenPreview.role]} ·{' '}
                            {SCOPE_MODE_LABELS[tokenPreview.scopeMode]}
                          </div>
                          <div>
                            <strong>Unidade:</strong>{' '}
                            {tokenPreview.unitCode
                              ? `[${tokenPreview.unitCode}] (${tokenPreview.unidadeId})`
                              : tokenPreview.unidadeId}
                          </div>
                          <div className="text-[11px] font-mono text-emerald-300">
                            Expira em: {new Date(tokenPreview.expiraEm).toLocaleString('pt-AO')}
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="sincra-activate-nome"
                            className="block text-xs font-medium text-slate-300 mb-1.5"
                          >
                            Nome Completo
                          </label>
                          <input
                            id="sincra-activate-nome"
                            type="text"
                            required
                            minLength={2}
                            autoFocus
                            value={activateNome}
                            onChange={(e) => setActivateNome(e.target.value)}
                            placeholder="Nome institucional completo"
                            className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#07101F] px-3.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#3B82F6]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="sincra-activate-email"
                            className="block text-xs font-medium text-slate-300 mb-1.5"
                          >
                            Email Institucional
                          </label>
                          <input
                            id="sincra-activate-email"
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="agente@instituicao.ao"
                            className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#07101F] px-3.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#3B82F6]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="sincra-activate-password"
                            className="block text-xs font-medium text-slate-300 mb-1.5"
                          >
                            Palavra-passe
                          </label>
                          <div className="relative">
                            <input
                              id="sincra-activate-password"
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={6}
                              autoComplete="new-password"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              onKeyDown={handlePasswordKeyEvent}
                              onKeyUp={handlePasswordKeyEvent}
                              placeholder="Mínimo 6 caracteres"
                              className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#07101F] pl-3.5 pr-11 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#3B82F6]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={
                                showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'
                              }
                              className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-white"
                            >
                              {showPassword ? (
                                <EyeOff className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                          {capsLockOn && (
                            <p className="mt-1.5 text-[11px] font-medium text-amber-300">
                              Atenção: tecla Caps Lock (Maiúsculas) activada.
                            </p>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full min-h-[46px] rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                        >
                          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{submitting ? 'A activar conta...' : 'Concluir Activação'}</span>
                        </button>
                      </form>
                    )}

                    <button
                      type="button"
                      onClick={() => switchViewMode('login')}
                      className="w-full min-h-[42px] rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-white/5 flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Voltar ao Acesso Regular</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
                    <div>
                      <label
                        htmlFor="sincra-login-email"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Email Institucional
                      </label>
                      <input
                        id="sincra-login-email"
                        type="email"
                        required
                        autoComplete="email"
                        autoFocus
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="utilizador@instituicao.ao"
                        className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#07101F] px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#3B82F6]"
                      />
                    </div>

                    {viewMode !== 'reset' && (
                      <div>
                        <label
                          htmlFor="sincra-login-password"
                          className="block text-xs font-medium text-slate-300 mb-1.5"
                        >
                          Palavra-passe
                        </label>
                        <div className="relative">
                          <input
                            id="sincra-login-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete={
                              viewMode === 'bootstrap_signup' ? 'new-password' : 'current-password'
                            }
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyDown={handlePasswordKeyEvent}
                            onKeyUp={handlePasswordKeyEvent}
                            placeholder="••••••••"
                            className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#07101F] pl-3.5 pr-11 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-[#3B82F6]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={
                              showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'
                            }
                            className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-white"
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                        {capsLockOn && (
                          <p className="mt-1.5 text-[11px] font-medium text-amber-300">
                            Atenção: tecla Caps Lock (Maiúsculas) activada.
                          </p>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-[48px] rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                    >
                      <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {submitting
                          ? viewMode === 'reset'
                            ? 'A enviar instruções...'
                            : 'A processar...'
                          : viewMode === 'reset'
                            ? 'Enviar Link de Recuperação'
                            : 'Criar 1.º Administrador'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => switchViewMode('login')}
                      className="w-full min-h-[42px] rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-white/5 flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Voltar ao Acesso Regular</span>
                    </button>
                  </form>
                )}
              </>
            )}

            {phase === 'email_unverified' && (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <MailCheck className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Verificação de Email Pendente
                    </h2>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Confirme a ligação enviada para <strong className="text-white">{authEmail}</strong>{' '}
                      antes de prosseguir.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onRecheckVerification()}
                  className="w-full min-h-[46px] rounded-xl bg-[#EA580C] text-sm font-semibold text-white hover:bg-[#C2410C] transition-colors"
                >
                  Confirmar Verificação
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onResendVerification();
                    setInfoMessage('Email de verificação reenviado.');
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 text-sm font-medium text-slate-200 hover:bg-white/5 transition-colors"
                >
                  Reenviar Email
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="w-full min-h-[40px] text-xs font-medium text-slate-400 hover:text-white"
                >
                  Terminar Sessão
                </button>
              </div>
            )}

            {phase === 'needs_bootstrap' && (
              <form onSubmit={(e) => void handleBootstrapSubmit(e)} className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Configuração Inicial da Unidade Sede
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Defina o primeiro comando nacional e o perfil do administrador fundador.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={adminNome}
                    onChange={(e) => setAdminNome(e.target.value)}
                    placeholder="Nome do Administrador"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#07101F] px-3 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Unidade Sede
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={unidadeNome}
                    onChange={(e) => setUnidadeNome(e.target.value)}
                    placeholder="Comando Nacional Luanda"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#07101F] px-3 text-sm text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Código
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={unidadeCodigo}
                      onChange={(e) => setUnidadeCodigo(e.target.value)}
                      placeholder="CNL-01"
                      className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#07101F] px-3 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Província
                    </label>
                    <select
                      value={provincia}
                      onChange={(e) => setProvincia(e.target.value as AngolaProvince)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#07101F] px-2.5 text-sm text-white"
                    >
                      {ANGOLA_PROVINCES.map((prov) => (
                        <option key={prov} value={prov}>
                          {prov}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] rounded-xl bg-[#EA580C] text-sm font-semibold text-white hover:bg-[#C2410C] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'A inicializar...' : 'Concluir Setup'}
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="w-full min-h-[40px] text-xs font-medium text-slate-400 hover:text-white"
                >
                  Terminar Sessão
                </button>
              </form>
            )}

            {phase === 'missing_profile' && (
              <div className="space-y-4">
                <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs font-medium text-amber-100 leading-relaxed">
                  Conta autenticada, mas o perfil institucional ainda não foi provisionado ou
                  activado pelo Administrador competente.
                </div>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="w-full min-h-[46px] rounded-xl bg-[#EA580C] text-sm font-semibold text-white hover:bg-[#C2410C] transition-colors"
                >
                  Terminar Sessão
                </button>
              </div>
            )}
          </section>

          {import.meta.env.DEV &&
            onDevQuickLogin &&
            (phase === 'unconfigured' || phase === 'unauthenticated' || phase === 'blocked') && (
              <section className="rounded-xl border border-dashed border-amber-400/40 bg-amber-500/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                    <Terminal className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
                    <span>Acesso Rápido DEV (Sandbox Local)</span>
                  </div>
                  <span className="text-[10px] font-mono text-amber-300">
                    Apenas Desenvolvimento
                  </span>
                </div>
                <form onSubmit={(e) => void handleDevSubmit(e)} className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      value={devCode}
                      onChange={(e) => setDevCode(e.target.value)}
                      placeholder="Código DEV"
                      aria-label="Código de acesso DEV"
                      className="w-full min-h-[40px] rounded-lg border border-amber-400/40 bg-[#07101F] px-3 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                    <select
                      aria-label="Destino DEV"
                      value={devPanel}
                      onChange={(e) =>
                        setDevPanel(e.target.value as 'central' | 'operational')
                      }
                      className="w-full min-h-[40px] rounded-lg border border-amber-400/40 bg-[#07101F] px-2.5 text-xs font-medium text-white"
                    >
                      <option value="central">Painel Central (SuperAdmin)</option>
                      <option value="operational">Painel Operacional</option>
                    </select>
                  </div>

                  {devPanel === 'operational' && (
                    <select
                      aria-label="Perfil DEV"
                      value={devRole}
                      onChange={(e) => setDevRole(e.target.value as RoleCode)}
                      className="w-full min-h-[38px] rounded-lg border border-amber-400/40 bg-[#07101F] px-2.5 text-xs text-white"
                    >
                      {(
                        [
                          'ADMIN_NACIONAL',
                          'ADMIN_PROVINCIAL',
                          'ADMIN_MUNICIPAL',
                          'OPERADOR',
                          'AUDITOR_NACIONAL',
                          'AUDITOR_PROVINCIAL',
                        ] as RoleCode[]
                      ).map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="submit"
                    disabled={devSubmitting}
                    className="w-full min-h-[40px] rounded-lg bg-[#162C52] hover:bg-[#1E3A6D] text-xs font-semibold text-white transition-colors disabled:opacity-50"
                  >
                    {devSubmitting ? 'A iniciar Sandbox DEV...' : 'Entrar no Ambiente DEV'}
                  </button>
                </form>
              </section>
            )}

          <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
            <span>SINCRA · Controlo Patrimonial Institucional</span>
            {(phase === 'unauthenticated' || phase === 'blocked') && viewMode === 'login' && (
              <button
                type="button"
                onClick={() => switchViewMode('bootstrap_signup')}
                className="text-slate-400 hover:text-white transition-colors py-1"
              >
                Primeiro arranque? Provisionar 1.º Admin
              </button>
            )}
          </footer>
        </div>
      </main>
    </div>
  );
}
