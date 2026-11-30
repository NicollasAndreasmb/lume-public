/*
 * Migration: 20260912150000_rewrite_rls_multi_tenant.sql
 *
 * Objetivo:
 * Reescrever toda a malha de RLS criada em
 * 20260909100600_enable_row_level_security.sql (e estendida em
 * appointments/patient_attachments/patient_preregistrations) para isolar
 * dados por clínica — a barreira de segurança real da arquitetura
 * multi-tenant. Nenhuma tabela de autorização nova é criada: é a mesma
 * malha de policies de hoje, com uma cláusula extra de clínica em cada
 * uma, seguindo o mesmo padrão de "role + dono do dado" já usado.
 *
 * Responsabilidades:
 * - atualizar is_own_patient() para também exigir mesma clínica (era só
 *   "sou o terapeuta responsável" — vira "sou o terapeuta responsável E
 *   estamos na mesma clínica", fechando a possibilidade teórica de dois
 *   profiles com o mesmo id em clínicas diferentes, que não pode
 *   acontecer hoje, mas não deve depender de nunca acontecer);
 * - três funções auxiliares novas (mesmo espírito de is_own_patient():
 *   security definer, reaproveitadas em várias policies) para tabelas que
 *   não têm clinic_id própria e dependem de um join até a tabela pai;
 * - dropar e recriar, uma por uma (nunca `cascade` largo), toda policy
 *   afetada, sempre exigindo clinic_id = current_clinic_id() além da regra
 *   de role/dono já existente.
 *
 * Regra geral aplicada em toda policy: nenhuma decisão de acesso considera
 * `role` sozinho — é sempre `role` dentro do contexto de
 * `current_clinic_id()`. Um admin da Clínica A nunca satisfaz uma policy
 * sobre uma linha da Clínica B, porque toda comparação de role vem
 * acompanhada da comparação de clínica.
 *
 * Links:
 * - ver supabase/migrations/20260909100600_enable_row_level_security.sql
 *   (malha original, aqui superada — não editada, só substituída)
 * - ver supabase/migrations/20260911150000_create_appointments.sql,
 *   20260911180000_create_patient_attachments.sql,
 *   20260912100000_create_patient_preregistrations.sql (policies também
 *   substituídas aqui)
 * - ver supabase/migrations/20260912110000_create_clinics.sql
 *   (current_clinic_id())
 */

-- is_own_patient(): agora exige também a mesma clínica. security definer
-- ignora RLS de patients ao consultar — por isso a checagem de clínica
-- precisa estar aqui dentro, não só na policy que a chama.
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
      and primary_therapist_id = auth.uid()
      and clinic_id = public.current_clinic_id()
  );
$$;

-- Helpers para tabelas sem clinic_id própria (derivam via 1 join até a
-- tabela pai — mesmo padrão de is_own_patient()).
create function public.intervention_plan_belongs_to_current_clinic(p_intervention_plan_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.intervention_plans ip
    join public.patients p on p.id = ip.patient_id
    where ip.id = p_intervention_plan_id
      and p.clinic_id = public.current_clinic_id()
  );
$$;

create function public.session_belongs_to_current_clinic(p_session_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.sessions s
    where s.id = p_session_id
      and s.clinic_id = public.current_clinic_id()
  );
$$;

create function public.preregistration_belongs_to_current_clinic(p_preregistration_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.patient_preregistrations pr
    where pr.id = p_preregistration_id
      and pr.clinic_id = public.current_clinic_id()
  );
$$;

-- profiles ---------------------------------------------------------------

drop policy profiles_select_own_or_staff on public.profiles;
create policy profiles_select_own_or_staff on public.profiles
  for select
  using (
    id = auth.uid()
    or (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id())
  );

drop policy profiles_manage_admin on public.profiles;
create policy profiles_manage_admin on public.profiles
  for all
  using (public.current_profile_role() = 'admin' and clinic_id = public.current_clinic_id())
  with check (public.current_profile_role() = 'admin' and clinic_id = public.current_clinic_id());

-- patients -----------------------------------------------------------------

drop policy patients_select on public.patients;
create policy patients_select on public.patients
  for select
  using (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or primary_therapist_id = auth.uid())
  );

drop policy patients_manage_staff on public.patients;
create policy patients_manage_staff on public.patients
  for all
  using (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id())
  with check (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id());

drop policy patients_update_own on public.patients;
create policy patients_update_own on public.patients
  for update
  using (primary_therapist_id = auth.uid() and clinic_id = public.current_clinic_id())
  with check (primary_therapist_id = auth.uid() and clinic_id = public.current_clinic_id());

-- intervention_plans / objectives ------------------------------------------

drop policy intervention_plans_access on public.intervention_plans;
create policy intervention_plans_access on public.intervention_plans
  for all
  using (
    exists (select 1 from public.patients p where p.id = patient_id and p.clinic_id = public.current_clinic_id())
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  )
  with check (
    exists (select 1 from public.patients p where p.id = patient_id and p.clinic_id = public.current_clinic_id())
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

drop policy objectives_access on public.objectives;
create policy objectives_access on public.objectives
  for all
  using (
    public.intervention_plan_belongs_to_current_clinic(intervention_plan_id)
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or exists (
        select 1 from public.intervention_plans ip
        where ip.id = intervention_plan_id and public.is_own_patient(ip.patient_id)
      )
    )
  )
  with check (
    public.intervention_plan_belongs_to_current_clinic(intervention_plan_id)
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or exists (
        select 1 from public.intervention_plans ip
        where ip.id = intervention_plan_id and public.is_own_patient(ip.patient_id)
      )
    )
  );

