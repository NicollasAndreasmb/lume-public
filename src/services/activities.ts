/**
 * Arquivo: activities.ts
 *
 * Objetivo:
 * Centralizar a leitura e o cadastro da "biblioteca de atividades" de um
 * paciente — o exercício concreto aplicado numa sessão para trabalhar um
 * objetivo, distinto do objetivo em si (ver src/services/objectives.ts).
 *
 * Responsabilidades:
 * - listar as atividades de um paciente, mais recentes primeiro;
 * - cadastrar uma atividade manual (nome/descrição, com vínculo opcional a
 *   um objetivo e/ou programa);
 * - cadastrar uma atividade a partir de um documento já anexado (PDF via
 *   AttachmentsPanel/src/services/attachments.ts) — não duplica o arquivo,
 *   só referencia o attachment_id já existente;
 * - remover uma atividade (o anexo referenciado, se houver, não é apagado
 *   junto — continua acessível pela aba Documentos).
 *
 * Principais funções:
 * - listActivitiesForPatient()
 * - createActivity()
 * - createActivityFromAttachment()
 * - deleteActivity()
 *
 * Links:
 * - ver supabase/migrations/20260913100000_create_activities.sql
 * - ver src/services/objectives.ts (Objective, conceito relacionado porém distinto)
 * - ver src/services/attachments.ts (attachment_id referenciado no modo "importada")
 * - ver src/views/PatientProfile.tsx (aba "Atividades", único consumidor)
 */

import { supabase } from '../lib/supabase';
import type { Activity } from '../types';
import { cleanText, cleanTextOrNull } from '../lib/sanitize';

interface ActivityRow {
  id: string;
  patient_id: string;
  objective_id: string | null;
  program_name: string | null;
  name: string;
  description: string | null;
  attachment_id: string | null;
  source: Activity['source'];
  created_at: string;
  objective: { name: string } | null;
  attachment: { storage_path: string; file_name: string } | null;
  creator: { full_name: string } | null;
}

function mapActivityRow(row: ActivityRow): Activity {
  return {
    id: row.id,
    patientId: row.patient_id,
    objectiveId: row.objective_id,
    objectiveName: row.objective?.name ?? null,
    programName: row.program_name,
    name: row.name,
    description: row.description ?? '',
    attachmentId: row.attachment_id,
    attachmentStoragePath: row.attachment?.storage_path ?? null,
    attachmentFileName: row.attachment?.file_name ?? null,
    source: row.source,
    createdByName: row.creator?.full_name ?? 'Não informado',
    createdAt: row.created_at,
  };
}

const SELECT_COLUMNS =
  'id, patient_id, objective_id, program_name, name, description, attachment_id, source, created_at, ' +
  'objective:objectives(name), attachment:patient_attachments(storage_path, file_name), ' +
  'creator:profiles!activities_created_by_fkey(full_name)';

export async function listActivitiesForPatient(patientId: string): Promise<Activity[]> {
  const { data, error } = await supabase
    .from('activities')
    .select(SELECT_COLUMNS)
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data as unknown as ActivityRow[]).map(mapActivityRow);
}

export interface CreateActivityInput {
  clinicId: string;
  patientId: string;
  objectiveId: string | null;
  programName: string;
  name: string;
  description: string;
  createdBy: string;
}

export async function createActivity(input: CreateActivityInput): Promise<Activity> {
  const { data, error } = await supabase
    .from('activities')
    .insert({
      clinic_id: input.clinicId,
      patient_id: input.patientId,
      objective_id: input.objectiveId,
      program_name: cleanTextOrNull(input.programName, 200),
      name: cleanText(input.name, 200),
      description: cleanTextOrNull(input.description, 4000),
      source: 'manual',
      created_by: input.createdBy,
    })
    .select(SELECT_COLUMNS)
    .single();

  if (error) throw error;
  return mapActivityRow(data as unknown as ActivityRow);
}

export interface CreateActivityFromAttachmentInput {
  clinicId: string;
  patientId: string;
  objectiveId: string | null;
  programName: string;
  name: string;
  attachmentId: string;
  createdBy: string;
}

export async function createActivityFromAttachment(input: CreateActivityFromAttachmentInput): Promise<Activity> {
  const { data, error } = await supabase
    .from('activities')
    .insert({
      clinic_id: input.clinicId,
      patient_id: input.patientId,
      objective_id: input.objectiveId,
      program_name: cleanTextOrNull(input.programName, 200),
      name: cleanText(input.name, 200),
      attachment_id: input.attachmentId,
      source: 'importada',
      created_by: input.createdBy,
    })
    .select(SELECT_COLUMNS)
    .single();

  if (error) throw error;
  return mapActivityRow(data as unknown as ActivityRow);
}

export async function deleteActivity(id: string): Promise<void> {
  const { error } = await supabase.from('activities').delete().eq('id', id);
  if (error) throw error;
}
