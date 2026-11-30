/*
 * Migration: 20260916100000_pin_search_path_ping.sql
 *
 * Objetivo:
 * Hardening pontual: fixar search_path em public.ping(), a única function
 * SECURITY DEFINER do schema que ainda não fixava (as outras 16 já seguem
 * esse padrão desde suas migrations originais).
 *
 * Responsabilidades:
 * - recriar public.ping() com `set search_path = public`, sem mudar
 *   assinatura, corpo ou comentário — CREATE OR REPLACE preserva os grants
 *   já existentes (anon, authenticated).
 *
 * Nota: risco prático da falta de search_path aqui era baixíssimo — o
 * corpo da function é `select true`, sem nenhum objeto sem qualificação de
 * schema que pudesse ser sequestrado por um search_path malicioso. Ajuste
 * feito por consistência com o restante do schema, não por uma
 * vulnerabilidade explorável identificada.
 *
 * Links:
 * - ver 20260912180000_create_health_ping.sql (migration original)
 */

create or replace function public.ping()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select true;
$$;
