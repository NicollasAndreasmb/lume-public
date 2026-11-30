/*
 * Migration: 20261109225243_create_audit_trail.sql
 *
 * Objetivo:
 * Auditoria automática, no banco, de toda escrita (INSERT/UPDATE/DELETE) nas
 * tabelas clínicas e administrativas — independente do frontend. Até aqui a
 * única trilha era audit_log, alimentada pelo cliente via logEvent()
 * (src/services/audit.ts): útil para descrever a ação em linguagem de
 * produto, mas omissível (o cliente pode simplesmente não chamar).
 *
 * Por que uma tabela nova (audit_trail) em vez de gravar em audit_log:
 * - audit_log tem FK de actor_id → profiles e de clinic_id → clinics e o
 *   trigger audit_log_actor_same_clinic. Gravando ali toda escrita, quase
 *   todo usuário passaria a ter linhas de auditoria e excluir um usuário ou
 *   uma clínica falharia por FK; um UPDATE que troque clinic_id também não
 *   poderia registrar a clínica anterior;
 * - a policy audit_log_insert_own deixa o cliente gravar qualquer evento em
 *   nome próprio — linhas automáticas ali seriam forjáveis;
 * - Configurações lista audit_log diretamente; linhas técnicas (várias por
 *   atendimento) poluiriam essa tela.
 * audit_log segue existindo e recebendo logEvent() (login/logout, download
 * de PDF, descrição de produto da ação — eventos que nenhum trigger de
 * tabela enxerga). As duas trilhas são complementares.
 *
 * Responsabilidades:
 * - criar public.audit_trail (só leitura para admin/supervisor da própria
 *   clínica; nenhuma policy de escrita; escrita revogada de anon,
 *   authenticated e service_role);
 * - criar a função genérica audit_trail_record() e um trigger AFTER
 *   INSERT/UPDATE/DELETE por tabela auditada;
 * - revogar UPDATE/DELETE/TRUNCATE de anon/authenticated em audit_log (a
 *   RLS já negava UPDATE/DELETE por falta de policy, mas TRUNCATE não passa
 *   por RLS; logEvent() só faz INSERT e segue funcionando).
 *
 * Minimização (LGPD): nunca grava valores — nem OLD/NEW, nem antes/depois.
 * Em UPDATE grava só os NOMES das colunas alteradas (ignorando updated_at);
 * UPDATE sem mudança real não gera linha.
 *
 * Ator: auth.uid() (claim "sub" do JWT validado pelo PostgREST) — nunca um
 * id enviado pelo cliente. Sem usuário autenticado (ex.: Edge Function com
 * service_role, trigger interno, migration) actor_id fica NULL e actor_role
 * registra o papel do JWT, quando houver — nada é inventado.
 *
 * Clínica:
 * - tabelas com clinic_id: o valor da própria linha (OLD em DELETE, NEW em
 *   INSERT); em UPDATE que troque clinic_id, uma linha para a clínica
 *   anterior e outra para a nova;
 * - clinics: o próprio id;
 * - tabelas sem clinic_id (intervention_plans, objectives,
 *   session_objective_records, preregistration_tasks): derivada da tabela
 *   pai. Em exclusão em cascata o pai já foi removido quando o trigger do
 *   filho roda; nesse caso usa current_clinic_id() do ator (a RLS garante
 *   que um usuário só altera dados da própria clínica). Sem ator (cascata
 *   disparada por service_role), clinic_id fica NULL — a linha existe, mas
 *   não aparece para admin/supervisor pela RLS.
 *
 * SECURITY DEFINER (dono: postgres, com BYPASSRLS) é necessário para (1)
 * gravar numa tabela sem policy de escrita e (2) ler a tabela pai sem o
 * filtro de RLS de quem disparou a escrita. search_path vazio e nomes
 * qualificados evitam sequestro de search_path.
 *
 * Tabelas auditadas: patients, intervention_plans, objectives, sessions,
 * session_objective_records, activities, patient_assessments,
 * patient_attachments, appointments, supervisions, reports,
 * patient_preregistrations, preregistration_tasks, profiles, clinics.
 * Fora de propósito: audit_trail e audit_log (recursão/redundância),
 * login_attempts e login_lockouts (técnicas, alto volume, sem clínica),
 * cnpj_lookup_cache (dado público de empresa). Também NÃO cobre: leituras
 * (SELECT), downloads de arquivo, objetos do Storage (schema storage) e
 * TRUNCATE.
 *
 * Rollback (executar manualmente, nesta ordem — testado no Supabase local):
 *   do $$ declare t text; begin
 *     foreach t in array array['patients','intervention_plans','objectives',
 *       'sessions','session_objective_records','activities',
 *       'patient_assessments','patient_attachments','appointments',
 *       'supervisions','reports','patient_preregistrations',
 *       'preregistration_tasks','profiles','clinics'] loop
 *       execute format('drop trigger if exists audit_trail_%1$s on public.%1$I', t);
 *     end loop; end $$;
 *   drop function if exists public.audit_trail_record();
 *   drop function if exists public.audit_trail_clinic_of(text, jsonb);
 *   drop table if exists public.audit_trail;
 *   grant update, delete, truncate on public.audit_log to anon, authenticated;
 * (o drop table descarta a trilha gravada — exporte antes se precisar dela.)
 *
 * Links:
 * - ver supabase/migrations/20260909100500_create_audit_log.sql (trilha do cliente)
 * - ver supabase/migrations/20260912150000_rewrite_rls_multi_tenant.sql
 *   (current_clinic_id(), current_profile_role())
 * - ver src/services/audit.ts (logEvent — mantido)
 * - ver docs/AUDITORIA.md
 */

