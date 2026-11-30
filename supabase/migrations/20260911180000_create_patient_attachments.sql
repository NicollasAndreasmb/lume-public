/*
 * Migration: 20260911180000_create_patient_attachments.sql
 *
 * Objetivo:
 * Permitir anexar documentos a um paciente (laudos, relatórios médicos ou
 * de outros profissionais, e outros arquivos de apoio) — pedido explícito
 * da clínica após o teste do protótipo, já antecipado tecnicamente como
 * necessidade de segurança do produto ("buckets privados para arquivos").
 *
 * Responsabilidades:
 * - criar o bucket privado `patient-attachments` no Storage;
 * - criar a tabela de metadados `patient_attachments` (nome, categoria
 *   livre, quem enviou, quando);
 * - restringir leitura/escrita tanto na tabela de metadados quanto nos
 *   objetos do bucket pela mesma regra de RLS já usada para dados clínicos
 *   do paciente (admin/supervisor irrestrito; terapeuta só nos próprios
 *   pacientes).
 *
 * Convenção de caminho no bucket: "<patient_id>/<arquivo>" — o primeiro
 * segmento do caminho é o id do paciente, usado pelas policies de
 * storage.objects abaixo para aplicar is_own_patient().
 *
 * Nota: "categoria" é texto livre com sugestões na UI (ex.: "Laudo",
 * "Relatório médico"), não um enum fechado — evita inventar uma taxonomia
 * clínica que a clínica não validou (mesma cautela já aplicada a
 * objectives.program_name).
 *
 * Principais estruturas:
 * - patient_attachments
 * - bucket patient-attachments (storage.buckets)
 *
 * Links:
 * - ver supabase/migrations/20260909100600_enable_row_level_security.sql
 *   (current_profile_role()/is_own_patient(), reaproveitadas aqui)
 * - ver src/services/attachments.ts e src/views/PatientProfile.tsx (consumidores)
 */

create table public.patient_attachments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  category text not null default 'Outro',
  uploaded_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

comment on table public.patient_attachments is 'Metadados dos documentos anexados a um paciente (laudos, relatórios médicos/de outros profissionais, outros). O arquivo em si fica no bucket privado patient-attachments.';
comment on column public.patient_attachments.category is 'Texto livre (ex.: Laudo, Relatório médico, Outro) — não é uma taxonomia clínica fechada.';

create index patient_attachments_patient_id_idx on public.patient_attachments (patient_id);

alter table public.patient_attachments enable row level security;

create policy patient_attachments_select on public.patient_attachments
  for select
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    or public.is_own_patient(patient_id)
  );

create policy patient_attachments_insert on public.patient_attachments
  for insert
  with check (
    public.current_profile_role() in ('admin', 'supervisor')
    or public.is_own_patient(patient_id)
  );

create policy patient_attachments_delete on public.patient_attachments
  for delete
  using (
    public.current_profile_role() in ('admin', 'supervisor')
    or public.is_own_patient(patient_id)
  );

-- Storage: bucket privado (nunca público — laudos/documentos médicos).
insert into storage.buckets (id, name, public, file_size_limit)
values ('patient-attachments', 'patient-attachments', false, 20971520); -- 20MB

-- Caminho do objeto: "<patient_id>/<arquivo>". (storage.foldername(name))[1]
-- é o primeiro segmento do caminho — o id do paciente.
create policy patient_attachments_storage_select on storage.objects
  for select
  using (
    bucket_id = 'patient-attachments'
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or public.is_own_patient(((storage.foldername(name))[1])::uuid)
    )
  );

create policy patient_attachments_storage_insert on storage.objects
  for insert
  with check (
    bucket_id = 'patient-attachments'
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or public.is_own_patient(((storage.foldername(name))[1])::uuid)
    )
  );

create policy patient_attachments_storage_delete on storage.objects
  for delete
  using (
    bucket_id = 'patient-attachments'
    and (
      public.current_profile_role() in ('admin', 'supervisor')
      or public.is_own_patient(((storage.foldername(name))[1])::uuid)
    )
  );
