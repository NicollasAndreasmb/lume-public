/**
 * Arquivo: Toaster.tsx
 *
 * Objetivo:
 * Confirmar, de forma breve e não intrusiva, que uma ação deu certo (ou
 * avisar que falhou) — "Objetivo ativado", "Alterações salvas" — sem
 * obrigar o usuário a procurar a mudança na tela.
 *
 * Responsabilidades:
 * - showToast(): qualquer tela dispara uma mensagem;
 * - <Toaster />: mostra as mensagens no canto inferior por alguns segundos,
 *   numa região aria-live (lida por leitores de tela), com botão de fechar.
 *
 * Principais exportações:
 * - showToast()
 * - Toaster (componente, montado uma vez em App.tsx)
 *
 * Links:
 * - ver src/App.tsx (montagem) e src/index.css (.toast-region)
 */

import { useEffect, useState } from 'react';
import { CheckIcon, AlertIcon, XIcon } from './Icons';

type Tone = 'success' | 'error';

interface ToastMessage {
  id: number;
  text: string;
  tone: Tone;
}

const DURATION_MS = 4000;
let nextId = 1;
const listeners = new Set<(toast: ToastMessage) => void>();

export function showToast(text: string, tone: Tone = 'success'): void {
  const toast = { id: nextId++, text, tone };
  listeners.forEach(listener => listener(toast));
}

export default function Toaster() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const listener = (toast: ToastMessage) => {
      setToasts(prev => [...prev.slice(-2), toast]);
      setTimeout(() => setToasts(prev => prev.filter(t => t.id !== toast.id)), DURATION_MS);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const dismiss = (id: number) => setToasts(prev => prev.filter(t => t.id !== id));

  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toasts.map(t => (
        <div
          key={t.id}
          className="toast"
          style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px 10px 14px',
            background: 'var(--fg)', color: 'var(--surface)', borderRadius: 8,
            boxShadow: '0 8px 24px rgba(0,0,0,0.18)', fontSize: 13.5, maxWidth: 'min(420px, calc(100vw - 32px))',
          }}
        >
          <span style={{ color: t.tone === 'success' ? 'var(--green-light)' : 'var(--red-light)', display: 'flex', flexShrink: 0 }}>
            {t.tone === 'success' ? <CheckIcon size={15} /> : <AlertIcon size={15} />}
          </span>
          <span style={{ flex: 1 }}>{t.text}</span>
          <button
            onClick={() => dismiss(t.id)}
            aria-label="Dispensar aviso"
            style={{ background: 'none', border: 'none', color: 'inherit', opacity: 0.7, cursor: 'pointer', padding: 4, display: 'flex' }}
          >
            <XIcon size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
