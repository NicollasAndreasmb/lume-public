/**
 * Arquivo: Login.tsx
 *
 * Objetivo:
 * Tela de login, com bloqueio por tentativas falhas e verificação de
 * identidade por e-mail após um bloqueio.
 *
 * Responsabilidades:
 * - autenticar por e-mail/senha (modo "password");
 * - antes de tentar a senha, checar o estado de bloqueio do e-mail e, se
 *   necessário, exigir um código de verificação por e-mail (modo "otp");
 * - solicitar redefinição de senha ("Esqueci minha senha").
 *
 * Links:
 * - ver src/services/auth.ts (toda a lógica de login/bloqueio/OTP/reset)
 * - ver supabase/migrations/20260910130000_create_login_security.sql
 *   (regras de bloqueio e suas limitações documentadas)
 * - ver src/views/SetNewPassword.tsx (completa o fluxo de redefinição de senha)
 * - ver src/App.tsx (detecta a sessão criada aqui via onAuthStateChange)
 */

import { useState } from 'react';
import logoLume from '../imports/LOGO_LUME_Horizontal.png';
import { LockIcon, EyeIcon } from '../components/Icons';
import {
  getLoginGate,
  getProfile,
  registerLoginAttempt,
  requestLoginOtp,
  requestPasswordReset,
  signIn,
  verifyLoginOtp,
} from '../services/auth';
import { logEvent } from '../services/audit';
import { WEBSITE_URL } from '../lib/website';

/** Login/OTP acontecem antes do App carregar o profile — busca o
 * clinic_id direto para o audit_log (with check exige clinic_id
 * correto, ver 20260912150000_rewrite_rls_multi_tenant.sql). Falha aqui
 * não deve travar o login: auditoria é best-effort (mesmo espírito de
 * logEvent() em src/services/audit.ts). */
async function logSessionEvent(userId: string, action: string): Promise<void> {
  try {
    const profile = await getProfile(userId);
    await logEvent(userId, profile.clinicId, action, 'session', null);
  } catch (err) {
    console.error('Falha ao registrar evento de auditoria de login:', err);
  }
}

type Mode = 'password' | 'otp';

function loginErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : '';
  if (message.includes('Invalid login credentials')) {
    return 'E-mail ou senha inválidos.';
  }
  return 'Não foi possível entrar. Verifique sua conexão e tente novamente.';
}

function formatLockMessage(lockedUntil: string | null): string {
  if (!lockedUntil) return 'Muitas tentativas. Tente novamente mais tarde.';
  const time = new Date(lockedUntil).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `Muitas tentativas com este e-mail. Tente novamente às ${time}.`;
}

interface LoginProps {
  /** Nome da clínica resolvido a partir do slug em /c/:slug — cosmético
   * (mostra "Entrar — Clínica X"), nunca um mecanismo de segurança. Login
   * funciona normalmente mesmo sem isso (slug ausente/desconhecido). */
  clinicName?: string | null;
}

