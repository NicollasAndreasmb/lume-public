/*
 * Migration: 20260909100000_create_profiles.sql
 *
 * Objetivo:
 * Criar a estrutura de perfis de acesso dos usuários da clínica, estendendo
 * auth.users com os dados de negócio (nome, papel/role).
 *
 * Responsabilidades:
 * - criar tabela profiles vinculada 1:1 a auth.users;
 * - criar os três papéis definidos com a clínica: admin, supervisor, therapist;
 * - criar perfil automaticamente quando um usuário se cadastra.
 *
 * Principais estruturas:
 * - profiles
 * - handle_new_user() (trigger function)
 */

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role text not null default 'therapist' check (role in ('admin', 'supervisor', 'therapist')),
  created_at timestamptz not null default now()
);

comment on table public.profiles is 'Perfil de negócio de cada usuário autenticado (equipe da clínica).';
comment on column public.profiles.role is 'admin, supervisor ou therapist — perfis definidos com a clínica.';

-- O nome e o papel iniciais vêm dos metadados enviados no signup (raw_user_meta_data).
-- Sem metadata, o papel padrão é therapist; promoção a supervisor/admin é feita
-- manualmente por um admin (ver policies de UPDATE em profiles).
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
    coalesce(new.raw_user_meta_data ->> 'role', 'therapist')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();
