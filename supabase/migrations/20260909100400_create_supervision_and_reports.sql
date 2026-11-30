/*
 * Migration: 20260909100400_create_supervision_and_reports.sql
 *
 * Objetivo:
 * Criar a estrutura de registro de supervisões clínicas e de relatórios
 * de evolução.
 *
 * Responsabilidades:
 * - registrar supervisões realizadas entre supervisor e terapeuta;
 * - registrar relatórios de evolução gerados para um paciente.
 *
 * Principais estruturas:
 * - supervisions
 * - reports
 */

create table public.supervisions (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.profiles (id),
  supervisor_id uuid not null references public.profiles (id),
  occurred_on date not null default current_date,
  notes text,
  next_supervision_on date,
  created_at timestamptz not null default now()
);

comment on table public.supervisions is 'Supervisões clínicas realizadas com cada terapeuta.';

create index supervisions_professional_id_idx on public.supervisions (professional_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  period_start date not null,
  period_end date not null,
  analysis text,
  generated_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

comment on table public.reports is 'Relatórios de evolução gerados a partir dos atendimentos registrados. A integração com gráficos/indicadores ainda é decisão de implementação a validar.';

create index reports_patient_id_idx on public.reports (patient_id);
