/*
 * Migration: 20260911190000_add_patient_profile_and_anamnesis.sql
 *
 * Objetivo:
 * Dar um lugar para registrar o "perfil do aluno" e a anamnese do paciente
 * — pedidos explícitos da clínica após o teste do protótipo.
 *
 * Responsabilidades:
 * - adicionar patients.profile_notes e patients.anamnesis.
 *
 * Nota — não inventar estrutura clínica: o documento de contexto do
 * produto é explícito em não fechar o formato de anamnese nem do perfil do
 * aluno sem validação da clínica (são sugestões pós-protótipo, não
 * requisito fechado). Por isso os dois campos são texto livre, sem
 * subcampos nem categorias fixas — o mesmo cuidado já usado em
 * objectives.program_name e patients.guardian_name. Se a clínica validar
 * uma estrutura específica no futuro, isso vira uma migration própria sem
 * quebrar o que já foi registrado aqui (o texto livre pode ser migrado
 * para os novos campos).
 */

alter table public.patients
  add column profile_notes text,
  add column anamnesis text;

comment on column public.patients.profile_notes is 'Perfil do aluno em texto livre (rotinas, preferências, comunicação, interesses). Estrutura não validada com a clínica — não inventar campos fixos aqui.';
comment on column public.patients.anamnesis is 'Anamnese em texto livre. Estrutura não validada com a clínica — não inventar campos fixos aqui.';
