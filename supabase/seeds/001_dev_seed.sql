/*
 * Seed: 001_dev_seed.sql
 *
 * Objetivo:
 * Popular o banco local com dados fictícios para desenvolvimento,
 * espelhando os nomes de exemplo já usados no protótipo visual — agora com
 * DUAS clínicas, para dar para testar isolamento multi-tenant localmente
 * (ver seções 17-18 do pedido de arquitetura multi-clínica) sem precisar
 * de um segundo ambiente.
 *
 * Responsabilidades:
 * - criar a Clínica A ("Clínica L.U.M.E.", mesma linha inserida por
 *   migrate_clinic_settings_to_clinics.sql) com os 4 usuários de teste já
 *   definidos com a clínica (admin, supervisor, dois aplicadores) e os
 *   pacientes/sessão de exemplo já existentes;
 * - criar uma Clínica B fictícia ("Clínica Girassol") com 2 contas e 1
 *   paciente próprios, só para verificar que nada dela aparece para
 *   usuários da Clínica A e vice-versa.
 *
 * Nunca rodar contra um ambiente de produção. Senha de todos os usuários
 * de teste: "senha123". E-mails usam subdomínios de example.com (domínio
 * reservado para documentação pela RFC 2606 — nunca pertence a ninguém). Os CNPJs abaixo só têm checksum válido (para
 * satisfazer is_valid_cnpj() de clinics) — não são consultados nem
 * apresentados como pertencentes a uma empresa real em lugar nenhum da
 * UI. Não há intervalo de CNPJ reservado para teste no Brasil, então
 * mesmo um número aleatório com checksum válido pode coincidir com uma
 * empresa real já registrada (geralmente baixada/inativa) — inofensivo
 * aqui porque nunca sai do ambiente local.
 *
 * Links:
 * - ver supabase/migrations/20260912110000_create_clinics.sql
 * - ver supabase/migrations/20260912120000_migrate_clinic_settings_to_clinics.sql
 *   (Clínica A já existe com id fixo antes deste seed rodar)
 * - ver supabase/migrations/20260912160000_require_clinic_id_on_signup.sql
 *   (handle_new_user() exige raw_user_meta_data.clinic_id — por isso todo
 *   insert em auth.users abaixo inclui "clinic_id" no metadata)
 */

-- Clínica A já foi criada por migrate_clinic_settings_to_clinics.sql com
-- id fixo '00000000-0000-0000-0000-0000000000a1' e slug 'lume'. Aqui só
-- garantimos os dados de exemplo completos (a migration só copia o que já
-- existia em clinic_settings, que não tinha CNPJ real).
update public.clinics
set legal_name = 'Clínica L.U.M.E. Ltda.',
    trade_name = 'Clínica L.U.M.E.',
    address_city = 'São Paulo', address_state = 'SP'
where id = '00000000-0000-0000-0000-0000000000a1';

insert into public.clinics (id, slug, cnpj, legal_name, trade_name, address_city, address_state, status)
values (
  '00000000-0000-0000-0000-0000000000b1', 'clinica-girassol', '98765432000198',
  'Clínica Girassol Terapias Ltda.', 'Clínica Girassol', 'Belo Horizonte', 'MG', 'ativa'
);

