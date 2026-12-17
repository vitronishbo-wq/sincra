import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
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
import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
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
  onSignIn: (email: string, password: string) => Promise<void>;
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
  onSignIn,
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

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [contingencySummary, setContingencySummary] = useState(() =>
    inspectTerminalContingencySummary()
  );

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
    <div className="min-h-screen w-full bg-[#F4F6F9] text-[#13233D] grid grid-cols-1 lg:grid-cols-12">
      {/* Coluna Esquerda — Presença Arquitectónica & Cartografia Nacional */}
      <aside className="relative bg-[#0B1A33] text-white lg:col-span-6 flex flex-col justify-between px-6 py-6 sm:px-10 sm:py-8 lg:px-12 lg:py-10 overflow-hidden border-b lg:border-b-0 lg:border-r border-[#162C52]">
        {/* Malha técnica arquitectónica discreta */}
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

        {/* Marca Institucional */}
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

        {/* Cartografia de Jurisdição Territorial (Desktop & Tablet) */}
        <div className="relative z-10 hidden md:flex flex-col items-center justify-center my-6">
          <div className="w-full max-w-[360px] lg:max-w-[400px]">
            <svg
              viewBox={ANGOLA_VIEWBOX}
              role="img"
              aria-label="Mapa territorial oficial das 21 províncias de Angola"
              className="w-full h-auto drop-shadow-sm"
            >
              {ANGOLA_PROJECTED_PROVINCES.map((prov) => (
                <path
                  key={prov.provinceId}
                  d={prov.pathD}
                  fill={prov.isCapital ? '#1E3A6D' : '#112547'}
                  stroke="#355891"
                  strokeWidth={prov.isCapital ? '1.6' : '1.1'}
                  strokeLinejoin="round"
                />
              ))}
              {ANGOLA_PROJECTED_PROVINCES.filter((p) => p.isCapital).map((cap) => (
                <g key={cap.provinceId}>
                  <circle cx={cap.center[0]} cy={cap.center[1]} r="5" fill="#FACC15" opacity="0.25" />
                  <circle cx={cap.center[0]} cy={cap.center[1]} r="2.3" fill="#FACC15" />
                </g>
              ))}
            </svg>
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

        {/* Pilares Institucionais sem caixas redundantes */}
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

      {/* Coluna Direita — Portal de Autenticação */}
      <main className="lg:col-span-6 flex flex-col items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="w-full max-w-[430px] space-y-5">
          {/* Barra de Contexto Pré-Autenticação (Sem PII, Zero Pills) */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-0.5">
            <div className="flex items-center gap-2 font-medium">
              {isOnline ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span className="text-slate-700">Ligação Online</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                  <span className="text-amber-800 font-semibold">Terminal Sem Rede</span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>Acesso Autorizado</span>
            </div>

            {contingencySummary.hasPending && (
              <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-800">
                {contingencySummary.pendingCount} pendente(s) neste terminal
              </span>
            )}
          </div>

          {/* Aviso anónimo de contingência pré-login ou modo offline */}
          {contingencySummary.hasPending && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 leading-relaxed flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Este terminal contém{' '}
                <strong className="tabular-nums">{contingencySummary.pendingCount}</strong>{' '}
                registo(s) em fila de contingência offline. Autentique com a conta proprietária para
                concluir a sincronização segura.
              </span>
            </div>
          )}

          {!isOnline && (
            <div className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs text-slate-700 leading-relaxed flex items-start gap-2.5">
              <WifiOff className="h-4 w-4 text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Sem ligação à internet. A autenticação inicial requer conectividade ao servidor para
                validar credenciais e política do sector.
              </span>
            </div>
          )}

          {/* Superfície Principal Única */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            {activeError && (
              <div
                role="alert"
                className="mb-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900 flex items-start gap-2"
              >
                <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{activeError}</span>
              </div>
            )}

            {infoMessage && (
              <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 flex items-start gap-2">
                <CheckCircle2
                  className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{infoMessage}</span>
              </div>
            )}

            {phase === 'unconfigured' && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#13233D]">
                    Ambiente não configurado
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Defina as variáveis Firebase no ficheiro <span className="font-mono">.env</span>{' '}
                    para activar a autenticação.
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 font-mono text-[11px] text-slate-700 space-y-1">
                  <div>VITE_FIREBASE_API_KEY</div>
                  <div>VITE_FIREBASE_AUTH_DOMAIN</div>
                  <div>VITE_FIREBASE_PROJECT_ID</div>
                  <div>VITE_FIREBASE_APP_ID</div>
                </div>
              </div>
            )}

            {phase === 'loading' && (
              <div className="py-10 text-center space-y-2">
                <div className="mx-auto h-6 w-6 rounded-full border-2 border-[#13294B] border-t-transparent animate-spin" />
                <div className="text-sm font-medium text-[#13233D]">
                  {stageMessage || 'A verificar sessão institucional...'}
                </div>
              </div>
            )}

            {(phase === 'unauthenticated' || phase === 'blocked') && (
              <>
                <div className="mb-6">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-[#13233D] text-balance">
                    {viewMode === 'reset'
                      ? 'Recuperar acesso'
                      : viewMode === 'bootstrap_signup'
                        ? 'Provisionamento Inicial'
                        : viewMode === 'token_activate'
                          ? 'Activar Conta Institucional'
                          : 'Aceder ao Sistema'}
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {viewMode === 'reset'
                      ? 'Introduza o seu email institucional para receber instruções seguras de reposição.'
                      : viewMode === 'bootstrap_signup'
                        ? 'Registo único do 1.º Administrador Nacional (bloqueado automaticamente após inicialização).'
                        : viewMode === 'token_activate'
                          ? 'Valide o token único de uso exclusivo emitido pelo Comando Central para criar a sua conta.'
                          : 'Utilize as suas credenciais institucionais para aceder à sua unidade operacional.'}
                  </p>
                </div>

                {viewMode === 'token_activate' ? (
                  <div className="space-y-4">
                    {!tokenPreview ? (
                      <form onSubmit={(e) => void handleValidateActivationToken(e)} className="space-y-4">
                        <div>
                          <label
                            htmlFor="sincra-activation-token"
                            className="block text-xs font-semibold text-slate-700 mb-1.5"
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
                            className="w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-mono uppercase text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#13294B]/20 focus:border-[#13294B]"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={tokenValidating || !rawToken.trim()}
                          className="w-full min-h-[46px] rounded-lg bg-[#13294B] hover:bg-[#1B3966] text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                        >
                          <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{tokenValidating ? 'A validar token...' : 'Validar Token Único'}</span>
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={(e) => void handleActivateWithTokenSubmit(e)} className="space-y-4">
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-emerald-950">Token válido e vinculado</span>
                            <button
                              type="button"
                              onClick={() => {
                                setTokenPreview(null);
                                setLocalError(null);
                              }}
                              className="text-[11px] font-semibold text-[#13294B] hover:underline"
                            >
                              Trocar token
                            </button>
                          </div>
                          <div className="text-emerald-900">
                            <strong>Perfil:</strong> {ROLE_LABELS[tokenPreview.role]} ·{' '}
                            {SCOPE_MODE_LABELS[tokenPreview.scopeMode]}
                          </div>
                          <div className="text-emerald-900">
                            <strong>Unidade:</strong>{' '}
                            {tokenPreview.unitCode
                              ? `[${tokenPreview.unitCode}] (${tokenPreview.unidadeId})`
                              : tokenPreview.unidadeId}
                          </div>
                          <div className="text-[11px] font-mono text-emerald-800">
                            Expira em: {new Date(tokenPreview.expiraEm).toLocaleString('pt-AO')}
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="sincra-activate-nome"
                            className="block text-xs font-semibold text-slate-700 mb-1.5"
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
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-[#13233D] focus:outline-none focus:ring-2 focus:ring-[#13294B]/20 focus:border-[#13294B]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="sincra-activate-email"
                            className="block text-xs font-semibold text-slate-700 mb-1.5"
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
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-[#13233D] focus:outline-none focus:ring-2 focus:ring-[#13294B]/20 focus:border-[#13294B]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="sincra-activate-password"
                            className="block text-xs font-semibold text-slate-700 mb-1.5"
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
                              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-3.5 pr-11 text-sm text-[#13233D] focus:outline-none focus:ring-2 focus:ring-[#13294B]/20 focus:border-[#13294B]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={
                                showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'
                              }
                              className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-[#13233D]"
                            >
                              {showPassword ? (
                                <EyeOff className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                          {capsLockOn && (
                            <p className="mt-1.5 text-[11px] font-medium text-amber-800">
                              Atenção: tecla Caps Lock (Maiúsculas) activada.
                            </p>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full min-h-[46px] rounded-lg bg-[#13294B] hover:bg-[#1B3966] text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                        >
                          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{submitting ? 'A activar conta...' : 'Concluir Activação'}</span>
                        </button>
                      </form>
                    )}

                    <button
                      type="button"
                      onClick={() => switchViewMode('login')}
                      className="w-full min-h-[42px] rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 transition-colors"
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
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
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
                        className="w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#13294B]/20 focus:border-[#13294B]"
                      />
                    </div>

                    {viewMode !== 'reset' && (
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label
                            htmlFor="sincra-login-password"
                            className="block text-xs font-semibold text-slate-700"
                          >
                            Palavra-passe
                          </label>
                          {viewMode === 'login' && (
                            <button
                              type="button"
                              onClick={() => switchViewMode('reset')}
                              className="text-xs font-medium text-[#1D3B6B] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#13294B]/30 rounded px-1 whitespace-nowrap"
                            >
                              Esqueceu a palavra-passe?
                            </button>
                          )}
                        </div>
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
                            className="w-full min-h-[46px] rounded-lg border border-slate-300 bg-white pl-3.5 pr-11 text-sm text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#13294B]/20 focus:border-[#13294B]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={
                              showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'
                            }
                            className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-[#13233D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#13294B]/30"
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                        {capsLockOn && (
                          <p className="mt-1.5 text-[11px] font-medium text-amber-800">
                            Atenção: tecla Caps Lock (Maiúsculas) activada.
                          </p>
                        )}
                      </div>
                    )}

                    {stageMessage && (
                      <div
                        aria-live="polite"
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-[#13233D] flex items-center gap-2.5"
                      >
                        <span className="h-3.5 w-3.5 rounded-full border-2 border-[#13294B] border-t-transparent animate-spin shrink-0" />
                        <span>{stageMessage}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-[48px] rounded-lg bg-[#13294B] hover:bg-[#1B3966] text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#13294B]"
                    >
                      {viewMode === 'reset' ? (
                        <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span className="whitespace-nowrap">
                        {submitting
                          ? viewMode === 'reset'
                            ? 'A enviar instruções...'
                            : 'A validar acesso...'
                          : viewMode === 'reset'
                            ? 'Enviar Link de Recuperação'
                            : viewMode === 'bootstrap_signup'
                              ? 'Criar 1.º Administrador'
                              : 'Entrar na Plataforma'}
                      </span>
                    </button>

                    {viewMode === 'login' && onVerifyActivationToken && onActivateWithToken && (
                      <button
                        type="button"
                        onClick={() => switchViewMode('token_activate')}
                        className="w-full min-h-[42px] rounded-lg border border-slate-200 text-xs font-semibold text-[#13294B] hover:bg-slate-50 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Activar conta com Token</span>
                      </button>
                    )}

                    {viewMode !== 'login' && (
                      <button
                        type="button"
                        onClick={() => switchViewMode('login')}
                        className="w-full min-h-[42px] rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Voltar ao Acesso Regular</span>
                      </button>
                    )}
                  </form>
                )}
              </>
            )}

            {phase === 'email_unverified' && (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <MailCheck className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#13233D]">
                      Verificação de Email Pendente
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Confirme a ligação enviada para <strong className="text-[#13233D]">{authEmail}</strong>{' '}
                      antes de prosseguir.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onRecheckVerification()}
                  className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-sm font-semibold text-white hover:bg-[#1B3966] transition-colors"
                >
                  Confirmar Verificação
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onResendVerification();
                    setInfoMessage('Email de verificação reenviado.');
                  }}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 text-sm font-medium text-[#13233D] hover:bg-slate-50 transition-colors"
                >
                  Reenviar Email
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="w-full min-h-[40px] text-xs font-medium text-slate-600 hover:text-[#13233D]"
                >
                  Terminar Sessão
                </button>
              </div>
            )}

            {phase === 'needs_bootstrap' && (
              <form onSubmit={(e) => void handleBootstrapSubmit(e)} className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#13233D]">
                    Configuração Inicial da Unidade Sede
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Defina o primeiro comando nacional e o perfil do administrador fundador.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={adminNome}
                    onChange={(e) => setAdminNome(e.target.value)}
                    placeholder="Nome do Administrador"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Unidade Sede
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={unidadeNome}
                    onChange={(e) => setUnidadeNome(e.target.value)}
                    placeholder="Comando Nacional Luanda"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Código
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={unidadeCodigo}
                      onChange={(e) => setUnidadeCodigo(e.target.value)}
                      placeholder="CNL-01"
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Província
                    </label>
                    <select
                      value={provincia}
                      onChange={(e) => setProvincia(e.target.value as AngolaProvince)}
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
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
                  className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-sm font-semibold text-white hover:bg-[#1B3966] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'A inicializar...' : 'Concluir Setup'}
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="w-full min-h-[40px] text-xs font-medium text-slate-600 hover:text-[#13233D]"
                >
                  Terminar Sessão
                </button>
              </form>
            )}

            {phase === 'missing_profile' && (
              <div className="space-y-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs font-medium text-amber-950 leading-relaxed">
                  Conta autenticada, mas o perfil institucional ainda não foi provisionado ou
                  activado pelo Administrador competente.
                </div>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="w-full min-h-[46px] rounded-lg bg-[#13294B] text-sm font-semibold text-white hover:bg-[#1B3966] transition-colors"
                >
                  Terminar Sessão
                </button>
              </div>
            )}
          </section>

          {import.meta.env.DEV &&
            onDevQuickLogin &&
            (phase === 'unconfigured' || phase === 'unauthenticated' || phase === 'blocked') && (
              <section className="rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#13233D]">
                    <Terminal className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                    <span>Acesso Rápido DEV (Sandbox Local)</span>
                  </div>
                  <span className="text-[10px] font-mono text-amber-800">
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
                      className="w-full min-h-[40px] rounded-lg border border-amber-300 bg-white px-3 text-sm font-mono text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                    <select
                      aria-label="Destino DEV"
                      value={devPanel}
                      onChange={(e) =>
                        setDevPanel(e.target.value as 'central' | 'operational')
                      }
                      className="w-full min-h-[40px] rounded-lg border border-amber-300 bg-white px-2.5 text-xs font-medium text-[#13233D]"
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
                      className="w-full min-h-[38px] rounded-lg border border-amber-300 bg-white px-2.5 text-xs text-[#13233D]"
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
                    className="w-full min-h-[40px] rounded-lg bg-[#13294B] hover:bg-[#1B3966] text-xs font-semibold text-white transition-colors disabled:opacity-50"
                  >
                    {devSubmitting ? 'A iniciar Sandbox DEV...' : 'Entrar no Ambiente DEV'}
                  </button>
                </form>
              </section>
            )}

          {/* Rodapé minimalista — Higiene de Superfície (Setup discreto fora do foco principal) */}
          <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
            <span>SINCRA · Controlo Patrimonial Institucional</span>
            {(phase === 'unauthenticated' || phase === 'blocked') && viewMode === 'login' && (
              <button
                type="button"
                onClick={() => switchViewMode('bootstrap_signup')}
                className="text-slate-500 hover:text-[#13233D] transition-colors py-1"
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
