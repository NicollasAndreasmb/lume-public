/*
 * Migration: 20260912120000_migrate_clinic_settings_to_clinics.sql
 *
 * Objetivo:
 * Aposentar `clinic_settings` (tabela singleton criada em
 * 20260910140000_add_profiles_email_and_clinic_settings.sql, pensada para
 * uma única clínica) em favor de `clinics` (20260912110000), copiando o
 * dado existente para a primeira linha real — esta clínica passa a ser a
 * "Clínica A" de referência usada no resto da migração multi-clínica e no
 * seed de desenvolvimento.
 *
 * Responsabilidades:
 * - copiar name/technical_responsible/address/phone/email de
 *   clinic_settings para uma linha nova em clinics;
 * - preencher cnpj/slug (obrigatórios em clinics, não existiam em
 *   clinic_settings) com um número apenas com checksum válido (não uma
 *   consulta real) e slug 'lume' — dado de desenvolvimento, substituível a
 *   qualquer momento pelo admin em Configurações > Clínica (consulta de
 *   CNPJ real ou edição manual). Nota: nenhum número de 14 dígitos com
 *   checksum válido tem garantia de não coincidir com o CNPJ de uma
 *   empresa real (o espaço de números com checksum válido não é muito
 *   maior que o total de CNPJs já emitidos) — não existe um intervalo
 *   reservado para "CNPJ de teste" no Brasil. Isto é aceitável só porque
 *   nunca sai do ambiente local/dev: nenhuma tela apresenta esse número
 *   como pertencente a uma pessoa/empresa real, e produção nunca usa este
 *   valor (a clínica real cadastra o próprio CNPJ via /setup/new-clinic);
 * - remover clinic_settings — a tabela não é mais consultada por nenhum
 *   código depois desta etapa (ver src/services/clinics.ts, que substitui
 *   src/services/clinic.ts).
 *
 * Nota: isto NÃO edita a migration original de clinic_settings (ela
 * continua descrevendo fielmente o que existiu). Aposentar uma tabela é
 * uma migration nova, como qualquer outra evolução de schema já feita
 * neste projeto.
 *
 * Links:
 * - ver supabase/migrations/20260910140000_add_profiles_email_and_clinic_settings.sql
 *   (origem dos dados copiados)
 * - ver supabase/migrations/20260912110000_create_clinics.sql (destino)
 * - ver supabase/seeds/001_dev_seed.sql (Clínica A referencia esta linha)
 */

insert into public.clinics (
  id, slug, cnpj, legal_name, trade_name, technical_responsible,
  address_street, phone, email, status
)
select
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'lume',
  case
    when cs.cnpj is not null and public.is_valid_cnpj(cs.cnpj) then regexp_replace(cs.cnpj, '[^0-9]', '', 'g')
    else '12345678000195' -- só checksum válido, não uma consulta real — ver nota no cabeçalho
  end,
  coalesce(nullif(trim(cs.name), ''), 'Clínica L.U.M.E.'),
  coalesce(nullif(trim(cs.name), ''), 'Clínica L.U.M.E.'),
  cs.technical_responsible,
  cs.address,
  cs.phone,
  cs.email,
  'ativa'
from public.clinic_settings cs
where cs.id = true;

-- Se por algum motivo clinic_settings já estava vazia (não deveria — é
-- singleton com insert obrigatório na própria migration de criação),
-- garante que a Clínica A exista mesmo assim, para o resto da migração
-- (add_clinic_id_to_business_tables) ter uma clínica para associar.
insert into public.clinics (id, slug, cnpj, legal_name, trade_name, status)
select '00000000-0000-0000-0000-0000000000a1'::uuid, 'lume', '12345678000195', 'Clínica L.U.M.E.', 'Clínica L.U.M.E.', 'ativa'
where not exists (select 1 from public.clinics where id = '00000000-0000-0000-0000-0000000000a1'::uuid);

drop table public.clinic_settings;
