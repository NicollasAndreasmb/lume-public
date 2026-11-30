/**
 * Arquivo: assessments.ts
 *
 * Objetivo:
 * Centralizar a leitura e o cadastro de avaliações formais de um paciente
 * (ex.: VB-MAPP, ABLLS-R, PEP-3, reavaliações periódicas) — aba
 * "Avaliações" do perfil do paciente.
 *
 * Responsabilidades:
 * - listar as avaliações de um paciente, mais recentes primeiro;
 * - cadastrar uma avaliação (tipo/instrumento, domínio opcional, data,
 *   resultado estruturado opcional — score/max_score/level — e notas
 *   qualitativas livres);
 * - remover uma avaliação.
 *
 * Nota: diferente de patient_attachments (upload de um laudo em PDF) — isto
 * é um registro estruturado direto no sistema, para comparar resultados
 * entre avaliações ao longo do tempo. As duas coisas podem coexistir (uma
 * avaliação registrada aqui e o laudo correspondente anexado à parte).
 *
 * Principais funções:
 * - listAssessmentsForPatient()
 * - createAssessment()
 * - deleteAssessment()
 *
 * Links:
 * - ver supabase/migrations/20260913110000_create_patient_assessments.sql
 * - ver src/views/PatientProfile.tsx (aba "Avaliações", único consumidor)
 */

import { supabase } from '../lib/supabase';
import type { PatientAssessment } from '../types';
import { cleanText, cleanTextOrNull } from '../lib/sanitize';

interface PatientAssessmentRow {
  id: string;
  patient_id: string;
  assessment_type: string;
  domain: string | null;
  assessment_date: string;
  score: number | null;
  max_score: number | null;
  level: string | null;
  notes: string | null;
  created_at: string;
  creator: { full_name: string } | null;
}

function mapAssessmentRow(row: PatientAssessmentRow): PatientAssessment {
  return {
    id: row.id,
    patientId: row.patient_id,
    assessmentType: row.assessment_type,
    domain: row.domain,
    assessmentDate: row.assessment_date,
    score: row.score,
    maxScore: row.max_score,
    level: row.level,
    notes: row.notes,
    createdByName: row.creator?.full_name ?? 'Não informado',
    createdAt: row.created_at,
  };
}

const SELECT_COLUMNS =
  'id, patient_id, assessment_type, domain, assessment_date, score, max_score, level, notes, created_at, ' +
  'creator:profiles!patient_assessments_created_by_fkey(full_name)';

export async function listAssessmentsForPatient(patientId: string): Promise<PatientAssessment[]> {
  const { data, error } = await supabase
    .from('patient_assessments')
    .select(SELECT_COLUMNS)
    .eq('patient_id', patientId)
    .order('assessment_date', { ascending: false });

  if (error) throw error;
  return (data as unknown as PatientAssessmentRow[]).map(mapAssessmentRow);
}

export interface CreateAssessmentInput {
  clinicId: string;
  patientId: string;
  assessmentType: string;
  domain: string;
  assessmentDate: string;
  score: number | null;
  maxScore: number | null;
  level: string;
  notes: string;
  createdBy: string;
}

export async function createAssessment(input: CreateAssessmentInput): Promise<PatientAssessment> {
  const { data, error } = await supabase
    .from('patient_assessments')
    .insert({
      clinic_id: input.clinicId,
      patient_id: input.patientId,
      assessment_type: cleanText(input.assessmentType, 200),
      domain: cleanTextOrNull(input.domain, 200),
      assessment_date: input.assessmentDate,
      score: input.score,
      max_score: input.maxScore,
      level: cleanTextOrNull(input.level, 100),
      notes: cleanTextOrNull(input.notes, 4000),
      created_by: input.createdBy,
    })
    .select(SELECT_COLUMNS)
    .single();

  if (error) throw error;
  return mapAssessmentRow(data as unknown as PatientAssessmentRow);
}

export async function deleteAssessment(id: string): Promise<void> {
  const { error } = await supabase.from('patient_assessments').delete().eq('id', id);
  if (error) throw error;
}
