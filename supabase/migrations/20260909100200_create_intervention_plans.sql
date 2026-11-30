/*
 * Migration: 20260909100200_create_intervention_plans.sql
 *
 * Objetivo:
 * Criar a estrutura de planos de intervenção e dos objetivos (targets)
 * terapêuticos vinculados a cada paciente.
 *
 * Responsabilidades:
 * - agrupar objetivos de um paciente sob um plano de intervenção;
 * - registrar cada objetivo com seu status de evolução e meta percentual.
 *
 * Principais estruturas:
 * - intervention_plans
 * - objectives
 */

create table public.intervention_plans (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  title text not null,
  status text not null default 'ativo' check (status in ('ativo', 'concluido', 'suspenso')),
  started_at date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);

comment on table public.intervention_plans is 'Agrupamento administrativo dos objetivos de um paciente. Não define metodologia clínica.';

create index intervention_plans_patient_id_idx on public.intervention_plans (patient_id);

create table public.objectives (
  id uuid primary key default gen_random_uuid(),
  intervention_plan_id uuid not null references public.intervention_plans (id) on delete cascade,
  name text not null,
  program_name text not null,
  status text not null default 'em-espera' check (status in ('em-andamento', 'adquirido', 'introduzido', 'em-espera')),
  target_value numeric not null default 80,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.objectives is 'Objetivos/targets terapêuticos acompanhados por sessão.';

create index objectives_intervention_plan_id_idx on public.objectives (intervention_plan_id);

create trigger objectives_set_updated_at
  before update on public.objectives
  for each row
  execute function public.set_updated_at();
