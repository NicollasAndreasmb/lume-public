/*
 * Migration: 20260910120000_add_data_integrity_checks.sql
 *
 * Objetivo:
 * Fechar lacunas de validação encontradas na auditoria de segurança da
 * Etapa 9: campos numéricos e de texto que hoje só são validados no
 * cliente (HTML min/max, required) e podem receber qualquer valor via
 * chamada direta à API (curl, devtools, cliente desatualizado).
 *
 * Responsabilidades:
 * - impedir nomes/responsáveis vazios ou só com espaços;
 * - impedir data de nascimento no futuro;
 * - restringir score de desempenho à escala 0-10 documentada em
 *   session_objective_records (ver migration de sessions);
 * - restringir a meta percentual de um objetivo a 1-100;
 * - impedir duração de atendimento absurda (> 8h), que normalmente indica
 *   erro de digitação.
 *
 * Nota: isso é defesa em profundidade — os formulários já validam esses
 * campos no cliente (min/max, required). Esta migration garante que a
 * mesma regra vale mesmo se alguém chamar a API diretamente.
 */

alter table public.patients
  add constraint patients_full_name_not_blank check (char_length(trim(full_name)) > 0),
  add constraint patients_guardian_name_not_blank check (char_length(trim(guardian_name)) > 0),
  add constraint patients_birth_date_not_future check (birth_date <= current_date);

alter table public.objectives
  add constraint objectives_name_not_blank check (char_length(trim(name)) > 0),
  add constraint objectives_target_value_range check (target_value > 0 and target_value <= 100);

alter table public.session_objective_records
  add constraint session_objective_records_score_range check (score >= 0 and score <= 10);

alter table public.sessions
  add constraint sessions_duration_minutes_max check (duration_minutes <= 480);
