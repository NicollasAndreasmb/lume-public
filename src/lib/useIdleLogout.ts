/**
 * Arquivo: useIdleLogout.ts
 *
 * Objetivo:
 * Encerrar a sessão automaticamente após um período de inatividade, para
 * que uma sessão aberta não fique acessível indefinidamente em uma
 * máquina compartilhada.
 *
 * Contexto: o token de acesso já expira sozinho (jwt_expiry = 3600s em
 * supabase/config.toml) e é renovado automaticamente pelo supabase-js
 * enquanto a aba estiver aberta — isso por si só NÃO impede acesso
 * indefinido, só evita que o token fique eternamente válido sem renovação.
 * Este hook é o complemento: sem interação do usuário, a sessão é
 * encerrada de verdade, independentemente de o token ainda ser renovável.
 *
 * Principais exportações:
 * - useIdleLogout()
 *
 * Links:
 * - ver supabase/config.toml#auth (jwt_expiry)
 * - ver src/App.tsx (único chamador — `useIdleLogout(!!session, signOut)`)
 */

import { useEffect, useRef } from 'react';

const IDLE_LIMIT_MS = 20 * 60 * 1000; // 20 minutos sem interação
const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'] as const;

export function useIdleLogout(active: boolean, onIdle: () => void) {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onIdleRef = useRef(onIdle);
  onIdleRef.current = onIdle;

  useEffect(() => {
    if (!active) return;

    const reset = () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => onIdleRef.current(), IDLE_LIMIT_MS);
    };

    reset();
    ACTIVITY_EVENTS.forEach(evt => window.addEventListener(evt, reset, { passive: true }));

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      ACTIVITY_EVENTS.forEach(evt => window.removeEventListener(evt, reset));
    };
  }, [active]);
}
