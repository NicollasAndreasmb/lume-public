/*
 * Migration: 20260913100000_create_activities.sql
 *
 * Objetivo:
 * Criar a "biblioteca de atividades" de um paciente — o exercício concreto
 * aplicado numa sessão para trabalhar um objetivo, distinto do objetivo em
 * si (public.objectives), que é a meta mensurável. Uma atividade pode
 * nascer de duas formas: cadastrada manualmente (nome/descrição) ou
 * importada como um documento/PDF já pronto (reaproveita o anexo já salvo
 * em patient_attachments, sem duplicar o arquivo).
 *
 * Responsabilidades:
 * - registrar a atividade (nome, descrição livre, programa de referência);
 * - vincular opcionalmente a um objetivo específico do mesmo paciente
 *   (objective_id) e/ou a um documento já anexado (attachment_id);
 * - impedir, via trigger, que objective_id/attachment_id apontem para outro
 *   paciente — mesmo espírito de enforce_same_clinic_ref() em
 *   20260912140000_enforce_clinic_integrity.sql, mas checando o paciente
 *   diretamente (objectives não tem clinic_id próprio, só via join até
 *   intervention_plans/patients — ver nota em
 *   20260912130000_add_clinic_id_to_business_tables.sql).
 *
 * Principais estruturas:
 * - activities
 * - enforce_activity_refs_same_patient() (trigger function)
 *
 * Links:
 * - ver supabase/migrations/20260909100200_create_intervention_plans.sql (objectives)
 * - ver supabase/migrations/20260911180000_create_patient_attachments.sql (attachment_id)
 * - ver supabase/migrations/20260912150000_rewrite_rls_multi_tenant.sql (padrão de RLS reaproveitado)
 * - ver src/services/activities.ts e src/views/PatientProfile.tsx (aba "Atividades")
 */

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  patient_id uuid not null references public.patients (id) on delete cascade,
  objective_id uuid references public.objectives (id) on delete set null,
  attachment_id uuid references public.patient_attachments (id) on delete set null,
  program_name text,
  name text not null,
  description text,
  source text not null default 'manual' check (source in ('manual', 'importada')),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint activities_name_not_blank check (char_length(trim(name)) > 0)
);

comment on table public.activities is 'Exercício/tarefa concreta aplicada numa sessão para trabalhar um objetivo — distinta do objetivo (meta mensurável). Pode vir de cadastro manual ou de um PDF importado (attachment_id).';
comment on column public.activities.program_name is 'Texto livre — mesma convenção de objectives.program_name, sem catálogo fechado.';
comment on column public.activities.source is '"manual" (cadastrada no formulário) ou "importada" (a partir de um PDF em patient_attachments).';

create index activities_patient_id_idx on public.activities (patient_id);
create index activities_clinic_id_idx on public.activities (clinic_id);
create index activities_objective_id_idx on public.activities (objective_id);

alter table public.activities enable row level security;

create policy activities_select on public.activities
  for select
  using (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

create policy activities_insert on public.activities
  for insert
  with check (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

create policy activities_delete on public.activities
  for delete
  using (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

create trigger activities_patient_same_clinic
  before insert or update on public.activities
  for each row execute function public.enforce_same_clinic_ref('patient_id', 'patients');
create trigger activities_created_by_same_clinic
  before insert or update on public.activities
  for each row execute function public.enforce_same_clinic_ref('created_by', 'profiles');
create trigger activities_attachment_same_clinic
  before insert or update on public.activities
  for each row execute function public.enforce_same_clinic_ref('attachment_id', 'patient_attachments');

-- objective_id não tem clinic_id próprio (deriva via join até
-- intervention_plans/patients), então enforce_same_clinic_ref() não serve
-- aqui — em vez disso, esta trigger confere que o objetivo (quando
-- informado) e o anexo (quando informado) pertencem ao MESMO paciente da
-- atividade, o que implica a mesma clínica (um paciente pertence a uma só
-- clínica).
create function public.enforce_activity_refs_same_patient()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_objective_patient_id uuid;
  v_attachment_patient_id uuid;
begin
  if new.objective_id is not null then
    select p.id into v_objective_patient_id
    from public.objectives o
    join public.intervention_plans ip on ip.id = o.intervention_plan_id
    join public.patients p on p.id = ip.patient_id
    where o.id = new.objective_id;

    if v_objective_patient_id is distinct from new.patient_id then
      raise exception 'objective_id % não pertence ao paciente % desta atividade', new.objective_id, new.patient_id;
    end if;
  end if;

  if new.attachment_id is not null then
    select patient_id into v_attachment_patient_id
    from public.patient_attachments
    where id = new.attachment_id;

    if v_attachment_patient_id is distinct from new.patient_id then
      raise exception 'attachment_id % não pertence ao paciente % desta atividade', new.attachment_id, new.patient_id;
    end if;
  end if;

  return new;
end;
$$;

create trigger activities_refs_same_patient
  before insert or update on public.activities
  for each row execute function public.enforce_activity_refs_same_patient();
