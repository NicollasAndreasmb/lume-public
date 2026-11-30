/*
 * Migration: 20261109225246_secure_clear_login_verification.sql
 *
 * Objetivo:
 * Corrigir clear_login_verification(p_email text), criada em
 * 20260910130000_create_login_security.sql: ela recebia o e-mail como
 * parâmetro e tinha EXECUTE concedido a anon — qualquer pessoa, sem login,
 * podia zerar o bloqueio por tentativas (e o histórico de falhas) de
 * qualquer e-mail, anulando a proteção contra força bruta.
 *
 * Responsabilidades:
 * - remover a versão com parâmetro (a assinatura muda, então é DROP +
 *   CREATE, e os grants antigos somem junto);
 * - criar clear_login_verification() SEM parâmetro: o e-mail vem de
 *   auth.users pelo auth.uid() da sessão — nunca de um valor enviado pelo
 *   cliente. Sem usuário autenticado, a função falha (42501);
 * - conceder EXECUTE só a authenticated (revogando de PUBLIC e anon, que
 *   recebem EXECUTE por padrão em funções novas do schema public).
 *
 * Fluxo legítimo preservado: o frontend só chama esta função depois de
 * verifyOtp() — momento em que o Supabase já autenticou a sessão com o
 * código enviado ao e-mail (src/services/auth.ts#verifyLoginOtp). Cada
 * usuário só consegue limpar o bloqueio do próprio e-mail.
 *
 * Limitação que permanece (ver cabeçalho de 20260910130000): get_login_gate
 * e register_login_attempt continuam acessíveis a anon, porque rodam ANTES
 * do login. O bloqueio é aplicado pela aplicação, não pelo GoTrue — quem
 * chama a API de Auth diretamente não passa por ele; a proteção do servidor
 * é o rate limit do Supabase Auth.
 *
 * Rollback — reabre a vulnerabilidade; só use se a versão nova quebrar o
 * login. Executar manualmente (testado no Supabase local):
 *   drop function if exists public.clear_login_verification();
 *   create function public.clear_login_verification(p_email text)
 *   returns void language plpgsql security definer set search_path = public as $f$
 *   declare v_email text := lower(trim(p_email));
 *   begin
 *     update public.login_lockouts
 *       set requires_verification = false, locked_until = null, updated_at = now()
 *       where email = v_email;
 *     delete from public.login_attempts where email = v_email;
 *   end; $f$;
 *   grant execute on function public.clear_login_verification(text) to anon, authenticated;
 * e voltar src/services/auth.ts a enviar { p_email: email }.
 *
 * Links:
 * - ver supabase/migrations/20260910130000_create_login_security.sql
 * - ver src/services/auth.ts#verifyLoginOtp (único chamador)
 */

drop function public.clear_login_verification(text);

create function public.clear_login_verification()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
begin
  if v_user_id is null then
    raise exception 'clear_login_verification exige usuário autenticado'
      using errcode = '42501';
  end if;

  select lower(trim(u.email)) into v_email
  from auth.users u
  where u.id = v_user_id;

  if v_email is null then
    raise exception 'clear_login_verification: usuário sem e-mail'
      using errcode = '42501';
  end if;

  update public.login_lockouts
    set requires_verification = false, locked_until = null, updated_at = now()
    where email = v_email;

  delete from public.login_attempts where email = v_email;
end;
$$;

comment on function public.clear_login_verification() is 'Após verificação por OTP (sessão autenticada): limpa o bloqueio e o histórico de falhas do PRÓPRIO e-mail, lido de auth.users via auth.uid(). Sem parâmetro de propósito.';

revoke all on function public.clear_login_verification() from public, anon;
grant execute on function public.clear_login_verification() to authenticated;
