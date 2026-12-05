import { useState, type FormEvent } from 'react';
import { ANGOLA_PROVINCES, type AngolaProvince } from '../types';
import type { AuthPhase } from '../hooks/useSincraAuth';

interface LoginPageProps {
  phase: AuthPhase;
  authEmail: string | null;
  error: string | null;
  onSignIn: (email: string, password: string) => Promise<void>;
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
}

export function LoginPage({
  phase,
  authEmail,
  error,
  onSignIn,
  onRegisterBootstrap,
  onCompleteBootstrap,
  onResendVerification,
  onRecheckVerification,
  onSignOut,
}: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isBootstrapSignup, setIsBootstrapSignup] = useState(false);

  const [adminNome, setAdminNome] = useState('');
  const [unidadeNome, setUnidadeNome] = useState('');
  const [unidadeCodigo, setUnidadeCodigo] = useState('');
  const [provincia, setProvincia] = useState<AngolaProvince>('Luanda');

  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const activeError = error || localError;

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      if (isBootstrapSignup) {
        await onRegisterBootstrap(email, password);
      } else {
        await onSignIn(email, password);
      }
    } catch {
      // Erro formatado já propagado via prop `error` em useSincraAuth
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
      // Erro formatado já propagado via prop `error` em useSincraAuth
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 md:p-8 shadow-sm">
        <div className="mb-6">
          <div className="font-display text-3xl font-extrabold tracking-tight text-[#13233D]">
            SINCRA
          </div>
          <div className="mt-1 text-sm font-medium text-slate-600">
            Controlo Patrimonial Institucional
          </div>
        </div>

        {activeError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            {activeError}
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            {infoMessage}
          </div>
        )}

        {phase === 'unconfigured' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 font-medium">
              Configuração Firebase pendente em <span className="font-mono">.env</span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 space-y-1">
              <div>VITE_FIREBASE_API_KEY</div>
              <div>VITE_FIREBASE_AUTH_DOMAIN</div>
              <div>VITE_FIREBASE_PROJECT_ID</div>
              <div>VITE_FIREBASE_APP_ID</div>
            </div>
          </div>
        )}

        {phase === 'loading' && (
          <div className="py-8 text-center text-sm text-slate-600">A carregar sessão...</div>
        )}

        {(phase === 'unauthenticated' || phase === 'blocked') && (
          <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="utilizador@instituicao.ao"
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#182945]/20 focus:border-[#182945]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Palavra-passe</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm text-[#13233D] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#182945]/20 focus:border-[#182945]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-lg bg-[#182945] text-sm font-medium text-white hover:bg-[#1E3356] disabled:opacity-50 transition-colors"
            >
              {submitting ? 'A processar...' : isBootstrapSignup ? 'Criar 1.º Admin' : 'Entrar'}
            </button>

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setIsBootstrapSignup((v) => !v);
                  setLocalError(null);
                }}
                className="text-xs font-medium text-slate-600 hover:text-[#13233D] min-h-[36px]"
              >
                {isBootstrapSignup ? 'Voltar ao Login' : 'Setup Inicial (1.º Admin)'}
              </button>
            </div>
          </form>
        )}

        {phase === 'email_unverified' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              Email pendente de verificação: {authEmail}
            </div>
            <button
              type="button"
              onClick={() => void onRecheckVerification()}
              className="w-full min-h-[44px] rounded-lg bg-[#182945] text-sm font-medium text-white hover:bg-[#1E3356]"
            >
              Confirmar Verificação
            </button>
            <button
              type="button"
              onClick={async () => {
                await onResendVerification();
                setInfoMessage('Email de verificação reenviado.');
              }}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 text-sm font-medium text-[#13233D] hover:bg-slate-50"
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
          <form onSubmit={(e) => void handleBootstrapSubmit(e)} className="space-y-3.5">
            <div className="text-sm font-semibold text-[#13233D]">Setup Inicial — 1.º Administrador</div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nome Completo</label>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Unidade Sede</label>
              <input
                type="text"
                required
                minLength={2}
                value={unidadeNome}
                onChange={(e) => setUnidadeNome(e.target.value)}
                placeholder="Unidade Central Luanda"
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Código</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={unidadeCodigo}
                  onChange={(e) => setUnidadeCodigo(e.target.value)}
                  placeholder="UCL-01"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Província</label>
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
              className="w-full min-h-[46px] rounded-lg bg-[#182945] text-sm font-medium text-white hover:bg-[#1E3356] disabled:opacity-50"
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
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              Perfil não provisionado pelo Administrador.
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="w-full min-h-[44px] rounded-lg bg-[#182945] text-sm font-medium text-white"
            >
              Terminar Sessão
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
