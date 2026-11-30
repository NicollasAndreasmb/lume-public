/*
 * Migration: 20260912190000_allow_clinic_slug_and_cnpj_edit.sql
 *
 * Objetivo:
 * Permitir que o admin da clínica edite o próprio slug (link público,
 * `/c/<slug>`) e o CNPJ depois da criação, pela aba Clínica em
 * Configurações — hoje só eram definidos uma vez, na criação
 * (create-clinic). RLS já permite (`clinics_update_admin`, ver
 * add_clinic_id_to_business_tables.sql); faltava só o formato do slug ser
 * validado no banco, mesma filosofia de defesa em profundidade já usada em
 * outras colunas (o formulário já valida, isto garante o mesmo via API
 * direta).
 *
 * Responsabilidades:
 * - exigir que slug siga o mesmo formato usado por slugify() (client) e
 *   create-clinic (Edge Function): minúsculas, dígitos, hífen simples
 *   entre segmentos, nunca nas pontas.
 *
 * Nota de segurança: slug continua NUNCA sendo mecanismo de autorização —
 * só identifica o contexto visual de /c/:slug (ver create_clinics.sql).
 * Permitir edição não muda isso: current_clinic_id() (não o slug) é quem
 * decide o que cada usuário acessa.
 *
 * Links:
 * - ver supabase/migrations/20260912110000_create_clinics.sql (slug, cnpj)
 * - ver src/lib/sanitize.ts#isValidSlug (mesmo formato, validado no cliente)
 * - ver src/services/clinics.ts#updateMyClinic
 */

alter table public.clinics
  add constraint clinics_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
