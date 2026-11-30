/*
 * Migration: 20260909100500_create_audit_log.sql
 *
 * Objetivo:
 * Criar a estrutura de auditoria para rastrear ações relevantes sobre
 * dados sensíveis de pacientes.
 *
 * Responsabilidades:
 * - registrar quem fez o quê, sobre qual registro e quando.
 *
 * Principais estruturas:
 * - audit_log
 */

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  occurred_at timestamptz not null default now(),
  metadata jsonb
);

comment on table public.audit_log is 'Trilha de auditoria de ações sobre dados de pacientes (leitura, escrita, exportação).';

create index audit_log_actor_id_idx on public.audit_log (actor_id);
create index audit_log_occurred_at_idx on public.audit_log (occurred_at);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id);
