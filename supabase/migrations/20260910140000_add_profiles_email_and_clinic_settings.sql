/*
 * Migration: 20260910140000_add_profiles_email_and_clinic_settings.sql
 *
 * Objetivo:
 * Suportar a tela real de Configurações (Etapa 10): listar usuários com
 * e-mail e guardar os dados cadastrais da clínica.
 *
 * Responsabilidades:
 * - expor o e-mail do usuário em profiles (a tabela auth.users não é
 *   acessível via API — precisamos de uma cópia em public para listar);
 * - manter profiles.email sincronizado no cadastro (handle_new_user) e a
 *   cada convite/alteração de e-mail (ver Edge Function invite-user);
 * - criar clinic_settings como singleton (uma única linha, id fixo) com os
 *   dados institucionais mostrados na aba "Clínica".
 *
 * Principais estruturas:
 * - profiles.email (nova coluna)
 * - clinic_settings
 */

alter table public.profiles add column email text;

update public.profiles p set email = u.email from auth.users u where u.id = p.id;

alter table public.profiles alter column email set not null;

comment on column public.profiles.email is 'Cópia de auth.users.email — necessária porque o schema auth não é exposto via API. Mantida em sincronia por handle_new_user().';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
    coalesce(new.raw_user_meta_data ->> 'role', 'therapist'),
    new.email
  );
  return new;
end;
$$;

create table public.clinic_settings (
  id boolean primary key default true check (id),
  name text not null default '',
  cnpj text,
  technical_responsible text,
  address text,
  phone text,
  email text,
  updated_at timestamptz not null default now()
);

comment on table public.clinic_settings is 'Dados cadastrais da clínica. Tabela singleton (uma única linha, id sempre true) — ver aba Clínica em Configurações.';

insert into public.clinic_settings (id, name) values (true, 'Clínica L.U.M.E.');

create trigger clinic_settings_set_updated_at
  before update on public.clinic_settings
  for each row
  execute function public.set_updated_at();

alter table public.clinic_settings enable row level security;

create policy clinic_settings_select_staff on public.clinic_settings
  for select
  using (public.current_profile_role() in ('admin', 'supervisor'));

create policy clinic_settings_update_admin on public.clinic_settings
  for update
  using (public.current_profile_role() = 'admin')
  with check (public.current_profile_role() = 'admin');
