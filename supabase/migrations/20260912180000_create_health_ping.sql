/*
 * Migration: 20260912180000_create_health_ping.sql
 *
 * Objetivo:
 * Dar ao endpoint /health (ver functions/health.ts, Cloudflare Pages
 * Function) uma forma barata e sem informação sensível de confirmar que o
 * Supabase está respondendo — usada tanto pelo healthcheck quanto,
 * indiretamente, pelo mecanismo de keep-alive (ambos descritos no README).
 *
 * Responsabilidades:
 * - expor uma function trivial (`select true`), sem tocar em nenhuma
 *   tabela de negócio, chamável só com a anon key.
 *
 * Nota: propositalmente não seleciona nenhuma tabela — mesmo uma consulta
 * "leve" a `patients`/`profiles` exigiria avaliar RLS e vazaria, no pior
 * caso, se a policy tem algum bug de performance. `ping()` não depende de
 * RLS nenhuma.
 *
 * Links:
 * - ver functions/health.ts (único consumidor)
 * - ver README.md#healthcheck-e-keep-alive
 */

create function public.ping()
returns boolean
language sql
security definer
stable
as $$
  select true;
$$;

comment on function public.ping() is 'Function trivial para healthcheck (/health) e keep-alive — não toca em nenhuma tabela de negócio, não depende de RLS.';

grant execute on function public.ping() to anon, authenticated;
