/*
 * Migration: 20261117001544_restrict_attachment_types_and_prune_login_attempts.sql
 *
 * Objetivo:
 * 1. Restringir os tipos de arquivo aceitos no bucket privado
 *    patient-attachments a documentos e imagens (antes: qualquer tipo,
 *    allowed_mime_types nulo). HTML, SVG e executáveis ficam de fora — ao
 *    serem abertos pelo link assinado poderiam executar código.
 *    Decisão do responsável pelo projeto em 2026-11-16 (lista inicial; a
 *    clínica pode pedir para incluir outros tipos).
 * 2. Impedir o crescimento sem limite de login_attempts: register_login_attempt
 *    é chamada sem login (anon), então qualquer pessoa pode inserir linhas.
 *    A janela de bloqueio usa só os últimos 15 minutos; tentativas com mais
 *    de 1 dia passam a ser apagadas a cada chamada (índice por created_at
 *    mantém isso barato).
 *
 * Links:
 * - ver src/services/attachments.ts (mesma lista no frontend)
 * - ver 20260910130000_create_login_security.sql (limitações conhecidas)
 */

update storage.buckets
set allowed_mime_types = array[
  'application/pdf',
  'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.oasis.opendocument.spreadsheet',
  'text/plain'
]
where id = 'patient-attachments';

create index if not exists login_attempts_created_idx on public.login_attempts (created_at);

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
  -- Tentativas antigas não influenciam o bloqueio (janela de 15 min);
  -- apagá-las aqui evita que chamadas anônimas encham a tabela.
  delete from public.login_attempts la where la.created_at < now() - interval '1 day';

  insert into public.login_attempts (email, succeeded) values (v_email, p_succeeded);

  if p_succeeded then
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

-- Lockouts expirados e já verificados também não servem para nada.
delete from public.login_lockouts where requires_verification = false and (locked_until is null or locked_until < now());
