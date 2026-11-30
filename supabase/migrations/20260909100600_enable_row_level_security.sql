/*
 * Migration: 20260909100600_enable_row_level_security.sql
 *
 * Objetivo:
 * Aplicar Row Level Security em todas as tabelas de negócio, seguindo os
 * três perfis de acesso confirmados com a clínica: admin, supervisor e
 * therapist.
 *
 * Responsabilidades:
 * - criar funções auxiliares para ler o papel do usuário autenticado;
 * - restringir terapeutas aos próprios pacientes/atendimentos;
 * - dar a supervisores e admins acesso irrestrito aos dados clínicos;
 * - restringir gestão de usuários e histórico de auditoria a admin/supervisor.
 *
 * Principais estruturas:
 * - current_profile_role(), is_own_patient() (funções auxiliares)
 * - policies de todas as tabelas de negócio
 */

-- security definer evita recursão de RLS ao consultar a própria tabela profiles
-- dentro de políticas de outras tabelas.
create function public.current_profile_role()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create function public.is_own_patient(target_patient_id uuid)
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
  );
$$;

-- profiles ---------------------------------------------------------------

alter table public.profiles enable row level security;

create policy profiles_select_own_or_staff on public.profiles
  for select
  using (id = auth.uid() or public.current_profile_role() in ('admin', 'supervisor'));

create policy profiles_manage_admin on public.profiles
  for all
  using (public.current_profile_role() = 'admin')
  with check (public.current_profile_role() = 'admin');

-- patients -----------------------------------------------------------------

alter table public.patients enable row level security;

create policy patients_select on public.patients
  for select
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    or primary_therapist_id = auth.uid()
  );

create policy patients_manage_staff on public.patients
  for all
  using (public.current_profile_role() in ('admin', 'supervisor'))
  with check (public.current_profile_role() in ('admin', 'supervisor'));

create policy patients_update_own on public.patients
  for update
  using (primary_therapist_id = auth.uid())
  with check (primary_therapist_id = auth.uid());

-- intervention_plans / objectives ------------------------------------------

alter table public.intervention_plans enable row level security;

create policy intervention_plans_access on public.intervention_plans
  for all
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    or public.is_own_patient(patient_id)
  )
  with check (
    public.current_profile_role() in ('admin', 'supervisor')
    or public.is_own_patient(patient_id)
  );

alter table public.objectives enable row level security;

create policy objectives_access on public.objectives
  for all
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    or exists (
      select 1 from public.intervention_plans ip
      where ip.id = intervention_plan_id
        and public.is_own_patient(ip.patient_id)
    )
  )
  with check (
    public.current_profile_role() in ('admin', 'supervisor')
    or exists (
      select 1 from public.intervention_plans ip
      where ip.id = intervention_plan_id
        and public.is_own_patient(ip.patient_id)
    )
  );

-- sessions / session_objective_records -------------------------------------

alter table public.sessions enable row level security;

-- with check exige professional_id = auth.uid() E is_own_patient(patient_id)
-- (não só o primeiro): checar apenas professional_id permitia a um
-- terapeuta autenticado inserir/atualizar uma sessão com patient_id de um
-- paciente que não é seu, bastando manter professional_id = si mesmo — a UI
-- nunca oferece essa combinação, mas uma chamada direta à API conseguia.
create policy sessions_access on public.sessions
  for all
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    or professional_id = auth.uid()
    or public.is_own_patient(patient_id)
  )
  with check (
    public.current_profile_role() in ('admin', 'supervisor')
    or (professional_id = auth.uid() and public.is_own_patient(patient_id))
  );

alter table public.session_objective_records enable row level security;

-- Mesma correção de sessions_access refletida aqui: o with check exigia só
-- s.professional_id = auth.uid(), sem confirmar que o paciente da sessão é
-- do terapeuta — herdaria a mesma brecha por tabela relacionada.
create policy session_objective_records_access on public.session_objective_records
  for all
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    or exists (
      select 1 from public.sessions s
      where s.id = session_id
        and (s.professional_id = auth.uid() or public.is_own_patient(s.patient_id))
    )
  )
  with check (
    public.current_profile_role() in ('admin', 'supervisor')
    or exists (
      select 1 from public.sessions s
      where s.id = session_id
        and s.professional_id = auth.uid()
        and public.is_own_patient(s.patient_id)
    )
  );

-- supervisions ---------------------------------------------------------------

alter table public.supervisions enable row level security;

create policy supervisions_select on public.supervisions
  for select
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    or professional_id = auth.uid()
  );

create policy supervisions_manage_staff on public.supervisions
  for insert
  with check (public.current_profile_role() in ('admin', 'supervisor'));

create policy supervisions_update_staff on public.supervisions
  for update
  using (public.current_profile_role() in ('admin', 'supervisor'))
  with check (public.current_profile_role() in ('admin', 'supervisor'));

-- reports ---------------------------------------------------------------------

alter table public.reports enable row level security;

create policy reports_access on public.reports
  for all
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    or public.is_own_patient(patient_id)
  )
  with check (
    public.current_profile_role() in ('admin', 'supervisor')
    or public.is_own_patient(patient_id)
  );

-- audit_log ---------------------------------------------------------------

alter table public.audit_log enable row level security;

create policy audit_log_insert_own on public.audit_log
  for insert
  with check (actor_id = auth.uid());

create policy audit_log_select_staff on public.audit_log
  for select
  using (public.current_profile_role() in ('admin', 'supervisor'));
