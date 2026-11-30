/*
 * Migration: 20260912140000_enforce_clinic_integrity.sql
 *
 * Objetivo:
 * Impedir que uma linha referencie um profissional/paciente de outra
 * clínica, mesmo por engano de quem já tem permissão de escrita na própria
 * clínica — isto é integridade de dados, não a barreira de segurança em si
 * (essa é a RLS, ver rewrite_rls_multi_tenant.sql). RLS garante que um
 * usuário só grava linhas com clinic_id = current_clinic_id(); esta
 * migration garante que, dentro dessa clínica, toda referência cruzada
 * (terapeuta responsável, profissional da sessão, quem gerou o relatório
 * etc.) também pertence à mesma clínica da linha.
 *
 * Exemplo do problema que isto fecha: um admin da Clínica A, por engano ou
 * script mal escrito, tenta gravar um paciente com clinic_id = A mas
 * primary_therapist_id de um profissional da Clínica B. RLS de patients só
 * confere se quem está inserindo pertence à Clínica A — sem esta trigger,
 * o insert passaria e deixaria o dado inconsistente.
 *
 * Responsabilidades:
 * - função genérica enforce_same_clinic_ref(coluna_fk, tabela_referenciada)
 *   comparada por trigger, reaproveitada em toda referência cruzada;
 * - aplicar essa trigger em toda coluna que referencia profiles/patients
 *   fora da própria linha: patients.primary_therapist_id,
 *   sessions.{professional_id,created_by,patient_id},
 *   supervisions.{professional_id,supervisor_id},
 *   reports.{patient_id,generated_by},
 *   appointments.{patient_id,professional_id,created_by},
 *   patient_attachments.{patient_id,uploaded_by},
 *   patient_preregistrations.{created_by,converted_patient_id},
 *   audit_log.actor_id.
 *
 * Principais estruturas:
 * - enforce_same_clinic_ref() (trigger function genérica)
 *
 * Links:
 * - ver supabase/migrations/20260912130000_add_clinic_id_to_business_tables.sql
 * - ver supabase/migrations/20260912150000_rewrite_rls_multi_tenant.sql
 *   (a barreira de segurança real — esta migration é complementar)
 */

-- to_jsonb(new)/(to_jsonb(new) ->> col) lê um campo de NEW por nome
-- dinâmico (TG_ARGV) sem precisar de uma função por tabela. Colunas
-- ausentes/nulas simplesmente resultam em null, tratado abaixo.
--
-- security definer é essencial aqui, não só estilo: sem isso, o select
-- interno em profiles/patients roda como o próprio chamador e fica sujeito
-- à RLS dessas tabelas — para um terapeuta comum, patients_select só
-- enxerga os próprios pacientes, então uma referência de OUTRA clínica
-- retornaria NULL só por invisibilidade de RLS (não porque a checagem foi
-- feita de verdade), o que hoje até bloqueia corretamente por coincidência
-- mas com mensagem de erro enganosa (clínica aparece como <NULL>) e fica
-- frágil a mudanças futuras de RLS. Com security definer, a function
-- sempre enxerga o clinic_id real da linha referenciada, RLS à parte.
create function public.enforce_same_clinic_ref()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref_column text := TG_ARGV[0];
  v_ref_table text := TG_ARGV[1];
  v_ref_id uuid;
  v_ref_clinic_id uuid;
  v_row_clinic_id uuid;
begin
  v_ref_id := (to_jsonb(new) ->> v_ref_column)::uuid;

  -- Coluna de referência opcional (ex.: primary_therapist_id,
  -- converted_patient_id, actor_id) e ainda não preenchida: nada a validar.
  if v_ref_id is null then
    return new;
  end if;

  v_row_clinic_id := (to_jsonb(new) ->> 'clinic_id')::uuid;

  execute format('select clinic_id from public.%I where id = $1', v_ref_table)
    into v_ref_clinic_id
    using v_ref_id;

  if v_ref_clinic_id is distinct from v_row_clinic_id then
    raise exception 'Referência inválida: % = % pertence à clínica %, mas esta linha é da clínica % (tabela %.%)',
      v_ref_column, v_ref_id, v_ref_clinic_id, v_row_clinic_id, TG_TABLE_NAME, v_ref_column;
  end if;

  return new;
end;
$$;

comment on function public.enforce_same_clinic_ref() is 'Trigger genérica: garante que a coluna TG_ARGV[0] (uuid, referência a TG_ARGV[1]) pertence à mesma clinic_id da linha sendo gravada. Integridade de dados, complementar à RLS.';

create trigger patients_therapist_same_clinic
  before insert or update on public.patients
  for each row execute function public.enforce_same_clinic_ref('primary_therapist_id', 'profiles');

create trigger sessions_professional_same_clinic
  before insert or update on public.sessions
  for each row execute function public.enforce_same_clinic_ref('professional_id', 'profiles');
create trigger sessions_created_by_same_clinic
  before insert or update on public.sessions
  for each row execute function public.enforce_same_clinic_ref('created_by', 'profiles');
create trigger sessions_patient_same_clinic
  before insert or update on public.sessions
  for each row execute function public.enforce_same_clinic_ref('patient_id', 'patients');

create trigger supervisions_professional_same_clinic
  before insert or update on public.supervisions
  for each row execute function public.enforce_same_clinic_ref('professional_id', 'profiles');
create trigger supervisions_supervisor_same_clinic
  before insert or update on public.supervisions
  for each row execute function public.enforce_same_clinic_ref('supervisor_id', 'profiles');

create trigger reports_patient_same_clinic
  before insert or update on public.reports
  for each row execute function public.enforce_same_clinic_ref('patient_id', 'patients');
create trigger reports_generated_by_same_clinic
  before insert or update on public.reports
  for each row execute function public.enforce_same_clinic_ref('generated_by', 'profiles');

create trigger appointments_patient_same_clinic
  before insert or update on public.appointments
  for each row execute function public.enforce_same_clinic_ref('patient_id', 'patients');
create trigger appointments_professional_same_clinic
  before insert or update on public.appointments
  for each row execute function public.enforce_same_clinic_ref('professional_id', 'profiles');
create trigger appointments_created_by_same_clinic
  before insert or update on public.appointments
  for each row execute function public.enforce_same_clinic_ref('created_by', 'profiles');

create trigger patient_attachments_patient_same_clinic
  before insert or update on public.patient_attachments
  for each row execute function public.enforce_same_clinic_ref('patient_id', 'patients');
create trigger patient_attachments_uploaded_by_same_clinic
  before insert or update on public.patient_attachments
  for each row execute function public.enforce_same_clinic_ref('uploaded_by', 'profiles');

create trigger preregistrations_created_by_same_clinic
  before insert or update on public.patient_preregistrations
  for each row execute function public.enforce_same_clinic_ref('created_by', 'profiles');
create trigger preregistrations_converted_patient_same_clinic
  before insert or update on public.patient_preregistrations
  for each row execute function public.enforce_same_clinic_ref('converted_patient_id', 'patients');

create trigger audit_log_actor_same_clinic
  before insert or update on public.audit_log
  for each row execute function public.enforce_same_clinic_ref('actor_id', 'profiles');