-- 1. Tabela -------------------------------------------------------------------

create table public.audit_trail (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_role text,
  clinic_id uuid,
  table_name text not null,
  record_id uuid not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  changed_fields text[],
  constraint audit_trail_changed_fields_only_on_update
    check ((operation = 'UPDATE') = (changed_fields is not null))
);

comment on table public.audit_trail is 'Trilha automática (triggers) de INSERT/UPDATE/DELETE nas tabelas clínicas. Nunca guarda valores: só quem, quando, qual tabela/registro, qual operação e, em UPDATE, os nomes das colunas alteradas. Ver docs/AUDITORIA.md.';
comment on column public.audit_trail.actor_id is 'auth.uid() no momento da escrita; NULL quando não havia usuário autenticado (service_role, trigger interno, migration). Sem FK de propósito: a trilha sobrevive à exclusão do usuário.';
comment on column public.audit_trail.actor_role is 'Papel do JWT da requisição (authenticated, service_role…); NULL fora de uma requisição da API.';
comment on column public.audit_trail.clinic_id is 'Clínica do registro (ver regras na migration). Sem FK de propósito: a trilha sobrevive à exclusão da clínica.';
comment on column public.audit_trail.changed_fields is 'Só em UPDATE: nomes das colunas cujo valor mudou (updated_at ignorado). Nunca os valores.';

create index audit_trail_clinic_occurred_idx on public.audit_trail (clinic_id, occurred_at desc);
create index audit_trail_record_idx on public.audit_trail (table_name, record_id);
create index audit_trail_actor_idx on public.audit_trail (actor_id);

-- 2. Acesso -------------------------------------------------------------------

alter table public.audit_trail enable row level security;

create policy audit_trail_select_staff on public.audit_trail
  for select
  using (public.current_profile_role() in ('admin', 'supervisor') and clinic_id = public.current_clinic_id());

-- Só leitura pela API. Nenhuma policy de escrita existe, e os privilégios de
-- escrita são revogados também (defesa em profundidade; TRUNCATE não passa
-- por RLS). A única forma de gravar é a função de trigger abaixo.
revoke all on public.audit_trail from anon, authenticated, service_role;
grant select on public.audit_trail to authenticated, service_role;

revoke update, delete, truncate on public.audit_log from anon, authenticated;

-- 3. Resolução da clínica -----------------------------------------------------

create function public.audit_trail_clinic_of(p_mode text, p_row jsonb)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_clinic_id uuid;
begin
  if p_row is null then
    return null;
  end if;

  case p_mode
    when 'column' then
      return (p_row ->> 'clinic_id')::uuid;
    when 'self' then
      return (p_row ->> 'id')::uuid;
    when 'patient' then
      select p.clinic_id into v_clinic_id
      from public.patients p
      where p.id = (p_row ->> 'patient_id')::uuid;
    when 'intervention_plan' then
      select p.clinic_id into v_clinic_id
      from public.intervention_plans ip
      join public.patients p on p.id = ip.patient_id
      where ip.id = (p_row ->> 'intervention_plan_id')::uuid;
    when 'session' then
      select s.clinic_id into v_clinic_id
      from public.sessions s
      where s.id = (p_row ->> 'session_id')::uuid;
    when 'preregistration' then
      select pr.clinic_id into v_clinic_id
      from public.patient_preregistrations pr
      where pr.id = (p_row ->> 'preregistration_id')::uuid;
    else
      raise exception 'audit_trail_clinic_of: modo desconhecido %', p_mode;
  end case;

  -- Pai já removido (exclusão em cascata): a clínica do ator autenticado.
  return coalesce(v_clinic_id, public.current_clinic_id());
end;
$$;

