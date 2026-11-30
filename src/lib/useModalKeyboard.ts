/**
 * Arquivo: useModalKeyboard.ts
 *
 * Objetivo:
 * Dar a todos os modais do app o comportamento de teclado esperado de um
 * diálogo, num único lugar, sem repetir código em cada um dos modais.
 *
 * Responsabilidades:
 * - ao abrir um `.modal-overlay`: marcar o `.modal-card` como diálogo
 *   (role="dialog", aria-modal) e levar o foco ao primeiro campo;
 * - Esc fecha o modal do topo acionando o próprio botão de fechar dele
 *   (`[data-modal-close]` ou o botão "Fechar") — o mesmo caminho do clique,
 *   então qualquer confirmação ou regra do modal continua valendo;
 * - Tab e Shift+Tab ficam dentro do modal do topo;
 * - ao fechar, o foco volta para o elemento que abriu o modal.
 *
 * Por que centralizado: os 14 modais seguem a mesma estrutura
 * (`.modal-overlay` > `.modal-card`); um observador no `body` cobre todos,
 * inclusive os que forem criados depois, sem tocar em cada componente.
 *
 * Principais exportações:
 * - useModalKeyboard()
 *
 * Links:
 * - ver src/App.tsx (único ponto de uso)
 */

import { useEffect } from 'react';

const FOCUSABLE =
  'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
// Primeiro campo de digitação/escolha — caixas de seleção ficam de fora
// (ex.: a lista de pacientes do Novo objetivo não deve roubar o foco do nome).
const FIRST_FIELD =
  'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([disabled]), select:not([disabled]), textarea:not([disabled])';

function topOverlay(): HTMLElement | null {
  const overlays = document.querySelectorAll<HTMLElement>('.modal-overlay');
  return overlays.length ? overlays[overlays.length - 1] : null;
}

function visibleFocusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null);
}

export function useModalKeyboard(): void {
  useEffect(() => {
    // Quem abriu cada modal, para devolver o foco ao fechar.
    const openers = new Map<HTMLElement, HTMLElement | null>();

    const onOpen = (overlay: HTMLElement) => {
      openers.set(overlay, document.activeElement as HTMLElement | null);
      const card = overlay.querySelector<HTMLElement>('.modal-card') ?? overlay;
      if (!card.hasAttribute('role')) card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      if (!card.hasAttribute('tabindex')) card.setAttribute('tabindex', '-1');
      const first = card.querySelector<HTMLElement>(FIRST_FIELD) ?? visibleFocusables(card)[0] ?? card;
      first.focus({ preventScroll: true });
    };

    const onClose = (overlay: HTMLElement) => {
      const opener = openers.get(overlay);
      openers.delete(overlay);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };

    const scan = (nodes: NodeList, handler: (overlay: HTMLElement) => void) => {
      nodes.forEach(node => {
        if (!(node instanceof HTMLElement)) return;
        if (node.classList.contains('modal-overlay')) handler(node);
        node.querySelectorAll<HTMLElement>('.modal-overlay').forEach(handler);
      });
    };

    const observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        scan(m.removedNodes, onClose);
        scan(m.addedNodes, onOpen);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const onKeyDown = (e: KeyboardEvent) => {
      const overlay = topOverlay();
      if (!overlay) return;

      if (e.key === 'Escape') {
        const close = overlay.querySelector<HTMLElement>('[data-modal-close], button[aria-label="Fechar"]');
        if (close) {
          e.preventDefault();
          close.click();
        }
        return;
      }

      if (e.key === 'Tab') {
        const items = visibleFocusables(overlay);
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (!overlay.contains(active)) {
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
