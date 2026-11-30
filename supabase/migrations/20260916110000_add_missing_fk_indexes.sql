/*
 * Migration: 20260916110000_add_missing_fk_indexes.sql
 *
 * Objetivo:
 * Hardening/performance: índice em toda coluna de FK que ainda não tinha
 * um (auditoria comparando pg_constraint x pg_index no banco local).
 *
 * Responsabilidades:
 * - criar um índice btree para cada uma das 12 colunas de FK sem índice
 *   correspondente, seguindo a convenção já usada no schema
 *   (`<tabela>_<coluna>_idx`, ver patients_clinic_id_idx).
 *
 * Nota: todas as FKs abaixo são "ON DELETE NO ACTION" (padrão), o que
 * significa que o Postgres varre a tabela referenciadora inteira para
 * checar integridade sempre que uma linha referenciada (quase sempre um
 * profile) é apagada ou tem a PK atualizada — sem índice, isso é um scan
 * sequencial completo. Some a isso o uso de resource embedding do
 * PostgREST (`profiles!*_fkey(full_name)`, usado em
 * src/services/{activities,assessments,attachments,preregistrations,
 * reports,supervisions}.ts), que também se beneficia de índice na coluna
 * de FK para filtros/joins na direção inversa.
 *
 * Links:
 * - ver src/services (consumidores dos relacionamentos indexados aqui)
 */

create index if not exists sessions_created_by_idx on public.sessions (created_by);
create index if not exists supervisions_supervisor_id_idx on public.supervisions (supervisor_id);
create index if not exists reports_generated_by_idx on public.reports (generated_by);
create index if not exists appointments_created_by_idx on public.appointments (created_by);
create index if not exists patient_attachments_uploaded_by_idx on public.patient_attachments (uploaded_by);
create index if not exists patient_preregistrations_converted_patient_id_idx on public.patient_preregistrations (converted_patient_id);
create index if not exists patient_preregistrations_created_by_idx on public.patient_preregistrations (created_by);
create index if not exists preregistration_tasks_assigned_to_idx on public.preregistration_tasks (assigned_to);
create index if not exists preregistration_tasks_completed_by_idx on public.preregistration_tasks (completed_by);
create index if not exists activities_attachment_id_idx on public.activities (attachment_id);
create index if not exists activities_created_by_idx on public.activities (created_by);
create index if not exists patient_assessments_created_by_idx on public.patient_assessments (created_by);
