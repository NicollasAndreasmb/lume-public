/*
 * Migration: 20260912100000_create_patient_preregistrations.sql
 *
 * Objetivo:
 * Criar a etapa de pré-cadastro (triagem) de um paciente novo, anterior ao
 * cadastro completo em `patients` — pedido explícito para organizar o
 * fluxo de admissão antes de todos os dados estarem disponíveis (terapeuta
 * definido, data de nascimento exata, etc.).
 *
 * Decisão de arquitetura (registrada aqui por quê): pré-cadastro é uma
 * tabela própria, não um novo status em `patients`. `patients.birth_date`
 * e `patients.guardian_name` são NOT NULL e todo o código existente
 * (mapPatientRow, cálculo de idade, listagens) assume esses campos sempre
 * preenchidos — afrouxar isso para caber um registro "incompleto" exigiria
 * revisar todo esse código já em produção. Uma tabela separada não toca em
 * nada disso; "converter" simplesmente cria a linha real em `patients`
 * quando os dados completos existem (ver src/services/preregistrations.ts).
 *
 * "Tarefas determinadas": ao criar um pré-cadastro, um checklist FIXO de 4
 * passos é gerado automaticamente (trigger) — não é um sistema de tarefas
 * livre (o L.U.M.E. não deve virar um gestor de projetos genérico, ver
 * documento de contexto do produto, seção 30). Cada tarefa pode ter
 * responsável e prazo, para dar valor organizacional real, mas o conjunto
 * de tipos de tarefa é fechado (check constraint), não editável pela UI.
 *
 * Responsabilidades:
 * - registrar o pré-cadastro (dados mínimos: nome, responsável, contato,
 *   motivo do contato);
 * - gerar automaticamente as 4 tarefas fixas do checklist de admissão;
 * - permitir atribuir responsável/prazo e marcar tarefa como concluída;
 * - restringir tudo a admin/supervisor (mesma regra de patients_manage_staff);
 * - nunca excluir de fato — descartar um pré-cadastro é mudança de status,
 *   mesma filosofia já usada em patients.archived_at e appointments.status.
 *
 * Principais estruturas:
 * - patient_preregistrations
 * - preregistration_tasks
 * - create_preregistration_tasks() (trigger function)
 *
 * Links:
 * - ver supabase/migrations/20260909100600_enable_row_level_security.sql
 *   (current_profile_role(), reaproveitada aqui)
 * - ver src/services/preregistrations.ts e src/views/Patients.tsx (consumidores)
 */

create table public.patient_preregistrations (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(trim(full_name)) > 0),
  guardian_name text not null check (char_length(trim(guardian_name)) > 0),
  guardian_contact text,
  referral_reason text,
  notes text,
  status text not null default 'em-triagem' check (status in ('em-triagem', 'convertido', 'descartado')),
  converted_patient_id uuid references public.patients (id),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.patient_preregistrations is 'Triagem de um paciente novo, antes do cadastro completo em patients. "Converter" cria a linha real em patients.';

create index patient_preregistrations_status_idx on public.patient_preregistrations (status);

create trigger patient_preregistrations_set_updated_at
  before update on public.patient_preregistrations
  for each row
  execute function public.set_updated_at();

create table public.preregistration_tasks (
  id uuid primary key default gen_random_uuid(),
  preregistration_id uuid not null references public.patient_preregistrations (id) on delete cascade,
  task_type text not null check (task_type in ('confirmar_dados', 'agendar_avaliacao', 'realizar_anamnese', 'definir_terapeuta')),
  status text not null default 'pendente' check (status in ('pendente', 'concluido')),
  assigned_to uuid references public.profiles (id),
  due_date date,
  completed_at timestamptz,
  completed_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (preregistration_id, task_type)
);

comment on table public.preregistration_tasks is 'Checklist fixo de admissão gerado automaticamente para cada pré-cadastro (ver create_preregistration_tasks()). task_type é um conjunto fechado — não é um sistema de tarefas livre.';

create index preregistration_tasks_preregistration_id_idx on public.preregistration_tasks (preregistration_id);

-- security definer: a mesma sessão que insere em patient_preregistrations
-- (authenticated, sem policy de insert própria em preregistration_tasks)
-- precisa que este trigger grave as tarefas independente de RLS — mesmo
-- raciocínio já usado em handle_new_user().
create function public.create_preregistration_tasks()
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
    (new.id, 'definir_terapeuta');
  return new;
end;
$$;

create trigger on_preregistration_created
  after insert on public.patient_preregistrations
  for each row
  execute function public.create_preregistration_tasks();

alter table public.patient_preregistrations enable row level security;

create policy patient_preregistrations_access on public.patient_preregistrations
  for all
  using (public.current_profile_role() in ('admin', 'supervisor'))
  with check (public.current_profile_role() in ('admin', 'supervisor'));

alter table public.preregistration_tasks enable row level security;

-- Sem policy de insert de propósito: as linhas só existem via o trigger
-- (security definer, ignora RLS) — nunca por insert direto do cliente,
-- para manter o conjunto de tarefas fechado.
create policy preregistration_tasks_select on public.preregistration_tasks
  for select
  using (public.current_profile_role() in ('admin', 'supervisor'));

create policy preregistration_tasks_update on public.preregistration_tasks
  for update
  using (public.current_profile_role() in ('admin', 'supervisor'))
  with check (public.current_profile_role() in ('admin', 'supervisor'));
