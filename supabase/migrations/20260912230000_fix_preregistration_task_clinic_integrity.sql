/*
 * Migration: 20260912230000_fix_preregistration_task_clinic_integrity.sql
 *
 * Objetivo:
 * Corrigir uma lacuna encontrada na auditoria final: enforce_same_clinic_ref()
 * (20260912140000) cobre toda referência cruzada relevante EXCETO
 * preregistration_tasks.assigned_to/completed_by. Essas duas colunas
 * referenciam profiles, mas preregistration_tasks não tem clinic_id
 * própria (deriva de patient_preregistrations via preregistration_id) —
 * então a função genérica não se aplica direto: ela compara contra
 * to_jsonb(new)->>'clinic_id', que não existe nesta tabela, e daria falso
 * positivo em toda atualização legítima.
 *
 * Risco concreto que isto fecha: um admin/supervisor da Clínica A (que já
 * tem permissão de UPDATE em preregistration_tasks da própria clínica,
 * via preregistration_tasks_update) conseguia, sem passar por nenhuma
 * checagem, atribuir uma tarefa a um profile de outra clínica
 * (assigned_to ou completed_by). Não vaza dado da Clínica A para a
 * Clínica B (a RLS de leitura continua intacta), mas deixa o registro
 * inconsistente — a tarefa aparenta estar sob responsabilidade de alguém
 * que nunca deveria ter relação com aquele pré-cadastro.
 *
 * Responsabilidades:
 * - trigger dedicada que deriva a clínica da tarefa via preregistration_id
 *   → patient_preregistrations.clinic_id, e confere assigned_to/
 *   completed_by contra ela.
 *
 * Links:
 * - ver supabase/migrations/20260912140000_enforce_clinic_integrity.sql
 *   (padrão geral, não reaproveitável aqui pelo motivo acima)
 * - ver supabase/migrations/20260912100000_create_patient_preregistrations.sql
 *   (schema de preregistration_tasks)
 */

create function public.enforce_preregistration_task_same_clinic()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task_clinic_id uuid;
  v_ref_clinic_id uuid;
begin
  select clinic_id into v_task_clinic_id
  from public.patient_preregistrations
  where id = new.preregistration_id;

  if new.assigned_to is not null then
    select clinic_id into v_ref_clinic_id from public.profiles where id = new.assigned_to;
    if v_ref_clinic_id is distinct from v_task_clinic_id then
      raise exception 'Referência inválida: assigned_to = % pertence a outra clínica (esperado %, encontrado %)',
        new.assigned_to, v_task_clinic_id, v_ref_clinic_id;
    end if;
  end if;

  if new.completed_by is not null then
    select clinic_id into v_ref_clinic_id from public.profiles where id = new.completed_by;
    if v_ref_clinic_id is distinct from v_task_clinic_id then
      raise exception 'Referência inválida: completed_by = % pertence a outra clínica (esperado %, encontrado %)',
        new.completed_by, v_task_clinic_id, v_ref_clinic_id;
    end if;
  end if;

  return new;
end;
$$;

comment on function public.enforce_preregistration_task_same_clinic() is 'Igual em espírito a enforce_same_clinic_ref(), mas dedicada: preregistration_tasks não tem clinic_id própria, então a clínica é derivada via preregistration_id antes de comparar assigned_to/completed_by.';

create trigger preregistration_tasks_assignee_same_clinic
  before insert or update on public.preregistration_tasks
  for each row execute function public.enforce_preregistration_task_same_clinic();