export default function Login({ clinicName }: LoginProps) {
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [otpCode, setOtpCode] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [otpInfo, setOtpInfo] = useState('');

  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState('');

  const beginOtpVerification = async () => {
    setOtpError('');
    setOtpSending(true);
    try {
      await requestLoginOtp(email);
      setOtpInfo('Enviamos um código de verificação para seu e-mail. Ele expira em até 1 hora.');
      setMode('otp');
    } catch {
      setError('Não foi possível enviar o código de verificação. Tente novamente em instantes.');
    } finally {
      setOtpSending(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Preencha todos os campos.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const gate = await getLoginGate(email);
      if (gate.locked) {
        setError(formatLockMessage(gate.lockedUntil));
        return;
      }
      if (gate.requiresVerification) {
        await beginOtpVerification();
        return;
      }

      const session = await signIn(email, password);
      registerLoginAttempt(email, true).catch(() => {});
      if (session) logSessionEvent(session.user.id, 'Login');
      // A sessão criada aqui é detectada pelo App via onAuthStateChange.
    } catch (err) {
      const gate = await registerLoginAttempt(email, false).catch(() => null);
      if (gate?.locked) {
        setError(`${formatLockMessage(gate.lockedUntil)} Depois desse prazo, vamos pedir a verificação do e-mail antes de aceitar a senha novamente.`);
      } else {
        setError(loginErrorMessage(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode) {
      setOtpError('Informe o código recebido por e-mail.');
      return;
    }
    setOtpError('');
    setOtpVerifying(true);
    try {
      const session = await verifyLoginOtp(email, otpCode);
      if (session) logSessionEvent(session.user.id, 'Verificou identidade por e-mail após bloqueio de login');
      // A sessão criada aqui é detectada pelo App via onAuthStateChange.
    } catch {
      setOtpError('Código inválido ou expirado. Você pode reenviar um novo código.');
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      setResetError('Informe seu e-mail no campo acima antes de solicitar a redefinição.');
      return;
    }
    setResetError('');
    try {
      await requestPasswordReset(email);
      setResetSent(true);
    } catch {
      setResetError('Não foi possível enviar o e-mail de redefinição. Tente novamente.');
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    border: '1px solid var(--border)',
    borderRadius: 5,
    background: 'var(--bg)',
    fontSize: 14,
    color: 'var(--fg)',
    outline: 'none',
    transition: 'border-color 0.15s',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 12.5,
    fontWeight: 500,
    color: 'var(--fg-2)',
    marginBottom: 6,
    letterSpacing: '0.02em',
  };

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        overflowY: 'auto',
        // Sem justifyContent: 'center' — com conteúdo mais alto que a tela ele
        // cortava o topo sem permitir rolar. O bloco interno usa margin auto,
        // que centraliza quando sobra espaço e rola quando falta.
        background: 'var(--bg)',
        // 80px embaixo: espaço do botão flutuante de acessibilidade (46px a 20px
        // da borda), que em telas estreitas cobria o rodapé.
        padding: '24px 24px 80px',
      }}
    >
      <div style={{ width: '100%', maxWidth: 360, margin: 'auto 0' }}>
        {/* Brand */}
        <div style={{ marginBottom: 36, textAlign: 'center' }}>
          <img
            src={logoLume}
            alt="L.U.M.E. — Gestão Psicopedagógica ABA"
            style={{
              width: 180,
              height: 'auto',
              objectFit: 'contain',
              display: 'block',
              margin: '0 auto 10px',
            }}
          />
          <div
            style={{
              fontSize: 11,
              color: 'var(--muted)',
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              fontWeight: 400,
            }}
          >
            Gestão Psicopedagógica ABA
          </div>
          {clinicName && (
            <div style={{ fontSize: 12.5, color: 'var(--fg-2)', marginTop: 8 }}>
              Entrar — {clinicName}
            </div>
          )}
        </div>

        {/* Card */}
        <div
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            padding: '32px 28px',
          }}
        >
          {mode === 'password' ? (
            <>
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)', marginBottom: 4 }}>
                  Entrar na plataforma
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Use suas credenciais institucionais para acessar.
                </div>
              </div>

              <form onSubmit={handlePasswordSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label htmlFor="login-e-mail" style={labelStyle}>E-mail</label>
                  <input
                    id="login-e-mail"
                    type="email"
                    value={email}
                    onChange={e => { setEmail(e.target.value); setResetSent(false); setResetError(''); }}
                    placeholder="seu.nome@suaclinica.com.br"
                    style={inputStyle}
                    onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                    onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                    autoComplete="email"
                  />
                </div>

                <div>
                  <label htmlFor="login-senha" style={labelStyle}>Senha</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      id="login-senha"
                      type={showPwd ? 'text' : 'password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      style={{ ...inputStyle, paddingRight: 40 }}
                      onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                      onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd(v => !v)}
                      aria-label={showPwd ? 'Ocultar senha' : 'Mostrar senha'}
                      aria-pressed={showPwd}
                      style={{
                        position: 'absolute',
                        right: 4,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        width: 32,
                        height: 32,
                        background: 'none',
                        border: 'none',
                        borderRadius: 4,
                        color: 'var(--muted)',
                        cursor: 'pointer',
                        padding: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <EyeIcon size={15} />
                    </button>
                  </div>
                </div>

                {error && (
                  <div role="alert" style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px' }}>
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || otpSending}
                  style={{
                    marginTop: 4,
                    padding: '10px 0',
                    background: loading ? 'var(--primary-light)' : 'var(--primary)',
                    color: loading ? 'var(--primary)' : 'var(--primary-fg)',
                    border: 'none',
                    borderRadius: 5,
                    fontSize: 14,
                    fontWeight: 500,
                    cursor: loading ? 'not-allowed' : 'pointer',
                    transition: 'background 0.15s',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  {loading || otpSending ? (
                    <>
                      <span
                        style={{
                          display: 'inline-block',
                          width: 14,
                          height: 14,
                          border: '2px solid var(--primary)',
                          borderTopColor: 'transparent',
                          borderRadius: '50%',
                          animation: 'spin 0.7s linear infinite',
                        }}
                      />
                      {otpSending ? 'Enviando código…' : 'Entrando...'}
                    </>
                  ) : (
                    <>
                      <LockIcon size={14} />
                      Entrar
                    </>
                  )}
                </button>
              </form>

              <div style={{ marginTop: 20, textAlign: 'center', fontSize: 12.5, color: 'var(--muted)' }}>
                {resetSent ? (
                  <span style={{ color: 'var(--green)' }}>Enviamos um link de redefinição para seu e-mail.</span>
                ) : (
                  <>
                    Esqueceu a senha?{' '}
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'var(--primary)', cursor: 'pointer', fontWeight: 500 }}
                    >
                      Solicitar redefinição
                    </button>
                  </>
                )}
                {resetError && (
                  <div style={{ color: 'var(--red)', marginTop: 6 }}>{resetError}</div>
                )}
              </div>
            </>
          ) : (
            <>
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)', marginBottom: 4 }}>
                  Verifique sua identidade
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Após várias tentativas de senha incorretas, pedimos a confirmação do código enviado para <strong>{email}</strong>.
                </div>
              </div>

              <form onSubmit={handleOtpSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {otpInfo && (
                  <div style={{ fontSize: 12.5, color: 'var(--green)', background: 'var(--green-light)', border: '1px solid #C0E0CE', borderRadius: 4, padding: '8px 12px' }}>
                    {otpInfo}
                  </div>
                )}
                <div>
                  <label htmlFor="login-codigo-de-verificacao" style={labelStyle}>Código de verificação</label>
                  <input
                    id="login-codigo-de-verificacao"
                    type="text"
                    inputMode="numeric"
                    value={otpCode}
                    onChange={e => setOtpCode(e.target.value)}
                    placeholder="000000"
                    style={{ ...inputStyle, letterSpacing: '0.3em', textAlign: 'center', fontSize: 18 }}
                    onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                    onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                    autoComplete="one-time-code"
                  />
                </div>

                {otpError && (
                  <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px' }}>
                    {otpError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={otpVerifying}
                  style={{
                    marginTop: 4, padding: '10px 0',
                    background: 'var(--primary)', color: 'var(--primary-fg)',
                    border: 'none', borderRadius: 5, fontSize: 14, fontWeight: 500,
                    cursor: otpVerifying ? 'not-allowed' : 'pointer', opacity: otpVerifying ? 0.7 : 1,
                  }}
                >
                  {otpVerifying ? 'Verificando…' : 'Verificar e entrar'}
                </button>
              </form>

              <div style={{ marginTop: 20, textAlign: 'center', fontSize: 12.5, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <button
                  type="button"
                  onClick={beginOtpVerification}
                  style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'var(--primary)', cursor: 'pointer', fontWeight: 500 }}
                >
                  Reenviar código
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('password'); setOtpCode(''); setOtpError(''); }}
                  style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'var(--muted)', cursor: 'pointer' }}
                >
                  Voltar
                </button>
              </div>
            </>
          )}
        </div>

        {/* Security note */}
        <div
          style={{
            marginTop: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            color: 'var(--muted)',
            fontSize: 12,
          }}
        >
          <LockIcon size={11} />
          Acesso restrito. Todas as ações são registradas.
        </div>

        <div style={{ marginTop: 12, textAlign: 'center', fontSize: 12.5 }}>
          <a href={WEBSITE_URL} style={{ color: 'var(--muted)' }} data-testid="back-to-website">
            ← Voltar ao site da L.U.M.E.
          </a>
        </div>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
