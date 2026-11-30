/*
 * Migration: 20260912170000_create_cnpj_lookup_cache.sql
 *
 * Objetivo:
 * Dar um lugar para a Edge Function lookup-cnpj (ver
 * supabase/functions/lookup-cnpj) cachear a resposta do provedor público
 * de CNPJ — dado cadastral muda raramente, então uma consulta recente pode
 * ser reaproveitada em vez de bater no provedor de novo, o que também
 * funciona como rate limit natural contra o provedor externo (seção de
 * segurança do CNPJ do pedido: cache, rate limit, timeout).
 *
 * Responsabilidades:
 * - guardar o payload normalizado da última consulta bem-sucedida por
 *   CNPJ, com validade (expires_at);
 * - não expor a tabela via API a nenhum role além do dono — acesso só pela
 *   Edge Function (service role), mesmo padrão de login_attempts/
 *   login_lockouts (RLS habilitado, zero policies = negado por padrão).
 *
 * Principais estruturas:
 * - cnpj_lookup_cache
 *
 * Links:
 * - ver supabase/migrations/20260910130000_create_login_security.sql
 *   (mesmo padrão de "RLS habilitado + zero policies", já documentado lá)
 * - ver supabase/functions/lookup-cnpj (único consumidor)
 * - ver src/services/cnpj.ts
 */

create table public.cnpj_lookup_cache (
  cnpj text primary key check (public.is_valid_cnpj(cnpj)),
  source text not null,
  raw_data jsonb not null,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null
);

comment on table public.cnpj_lookup_cache is 'Cache das respostas do provedor público de CNPJ (ver lookup-cnpj). Sem policy de select/insert direto — acesso só via Edge Function com service role.';
comment on column public.cnpj_lookup_cache.expires_at is 'Dado cadastral muda raramente — validade longa (dias/semanas, definida pela Edge Function) reduz consultas repetidas ao provedor externo.';

create index cnpj_lookup_cache_expires_at_idx on public.cnpj_lookup_cache (expires_at);

alter table public.cnpj_lookup_cache enable row level security;
