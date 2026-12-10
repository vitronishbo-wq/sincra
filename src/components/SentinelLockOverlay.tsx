import { AlertTriangle, Lock, LogOut, Shield, ShieldCheck, Unlock, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  configureAndLockSentinel,
  SENTINEL_MAX_ATTEMPTS,
  validateShiftPinFormat,
  verifySentinelPin,
} from '../services/auth/sentinelPin';
import {
  ROLE_LABELS,
  type ActorContext,
  type NetworkSyncState,
  type SectorCapabilities,
} from '../types';

interface SentinelPinSetupModalProps {
  open: boolean;
  actor: ActorContext;
  onClose: () => void;
  onLocked: () => void;
}

export function SentinelPinSetupModal({
  open,
  actor,
  onClose,
  onLocked,
}: SentinelPinSetupModalProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const check = validateShiftPinFormat(pin);
    if (!check.valid) {
      setError(check.reason ?? 'PIN inválido.');
      return;
    }
    if (pin !== confirmPin) {
      setError('Os dois PINs de turno não coincidem.');
      return;
    }

    setSaving(true);
    try {
      await configureAndLockSentinel(actor.uid, pin, true);
      setPin('');
      setConfirmPin('');
      onLocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível activar o bloqueio.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sentinel-setup-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    >
      <div className="w-full max-w-[400px] rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Shield className="h-5 w-5 text-[#13294B] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 id="sentinel-setup-title" className="text-sm font-bold text-[#13233D]">
                Activar Modo Sentinela (PIN de Turno)
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Defina um PIN numérico de 6 dígitos para bloquear este terminal rapidamente sem
                encerrar a sessão nem perder registos em fila offline.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="h-8 w-8 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div>
            <label htmlFor="sentinel-pin-1" className="block text-xs font-semibold text-slate-700 mb-1">
              PIN de Turno (6 dígitos)
            </label>
            <input
              id="sentinel-pin-1"
              type="password"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 font-mono text-base tracking-[0.35em] text-[#13233D] focus:outline-none focus:ring-2 focus:ring-[#13294B]/20 focus:border-[#13294B]"
            />
          </div>

          <div>
            <label htmlFor="sentinel-pin-2" className="block text-xs font-semibold text-slate-700 mb-1">
              Confirmar PIN de Turno
            </label>
            <input
              id="sentinel-pin-2"
              type="password"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 font-mono text-base tracking-[0.35em] text-[#13233D] focus:outline-none focus:ring-2 focus:ring-[#13294B]/20 focus:border-[#13294B]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-slate-300 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] rounded-lg bg-[#13294B] px-4 text-xs font-semibold text-white hover:bg-[#1B3966] disabled:opacity-50"
            >
              {saving ? 'A activar...' : 'Guardar e Bloquear'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SentinelLockOverlayProps {
  actor: ActorContext;
  unitName: string;
  networkSyncState: NetworkSyncState;
  pendingWritesCount: number;
  capabilities: SectorCapabilities;
  onUnlock: () => void;
  onForceFullSignOut: (reason?: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function SentinelLockOverlay({
  actor,
  unitName,
  networkSyncState,
  pendingWritesCount,
  capabilities,
  onUnlock,
  onForceFullSignOut,
}: SentinelLockOverlayProps) {
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [error, setError] = useState<string | null>(null);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number>(SENTINEL_MAX_ATTEMPTS);
  const [verifying, setVerifying] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  const submitPin = async (pinValue: string) => {
    setError(null);
    setVerifying(true);
    try {
      const result = await verifySentinelPin(actor.uid, pinValue);
      if (result.ok) {
        onUnlock();
        return;
      }
      setAttemptsRemaining(result.attemptsRemaining);
      setDigits(['', '', '', '', '', '']);
      if (result.lockedOut) {
        onForceFullSignOut(result.reason);
        return;
      }
      setError(result.reason ?? 'PIN incorrecto.');
      inputRefs.current[0]?.focus();
    } finally {
      setVerifying(false);
    }
  };

  const handleDigitChange = (index: number, rawValue: string) => {
    const clean = rawValue.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    const next = [...digits];
    next[index] = clean[clean.length - 1];
    setDigits(next);
    setError(null);

    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    } else if (next.every((d) => d.length === 1)) {
      void submitPin(next.join(''));
    }
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setDigits(next);
    setError(null);
    if (pasted.length === 6) {
      void submitPin(pasted);
    } else {
      inputRefs.current[Math.min(5, pasted.length)]?.focus();
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitPin(digits.join(''));
  };

  const policySummary = capabilities.isLockdown
    ? 'Lockdown'
    : `Nível ${capabilities.effectiveLevel}`;

  return (
    <div className="min-h-screen w-full relative bg-[#07101F] text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6 overflow-hidden">
      {/* Malha técnica discreta */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full opacity-[0.09]"
      >
        <defs>
          <pattern id="sentinel-grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#60A5FA" strokeWidth="0.6" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#sentinel-grid)" />
      </svg>

      <div className="relative z-10 w-full max-w-[430px] space-y-5">
        {/* Cabeçalho de contexto operacional (sem pílulas, separadores limpos) */}
        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>SINCRA · Terminal Bloqueado</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-slate-400">
            <span className="text-slate-200 font-medium truncate max-w-[200px]">{unitName}</span>
            <span aria-hidden="true">·</span>
            <span>{networkSyncState}{pendingWritesCount > 0 ? ` (${pendingWritesCount})` : ''}</span>
            <span aria-hidden="true">·</span>
            <span className={capabilities.isLockdown ? 'text-rose-300 font-semibold' : 'text-slate-300'}>
              {policySummary}
            </span>
          </div>
        </div>

        {/* Cartão Sentinela (superfície única elevada) */}
        <section className="rounded-xl border border-slate-700/80 bg-[#0C172B] p-6 sm:p-7 shadow-2xl space-y-5">
          <div>
            <div className="text-xs font-medium text-slate-400 mb-2">Operador em Turno</div>
            <div className="rounded-lg border border-blue-500/40 bg-[#10203B] px-3.5 py-3 flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-[#162C52] border border-blue-400/25 flex items-center justify-center font-display text-xs font-bold text-blue-200 shrink-0">
                {getInitials(actor.nome)}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{actor.nome}</div>
                <div className="text-xs text-slate-300 truncate">{ROLE_LABELS[actor.role]}</div>
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-2.5 text-xs text-rose-200 flex items-start gap-2"
            >
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <label
                  htmlFor="sentinel-digit-0"
                  className="text-xs font-medium text-slate-300"
                >
                  Introduza o PIN de turno (6 dígitos)
                </label>
                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                  {attemptsRemaining}/{SENTINEL_MAX_ATTEMPTS}
                </span>
              </div>

              <div className="grid grid-cols-6 gap-2">
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    id={`sentinel-digit-${index}`}
                    ref={(el) => {
                      inputRefs.current[index] = el;
                    }}
                    type="password"
                    inputMode="numeric"
                    maxLength={1}
                    aria-label={`Dígito ${index + 1} do PIN`}
                    value={digit}
                    onChange={(e) => handleDigitChange(index, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(index, e)}
                    onPaste={handlePaste}
                    className="h-12 w-full rounded-lg border border-slate-700 bg-[#07101F] text-center font-mono text-lg text-white focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={verifying || digits.some((d) => !d)}
              className="w-full min-h-[48px] rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <Unlock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{verifying ? 'A validar...' : 'Desbloquear Terminal'}</span>
            </button>
          </form>

          {forgotOpen ? (
            <div className="rounded-lg border border-slate-700 bg-[#07101F]/90 p-3.5 text-xs text-slate-300 space-y-2.5">
              <p className="leading-relaxed">
                O PIN de turno é efémero e não pode ser recuperado. Para continuar, encerre a
                sessão e autentique novamente com a palavra-passe. Os registos offline pendentes
                continuam preservados na fila da sua conta.
              </p>
              <button
                type="button"
                onClick={() => onForceFullSignOut()}
                className="w-full min-h-[38px] rounded-md bg-rose-700 hover:bg-rose-600 text-xs font-semibold text-white"
              >
                Encerrar e Autenticar Novamente
              </button>
            </div>
          ) : (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="text-xs font-medium text-slate-300 hover:text-white transition-colors py-1"
              >
                Esqueceu o PIN de turno?
              </button>
            </div>
          )}
        </section>

        {/* Rodapé de sessão limpa */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-400">
          <span className="truncate max-w-[220px]">{actor.email}</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onForceFullSignOut()}
            className="inline-flex items-center gap-1.5 text-slate-200 hover:text-white font-medium transition-colors"
          >
            <LogOut className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
            <span>Terminar Sessão</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export { Lock };
