/*
 * Migration: 20260913110000_create_patient_assessments.sql
 *
 * Objetivo:
 * Permitir registrar avaliações formais de um paciente (ex.: VB-MAPP,
 * ABLLS-R, PEP-3, reavaliações periódicas) diretamente no sistema, em vez
 * de só anexar o PDF do laudo em patient_attachments — pedido explícito
 * para poder comparar resultados entre avaliações ao longo do tempo.
 *
 * Responsabilidades:
 * - registrar tipo/instrumento (texto livre, sem catálogo fechado — mesma
 *   cautela já aplicada a objectives.program_name e
 *   patient_attachments.category), domínio avaliado (também livre, ex.:
 *   "Comunicação", "Habilidades sociais"), data, e os campos estruturados
 *   de resultado (score/max_score/level), além de notas qualitativas;
 * - mesma malha de RLS clinic-scoped já usada por patient_attachments
 *   (select/insert/delete — sem update: uma avaliação já salva não é
 *   editada, só substituída por uma nova, mesmo espírito de "relatório
 *   gerado" em reports).
 *
 * Nota: score/max_score são ambos opcionais e independentes de level —
 * cada instrumento de avaliação tem sua própria forma de pontuar (número,
 * nível categórico, ou nenhum dos dois, só a nota qualitativa), então
 * nenhum dos três é obrigatório.
 *
 * Principais estruturas:
 * - patient_assessments
 *
 * Links:
 * - ver supabase/migrations/20260912150000_rewrite_rls_multi_tenant.sql (padrão de RLS reaproveitado)
 * - ver supabase/migrations/20260912140000_enforce_clinic_integrity.sql (enforce_same_clinic_ref())
 * - ver src/services/assessments.ts e src/views/PatientProfile.tsx (aba "Avaliações")
 */

create table public.patient_assessments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  patient_id uuid not null references public.patients (id) on delete cascade,
  assessment_type text not null,
  domain text,
  assessment_date date not null default current_date,
  score numeric,
  max_score numeric,
  level text,
  notes text,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint patient_assessments_type_not_blank check (char_length(trim(assessment_type)) > 0),
  constraint patient_assessments_date_not_future check (assessment_date <= current_date),
  constraint patient_assessments_score_non_negative check (score is null or score >= 0),
  constraint patient_assessments_max_score_positive check (max_score is null or max_score > 0),
  constraint patient_assessments_score_within_max check (score is null or max_score is null or score <= max_score)
);

comment on table public.patient_assessments is 'Avaliações formais do paciente (ex.: VB-MAPP, ABLLS-R, reavaliações) com resultado estruturado (score/max_score/level) e notas qualitativas livres.';
comment on column public.patient_assessments.assessment_type is 'Texto livre (ex.: VB-MAPP, ABLLS-R, Avaliação inicial) — não é uma taxonomia clínica fechada.';
comment on column public.patient_assessments.domain is 'Área avaliada, texto livre (ex.: Comunicação, Habilidades sociais) — opcional.';

create index patient_assessments_patient_id_idx on public.patient_assessments (patient_id);
create index patient_assessments_clinic_id_idx on public.patient_assessments (clinic_id);

alter table public.patient_assessments enable row level security;

create policy patient_assessments_select on public.patient_assessments
  for select
  using (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

create policy patient_assessments_insert on public.patient_assessments
  for insert
  with check (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

create policy patient_assessments_delete on public.patient_assessments
  for delete
  using (
    clinic_id = public.current_clinic_id()
    and (public.current_profile_role() in ('admin', 'supervisor') or public.is_own_patient(patient_id))
  );

create trigger patient_assessments_patient_same_clinic
  before insert or update on public.patient_assessments
  for each row execute function public.enforce_same_clinic_ref('patient_id', 'patients');
create trigger patient_assessments_created_by_same_clinic
  before insert or update on public.patient_assessments
  for each row execute function public.enforce_same_clinic_ref('created_by', 'profiles');
