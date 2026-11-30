/*
 * Migration: 20260909100100_create_patients.sql
 *
 * Objetivo:
 * Criar a estrutura de cadastro de pacientes e o vínculo com o
 * profissional (terapeuta) responsável.
 *
 * Responsabilidades:
 * - criar tabela patients;
 * - manter o vínculo 1:1 paciente-terapeuta responsável, conforme confirmado
 *   com a clínica;
 * - preparar o campo de arquivamento (archived_at), sem política de retenção
 *   definida — arquivamento manual apenas, sem exclusão automática.
 *
 * Principais estruturas:
 * - patients
 */

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  birth_date date not null,
  aba_level text,
  status text not null default 'ativo' check (status in ('ativo', 'pausado', 'inativo')),
  guardian_name text not null,
  guardian_contact text,
  primary_therapist_id uuid references public.profiles (id),
  start_date date not null default current_date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.patients is 'Cadastro dos pacientes acompanhados pela clínica.';
comment on column public.patients.guardian_name is 'Responsável pelo paciente. Campo texto no MVP — sem entidade própria, conforme decisão do escopo inicial.';
comment on column public.patients.archived_at is 'Data em que o registro foi arquivado. Política de retenção ainda não definida com a clínica — arquivamento é apenas ocultação, nunca exclusão.';

create index patients_primary_therapist_id_idx on public.patients (primary_therapist_id);
create index patients_status_idx on public.patients (status);

-- Reaproveitada por outras tabelas com updated_at (ver objectives).
create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger patients_set_updated_at
  before update on public.patients
  for each row
  execute function public.set_updated_at();
