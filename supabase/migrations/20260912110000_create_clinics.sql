/*
 * Migration: 20260912110000_create_clinics.sql
 *
 * Objetivo:
 * Criar a entidade raiz da arquitetura multi-clínica: `clinics`. É o
 * primeiro passo da evolução de "uma clínica implícita" para "N clínicas
 * isoladas entre si" — todas as tabelas de negócio passam a se relacionar
 * com uma linha desta tabela (ver migration seguinte,
 * add_clinic_id_to_business_tables).
 *
 * Responsabilidades:
 * - identificar cada clínica pelo CNPJ (única fonte de verdade cadastral,
 *   validada por checksum, não só formato) e por um slug público e estável
 *   (link único, nunca usado como mecanismo de segurança — só contexto);
 * - separar claramente dados de origem cadastral (Receita Federal, via
 *   provedor público — ver src/services/cnpj.ts e a Edge Function
 *   lookup-cnpj) de dados próprios da clínica (responsável técnico);
 * - restringir escrita (insert/delete) a uma ferramenta interna protegida
 *   (Edge Function create-clinic, service role) — nenhum usuário
 *   autenticado comum, nem admin de uma clínica, cria clínicas novas pelo
 *   painel (decisão de negócio confirmada explicitamente, não uma omissão);
 * - expor uma consulta pública mínima por slug (nome, sem CNPJ/endereço/
 *   contato) para a tela de login mostrar o contexto de /c/:slug.
 *
 * Principais estruturas:
 * - clinics
 * - is_valid_cnpj() (checksum mod-11 da Receita Federal)
 * - get_clinic_public_info() (RPC pública, dados mínimos)
 *
 * Nota de ordem: current_clinic_id() — a function central de toda a RLS
 * multi-tenant — só é definida em add_clinic_id_to_business_tables.sql,
 * depois que profiles.clinic_id existir (ver nota mais abaixo neste
 * arquivo, antes de `alter table public.clinics enable row level security`).
 *
 * Links:
 * - ver supabase/migrations/20260912120000_migrate_clinic_settings_to_clinics.sql
 *   (migra o dado hoje em clinic_settings para a primeira linha desta tabela)
 * - ver supabase/migrations/20260912130000_add_clinic_id_to_business_tables.sql
 *   (profiles.clinic_id, current_clinic_id(), e as policies desta tabela)
 * - ver supabase/migrations/20260912150000_rewrite_rls_multi_tenant.sql
 * - ver src/services/clinics.ts, src/services/cnpj.ts
 * - ver supabase/functions/create-clinic, supabase/functions/lookup-cnpj
 */

-- is_valid_cnpj: checksum mod-11 documentado publicamente pela Receita
-- Federal (dígitos verificadores 13 e 14). Só formato (14 dígitos) não
-- pega erro de digitação isolado — o checksum sim. Mesma filosofia de
-- defesa em profundidade de 20260910120000_add_data_integrity_checks.sql:
-- o formulário já valida no cliente, isto garante o mesmo mesmo via API direta.
create function public.is_valid_cnpj(p_cnpj text)
returns boolean
language plpgsql
immutable
as $$
declare
  v_digits text;
  v_nums int[];
  v_sum int;
  v_weight int;
  v_check1 int;
  v_check2 int;
  i int;
begin
  if p_cnpj is null then
    return false;
  end if;

  v_digits := regexp_replace(p_cnpj, '[^0-9]', '', 'g');

  if char_length(v_digits) <> 14 then
    return false;
  end if;

  -- Sequências de dígito repetido (ex.: "00000000000000") passam no
  -- checksum abaixo mas nunca são CNPJs reais.
  if v_digits ~ '^(\d)\1{13}$' then
    return false;
  end if;

  for i in 1..14 loop
    v_nums[i] := substring(v_digits from i for 1)::int;
  end loop;

  v_sum := 0;
  v_weight := 5;
  for i in 1..4 loop
    v_sum := v_sum + v_nums[i] * v_weight;
    v_weight := v_weight - 1;
  end loop;
  v_weight := 9;
  for i in 5..12 loop
    v_sum := v_sum + v_nums[i] * v_weight;
    v_weight := v_weight - 1;
  end loop;
  v_check1 := 11 - (v_sum % 11);
  if v_check1 >= 10 then v_check1 := 0; end if;
  if v_check1 <> v_nums[13] then
    return false;
  end if;

  v_sum := 0;
  v_weight := 6;
  for i in 1..5 loop
    v_sum := v_sum + v_nums[i] * v_weight;
    v_weight := v_weight - 1;
  end loop;
  v_weight := 9;
  for i in 6..13 loop
    v_sum := v_sum + v_nums[i] * v_weight;
    v_weight := v_weight - 1;
  end loop;
  v_check2 := 11 - (v_sum % 11);
  if v_check2 >= 10 then v_check2 := 0; end if;

  return v_check2 = v_nums[14];
