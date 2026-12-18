import {
  AlertTriangle,
  ChevronDown,
  Lock,
  LogOut,
  Shield,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  configureAndLockSentinel,
  listTerminalSentinelOperators,
  SENTINEL_MAX_ATTEMPTS,
  validateShiftPinFormat,
  verifySentinelPin,
  type SentinelOperatorMeta,
} from '../services/auth/sentinelPin';
import {
  ROLE_LABELS,
  type ActorContext,
  type NetworkSyncState,
  type SectorCapabilities,
} from '../types';
import { getPersonnelOperationalCodename } from '../utils/masking';

interface SentinelPinSetupModalProps {
  open: boolean;
  actor: ActorContext;
  mandatory?: boolean;
  mustChangeAuthPin?: boolean;
  codename?: string;
  unitName?: string;
  onCompletePinSetup?: (pin6: string) => Promise<void>;
  onSignOut?: () => void;
  onClose: () => void;
  onLocked: () => void;
}

export function SentinelPinSetupModal({
  open,
  actor,
  mandatory = false,
  mustChangeAuthPin = false,
  codename,
  unitName,
  onCompletePinSetup,
  onSignOut,
  onClose,
  onLocked,
}: SentinelPinSetupModalProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const safeCodename =
    codename?.trim() ||
    actor.sessionAlias ||
    getPersonnelOperationalCodename(actor.uid);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const check = validateShiftPinFormat(pin);
    if (!check.valid) {
      setError(check.reason ?? 'PIN inválido.');
      return;
    }
    if (pin !== confirmPin) {
      setError('Os dois PINs não coincidem.');
      return;
    }

    setSaving(true);
    try {
      if (onCompletePinSetup) {
        await onCompletePinSetup(pin);
        setPin('');
        setConfirmPin('');
        onClose();
      } else {
        await configureAndLockSentinel(actor.uid, pin, true, undefined, {
          codename: safeCodename,
          roleLabel: ROLE_LABELS[actor.role],
          unitLabel: unitName || actor.unidadeId,
        });
        setPin('');
        setConfirmPin('');
        onLocked();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível guardar o PIN de 6 dígitos.'
      );
    } finally {
      setSaving(false);
    }
  };

  const title = mustChangeAuthPin
    ? 'Definir PIN Pessoal de 6 Dígitos'
    : onCompletePinSetup
      ? 'Definir PIN de Acesso Rápido (6 Dígitos)'
      : 'Activar Bloqueio de Terminal (PIN)';

  const description = mustChangeAuthPin
    ? 'O PIN provisório atribuído pelo Administrador deve ser substituído agora pelo seu PIN pessoal antes de operar o terminal.'
    : onCompletePinSetup
      ? 'Defina o seu PIN numérico de 6 dígitos para este terminal. Ao reabrir o sistema, o desbloqueio será imediato e automático ao digitar os 6 dígitos.'
      : 'Defina um PIN numérico de 6 dígitos para bloquear o terminal sem encerrar a sessão nem perder registos em fila offline.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sentinel-setup-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B16]/80 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-[420px] rounded-xl border border-slate-700/80 bg-[#0C172B] text-slate-100 p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-[#EA580C]/15 border border-[#EA580C]/35 flex items-center justify-center shrink-0 mt-0.5">
              <Shield className="h-4.5 w-4.5 text-[#FB923C]" aria-hidden="true" />
            </div>
            <div>
              <h2 id="sentinel-setup-title" className="text-sm font-bold text-white">
                {title}
              </h2>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">{description}</p>
            </div>
          </div>
          {!mandatory && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="h-8 w-8 rounded-md flex items-center justify-center text-slate-400 hover:bg-white/10 hover:text-white shrink-0"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="rounded-lg border border-slate-700/70 bg-[#07101F] px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-400">Operador</span>
          <span className="font-mono font-semibold text-white truncate">
            {safeCodename} · {ROLE_LABELS[actor.role]}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div>
            <label htmlFor="sentinel-pin-1" className="block text-xs font-medium text-slate-300 mb-1.5">
              Novo PIN de 6 dígitos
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
              className="w-full min-h-[46px] rounded-lg border border-slate-700 bg-[#07101F] px-3.5 font-mono text-lg tracking-[0.4em] text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#EA580C]/35 focus:border-[#EA580C]"
            />
          </div>

          <div>
            <label htmlFor="sentinel-pin-2" className="block text-xs font-medium text-slate-300 mb-1.5">
              Confirmar PIN de 6 dígitos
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
              className="w-full min-h-[46px] rounded-lg border border-slate-700 bg-[#07101F] px-3.5 font-mono text-lg tracking-[0.4em] text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#EA580C]/35 focus:border-[#EA580C]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
            {mandatory && onSignOut ? (
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[40px] px-2 text-xs font-medium text-slate-400 hover:text-white transition-colors"
              >
                Terminar Sessão
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] rounded-lg border border-slate-700 px-3.5 text-xs font-medium text-slate-300 hover:bg-white/5"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              disabled={saving || pin.length !== 6 || confirmPin.length !== 6}
              className="min-h-[44px] rounded-lg bg-[#EA580C] hover:bg-[#C2410C] px-5 text-xs font-semibold text-white transition-colors disabled:opacity-50"
            >
              {saving
                ? 'A guardar PIN...'
                : onCompletePinSetup
                  ? 'Confirmar PIN e Entrar'
                  : 'Guardar e Bloquear'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SentinelLockOverlayProps {
  actor: ActorContext;
  profileCodename?: string;
  unitName: string;
  networkSyncState: NetworkSyncState;
  pendingWritesCount: number;
  capabilities?: SectorCapabilities;
  onUnlock: () => void;
  onSwitchOperator?: (codename: string, pendingWritesCount: number) => void;
  onForceFullSignOut: (reason?: string) => void;
}

function LockCrestSvg() {
  return (
    <svg viewBox="0 0 40 44" fill="none" aria-hidden="true" className="h-9 w-9 shrink-0">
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

export function SentinelLockOverlay({
  actor,
  profileCodename,
  unitName,
  networkSyncState,
  pendingWritesCount,
  capabilities,
  onUnlock,
  onSwitchOperator,
  onForceFullSignOut,
}: SentinelLockOverlayProps) {
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [error, setError] = useState<string | null>(null);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number>(SENTINEL_MAX_ATTEMPTS);
  const [verifying, setVerifying] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [selectedUid, setSelectedUid] = useState<string>(actor.uid);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    setSelectedUid(actor.uid);
  }, [actor.uid]);

  const activeOperatorMeta: SentinelOperatorMeta = useMemo(
    () => ({
      uid: actor.uid,
      codename:
        profileCodename?.trim() ||
        actor.sessionAlias ||
        getPersonnelOperationalCodename(actor.uid),
      roleLabel: ROLE_LABELS[actor.role],
      unitLabel: unitName,
    }),
    [actor.role, actor.sessionAlias, actor.uid, profileCodename, unitName]
  );

  // Selector estritamente zero-PII: lista apenas Codinome · Perfil dos operadores no terminal
  const operatorOptions = useMemo(() => {
    const stored = listTerminalSentinelOperators();
    const map = new Map<string, SentinelOperatorMeta>();
    map.set(activeOperatorMeta.uid, activeOperatorMeta);
    for (const item of stored) {
      if (!map.has(item.uid)) {
        map.set(item.uid, item);
      }
    }
    return Array.from(map.values());
  }, [activeOperatorMeta]);

  const selectedOperator =
    operatorOptions.find((op) => op.uid === selectedUid) ?? activeOperatorMeta;
  const isCurrentSessionOperator = selectedOperator.uid === actor.uid;

  useEffect(() => {
    if (isCurrentSessionOperator) {
      inputRefs.current[0]?.focus();
    }
  }, [isCurrentSessionOperator]);

  const submitPin = async (pinValue: string) => {
    if (verifying || !isCurrentSessionOperator) return;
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
      // Desbloqueio automático ao digitar o 6.º dígito, sem necessidade de Enter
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

  const policySummary = capabilities?.isLockdown
    ? 'Lockdown'
    : `Nível ${capabilities?.effectiveLevel ?? 1}`;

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

      <div className="relative z-10 w-full max-w-[440px] space-y-5">
        {/* Identidade institucional + chip discreto de unidade */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="inline-flex items-center gap-2.5">
            <LockCrestSvg />
            <span className="font-display text-2xl font-extrabold tracking-tight text-white">
              SINCRA
            </span>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-[#0C172B]/90 px-3.5 py-1.5 text-xs text-slate-200 max-w-full">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="truncate font-medium max-w-[210px]">{unitName}</span>
            <span className="text-slate-500" aria-hidden="true">
              ·
            </span>
            <span
              className={
                networkSyncState === 'Offline'
                  ? 'text-rose-300 font-medium shrink-0'
                  : 'text-emerald-300 font-medium shrink-0'
              }
            >
              {networkSyncState}
              {pendingWritesCount > 0 ? ` (${pendingWritesCount})` : ''}
            </span>
          </div>
        </div>

        {/* Cartão único de desbloqueio (estilo Terminal Sentinela) */}
        <section className="rounded-2xl border border-slate-700/80 bg-[#0C172B] p-6 sm:p-7 shadow-2xl space-y-5">
          {/* Seletor de Operador — Zero PII (apenas Codinome · Perfil) */}
          <div>
            <label
              htmlFor="sentinel-operator-select"
              className="block text-xs font-medium text-slate-400 mb-2"
            >
              Operador
            </label>
            <div className="relative">
              <select
                id="sentinel-operator-select"
                value={selectedOperator.uid}
                onChange={(e) => {
                  setSelectedUid(e.target.value);
                  setError(null);
                  setDigits(['', '', '', '', '', '']);
                }}
                className="w-full min-h-[48px] appearance-none rounded-xl border border-slate-700 bg-[#07101F] pl-4 pr-10 text-sm font-medium text-white focus:border-[#3B82F6] focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {operatorOptions.map((op) => (
                  <option key={op.uid} value={op.uid}>
                    {op.codename} · {op.roleLabel}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="border-t border-slate-800/90" />

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-3 py-2.5 text-xs text-rose-200 flex items-start gap-2"
            >
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {isCurrentSessionOperator ? (
            <>
              <form onSubmit={handleFormSubmit} className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <label
                      htmlFor="sentinel-digit-0"
                      className="text-xs font-medium text-slate-300"
                    >
                      Introduza o seu PIN (6 dígitos)
                    </label>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400">
                      {attemptsRemaining}/{SENTINEL_MAX_ATTEMPTS}
                    </span>
                  </div>

                  <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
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
                        className="h-13 w-full rounded-xl border border-slate-700 bg-[#07101F] text-center font-mono text-xl text-white focus:border-[#3B82F6] focus:outline-none focus:ring-2 focus:ring-blue-500/25 transition-colors"
                      />
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={verifying || digits.some((d) => !d)}
                  className="w-full min-h-[48px] rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors shadow-lg shadow-orange-950/30 disabled:opacity-55"
                >
                  <Unlock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{verifying ? 'A validar...' : 'Desbloquear Terminal'}</span>
                </button>
              </form>

              {forgotOpen ? (
                <div className="rounded-lg border border-slate-700 bg-[#07101F]/90 p-3.5 text-xs text-slate-300 space-y-2.5">
                  <p className="leading-relaxed">
                    Por segurança zero-trust, o PIN do terminal não pode ser recuperado localmente.
                    Encerre a sessão para reautenticar com as suas credenciais. Os registos em fila
                    offline continuam preservados na sua conta.
                  </p>
                  <button
                    type="button"
                    onClick={() => onForceFullSignOut()}
                    className="w-full min-h-[40px] rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-semibold text-white"
                  >
                    Encerrar e Autenticar Novamente
                  </button>
                </div>
              ) : (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setForgotOpen(true)}
                    className="text-xs font-medium text-slate-400 hover:text-white transition-colors py-1"
                  >
                    Esqueceu o PIN?
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 leading-relaxed">
                A sessão activa pertence a{' '}
                <strong className="font-mono text-white">{activeOperatorMeta.codename}</strong>.
                Para operar com{' '}
                <strong className="font-mono text-white">{selectedOperator.codename}</strong>,
                encerre o turno actual e autentique com esse codinome.
              </div>
              <button
                type="button"
                onClick={() => {
                  if (onSwitchOperator) {
                    onSwitchOperator(selectedOperator.codename, pendingWritesCount);
                  } else {
                    onForceFullSignOut();
                  }
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Trocar para {selectedOperator.codename}</span>
              </button>
            </div>
          )}
        </section>

        {/* Rodapé zero-PII */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-400">
          <span className={capabilities?.isLockdown ? 'text-rose-300 font-semibold' : 'text-slate-400'}>
            {policySummary}
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onForceFullSignOut()}
            className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white font-medium transition-colors"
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
