/*
 * Migration: 20261116200000_harden_function_privileges.sql
 *
 * Objetivo:
 * Reduzir superfície exposta pela API (achados do Security Advisor do
 * Supabase em 2026-11-16), sem mudar comportamento:
 * - funções de TRIGGER não precisam de EXECUTE para quem dispara o trigger
 *   (o PostgreSQL só confere EXECUTE no CREATE TRIGGER). Por padrão o
 *   Supabase concede EXECUTE em funções de public para anon/authenticated,
 *   o que as deixava expostas como endpoints RPC da API. Revogado aqui;
 * - set_updated_at() e is_valid_cnpj() passam a ter search_path fixo
 *   (só usam funções de pg_catalog, sempre resolvidas).
 *
 * Fora do escopo (de propósito): as funções auxiliares de RLS
 * (current_clinic_id, current_profile_role, is_own_patient,
 * *_belongs_to_current_clinic) continuam executáveis — as policies as
 * avaliam com o papel de quem consulta. As RPCs da tela de login
 * (get_clinic_public_info, get_login_gate, register_login_attempt) e ping()
 * continuam públicas por design.
 *
 * Validação: aplicada primeiro numa transação com rollback no banco local,
 * com inserção de pré-cadastro (trigger de tarefas), paciente (integridade
 * de clínica + audit_trail) e update (updated_at) como admin autenticado,
 * mais supabase/tests/rls_isolamento_clinicas.sql.
 */

revoke execute on function public.create_preregistration_tasks() from public, anon, authenticated;
revoke execute on function public.enforce_activity_refs_same_patient() from public, anon, authenticated;
revoke execute on function public.enforce_preregistration_task_same_clinic() from public, anon, authenticated;
revoke execute on function public.enforce_same_clinic_ref() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_user_app_metadata_updated() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

alter function public.set_updated_at() set search_path = '';
alter function public.is_valid_cnpj(text) set search_path = '';