end;
$$;

comment on function public.is_valid_cnpj(text) is 'Valida formato (14 dígitos) e checksum mod-11 de CNPJ. Aceita entrada com ou sem máscara.';

create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  cnpj text not null check (public.is_valid_cnpj(cnpj)),
  legal_name text not null check (char_length(trim(legal_name)) > 0),
  trade_name text,
  registration_status text,
  address_street text,
  address_number text,
  address_complement text,
  address_district text,
  address_city text,
  address_state text,
  address_zip text,
  phone text,
  email text,
  cnae text,
  technical_responsible text,
  status text not null default 'ativa' check (status in ('ativa', 'inativa')),
  cnpj_data jsonb,
  cnpj_source text,
  cnpj_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.clinics is 'Entidade raiz da arquitetura multi-clínica. Cada linha é uma clínica isolada; toda tabela de negócio se relaciona com uma linha aqui (ver add_clinic_id_to_business_tables).';
comment on column public.clinics.slug is 'Identificador público (link /c/<slug>) — NUNCA um mecanismo de segurança, só contexto visual. Autorização real é sempre role + clinic_id + RLS.';
comment on column public.clinics.cnpj is 'Somente dígitos (14), validado por checksum. Identidade cadastral da clínica — cadastro de clínica nova começa pelo CNPJ.';
comment on column public.clinics.legal_name is 'Razão social — fonte: consulta pública de CNPJ.';
comment on column public.clinics.trade_name is 'Nome fantasia — fonte: consulta pública de CNPJ.';
comment on column public.clinics.registration_status is 'Situação cadastral na Receita Federal (ex.: ATIVA) — fonte: consulta pública de CNPJ.';
comment on column public.clinics.technical_responsible is 'Responsável técnico da clínica — dado próprio, nunca vem da consulta de CNPJ.';
comment on column public.clinics.cnpj_data is 'Payload normalizado bruto devolvido pelo provedor de CNPJ na última consulta — auditoria/depuração, não a fonte de verdade dos campos acima (que podem ter sido editados manualmente depois).';

create unique index clinics_slug_idx on public.clinics (lower(slug));
create unique index clinics_cnpj_idx on public.clinics (cnpj);

create trigger clinics_set_updated_at
  before update on public.clinics
  for each row
  execute function public.set_updated_at();

-- current_clinic_id() (peça central da RLS multi-tenant) só pode ser
-- definida depois que profiles.clinic_id existir — a function é LANGUAGE
-- SQL, então o Postgres valida as colunas referenciadas já na criação, não
-- só na execução. profiles.clinic_id nasce em
-- add_clinic_id_to_business_tables.sql (que roda depois desta migration,
-- e depois de migrate_clinic_settings_to_clinics.sql ter criado a primeira
-- clínica) — por isso current_clinic_id() e as policies de clinics que
-- dependem dela (clinics_select_own, clinics_update_admin) são definidas
-- lá, não aqui. Ver esse arquivo para o restante da RLS desta tabela.

alter table public.clinics enable row level security;

-- RLS habilitada + zero policies = negado por padrão para anon/authenticated
-- até add_clinic_id_to_business_tables.sql adicionar as policies reais —
-- migrations em si rodam como o dono da tabela (bypassa RLS), então isso
-- não impede migrate_clinic_settings_to_clinics.sql de inserir a
-- primeira linha.
--
-- Sem policy de insert/delete de propósito, mesmo depois: criar/excluir
-- clínica é operação interna, feita só pela Edge Function create-clinic
-- com service_role (que ignora RLS). Nenhum usuário autenticado, nem
-- admin, cria clínicas pelo painel — decisão de negócio confirmada
-- explicitamente.

-- Consulta pública mínima por slug: usada pela tela de login para mostrar
-- o nome da clínica ao acessar /c/<slug>, sem expor CNPJ, endereço,
-- telefone ou e-mail a visitantes não autenticados. security definer +
-- grant explícito a anon é o único jeito de liberar isso sem abrir uma
-- policy de select geral em clinics.
create function public.get_clinic_public_info(p_slug text)
returns table (name text, trade_name text, slug text, status text)
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(c.trade_name, c.legal_name), c.trade_name, c.slug, c.status
  from public.clinics c
  where lower(c.slug) = lower(trim(p_slug));
$$;

comment on function public.get_clinic_public_info(text) is 'Dados mínimos e públicos de uma clínica pelo slug — só para contexto visual da tela de login (/c/:slug). Nunca retorna CNPJ, endereço, telefone ou e-mail.';

grant execute on function public.get_clinic_public_info(text) to anon, authenticated;
