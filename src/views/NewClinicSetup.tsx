/**
 * Arquivo: NewClinicSetup.tsx
 *
 * Objetivo:
 * Ferramenta INTERNA de cadastro de clínica nova (fluxo: CNPJ → dados
 * encontrados → confirmação → clínica criada + primeiro admin convidado).
 * Não é uma tela pública de auto-cadastro — decisão de negócio confirmada
 * explicitamente: só acessível em /setup/new-clinic (nenhum link no app
 * autenticado leva aqui) e protegida por um token de setup que só quem
 * opera a infraestrutura possui.
 *
 * Responsabilidades:
 * - pedir o token de setup e o CNPJ juntos — o token já é exigido pela
 *   consulta (lookup-cnpj só atende a ferramenta de setup ou um admin
 *   logado), e é reaproveitado na criação;
 * - consultar o CNPJ (src/services/cnpj.ts) e mostrar os dados
 *   encontrados para confirmação antes de criar qualquer coisa;
 * - pedir os dados do primeiro admin, e chamar
 *   src/services/clinics.ts#createClinic (Edge Function create-clinic,
 *   protegida, service role);
 * - mostrar o link público final (/c/<slug>) com botão de copiar.
 *
 * Links:
 * - ver src/App.tsx (renderiza esta tela para o path /setup/new-clinic,
 *   antes de qualquer checagem de sessão — não exige login)
 * - ver src/services/cnpj.ts, src/services/clinics.ts
 * - ver supabase/functions/create-clinic
 */

import { useState } from 'react';
import { isValidCnpj, formatCnpj, lookupCnpj, type CnpjData } from '../services/cnpj';
import { createClinic } from '../services/clinics';
import { CheckIcon, AlertIcon } from '../components/Icons';

type Step = 'cnpj' | 'confirm' | 'done';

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

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 12.5,
  fontWeight: 500,
  color: 'var(--fg-2)',
  marginBottom: 6,
  letterSpacing: '0.02em',
};

const cardStyle: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  padding: 28,
  width: '100%',
  maxWidth: 460,
  marginBottom: 'auto',
};

