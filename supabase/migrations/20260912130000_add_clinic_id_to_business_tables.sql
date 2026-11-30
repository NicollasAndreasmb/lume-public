/*
 * Migration: 20260912130000_add_clinic_id_to_business_tables.sql
 *
 * Objetivo:
 * Relacionar cada tabela de negócio "de topo" (consultada diretamente por
 * clínica em listagens) a uma linha de `clinics`.
 *
 * Responsabilidades:
 * - adicionar clinic_id (FK, indexado) a profiles, patients,
 *   patient_preregistrations, sessions, supervisions, reports,
 *   appointments, patient_attachments (not null — nenhuma linha destas
 *   tabelas pode existir sem clínica) e audit_log (nullable — tabela
 *   polimórfica que também registra eventos de sistema sem ator);
 * - fazer backfill de qualquer linha já existente para a Clínica A (criada
 *   na migration anterior) antes de aplicar not null — necessário para a
 *   migração ser reproduzível mesmo que o banco alvo já tenha dados
 *   (localmente o banco está limpo, mas as migrations precisam valer para
 *   qualquer ambiente que as rode em sequência).
 *
 * Decisão de arquitetura (por quê aqui e não noutras tabelas): as tabelas
 * abaixo já são a unidade de filtro direto por clínica em pelo menos uma
 * consulta real do app (ex.: listPatients(), listAppointments(),
 * listSupervisionsForProfessional()) — duplicar clinic_id aqui evita um
 * join a mais em cada policy de RLS e permite índice direto (ver seção de
 * performance do pedido). intervention_plans, objectives,
 * session_objective_records e preregistration_tasks ficam de fora de
 * propósito: derivam clinic_id em um único join até a tabela pai
 * (patients/sessions/patient_preregistrations), o mesmo padrão que
 * is_own_patient() já usa hoje — duplicar lá só criaria risco de
 * inconsistência sem ganho real, já que nunca são filtradas por clínica
 * sozinhas.
 *
 * Principais estruturas:
 * - profiles.clinic_id, patients.clinic_id, patient_preregistrations.clinic_id,
 *   sessions.clinic_id, supervisions.clinic_id, reports.clinic_id,
 *   appointments.clinic_id, patient_attachments.clinic_id, audit_log.clinic_id
 * - current_clinic_id() (só pode existir a partir daqui — depende de
 *   profiles.clinic_id) e as policies de clinics que dependem dela
 *   (clinics_select_own, clinics_update_admin — a tabela em si e o resto
 *   da RLS de clinics estão em create_clinics.sql)
 *
 * Links:
 * - ver supabase/migrations/20260912110000_create_clinics.sql
 * - ver supabase/migrations/20260912140000_enforce_clinic_integrity.sql
 *   (garante que referências cruzadas, ex. primary_therapist_id, sejam da
 *   mesma clínica)
 * - ver supabase/migrations/20260912150000_rewrite_rls_multi_tenant.sql
 *   (usa estas colunas em toda policy)
 */

-- Clínica de referência para backfill — a mesma linha criada em
-- migrate_clinic_settings_to_clinics.sql.
do $$
declare
  v_default_clinic_id uuid := '00000000-0000-0000-0000-0000000000a1'::uuid;
begin

alter table public.profiles add column clinic_id uuid references public.clinics (id);
update public.profiles set clinic_id = v_default_clinic_id where clinic_id is null;
alter table public.profiles alter column clinic_id set not null;

alter table public.patients add column clinic_id uuid references public.clinics (id);
update public.patients set clinic_id = v_default_clinic_id where clinic_id is null;
alter table public.patients alter column clinic_id set not null;

alter table public.patient_preregistrations add column clinic_id uuid references public.clinics (id);
update public.patient_preregistrations set clinic_id = v_default_clinic_id where clinic_id is null;
alter table public.patient_preregistrations alter column clinic_id set not null;

alter table public.sessions add column clinic_id uuid references public.clinics (id);
update public.sessions set clinic_id = v_default_clinic_id where clinic_id is null;
alter table public.sessions alter column clinic_id set not null;

