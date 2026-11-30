/*
 * Migration: 20260911150000_create_appointments.sql
 *
 * Objetivo:
 * Criar a agenda de atendimentos — agendamentos futuros, distintos de
 * `sessions` (que registra o que já foi realizado). Pedido explícito: uma
 * aba de agenda visível a todos os papéis, mas onde só admin/supervisor
 * organiza (cria/reagenda/cancela); terapeutas e demais só visualizam o que
 * já lhes diz respeito.
 *
 * Responsabilidades:
 * - registrar um agendamento vinculado a paciente e profissional, com
 *   status (agendado/concluído/cancelado/falta);
 * - permitir consulta por profissional/paciente/data;
 * - nunca excluir um agendamento de fato — cancelamento é mudança de
 *   status, mesma filosofia já usada em patients.archived_at (arquivar,
 *   não apagar, preserva o histórico do que foi organizado).
 *
 * Nota: `status` aqui é só controle operacional da agenda (compareceu,
 * faltou, foi cancelado) — não é o "status" clínico de objetivos/planos, e
 * não implica nenhuma metodologia de atendimento. Um agendamento concluído
 * não cria nem referencia automaticamente uma linha em `sessions`: são
 * registros independentes por desenho (marcar/organizar vs. o que de fato
 * aconteceu e foi registrado no atendimento).
 *
 * Principais estruturas:
 * - appointments
 *
 * Links:
 * - ver supabase/migrations/20260909100100_create_patients.sql (set_updated_at())
 * - ver supabase/migrations/20260909100600_enable_row_level_security.sql
 *   (current_profile_role()/is_own_patient(), reaproveitadas aqui)
 * - ver src/services/appointments.ts e src/views/Agenda.tsx (consumidores)
 */

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  professional_id uuid not null references public.profiles (id),
  scheduled_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes > 0 and duration_minutes <= 480),
  location text not null check (location in ('Clínica', 'Domicílio', 'Escola', 'Remoto')),
  status text not null default 'agendado' check (status in ('agendado', 'concluido', 'cancelado', 'falta')),
  notes text,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.appointments is 'Agenda de atendimentos futuros (agendamento) — distinta de sessions (o que já foi realizado).';
comment on column public.appointments.status is 'Controle operacional da agenda: agendado, concluido, cancelado, falta. Não é status clínico.';

create index appointments_patient_id_idx on public.appointments (patient_id);
create index appointments_professional_id_idx on public.appointments (professional_id);
create index appointments_scheduled_at_idx on public.appointments (scheduled_at);

create trigger appointments_set_updated_at
  before update on public.appointments
  for each row
  execute function public.set_updated_at();

alter table public.appointments enable row level security;

-- Visualizar: todos os papéis, mas cada terapeuta só enxerga o que lhe diz
-- respeito (é o profissional agendado ou é o terapeuta responsável pelo
-- paciente). admin/supervisor enxergam tudo — mesma regra de sessions.
create policy appointments_select on public.appointments
  for select
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    or professional_id = auth.uid()
    or public.is_own_patient(patient_id)
  );

-- Organizar (criar/reagendar/mudar status): só admin/supervisor, por
-- pedido explícito — terapeuta não cria nem edita seus próprios
-- agendamentos, só os visualiza.
create policy appointments_manage_staff on public.appointments
  for insert
  with check (public.current_profile_role() in ('admin', 'supervisor'));

create policy appointments_update_staff on public.appointments
  for update
  using (public.current_profile_role() in ('admin', 'supervisor'))
  with check (public.current_profile_role() in ('admin', 'supervisor'));

-- Nenhuma policy de delete de propósito — RLS habilitado + zero policies =
-- negado por padrão (mesmo padrão de login_attempts/login_lockouts).
-- Cancelamento é uma atualização de status, nunca uma exclusão.
