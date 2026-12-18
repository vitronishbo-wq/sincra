import { AlertTriangle, ArrowLeft, Eye, EyeOff, Lock, ShieldAlert } from 'lucide-react';
import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { isDevSandboxRepositoriesActive } from '../services/repositories';

interface CentralLoginGateModalProps {
  error: string | null;
  transitioning: boolean;
  onAuthenticate: (email: string, password: string) => Promise<void>;
  onAuthenticateWithGoogle?: () => Promise<void>;
  onCancel: () => Promise<void>;
}

export function CentralLoginGateModal({
  error,
  transitioning,
  onAuthenticate,
  onAuthenticateWithGoogle,
  onCancel,
}: CentralLoginGateModalProps) {
  const isDevSandbox = import.meta.env.DEV && isDevSandboxRepositoriesActive();
  const [email, setEmail] = useState(isDevSandbox ? 'admin.nacional@sincra.dev' : '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handlePasswordKeyEvent = (e: KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await onAuthenticate(email, password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Falha na autenticação central.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAuth = async () => {
    if (!onAuthenticateWithGoogle) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onAuthenticateWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Falha na autenticação Google.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError ?? error;

  return (
    <div className="min-h-screen w-full bg-[#091529] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-[420px] rounded-xl border border-slate-700/80 bg-[#0F203D] p-6 sm:p-7 shadow-2xl space-y-5">
        <div className="flex items-start gap-3 pb-4 border-b border-white/10">
          <div className="h-10 w-10 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
            <ShieldAlert className="h-5 w-5 text-amber-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-mono tracking-wide text-amber-300">
              Administração Central · SINCRA
            </div>
            <h1 className="text-lg font-bold text-white mt-0.5">
              Reautenticação Obrigatória
            </h1>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              O contexto operacional anterior e o cache local foram encerrados. Valide a sua
              conta <strong className="text-white">ADMIN_NACIONAL</strong> com Google verificada.
            </p>
            {isDevSandbox && (
              <p className="text-[11px] text-amber-300 mt-1.5">
                Sandbox DEV activo: utilize o código DEV como palavra-passe.
              </p>
            )}
          </div>
        </div>

        {displayError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2"
          >
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{displayError}</span>
          </div>
        )}

        {onAuthenticateWithGoogle && (
          <div className="space-y-3">
            <button
              type="button"
              disabled={submitting || transitioning}
              onClick={() => void handleGoogleAuth()}
              className="w-full min-h-[46px] rounded-lg bg-white hover:bg-slate-100 text-[#091529] text-sm font-bold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.73-2.46 1.16-4.22 1.16-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.02 21.14 7.19 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.02 14.01A7.18 7.18 0 0 1 4.64 12c0-.7.13-1.38.38-2.01V6.85H1.01A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.01 5.15l4.01-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.19 0 3.02 2.86 1.01 6.85l4.01 3.14C6 6.94 8.75 4.75 12 4.75Z"
                />
              </svg>
              <span>Entrar com Conta Google</span>
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-white/10" />
              <span className="mx-3 text-[10px] uppercase tracking-wider text-slate-400">
                ou credenciais institucionais
              </span>
              <div className="flex-grow border-t border-white/10" />
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} autoComplete="off" className="space-y-3.5">
          <div>
            <label htmlFor="central-email" className="block text-xs font-medium text-slate-200 mb-1.5">
              Email Institucional (SuperAdmin)
            </label>
            <input
              id="central-email"
              type="email"
              required
              autoComplete="off"
              autoFocus={!onAuthenticateWithGoogle}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="comando.nacional@instituicao.ao"
              className="w-full min-h-[44px] rounded-lg border border-slate-600 bg-[#091529] px-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="central-password"
              className="block text-xs font-medium text-slate-200 mb-1.5"
            >
              Palavra-passe
            </label>
            <div className="relative">
              <input
                id="central-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={handlePasswordKeyEvent}
                onKeyUp={handlePasswordKeyEvent}
                placeholder="••••••••"
                className="w-full min-h-[44px] rounded-lg border border-slate-600 bg-[#091529] pl-3 pr-11 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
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
            disabled={submitting || transitioning}
            className="w-full min-h-[46px] rounded-lg bg-amber-500 hover:bg-amber-400 text-[#091529] text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {submitting || transitioning
                ? 'A validar no servidor...'
                : 'Validar e Abrir Painel Central'}
            </span>
          </button>
        </form>

        <div className="pt-2 border-t border-white/10">
          <button
            type="button"
            disabled={submitting || transitioning}
            onClick={() => void onCancel()}
            className="w-full min-h-[42px] rounded-lg border border-white/15 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Voltar ao Login Operacional</span>
          </button>
        </div>
      </div>
    </div>
  );
}