comment on function public.audit_trail_clinic_of(text, jsonb) is 'Uso interno de audit_trail_record(); não exposta à API.';

-- 4. Função de trigger --------------------------------------------------------

create function public.audit_trail_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mode text := coalesce(TG_ARGV[0], 'column');
  v_old jsonb;
  v_new jsonb;
  v_record_id uuid;
  v_changed text[];
  v_clinic_old uuid;
  v_clinic_new uuid;
  v_actor_id uuid := auth.uid();
  v_actor_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
begin
  if TG_OP in ('UPDATE', 'DELETE') then
    v_old := to_jsonb(OLD);
  end if;
  if TG_OP in ('INSERT', 'UPDATE') then
    v_new := to_jsonb(NEW);
  end if;
  v_record_id := (coalesce(v_new, v_old) ->> 'id')::uuid;

  if TG_OP = 'UPDATE' then
    -- Os valores são comparados aqui e descartados; só os nomes saem.
    select array_agg(n.key order by n.key) into v_changed
    from jsonb_each(v_new) n
    where n.key <> 'updated_at'
      and n.value is distinct from v_old -> n.key;

    if v_changed is null then
      return null;
    end if;
  end if;

  v_clinic_old := public.audit_trail_clinic_of(v_mode, v_old);
  v_clinic_new := public.audit_trail_clinic_of(v_mode, v_new);

  if TG_OP = 'UPDATE' and v_clinic_old is distinct from v_clinic_new then
    insert into public.audit_trail (actor_id, actor_role, clinic_id, table_name, record_id, operation, changed_fields)
    values
      (v_actor_id, v_actor_role, v_clinic_old, TG_TABLE_NAME, v_record_id, TG_OP, v_changed),
      (v_actor_id, v_actor_role, v_clinic_new, TG_TABLE_NAME, v_record_id, TG_OP, v_changed);
  else
    insert into public.audit_trail (actor_id, actor_role, clinic_id, table_name, record_id, operation, changed_fields)
    values (v_actor_id, v_actor_role, coalesce(v_clinic_new, v_clinic_old), TG_TABLE_NAME, v_record_id, TG_OP, v_changed);
  end if;

  return null;
end;
$$;

comment on function public.audit_trail_record() is 'Trigger AFTER INSERT/UPDATE/DELETE genérico. TG_ARGV[0] = modo de resolução da clínica (column, self, patient, intervention_plan, session, preregistration).';

-- Funções públicas recebem EXECUTE por padrão (PUBLIC e default privileges do
-- Supabase). Nenhuma das duas deve ser chamável pela API.
revoke all on function public.audit_trail_clinic_of(text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.audit_trail_record() from public, anon, authenticated, service_role;

-- 5. Triggers -----------------------------------------------------------------

create trigger audit_trail_patients after insert or update or delete on public.patients
  for each row execute function public.audit_trail_record('column');
create trigger audit_trail_intervention_plans after insert or update or delete on public.intervention_plans
  for each row execute function public.audit_trail_record('patient');
create trigger audit_trail_objectives after insert or update or delete on public.objectives
  for each row execute function public.audit_trail_record('intervention_plan');
create trigger audit_trail_sessions after insert or update or delete on public.sessions
  for each row execute function public.audit_trail_record('column');
create trigger audit_trail_session_objective_records after insert or update or delete on public.session_objective_records
  for each row execute function public.audit_trail_record('session');
create trigger audit_trail_activities after insert or update or delete on public.activities
  for each row execute function public.audit_trail_record('column');
create trigger audit_trail_patient_assessments after insert or update or delete on public.patient_assessments
  for each row execute function public.audit_trail_record('column');
create trigger audit_trail_patient_attachments after insert or update or delete on public.patient_attachments
  for each row execute function public.audit_trail_record('column');
create trigger audit_trail_appointments after insert or update or delete on public.appointments
  for each row execute function public.audit_trail_record('column');
create trigger audit_trail_supervisions after insert or update or delete on public.supervisions
  for each row execute function public.audit_trail_record('column');
create trigger audit_trail_reports after insert or update or delete on public.reports
  for each row execute function public.audit_trail_record('column');
create trigger audit_trail_patient_preregistrations after insert or update or delete on public.patient_preregistrations
  for each row execute function public.audit_trail_record('column');
create trigger audit_trail_preregistration_tasks after insert or update or delete on public.preregistration_tasks
  for each row execute function public.audit_trail_record('preregistration');
create trigger audit_trail_profiles after insert or update or delete on public.profiles
  for each row execute function public.audit_trail_record('column');
create trigger audit_trail_clinics after insert or update or delete on public.clinics
  for each row execute function public.audit_trail_record('self');
