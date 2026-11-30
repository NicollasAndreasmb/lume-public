/*
 * Migration: 20260909100300_create_sessions.sql
 *
 * Objetivo:
 * Criar a estrutura de registro de atendimentos (sessões) e o desempenho
 * do paciente em cada objetivo trabalhado na sessão.
 *
 * Responsabilidades:
 * - registrar um atendimento vinculado a paciente e profissional;
 * - registrar, por sessão, o desempenho em cada objetivo trabalhado.
 *
 * Principais estruturas:
 * - sessions
 * - session_objective_records
 *
 * A VALIDAR:
 * A forma de coleta de desempenho por sessão (score numérico + nível de
 * ajuda) reproduz o protótipo aprovado, mas a clínica ainda não validou a
 * metodologia definitiva de coleta ABA. session_objective_records foi
 * isolada nesta migration de propósito: é a única tabela que carrega essa
 * decisão pendente, e pode ser alterada sem afetar sessions, objectives ou
 * qualquer outra estrutura.
 */

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  professional_id uuid not null references public.profiles (id),
  started_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes > 0),
  location text not null check (location in ('Clínica', 'Domicílio', 'Escola', 'Remoto')),
  behaviors text[] not null default '{}',
  observations text,
  intercurrences text,
  general_notes text,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

comment on table public.sessions is 'Atendimentos registrados para um paciente.';

create index sessions_patient_id_idx on public.sessions (patient_id);
create index sessions_professional_id_idx on public.sessions (professional_id);

create table public.session_objective_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  objective_id uuid not null references public.objectives (id) on delete cascade,
  score numeric not null,
  help_level text,
  unique (session_id, objective_id)
);

comment on table public.session_objective_records is 'Desempenho de um objetivo em uma sessão específica. Estrutura provisória — ver nota A VALIDAR no cabeçalho da migration.';
comment on column public.session_objective_records.score is 'Escala 0-10 usada no protótipo. Provisório: sujeito a mudança quando a coleta ABA for validada com a clínica.';
comment on column public.session_objective_records.help_level is 'Nível de ajuda em texto livre (ex.: Independente, Dica gestual). Provisório.';

create index session_objective_records_session_id_idx on public.session_objective_records (session_id);
create index session_objective_records_objective_id_idx on public.session_objective_records (objective_id);
