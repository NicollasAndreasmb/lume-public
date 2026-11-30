/**
 * Arquivo: SetNewPassword.tsx
 *
 * Objetivo:
 * Tela para definir uma nova senha, mostrada quando o Supabase dispara o
 * evento PASSWORD_RECOVERY (usuário clicou no link de redefinição).
 *
 * Links:
 * - ver src/App.tsx (decide quando renderizar esta tela)
 * - ver src/services/auth.ts#updatePassword (chamada usada aqui)
 * - ver src/views/Login.tsx ("Esqueci minha senha" inicia esse fluxo)
 * - ver src/lib/passwordPolicy.ts (mesma política do Supabase Auth)
 */

import { useState } from 'react';
import logoLume from '../imports/LOGO_LUME_Horizontal.png';
import { LockIcon } from '../components/Icons';
import { updatePassword } from '../services/auth';
import { passwordPolicyError } from '../lib/passwordPolicy';

interface SetNewPasswordProps {
  onDone: () => void;
}

export default function SetNewPassword({ onDone }: SetNewPasswordProps) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    border: '1px solid var(--border)',
    borderRadius: 5,
    background: 'var(--bg)',
    fontSize: 14,
    color: 'var(--fg)',
    outline: 'none',
  };

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    const policyError = passwordPolicyError(password);
    if (policyError) {
      setError(policyError);
      return;
    }
    if (password !== confirm) {
      setError('As senhas não coincidem.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await updatePassword(password);
      onDone();
    } catch {
      setError('Não foi possível definir a nova senha. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        height: '100%', display: 'flex', flexDirection: 'column',
        alignItems: 'center', overflowY: 'auto', background: 'var(--bg)',
        // Centralização via margin auto no bloco interno (não corta o topo em telas baixas).
        // 80px embaixo: espaço do botão flutuante de acessibilidade.
        padding: '24px 24px 80px',
      }}
    >
      <div style={{ width: '100%', maxWidth: 360, margin: 'auto 0' }}>
        <div style={{ marginBottom: 36, textAlign: 'center' }}>
          <img src={logoLume} alt="L.U.M.E." style={{ width: 180, height: 'auto', objectFit: 'contain', display: 'block', margin: '0 auto' }} />
        </div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '32px 28px' }}>
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)', marginBottom: 4 }}>Definir nova senha</div>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>Escolha uma nova senha para sua conta.</div>
          </div>
          <form onSubmit={handle} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label htmlFor="new-password" style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 6 }}>Nova senha</label>
              <input id="new-password" type="password" value={password} onChange={e => setPassword(e.target.value)} style={inputStyle} autoComplete="new-password" aria-describedby="new-password-hint" aria-invalid={!!error} />
              <div id="new-password-hint" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>Mínimo de 8 caracteres, com pelo menos uma letra e um número.</div>
            </div>
            <div>
              <label htmlFor="confirm-password" style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 6 }}>Confirmar nova senha</label>
              <input id="confirm-password" type="password" value={confirm} onChange={e => setConfirm(e.target.value)} style={inputStyle} autoComplete="new-password" />
            </div>

            {error && (
              <div role="alert" style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px' }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              style={{
                marginTop: 4, padding: '10px 0', background: 'var(--primary)', color: 'var(--primary-fg)',
                border: 'none', borderRadius: 5, fontSize: 14, fontWeight: 500,
                cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}
            >
              <LockIcon size={14} />
              {saving ? 'Salvando…' : 'Salvar nova senha'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