-- confirmation_token/recovery_token/email_change_token_new/email_change
-- precisam ser '' (não NULL): o GoTrue falha ao ler NULL nessas colunas.
--
-- role/clinic_id vão em raw_app_meta_data, não raw_user_meta_data —
-- handle_new_user() só confia em app_metadata (ver auditoria de segurança
-- em 20260912220000_read_signup_claims_from_app_metadata.sql: em
-- produção, app_metadata só é setável pela Admin API com service role;
-- aqui no seed local é só para espelhar o mesmo formato que
-- auth.admin.createUser() produz).
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  created_at, updated_at
) values
  -- Clínica A — contas já definidas com a clínica.
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111101', 'authenticated', 'authenticated',
   'ana.paula@lume.example.com', extensions.crypt('senha123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"],"role":"supervisor","clinic_id":"00000000-0000-0000-0000-0000000000a1"}',
   '{"full_name":"Ana Paula Rocha"}',
   '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111102', 'authenticated', 'authenticated',
   'mariana@lume.example.com', extensions.crypt('senha123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"],"role":"admin","clinic_id":"00000000-0000-0000-0000-0000000000a1"}',
   '{"full_name":"Mariana Pires"}',
   '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111103', 'authenticated', 'authenticated',
   'camila@lume.example.com', extensions.crypt('senha123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"],"role":"aplicador","clinic_id":"00000000-0000-0000-0000-0000000000a1"}',
   '{"full_name":"Camila Torres"}',
   '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111104', 'authenticated', 'authenticated',
   'rafael@lume.example.com', extensions.crypt('senha123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"],"role":"aplicador","clinic_id":"00000000-0000-0000-0000-0000000000a1"}',
   '{"full_name":"Rafael Lima"}',
   '', '', '', '', now(), now()),
  -- Clínica B — só para testar isolamento localmente.
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111105', 'authenticated', 'authenticated',
   'beatriz@girassol.example.com', extensions.crypt('senha123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"],"role":"admin","clinic_id":"00000000-0000-0000-0000-0000000000b1"}',
   '{"full_name":"Beatriz Nunes"}',
   '', '', '', '', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111106', 'authenticated', 'authenticated',
   'diego@girassol.example.com', extensions.crypt('senha123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"],"role":"aplicador","clinic_id":"00000000-0000-0000-0000-0000000000b1"}',
   '{"full_name":"Diego Santos"}',
   '', '', '', '', now(), now());

-- auth.identities é o que o GoTrue usa para login por e-mail/senha.
insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at)
values
  (gen_random_uuid(), '11111111-1111-1111-1111-111111111101', '11111111-1111-1111-1111-111111111101',
   '{"sub":"11111111-1111-1111-1111-111111111101","email":"ana.paula@lume.example.com"}', 'email', now(), now()),
  (gen_random_uuid(), '11111111-1111-1111-1111-111111111102', '11111111-1111-1111-1111-111111111102',
   '{"sub":"11111111-1111-1111-1111-111111111102","email":"mariana@lume.example.com"}', 'email', now(), now()),
  (gen_random_uuid(), '11111111-1111-1111-1111-111111111103', '11111111-1111-1111-1111-111111111103',
   '{"sub":"11111111-1111-1111-1111-111111111103","email":"camila@lume.example.com"}', 'email', now(), now()),
  (gen_random_uuid(), '11111111-1111-1111-1111-111111111104', '11111111-1111-1111-1111-111111111104',
   '{"sub":"11111111-1111-1111-1111-111111111104","email":"rafael@lume.example.com"}', 'email', now(), now()),
  (gen_random_uuid(), '11111111-1111-1111-1111-111111111105', '11111111-1111-1111-1111-111111111105',
   '{"sub":"11111111-1111-1111-1111-111111111105","email":"beatriz@girassol.example.com"}', 'email', now(), now()),
  (gen_random_uuid(), '11111111-1111-1111-1111-111111111106', '11111111-1111-1111-1111-111111111106',
   '{"sub":"11111111-1111-1111-1111-111111111106","email":"diego@girassol.example.com"}', 'email', now(), now());

-- Os perfis acima já foram criados pelo trigger on_auth_user_created
-- (handle_new_user() lê full_name/role/clinic_id do metadata acima).

-- Clínica A -------------------------------------------------------------

insert into public.patients (id, clinic_id, full_name, birth_date, aba_level, status, guardian_name, primary_aplicador_id, start_date)
values
  ('22222222-2222-2222-2222-222222222201', '00000000-0000-0000-0000-0000000000a1', 'Lucas Ferreira', '2019-03-10', 'TEA Nível 2', 'ativo', 'Maria Ferreira', '11111111-1111-1111-1111-111111111103', '2024-03-01'),
  ('22222222-2222-2222-2222-222222222202', '00000000-0000-0000-0000-0000000000a1', 'Marina Souza', '2017-06-22', 'TEA Nível 1', 'ativo', 'Cláudia Souza', '11111111-1111-1111-1111-111111111104', '2023-06-01'),
  ('22222222-2222-2222-2222-222222222203', '00000000-0000-0000-0000-0000000000a1', 'Sofia Almeida', '2015-09-05', 'TEA Nível 1', 'ativo', 'Fernando Almeida', '11111111-1111-1111-1111-111111111103', '2022-09-01');

insert into public.intervention_plans (id, patient_id, title, started_at)
values
  ('33333333-3333-3333-3333-333333333301', '22222222-2222-2222-2222-222222222201', 'Plano de intervenção — Lucas Ferreira', '2024-03-01');

insert into public.objectives (id, intervention_plan_id, name, program_name, status, target_value)
values
  ('44444444-4444-4444-4444-444444444401', '33333333-3333-3333-3333-333333333301', 'Imitação motora grossa', 'Habilidades de imitação', 'em-andamento', 80),
  ('44444444-4444-4444-4444-444444444402', '33333333-3333-3333-3333-333333333301', 'Pedido funcional com figura (PECS)', 'Comunicação alternativa', 'adquirido', 80);

insert into public.sessions (id, clinic_id, patient_id, professional_id, started_at, duration_minutes, location, observations, created_by)
values
  ('55555555-5555-5555-5555-555555555501', '00000000-0000-0000-0000-0000000000a1', '22222222-2222-2222-2222-222222222201', '11111111-1111-1111-1111-111111111103', '2026-08-28 09:00:00-03', 60, 'Clínica', 'Lucas colaborou bem durante o atendimento, com bom desempenho nos programas trabalhados.', '11111111-1111-1111-1111-111111111103');

insert into public.session_objective_records (session_id, objective_id, score, help_level)
values
  ('55555555-5555-5555-5555-555555555501', '44444444-4444-4444-4444-444444444401', 7, 'Independente'),
  ('55555555-5555-5555-5555-555555555501', '44444444-4444-4444-4444-444444444402', 9, 'Independente');

-- Clínica B (isolamento) --------------------------------------------------

insert into public.patients (id, clinic_id, full_name, birth_date, aba_level, status, guardian_name, primary_aplicador_id, start_date)
values
  ('22222222-2222-2222-2222-2222222222b1', '00000000-0000-0000-0000-0000000000b1', 'Heitor Campos', '2018-11-02', 'TEA Nível 1', 'ativo', 'Renata Campos', '11111111-1111-1111-1111-111111111106', '2025-01-15');

insert into public.intervention_plans (id, patient_id, title, started_at)
values
  ('33333333-3333-3333-3333-3333333332b1', '22222222-2222-2222-2222-2222222222b1', 'Plano de intervenção — Heitor Campos', '2025-01-15');

insert into public.objectives (id, intervention_plan_id, name, program_name, status, target_value)
values
  ('44444444-4444-4444-4444-4444444442b1', '33333333-3333-3333-3333-3333333332b1', 'Contato visual sob demanda', 'Habilidades sociais', 'em-andamento', 80);

insert into public.sessions (id, clinic_id, patient_id, professional_id, started_at, duration_minutes, location, observations, created_by)
values
  ('55555555-5555-5555-5555-5555555552b1', '00000000-0000-0000-0000-0000000000b1', '22222222-2222-2222-2222-2222222222b1', '11111111-1111-1111-1111-111111111106', '2026-09-01 10:00:00-03', 50, 'Clínica', 'Heitor manteve contato visual em 6 de 8 tentativas.', '11111111-1111-1111-1111-111111111106');

insert into public.session_objective_records (session_id, objective_id, score, help_level)
values
  ('55555555-5555-5555-5555-5555555552b1', '44444444-4444-4444-4444-4444444442b1', 6, 'Dica gestual');
