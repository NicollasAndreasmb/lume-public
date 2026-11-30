/**
 * Arquivo: AccessibilityMenu.tsx
 *
 * Objetivo:
 * Widget de acessibilidade — botão flutuante visível em qualquer tela
 * (autenticado ou não) que abre um popup com ajustes de exibição
 * controlados pelo próprio usuário.
 *
 * Responsabilidades:
 * - tamanho de texto (zoom da página), alto contraste, redução de
 *   animações e espaçamento de leitura facilitada;
 * - persistir a preferência em localStorage (preferência de exibição do
 *   navegador, não é dado de paciente — não passa por audit_log/Supabase);
 * - aplicar o efeito via atributos em <html> (`data-a11y-*`), lidos pelas
 *   regras correspondentes em src/index.css.
 *
 * Nota técnica sobre o controle de tamanho de texto: o app define
 * `fontSize` em pixels fixos via style inline em praticamente todas as
 * telas (nunca em rem/em), então um `<html style="font-size: ...">` não
 * propagaria para nada. Por isso o controle usa a propriedade CSS `zoom`
 * no elemento raiz, que escala o layout inteiro (texto, ícones,
 * espaçamentos) de uma vez, sem exigir reescrever cada tela.
 *
 * Principais exportações:
 * - AccessibilityMenu (default)
 *
 * Links:
 * - ver src/index.css (regras `[data-a11y-*]` e `@media (prefers-reduced-motion)`)
 * - ver src/App.tsx (montado uma única vez, fora do roteamento por estado,
 *   para ficar disponível em toda tela — incluindo Login)
 */

import { useEffect, useState } from 'react';
import { AccessibilityIcon, XIcon } from './Icons';

const STORAGE_KEY = 'lume:a11y-prefs';
const FONT_SCALE_STEPS = [0.9, 1, 1.1, 1.2, 1.3];

interface A11yPrefs {
  fontScaleIndex: number;
  highContrast: boolean;
  reduceMotion: boolean;
  readableSpacing: boolean;
}

function loadPrefs(): A11yPrefs {
  const defaults: A11yPrefs = { fontScaleIndex: 1, highContrast: false, reduceMotion: false, readableSpacing: false };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

function applyPrefs(prefs: A11yPrefs): void {
  const root = document.documentElement;
  root.style.zoom = String(FONT_SCALE_STEPS[prefs.fontScaleIndex] ?? 1);
  if (prefs.highContrast) root.setAttribute('data-a11y-contrast', 'high');
  else root.removeAttribute('data-a11y-contrast');
  if (prefs.reduceMotion) root.setAttribute('data-a11y-motion', 'reduced');
  else root.removeAttribute('data-a11y-motion');
  root.toggleAttribute('data-a11y-readable', prefs.readableSpacing);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // localStorage indisponível (modo privado etc.) — a preferência só não persiste entre sessões.
  }
}

export default function AccessibilityMenu() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<A11yPrefs>(loadPrefs);

  useEffect(() => {
    applyPrefs(prefs);
  }, [prefs]);

  const fontPct = Math.round(FONT_SCALE_STEPS[prefs.fontScaleIndex] * 100);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Abrir opções de acessibilidade"
        title="Acessibilidade"
        className="a11y-fab"
        style={{
          position: 'fixed', right: 20, bottom: 20, zIndex: 200,
          width: 46, height: 46, borderRadius: '50%',
          background: 'var(--primary)', color: 'var(--primary-fg)', border: 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 4px 14px rgba(0,0,0,0.22)', cursor: 'pointer',
        }}
      >
        <AccessibilityIcon size={22} />
      </button>

      {open && (
        <div
          onClick={() => setOpen(false)}
          className="modal-overlay"
          style={{
            position: 'fixed', inset: 0, background: 'rgba(27, 26, 23, 0.4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 201,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-label="Opções de acessibilidade"
            className="modal-card"
            style={{
              background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8,
              padding: '24px', maxWidth: 360, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>Acessibilidade</span>
              <button onClick={() => setOpen(false)} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
                <XIcon size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div>
                <div id="a11y-font-size-label" style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 8 }}>
                  Tamanho do texto
                </div>
                <div role="group" aria-labelledby="a11y-font-size-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    onClick={() => setPrefs(p => ({ ...p, fontScaleIndex: Math.max(0, p.fontScaleIndex - 1) }))}
                    disabled={prefs.fontScaleIndex === 0}
                    aria-label="Diminuir tamanho do texto"
                    style={stepperButtonStyle(prefs.fontScaleIndex === 0)}
                  >
                    A−
                  </button>
                  <span style={{ fontSize: 13, color: 'var(--fg)', minWidth: 44, textAlign: 'center' }}>{fontPct}%</span>
                  <button
                    onClick={() => setPrefs(p => ({ ...p, fontScaleIndex: Math.min(FONT_SCALE_STEPS.length - 1, p.fontScaleIndex + 1) }))}
                    disabled={prefs.fontScaleIndex === FONT_SCALE_STEPS.length - 1}
                    aria-label="Aumentar tamanho do texto"
                    style={stepperButtonStyle(prefs.fontScaleIndex === FONT_SCALE_STEPS.length - 1)}
                  >
                    A+
                  </button>
                </div>
              </div>

              <CheckboxRow
                label="Alto contraste"
                checked={prefs.highContrast}
                onChange={v => setPrefs(p => ({ ...p, highContrast: v }))}
              />
              <CheckboxRow
                label="Reduzir animações e transições"
                checked={prefs.reduceMotion}
                onChange={v => setPrefs(p => ({ ...p, reduceMotion: v }))}
              />
              <CheckboxRow
                label="Leitura facilitada (mais espaçamento entre linhas e letras)"
                checked={prefs.readableSpacing}
                onChange={v => setPrefs(p => ({ ...p, readableSpacing: v }))}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function stepperButtonStyle(disabled: boolean): React.CSSProperties {
  return {
    width: 32, height: 32, borderRadius: 5, border: '1px solid var(--border)',
    background: 'var(--bg)', color: 'var(--fg)', fontSize: 13, fontWeight: 500,
    cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
  };
}

function CheckboxRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13, color: 'var(--fg)', cursor: 'pointer', lineHeight: 1.4 }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ marginTop: 2 }} />
      {label}
    </label>
  );
}