export default function NewClinicSetup() {
  const [step, setStep] = useState<Step>('cnpj');

  const [cnpjInput, setCnpjInput] = useState('');
  const [cnpjLoading, setCnpjLoading] = useState(false);
  const [cnpjError, setCnpjError] = useState('');
  const [cnpjData, setCnpjData] = useState<CnpjData | null>(null);

  const [setupToken, setSetupToken] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminFullName, setAdminFullName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [result, setResult] = useState<{ clinicId: string; slug: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupToken) {
      setCnpjError('Informe o token de setup.');
      return;
    }
    if (!isValidCnpj(cnpjInput)) {
      setCnpjError('CNPJ inválido — confira os dígitos informados.');
      return;
    }
    setCnpjError('');
    setCnpjLoading(true);
    try {
      const data = await lookupCnpj(cnpjInput, setupToken);
      setCnpjData(data);
      setStep('confirm');
    } catch (err) {
      setCnpjError(err instanceof Error ? err.message : 'Não foi possível consultar o CNPJ.');
    } finally {
      setCnpjLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cnpjData) return;
    if (!adminEmail || !adminFullName) {
      setCreateError('Preencha o e-mail e o nome do administrador inicial.');
      return;
    }
    setCreateError('');
    setCreating(true);
    try {
      const created = await createClinic({ ...cnpjData, setupToken, adminEmail, adminFullName });
      setResult(created);
      setStep('done');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Não foi possível criar a clínica.');
    } finally {
      setCreating(false);
    }
  };

  const publicLink = result ? `${window.location.origin}/c/${result.slug}` : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(publicLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard indisponível (ex.: contexto não seguro) — o link já está
      // visível na tela para copiar manualmente.
    }
  };

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        overflowY: 'auto',
        // Centralização via margin auto (título no topo, cartão embaixo) — não
        // corta o topo em telas baixas como justifyContent: 'center' cortava.
        background: 'var(--bg)',
        // 80px embaixo: espaço do botão flutuante de acessibilidade.
        padding: '24px 24px 80px',
      }}
    >
      <div style={{ marginTop: 'auto', marginBottom: 20, textAlign: 'center' }}>
        <div style={{ fontSize: 18, fontWeight: 500, fontFamily: "'Lora', serif", color: 'var(--fg)' }}>
          Cadastrar clínica
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
          Ferramenta interna — não é uma tela de auto-cadastro público.
        </div>
      </div>

      {step === 'cnpj' && (
        <form onSubmit={handleLookup} style={cardStyle}>
          <label htmlFor="setup-token" style={labelStyle}>Token de setup</label>
          <input
            id="setup-token"
            type="password"
            value={setupToken}
            onChange={e => setSetupToken(e.target.value)}
            style={{ ...inputStyle, marginBottom: 14 }}
            autoComplete="off"
          />
          <label htmlFor="setup-cnpj" style={labelStyle}>CNPJ</label>
          <input
            id="setup-cnpj"
            type="text"
            inputMode="numeric"
            aria-invalid={!!cnpjError}
            aria-describedby={cnpjError ? 'setup-cnpj-error' : undefined}
            value={cnpjInput}
            onChange={e => setCnpjInput(formatCnpj(e.target.value))}
            placeholder="00.000.000/0001-00"
            style={inputStyle}
            maxLength={18}
          />
          {cnpjError && (
            <div id="setup-cnpj-error" role="alert" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--red)', marginTop: 10 }}>
              <AlertIcon size={13} /> {cnpjError}
            </div>
          )}
          <button
            type="submit"
            disabled={cnpjLoading}
            style={{
              marginTop: 16, width: '100%', padding: '10px 0', background: 'var(--primary)', color: 'white',
              border: 'none', borderRadius: 5, fontSize: 14, fontWeight: 500,
              cursor: cnpjLoading ? 'not-allowed' : 'pointer', opacity: cnpjLoading ? 0.7 : 1,
            }}
          >
            {cnpjLoading ? 'Consultando…' : 'Consultar CNPJ'}
          </button>
        </form>
      )}

      {step === 'confirm' && cnpjData && (
        <form onSubmit={handleCreate} style={cardStyle}>
          <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--fg)', marginBottom: 12 }}>Dados encontrados</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20, fontSize: 13, color: 'var(--fg-2)' }}>
            <div><strong style={{ color: 'var(--fg)' }}>Razão social:</strong> {cnpjData.legalName || '—'}</div>
            <div><strong style={{ color: 'var(--fg)' }}>Nome fantasia:</strong> {cnpjData.tradeName || '—'}</div>
            <div><strong style={{ color: 'var(--fg)' }}>Situação cadastral:</strong> {cnpjData.registrationStatus || '—'}</div>
            <div>
              <strong style={{ color: 'var(--fg)' }}>Endereço:</strong> {[cnpjData.street, cnpjData.number].filter(Boolean).join(', ')}
              {cnpjData.district ? ` — ${cnpjData.district}` : ''}
            </div>
            <div><strong style={{ color: 'var(--fg)' }}>Cidade/UF:</strong> {[cnpjData.city, cnpjData.state].filter(Boolean).join('/') || '—'}</div>
            <div><strong style={{ color: 'var(--fg)' }}>CEP:</strong> {cnpjData.zip || '—'}</div>
          </div>

          <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label htmlFor="setup-admin-email" style={labelStyle}>E-mail do administrador inicial</label>
              <input id="setup-admin-email" type="email" value={adminEmail} onChange={e => setAdminEmail(e.target.value)} style={inputStyle} autoComplete="off" />
            </div>
            <div>
              <label htmlFor="setup-admin-name" style={labelStyle}>Nome completo do administrador</label>
              <input id="setup-admin-name" type="text" value={adminFullName} onChange={e => setAdminFullName(e.target.value)} style={inputStyle} autoComplete="off" />
            </div>
          </div>

          {createError && (
            <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--red)', marginTop: 14 }}>
              <AlertIcon size={13} /> {createError}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
            <button
              type="button"
              onClick={() => setStep('cnpj')}
              style={{ flex: 1, padding: '10px 0', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 13.5, color: 'var(--fg-2)', cursor: 'pointer' }}
            >
              Voltar
            </button>
            <button
              type="submit"
              disabled={creating}
              style={{
                flex: 2, padding: '10px 0', background: 'var(--primary)', color: 'white',
                border: 'none', borderRadius: 5, fontSize: 14, fontWeight: 500,
                cursor: creating ? 'not-allowed' : 'pointer', opacity: creating ? 0.7 : 1,
              }}
            >
              {creating ? 'Criando…' : 'Confirmar e criar clínica'}
            </button>
          </div>
        </form>
      )}

      {step === 'done' && result && (
        <div style={{ ...cardStyle, textAlign: 'center' }}>
          <div style={{ color: 'var(--green)', marginBottom: 10 }}>
            <CheckIcon size={28} />
          </div>
          <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--fg)', marginBottom: 6 }}>Clínica criada com sucesso.</div>
          <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 18 }}>
            Um e-mail de convite foi enviado para {adminEmail} definir a senha e acessar a plataforma.
          </div>
          <div style={{ fontSize: 12, color: 'var(--fg-2)', marginBottom: 8 }}>Link da clínica</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input readOnly aria-label="Link da clínica" value={publicLink} style={{ ...inputStyle, fontSize: 12.5 }} onFocus={e => e.currentTarget.select()} />
            <button
              type="button"
              onClick={handleCopy}
              style={{ padding: '0 14px', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5, fontSize: 12.5, fontWeight: 500, cursor: 'pointer', whiteSpace: 'nowrap' }}
            >
              {copied ? 'Copiado!' : 'Copiar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
