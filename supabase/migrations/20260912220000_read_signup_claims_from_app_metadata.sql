/*
 * Migration: 20260912220000_read_signup_claims_from_app_metadata.sql
 *
 * Objetivo:
 * CORREÇÃO DE SEGURANÇA CRÍTICA encontrada na auditoria final pós-multi-
 * clínica: handle_new_user() lia role/clinic_id de raw_user_meta_data, que
 * o CLIENTE controla livremente ao chamar supabase.auth.signUp() direto
 * (fora da UI — a chave anon já é pública por design). Com
 * `[auth] enable_signup = true` (padrão do Supabase, e que precisa
 * continuar true — ver nota em supabase/config.toml, desligá-lo quebra
 * login de contas existentes nesta versão do GoTrue), qualquer visitante
 * não autenticado conseguia se auto-cadastrar informando
 * `{"role":"admin","clinic_id":"<uuid de qualquer clínica>"}` e virar
 * admin daquela clínica — bypass completo do isolamento multi-tenant,
 * demonstrado e confirmado contra o Supabase local nesta auditoria.
 *
 * Correção: handle_new_user() passa a ler role/clinic_id de
 * `raw_app_meta_data`, nunca de `raw_user_meta_data`. app_metadata só pode
 * ser alterado por quem chama a Admin API com a service role key — o
 * método público signUp() não tem sequer a opção de setar isto (só
 * `options.data`, que vira user_metadata). Um auto-cadastro público
 * resulta em app_metadata sem clinic_id → handle_new_user() não cria
 * profile nenhum (ver abaixo) → o usuário fica com uma sessão válida mas
 * sem NENHUMA linha em profiles, e current_clinic_id() (que faz
 * `select clinic_id from profiles where id = auth.uid()`) retorna NULL —
 * toda policy de RLS que compara `clinic_id = current_clinic_id()` fica
 * NULL (não verdadeiro), então esse usuário não enxerga nem escreve nada
 * em tabela nenhuma. A garantia passa a ser estrutural, não uma opção de
 * configuração.
 *
 * Problema de ordem descoberto ao testar (documentado aqui porque não é
 * óbvio e explica o desenho abaixo): auth.admin.createUser() ACEITA um
 * parâmetro `app_metadata`, mas esta versão do GoTrue local (v2.196.0)
 * NÃO o aplica no momento da criação — só auth.admin.updateUserById()
 * de fato grava app_metadata customizado em raw_app_meta_data (confirmado
 * empiricamente: createUser com app_metadata={role,clinic_id} resultou em
 * raw_app_meta_data só com {provider,providers}; updateUserById com o
 * mesmo payload, no mesmo usuário, gravou corretamente). Por isso:
 * - handle_new_user() (AFTER INSERT) só cria o profile se clinic_id já
 *   estiver presente (cobre o caso, hipotético mas possível em versões
 *   futuras do GoTrue, de app_metadata vir preenchido já na criação);
 * - handle_user_app_metadata_updated() (AFTER UPDATE OF raw_app_meta_data)
 *   cria/atualiza o profile quando app_metadata é setado DEPOIS da
 *   criação — é o caminho que invite-user e create-clinic realmente usam:
 *   createUser() (sem app_metadata) → updateUserById() (com app_metadata)
 *   → resetPasswordForEmail() (e-mail de "defina sua senha", reaproveita
 *   o fluxo de recuperação já existente em SetNewPassword.tsx).
 *
 * full_name continua vindo de raw_user_meta_data — não é uma decisão de
 * autorização, só um nome de exibição.
 *
 * Links:
 * - ver supabase/config.toml#auth (nota sobre por que enable_signup
 *   continua true)
 * - ver supabase/functions/invite-user, supabase/functions/create-clinic
 * - ver supabase/migrations/20260909100000_create_profiles.sql
 *   (handle_new_user() original)
 * - ver supabase/migrations/20260912160000_require_clinic_id_on_signup.sql
 *   (versão anterior, ainda vulnerável — substituída aqui)
 * - ver src/views/SetNewPassword.tsx (tela que recebe o e-mail de definir senha)
 */

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Sem clinic_id confiável (app_metadata) ainda: não cria profile. Cobre
  -- tanto o caso malicioso (signup público, nunca vai ganhar app_metadata)
  -- quanto o caminho normal de criação via Admin API neste GoTrue (que só
  -- aplica app_metadata em updateUserById, depois do insert em auth.users
  -- — ver handle_user_app_metadata_updated() abaixo).
  if (new.raw_app_meta_data ->> 'clinic_id') is null then
    return new;
  end if;

  insert into public.profiles (id, full_name, role, email, clinic_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
    coalesce(new.raw_app_meta_data ->> 'role', 'therapist'),
    new.email,
    (new.raw_app_meta_data ->> 'clinic_id')::uuid
  );
  return new;
end;
$$;

comment on function public.handle_new_user() is 'role/clinic_id vêm de raw_app_meta_data (só a Admin API com service role consegue definir) — NUNCA de raw_user_meta_data. Só cria o profile se clinic_id já estiver presente; ver handle_user_app_metadata_updated() para o caso (majoritário neste GoTrue) em que app_metadata só existe depois de updateUserById().';

create function public.handle_user_app_metadata_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.raw_app_meta_data ->> 'clinic_id') is null then
    return new;
  end if;

  insert into public.profiles (id, full_name, role, email, clinic_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
    coalesce(new.raw_app_meta_data ->> 'role', 'therapist'),
    new.email,
    (new.raw_app_meta_data ->> 'clinic_id')::uuid
  )
  on conflict (id) do update
    set role = excluded.role,
        clinic_id = excluded.clinic_id;
  return new;
end;
$$;

comment on function public.handle_user_app_metadata_updated() is 'Cria (ou corrige role/clinic_id de) o profile quando app_metadata muda depois da criação do usuário — caminho usado por invite-user/create-clinic neste GoTrue (createUser não aplica app_metadata; updateUserById sim). Nunca dispara para o fluxo malicioso (signup público não consegue chamar updateUserById, que exige service role).';

create trigger on_auth_user_app_metadata_updated
  after update of raw_app_meta_data on auth.users
  for each row
  when (old.raw_app_meta_data is distinct from new.raw_app_meta_data)
  execute function public.handle_user_app_metadata_updated();
