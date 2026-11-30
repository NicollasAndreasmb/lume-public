/*
 * Migration: 20260911170000_require_session_observations_and_report_analysis.sql
 *
 * Objetivo:
 * Tornar obrigatórios dois campos que hoje são o conteúdo clínico
 * substantivo de um atendimento/relatório, mas eram opcionais no schema —
 * um registro de atendimento sem observações ou um relatório sem análise
 * profissional tem pouco valor de consulta futura, contrariando o
 * princípio de centralização/histórico do produto.
 *
 * Responsabilidades:
 * - exigir sessions.observations preenchido e não-vazio;
 * - exigir reports.analysis preenchido e não-vazio.
 *
 * Nota: mesma filosofia de defesa em profundidade de
 * 20260910120000_add_data_integrity_checks.sql — os formulários (src/views/
 * NewSession.tsx, src/views/Reports.tsx) já bloqueiam o envio sem esses
 * campos, mas a regra precisa valer mesmo numa chamada direta à API.
 */

alter table public.sessions
  alter column observations set not null,
  add constraint sessions_observations_not_blank check (char_length(trim(observations)) > 0);

alter table public.reports
  alter column analysis set not null,
  add constraint reports_analysis_not_blank check (char_length(trim(analysis)) > 0);
