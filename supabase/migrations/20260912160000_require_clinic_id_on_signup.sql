/*
 * Migration: 20260912160000_require_clinic_id_on_signup.sql
 *
 * SUPERADA por 20260912220000_read_signup_claims_from_app_metadata.sql —
 * a versão de handle_new_user() criada aqui lia clinic_id de
 * raw_user_meta_data, que a auditoria de segurança final mostrou ser
 * controlável pelo próprio cliente via signUp() direto (bypass completo
 * de clínica). Mantida sem edição (não se reescreve migration já
 * aplicada), só documentando a substituição para quem ler esta em ordem.
 *
 * Objetivo (histórico):
 * Fazer handle_new_user() (trigger de criação de profile, ver
 * 20260909100000_create_profiles.sql) exigir clinic_id — agora que
 * profiles.clinic_id é not null (20260912130000), toda conta nova precisa
 * nascer já vinculada a uma clínica.
 *
 * Responsabilidades:
 * - ler clinic_id de raw_user_meta_data (mesma origem de full_name/role
 *   hoje) e gravar em profiles.clinic_id;
 * - sem fallback/default: se clinic_id não vier no metadata, o insert em
 *   profiles falha (not null) e o cadastro do usuário falha — isto é
 *   intencional. As duas únicas origens de conta hoje (Edge Functions
 *   invite-user e create-clinic, ambas com service role) sempre preenchem
 *   clinic_id no metadata; não deixar conta sem clínica é mais importante
 *   que uma mensagem de erro amigável nesse caminho, que nunca é acionado
 *   por um usuário final digitando um formulário.
 *
 * Links:
 * - ver supabase/migrations/20260909100000_create_profiles.sql
 *   (handle_new_user() original)
 * - ver supabase/functions/invite-user (envia clinic_id do profile de quem
 *   convida — nunca aceita clinic_id vindo do cliente)
 * - ver supabase/functions/create-clinic (envia o clinic_id recém-criado
 *   ao convidar o primeiro admin da clínica)
 */

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role, email, clinic_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
    coalesce(new.raw_user_meta_data ->> 'role', 'therapist'),
    new.email,
    (new.raw_user_meta_data ->> 'clinic_id')::uuid
  );
  return new;
end;
$$;