-- sessions / session_objective_records -------------------------------------

drop policy sessions_access on public.sessions;
create policy sessions_access on public.sessions
  for all
  using (
    clinic_id = public.current_clinic_id()
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or professional_id = auth.uid()
      or public.is_own_patient(patient_id)
    )
  )
  with check (
    clinic_id = public.current_clinic_id()
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or (professional_id = auth.uid() and public.is_own_patient(patient_id))
    )
  );

drop policy session_objective_records_access on public.session_objective_records;
create policy session_objective_records_access on public.session_objective_records
  for all
  using (
    public.session_belongs_to_current_clinic(session_id)
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or exists (
        select 1 from public.sessions s
        where s.id = session_id and (s.professional_id = auth.uid() or public.is_own_patient(s.patient_id))
      )
    )
  )
  with check (
    public.session_belongs_to_current_clinic(session_id)
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or exists (
        select 1 from public.sessions s
        where s.id = session_id and s.professional_id = auth.uid() and public.is_own_patient(s.patient_id)
      )
    )
  );

-- supervisions ---------------------------------------------------------------

drop policy supervisions_select on public.supervisions;
create policy supervisions_select on public.supervisions
  for select
  using (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or professional_id = auth.uid())
  );

drop policy supervisions_manage_staff on public.supervisions;
create policy supervisions_manage_staff on public.supervisions
  for insert
  with check (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id());

drop policy supervisions_update_staff on public.supervisions;
create policy supervisions_update_staff on public.supervisions
  for update
  using (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id())
  with check (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id());

-- reports ---------------------------------------------------------------------

drop policy reports_access on public.reports;
create policy reports_access on public.reports
  for all
  using (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  )
  with check (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

-- audit_log ---------------------------------------------------------------

drop policy audit_log_insert_own on public.audit_log;
create policy audit_log_insert_own on public.audit_log
  for insert
  with check (actor_id = auth.uid() and clinic_id = public.current_clinic_id());

drop policy audit_log_select_staff on public.audit_log;
create policy audit_log_select_staff on public.audit_log
  for select
  using (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id());

-- appointments ---------------------------------------------------------------

drop policy appointments_select on public.appointments;
create policy appointments_select on public.appointments
  for select
  using (
    clinic_id = public.current_clinic_id()
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or professional_id = auth.uid()
      or public.is_own_patient(patient_id)
    )
  );

drop policy appointments_manage_staff on public.appointments;
create policy appointments_manage_staff on public.appointments
  for insert
  with check (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id());

drop policy appointments_update_staff on public.appointments;
create policy appointments_update_staff on public.appointments
  for update
  using (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id())
  with check (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id());

-- patient_attachments (tabela + storage.objects) ------------------------------

drop policy patient_attachments_select on public.patient_attachments;
create policy patient_attachments_select on public.patient_attachments
  for select
  using (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

drop policy patient_attachments_insert on public.patient_attachments;
create policy patient_attachments_insert on public.patient_attachments
  for insert
  with check (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

drop policy patient_attachments_delete on public.patient_attachments;
create policy patient_attachments_delete on public.patient_attachments
  for delete
  using (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

-- Convenção de caminho no bucket (<patient_id>/<arquivo>) não muda — a
-- clínica é conferida via join até patients, mesmo raciocínio de
-- is_own_patient() aplicado ao primeiro segmento do caminho.
drop policy patient_attachments_storage_select on storage.objects;
create policy patient_attachments_storage_select on storage.objects
  for select
  using (
    bucket_id = 'patient-attachments'
    and exists (
      select 1 from public.patients p
      where p.id = ((storage.foldername(name))[1])::uuid and p.clinic_id = public.current_clinic_id()
    )
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or public.is_own_patient(((storage.foldername(name))[1])::uuid)
    )
  );

drop policy patient_attachments_storage_insert on storage.objects;
create policy patient_attachments_storage_insert on storage.objects
  for insert
  with check (
    bucket_id = 'patient-attachments'
    and exists (
      select 1 from public.patients p
      where p.id = ((storage.foldername(name))[1])::uuid and p.clinic_id = public.current_clinic_id()
    )
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or public.is_own_patient(((storage.foldername(name))[1])::uuid)
    )
  );

drop policy patient_attachments_storage_delete on storage.objects;
create policy patient_attachments_storage_delete on storage.objects
  for delete
  using (
    bucket_id = 'patient-attachments'
    and exists (
      select 1 from public.patients p
      where p.id = ((storage.foldername(name))[1])::uuid and p.clinic_id = public.current_clinic_id()
    )
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or public.is_own_patient(((storage.foldername(name))[1])::uuid)
    )
  );

-- patient_preregistrations / preregistration_tasks ----------------------------

drop policy patient_preregistrations_access on public.patient_preregistrations;
create policy patient_preregistrations_access on public.patient_preregistrations
  for all
  using (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id())
  with check (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id());

drop policy preregistration_tasks_select on public.preregistration_tasks;
create policy preregistration_tasks_select on public.preregistration_tasks
  for select
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    and public.preregistration_belongs_to_current_clinic(preregistration_id)
  );

drop policy preregistration_tasks_update on public.preregistration_tasks;
create policy preregistration_tasks_update on public.preregistration_tasks
  for update
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    and public.preregistration_belongs_to_current_clinic(preregistration_id)
  )
  with check (
    public.current_profile_role() in ('admin', 'supervisor')
    and public.preregistration_belongs_to_current_clinic(preregistration_id)
  );
