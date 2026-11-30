/**
 * Arquivo: sessions.ts
 *
 * Objetivo:
 * Registrar atendimentos e o desempenho do paciente nos objetivos
 * trabalhados em cada atendimento.
 *
 * Responsabilidades:
 * - criar uma sessão (atendimento) e os registros de desempenho por objetivo
 *   (observations é obrigatório — ver migration 20260911170000);
 * - listar os atendimentos já registrados para um paciente;
 * - listar os atendimentos mais recentes de um profissional (usado na
 *   supervisão e em "Continue de onde parou" no painel inicial).
 *
 * Principais funções:
 * - createSession()
 * - listSessionsForPatient()
 * - listRecentSessionsForProfessional()
 *
 * Links:
 * - ver supabase/migrations/20260909100300_create_sessions.sql (nota "A
 *   VALIDAR" sobre a metodologia de coleta ABA usada nesta estrutura)
 * - ver supabase/migrations/20260910120000_add_data_integrity_checks.sql
 *   (limite de duração e escala de score)
 * - ver src/views/NewSession.tsx, src/views/PatientProfile.tsx,
 *   src/views/Supervision.tsx e src/views/Home.tsx (consumidores)
 */

import { supabase } from '../lib/supabase';
import type { SessionRecord } from '../types';
import { formatFullDate, formatRelativeOrDate } from '../lib/format';
import { cleanText, cleanTextOrNull } from '../lib/sanitize';

export interface ObjectivePerformance {
  objectiveId: string;
  score: number;
  helpLevel: string;
}

export interface NewSessionInput {
  clinicId: string;
  patientId: string;
  professionalId: string;
  startedAt: string;
  durationMinutes: number;
  location: string;
  behaviors: string[];
  observations: string;
  intercurrences: string;
  generalNotes: string;
  performances: ObjectivePerformance[];
}

export async function createSession(input: NewSessionInput): Promise<string> {
  const { data: session, error: sessionError } = await supabase
    .from('sessions')
    .insert({
      clinic_id: input.clinicId,
      patient_id: input.patientId,
      professional_id: input.professionalId,
      started_at: input.startedAt,
      duration_minutes: input.durationMinutes,
      location: input.location,
      behaviors: input.behaviors.map(b => cleanText(b, 100)),
      observations: cleanText(input.observations, 8000),
      intercurrences: cleanTextOrNull(input.intercurrences, 4000),
      general_notes: cleanTextOrNull(input.generalNotes, 4000),
      created_by: input.professionalId,
    })
    .select('id')
    .single();

  if (sessionError) throw sessionError;
  if (input.performances.length === 0) return session.id;

  const { error: recordsError } = await supabase.from('session_objective_records').insert(
    input.performances.map(p => ({
      session_id: session.id,
      objective_id: p.objectiveId,
      score: p.score,
      help_level: cleanTextOrNull(p.helpLevel, 100),
    })),
  );

  if (recordsError) throw recordsError;
  return session.id;
}

interface SessionRow {
  id: string;
  started_at: string;
  duration_minutes: number;
  observations: string | null;
  professional: { full_name: string } | null;
  session_objective_records: { objectives: { name: string } | null }[];
}

export async function listSessionsForPatient(patientId: string): Promise<SessionRecord[]> {
  const { data, error } = await supabase
    .from('sessions')
    .select(
      `id, started_at, duration_minutes, observations,
       professional:profiles!sessions_professional_id_fkey(full_name),
       session_objective_records(objectives(name))`,
    )
    .eq('patient_id', patientId)
    .order('started_at', { ascending: false });

  if (error) throw error;

  return (data as unknown as SessionRow[]).map(row => ({
    id: row.id,
    date: formatFullDate(row.started_at),
    aplicador: row.professional?.full_name ?? 'Não informado',
    duration: row.duration_minutes,
    programs: row.session_objective_records.map(r => r.objectives?.name).filter((n): n is string => Boolean(n)),
    notes: row.observations ?? '',
  }));
}

export interface RecentSessionSummary {
  id: string;
  patientId: string;
  patientName: string;
  date: string;
  programs: string;
}

interface RecentSessionRow {
  id: string;
  started_at: string;
  patients: { id: string; full_name: string } | null;
  session_objective_records: { objectives: { name: string } | null }[];
}

export async function listRecentSessionsForProfessional(professionalId: string, limit = 5): Promise<RecentSessionSummary[]> {
  const { data, error } = await supabase
    .from('sessions')
    .select('id, started_at, patients(id, full_name), session_objective_records(objectives(name))')
    .eq('professional_id', professionalId)
    .order('started_at', { ascending: false })
    .limit(limit);

  if (error) throw error;

  return (data as unknown as RecentSessionRow[]).map(row => ({
    id: row.id,
    patientId: row.patients?.id ?? '',
    patientName: row.patients?.full_name ?? '—',
    date: formatRelativeOrDate(row.started_at),
    programs: row.session_objective_records.map(r => r.objectives?.name).filter((n): n is string => Boolean(n)).join(', ') || '—',
  }));
}
