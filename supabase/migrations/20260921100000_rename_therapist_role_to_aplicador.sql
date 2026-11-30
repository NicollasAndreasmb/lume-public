/*
 * Migration: 20260921100000_rename_therapist_role_to_aplicador.sql
 *
 * Objetivo:
 * Corrigir a nomenclatura do papel de acesso "therapist": a clínica usa
 * "Aplicador(a)" como termo correto (quem aplica a intervenção ABA junto
 * ao paciente) — "terapeuta"/"therapist" era um resquício do protótipo
 * visual original e nunca foi o termo usado pela clínica. Esta migration
 * troca o valor do papel em toda a base (dado existente incluído) e
 * renomeia a coluna de vínculo paciente-profissional para o mesmo termo.
 *
 * Responsabilidades:
 * - migrar profiles.role e auth.users.raw_app_meta_data de 'therapist'
 *   para 'aplicador' (dado existente, antes de trocar a constraint);
 * - trocar a constraint/default de profiles.role para aceitar 'aplicador'
 *   em vez de 'therapist';
 * - recriar handle_new_user()/handle_user_app_metadata_updated() (última
 *   versão: 20260912220000) com o novo default;
 * - renomear patients.primary_therapist_id para primary_aplicador_id
 *   (e o índice correspondente);
 * - recriar is_own_patient() (última versão: 20260912150000) e a trigger
 *   de integridade de clínica que referenciam essa coluna por nome — RLS
 *   e índices são atualizados automaticamente pelo RENAME COLUMN, mas o
 *   corpo de funções e o argumento de trigger (TG_ARGV) são texto, não
 *   uma referência rastreada pelo Postgres, e ficariam quebrados depois
 *   do rename se não forem recriados aqui;
 * - mesma troca para preregistration_tasks.task_type = 'definir_terapeuta'
 *   (checklist fixo de admissão, ver 20260912100000) → 'definir_aplicador'.
 *
 * Links:
 * - ver supabase/migrations/20260909100000_create_profiles.sql (schema original)
 * - ver supabase/migrations/20260912220000_read_signup_claims_from_app_metadata.sql
 *   (versão anterior de handle_new_user()/handle_user_app_metadata_updated(),
 *   substituída aqui)
 * - ver supabase/migrations/20260909100100_create_patients.sql (coluna original)
 * - ver supabase/migrations/20260912150000_rewrite_rls_multi_tenant.sql
 *   (versão anterior de is_own_patient(), substituída aqui)
 * - ver supabase/migrations/20260912140000_enforce_clinic_integrity.sql
 *   (trigger patients_therapist_same_clinic, recriada aqui)
 * - ver supabase/migrations/20260912100000_create_patient_preregistrations.sql
 *   (task_type e create_preregistration_tasks(), recriados aqui)
 */

-- 1. Remove a constraint antiga ANTES de migrar o dado.
-- Correção 2026-11-16: a versão anterior fazia o UPDATE com a constraint
-- antiga (admin/supervisor/therapist) ainda vigente, e o UPDATE para
-- 'aplicador' falhava (23514) em qualquer banco com perfis 'therapist' —
-- só passava em `db reset`, onde as tabelas estão vazias. O esquema final
-- é idêntico.

alter table public.profiles drop constraint profiles_role_check;

update public.profiles set role = 'aplicador' where role = 'therapist';

update auth.users
set raw_app_meta_data = jsonb_set(raw_app_meta_data, '{role}', '"aplicador"')
where raw_app_meta_data ->> 'role' = 'therapist';

-- 2. Nova constraint e default de profiles.role.

alter table public.profiles alter column role set default 'aplicador';
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'supervisor', 'aplicador'));

comment on column public.profiles.role is 'admin, supervisor ou aplicador — perfis definidos com a clínica.';

-- 3. Trigger functions de criação de profile (mesma lógica de
-- 20260912220000, só troca o default do papel).

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.raw_app_meta_data ->> 'clinic_id') is null then
    return new;
  end if;

  insert into public.profiles (id, full_name, role, email, clinic_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
    coalesce(new.raw_app_meta_data ->> 'role', 'aplicador'),
    new.email,
    (new.raw_app_meta_data ->> 'clinic_id')::uuid
  );
  return new;
end;
$$;

create or replace function public.handle_user_app_metadata_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.raw_app_meta_data ->> 'clinic_id') is null then
    return new;
  end if;

  insert into public.profiles (id, full_name, role, email, clinic_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
    coalesce(new.raw_app_meta_data ->> 'role', 'aplicador'),
    new.email,
    (new.raw_app_meta_data ->> 'clinic_id')::uuid
  )
  on conflict (id) do update
    set role = excluded.role,
        clinic_id = excluded.clinic_id;
  return new;
end;
$$;

-- 4. Renomear a coluna de vínculo paciente-profissional. RLS (policies
-- patients_select/patients_update_own) e o índice são atualizados
-- automaticamente pelo Postgres — só funções e argumentos de trigger
-- (texto puro) precisam ser recriados manualmente, abaixo.

alter table public.patients rename column primary_therapist_id to primary_aplicador_id;
alter index patients_primary_therapist_id_idx rename to patients_primary_aplicador_id_idx;

create or replace function public.is_own_patient(target_patient_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.patients
    where id = target_patient_id
      and primary_aplicador_id = auth.uid()
      and clinic_id = public.current_clinic_id()
  );
$$;

drop trigger patients_therapist_same_clinic on public.patients;
create trigger patients_aplicador_same_clinic
  before insert or update on public.patients
  for each row execute function public.enforce_same_clinic_ref('primary_aplicador_id', 'profiles');

-- 5. Mesma troca de nomenclatura na tarefa fixa do checklist de admissão
-- que atribui o profissional responsável.

update public.preregistration_tasks set task_type = 'definir_aplicador' where task_type = 'definir_terapeuta';

alter table public.preregistration_tasks drop constraint preregistration_tasks_task_type_check;
alter table public.preregistration_tasks
  add constraint preregistration_tasks_task_type_check
  check (task_type in ('confirmar_dados', 'agendar_avaliacao', 'realizar_anamnese', 'definir_aplicador'));

create or replace function public.create_preregistration_tasks()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.preregistration_tasks (preregistration_id, task_type)
  values
    (new.id, 'confirmar_dados'),
    (new.id, 'agendar_avaliacao'),
    (new.id, 'realizar_anamnese'),
    (new.id, 'definir_aplicador');
  return new;
end;
$$;