alter table public.supervisions add column clinic_id uuid references public.clinics (id);
update public.supervisions set clinic_id = v_default_clinic_id where clinic_id is null;
alter table public.supervisions alter column clinic_id set not null;

alter table public.reports add column clinic_id uuid references public.clinics (id);
update public.reports set clinic_id = v_default_clinic_id where clinic_id is null;
alter table public.reports alter column clinic_id set not null;

alter table public.appointments add column clinic_id uuid references public.clinics (id);
update public.appointments set clinic_id = v_default_clinic_id where clinic_id is null;
alter table public.appointments alter column clinic_id set not null;

alter table public.patient_attachments add column clinic_id uuid references public.clinics (id);
update public.patient_attachments set clinic_id = v_default_clinic_id where clinic_id is null;
alter table public.patient_attachments alter column clinic_id set not null;

-- audit_log: nullable de propósito — mantém espaço para um futuro evento
-- de sistema sem ator/clínica conhecida. Eventos de usuário sempre
-- recebem clinic_id (ver logEvent() em src/services/audit.ts).
alter table public.audit_log add column clinic_id uuid references public.clinics (id);
update public.audit_log set clinic_id = v_default_clinic_id where clinic_id is null;

end $$;

comment on column public.profiles.clinic_id is 'Clínica à qual esta conta pertence. Uma conta pertence a exatamente uma clínica — admin de uma clínica não é admin de outra.';
comment on column public.patients.clinic_id is 'Clínica do paciente. Toda policy de RLS sobre patients compara isto com current_clinic_id().';
comment on column public.sessions.clinic_id is 'Clínica do atendimento — deve ser igual à do paciente e à do profissional (ver enforce_clinic_integrity.sql).';

create index profiles_clinic_id_idx on public.profiles (clinic_id);
create index patients_clinic_id_idx on public.patients (clinic_id);
create index patient_preregistrations_clinic_id_idx on public.patient_preregistrations (clinic_id);
create index sessions_clinic_id_idx on public.sessions (clinic_id);
create index supervisions_clinic_id_idx on public.supervisions (clinic_id);
create index reports_clinic_id_idx on public.reports (clinic_id);
create index appointments_clinic_id_idx on public.appointments (clinic_id);
create index patient_attachments_clinic_id_idx on public.patient_attachments (clinic_id);
create index audit_log_clinic_id_idx on public.audit_log (clinic_id);

-- Índices compostos para as consultas mais comuns filtradas por clínica +
-- um segundo critério (ver seção de performance do pedido).
create index patients_clinic_id_status_idx on public.patients (clinic_id, status);
create index sessions_clinic_id_professional_id_idx on public.sessions (clinic_id, professional_id);
create index appointments_clinic_id_scheduled_at_idx on public.appointments (clinic_id, scheduled_at);

-- current_clinic_id(): só pode ser definida agora que profiles.clinic_id
-- existe (ver nota em create_clinics.sql) — peça central de toda a RLS
-- multi-tenant a partir daqui, no mesmo espírito de current_profile_role()
-- (20260909100600): security definer evita recursão de RLS ao ler a
-- própria linha de profiles dentro de policies de outras tabelas.
create function public.current_clinic_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select clinic_id from public.profiles where id = auth.uid();
$$;

comment on function public.current_clinic_id() is 'clinic_id do profile autenticado. Base de toda policy multi-tenant — nunca confiar em clinic_id vindo do cliente.';

-- Policies de clinics que dependem de current_clinic_id() — a tabela em si
-- e o restante do comentário sobre RLS estão em create_clinics.sql.
create policy clinics_select_own on public.clinics
  for select
  using (id = public.current_clinic_id());

create policy clinics_update_admin on public.clinics
  for update
  using (public.current_profile_role() = 'admin' and id = public.current_clinic_id())
  with check (public.current_profile_role() = 'admin' and id = public.current_clinic_id());
