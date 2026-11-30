-- Teste de isolamento multi-tenant (RLS) entre clínicas.
-- Roda tudo dentro de uma transação e termina em ROLLBACK: não altera dados.
-- Pré-requisito: banco com as migrations + supabase/seeds/001_dev_seed.sql
-- (dados fictícios: clínicas "lume" e "clinica-girassol").
-- Uso: psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_isolamento_clinicas.sql
-- Cada verificação levanta exceção se falhar; a saída final "RLS_OK" indica sucesso.

begin;

create temp table _ctx as
select
  (select id from public.clinics where slug = 'lume') as clinic_a,
  (select id from public.clinics where slug = 'clinica-girassol') as clinic_b,
  '11111111-1111-1111-1111-111111111102'::uuid as admin_a,
  '11111111-1111-1111-1111-111111111103'::uuid as aplicador_a,
  '11111111-1111-1111-1111-111111111105'::uuid as admin_b;
grant select on _ctx to authenticated, anon;

create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.check(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FALHA: %', p_msg; end if;
  raise notice 'ok: %', p_msg;
end $$;

-- ---------- Admin da clínica B ----------
select pg_temp.as_user((select admin_b from _ctx));
select pg_temp.check((select count(*) from public.patients where clinic_id = (select clinic_a from _ctx)) = 0,
  'admin B não vê pacientes da clínica A');
select pg_temp.check((select count(*) from public.patients) = (select count(*) from public.patients where clinic_id = (select clinic_b from _ctx)),
  'admin B só vê pacientes da própria clínica');
select pg_temp.check((select count(*) from public.clinics) = 1 and (select id from public.clinics) = (select clinic_b from _ctx),
  'admin B só enxerga a própria clínica em clinics');
select pg_temp.check((select count(*) from public.profiles where clinic_id = (select clinic_a from _ctx)) = 0,
  'admin B não vê perfis da clínica A');
select pg_temp.check((select count(*) from public.sessions where clinic_id = (select clinic_a from _ctx)) = 0,
  'admin B não vê atendimentos da clínica A');
select pg_temp.check((select count(*) from public.appointments where clinic_id = (select clinic_a from _ctx)) = 0,
  'admin B não vê agenda da clínica A');

-- escrita cruzada: UPDATE em paciente de A não afeta linha alguma
with u as (update public.patients set full_name = full_name where clinic_id = (select clinic_a from _ctx) returning 1)
select pg_temp.check((select count(*) from u) = 0, 'admin B não altera pacientes da clínica A');
with d as (delete from public.patients where clinic_id = (select clinic_a from _ctx) returning 1)
select pg_temp.check((select count(*) from d) = 0, 'admin B não exclui pacientes da clínica A');
with u as (update public.clinics set trade_name = 'x' where id = (select clinic_a from _ctx) returning 1)
select pg_temp.check((select count(*) from u) = 0, 'admin B não altera cadastro da clínica A');

-- INSERT de paciente apontando para a clínica A deve ser recusado
do $$
declare v_ok boolean := false;
begin
  begin
    insert into public.patients (clinic_id, full_name)
      values ((select clinic_a from _ctx), 'Paciente Fictício Cruzado');
  exception when others then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'admin B não insere paciente na clínica A');
end $$;

-- não consegue se mover para a clínica A alterando o próprio perfil
do $$
begin
  begin
    update public.profiles set clinic_id = (select clinic_a from _ctx) where id = auth.uid();
  exception when others then null; -- recusado pela RLS: esperado
  end;
end $$;
reset role;
select pg_temp.check((select clinic_id from public.profiles where id = (select admin_b from _ctx)) = (select clinic_b from _ctx),
  'admin B não troca o próprio clinic_id');

-- ---------- Aplicador da clínica A ----------
select pg_temp.as_user((select aplicador_a from _ctx));
select pg_temp.check((select count(*) from public.patients where clinic_id = (select clinic_b from _ctx)) = 0,
  'aplicador A não vê pacientes da clínica B');
select pg_temp.check((select count(*) from public.clinics where id = (select clinic_b from _ctx)) = 0,
  'aplicador A não vê a clínica B');
do $$
declare v_ok boolean := false;
begin
  begin
    update public.profiles set role = 'admin' where id = auth.uid();
    v_ok := (select role from public.profiles where id = auth.uid()) <> 'admin';
  exception when others then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'aplicador A não se promove a admin');
end $$;
reset role;

-- ---------- Anônimo ----------
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true);
set local role anon;
select pg_temp.check((select count(*) from public.patients) = 0, 'anônimo não vê pacientes');
select pg_temp.check((select count(*) from public.profiles) = 0, 'anônimo não vê perfis');
reset role;

-- ---------- audit_trail (se a migration de 2026-11 estiver aplicada) ----------
do $$
begin
  if to_regclass('public.audit_trail') is not null then
    perform pg_temp.as_user((select admin_b from _ctx));
    perform pg_temp.check((select count(*) from public.audit_trail where clinic_id = (select clinic_a from _ctx)) = 0,
      'admin B não vê trilha de auditoria da clínica A');
    reset role;
  end if;
end $$;

-- ---------- Todas as tabelas de public com RLS ----------
select pg_temp.check((select count(*) from pg_tables where schemaname = 'public' and not rowsecurity) = 0,
  'todas as tabelas de public têm RLS habilitada');

select 'RLS_OK' as resultado;
rollback;
