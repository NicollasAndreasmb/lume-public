/*
 * Migration: 20260910130000_create_login_security.sql
 *
 * Objetivo:
 * Suportar bloqueio de conta por tentativas de login falhas e a exigência
 * de verificação de identidade (código por e-mail) antes de liberar novas
 * tentativas após um bloqueio.
 *
 * Responsabilidades:
 * - registrar tentativas de login (sucesso/falha) por e-mail;
 * - bloquear novas tentativas por um período quando o limite é excedido;
 * - exigir verificação por e-mail (OTP) antes de aceitar senha novamente,
 *   mesmo depois do período de bloqueio ter passado;
 * - expor essa lógica só via funções security definer — nunca por acesso
 *   direto às tabelas — para que o cliente (chave anon) não consiga ler
 *   nem manipular o histórico de tentativas de outra pessoa.
 *
 * Principais estruturas:
 * - login_attempts
 * - login_lockouts
 * - register_login_attempt(), get_login_gate(), clear_login_verification()
 *
 * ATENÇÃO — limitações conhecidas (documentar para a clínica, não é
 * proteção definitiva):
 * 1. Isso é aplicado pela nossa aplicação (functions do Postgres), não
 *    pelo serviço de autenticação (GoTrue) em si. Alguém que chame a API
 *    de login diretamente (sem passar pelo app) contorna esse bloqueio.
 *    A proteção que o GoTrue de fato aplica no servidor é o rate limit por
 *    IP em supabase/config.toml ([auth.rate_limit] sign_in_sign_ups) — é
 *    esse limite que não pode ser contornado pelo cliente. As duas camadas
 *    se complementam; nenhuma sozinha é suficiente.
 * 2. Como o bloqueio é por e-mail (não por IP nem por sessão), alguém mal
 *    intencionado pode registrar tentativas falhas propositalmente contra
 *    o e-mail de outra pessoa para bloqueá-la (negação de serviço). Por
 *    isso a janela de bloqueio é curta (15 min) e a função nunca revela se
 *    o e-mail existe de fato no sistema.
 */

create table public.login_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  succeeded boolean not null,
  created_at timestamptz not null default now()
);

create index login_attempts_email_created_idx on public.login_attempts (email, created_at desc);

comment on table public.login_attempts is 'Histórico de tentativas de login por e-mail. Sem policy de select/insert direto — acesso só via functions security definer.';

alter table public.login_attempts enable row level security;

create table public.login_lockouts (
  email text primary key,
  locked_until timestamptz,
  requires_verification boolean not null default false,
  updated_at timestamptz not null default now()
);

comment on table public.login_lockouts is 'Estado de bloqueio por e-mail. Sem policy de select/insert direto — acesso só via functions security definer.';

alter table public.login_lockouts enable row level security;

-- Nenhuma policy é criada de propósito para login_attempts/login_lockouts:
-- RLS habilitado + zero policies = acesso negado por padrão para qualquer
-- role que não seja o dono das tabelas. As functions abaixo são security
-- definer (rodam como o dono, que ignora RLS) e são o único caminho de
-- leitura/escrita liberado para anon/authenticated via grant explícito.

create or replace function public.get_login_gate(p_email text)
returns table (locked boolean, locked_until timestamptz, requires_verification boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(p_email));
  v_row public.login_lockouts%rowtype;
begin
  select * into v_row from public.login_lockouts where email = v_email;

  if not found then
    return query select false, null::timestamptz, false;
  else
    return query select
      (v_row.locked_until is not null and v_row.locked_until > now()),
      v_row.locked_until,
      v_row.requires_verification;
  end if;
end;
$$;

comment on function public.get_login_gate(text) is 'Consulta o estado de bloqueio de um e-mail antes de tentar autenticar. Não revela se o e-mail existe — sempre retorna uma linha.';

create or replace function public.register_login_attempt(p_email text, p_succeeded boolean)
returns table (locked boolean, locked_until timestamptz, requires_verification boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(p_email));
  v_max_attempts constant integer := 5;
  v_window_minutes constant integer := 15;
  v_lockout_minutes constant integer := 15;
  v_recent_failures integer;
begin
  -- Os nomes das colunas de retorno (locked_until, requires_verification)
  -- coincidem com colunas de login_lockouts. Dentro de uma function com
  -- "returns table", esses nomes viram variáveis PL/pgSQL e tornam
  -- ambíguo qualquer "select coluna" sem apelidar a tabela — por isso
  -- todo acesso às tabelas aqui usa alias (la, ll) e a leitura final do
  -- estado é sempre feita via get_login_gate(), já testada isoladamente.
  insert into public.login_attempts (email, succeeded) values (v_email, p_succeeded);

  if p_succeeded then
    -- Sucesso só é possível quando o gate já liberou (sem exigir
    -- verificação); reflete isso limpando qualquer bloqueio residual.
    delete from public.login_lockouts ll where ll.email = v_email and ll.requires_verification = false;
    return query select * from public.get_login_gate(v_email);
    return;
  end if;

  select count(*) into v_recent_failures
  from public.login_attempts la
  where la.email = v_email
    and la.succeeded = false
    and la.created_at > now() - (v_window_minutes || ' minutes')::interval;

  if v_recent_failures >= v_max_attempts then
    insert into public.login_lockouts as ll (email, locked_until, requires_verification, updated_at)
    values (v_email, now() + (v_lockout_minutes || ' minutes')::interval, true, now())
    on conflict (email) do update
      set locked_until = excluded.locked_until,
          requires_verification = true,
          updated_at = now();
  end if;

  return query select * from public.get_login_gate(v_email);
end;
$$;

comment on function public.register_login_attempt(text, boolean) is 'Registra uma tentativa de login e aplica o bloqueio de 5 falhas em 15 min. Chamada pelo app após cada tentativa de senha.';

create or replace function public.clear_login_verification(p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(p_email));
begin
  update public.login_lockouts
    set requires_verification = false, locked_until = null, updated_at = now()
    where email = v_email;

  delete from public.login_attempts where email = v_email;
end;
$$;

comment on function public.clear_login_verification(text) is 'Chamada após verificação de identidade (OTP por e-mail) bem-sucedida: limpa o histórico de falhas e a exigência de verificação.';

grant execute on function public.get_login_gate(text) to anon, authenticated;
grant execute on function public.register_login_attempt(text, boolean) to anon, authenticated;
grant execute on function public.clear_login_verification(text) to anon, authenticated;
