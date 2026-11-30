/**
 * Arquivo: reports.ts
 *
 * Objetivo:
 * Gerar os dados de um relatório de evolução a partir dos atendimentos e
 * objetivos reais de um paciente, e persistir o relatório salvo.
 *
 * Responsabilidades:
 * - agregar, para um período, o total de atendimentos/horas e o
 *   desempenho por objetivo dentro daquele período;
 * - salvar o relatório (o texto de análise profissional — obrigatório,
 *   ver migration 20260911170000 — e o período) na tabela reports;
 * - listar os relatórios já salvos de um paciente (histórico consultável a
 *   partir do perfil do paciente — sem isso, um relatório salvo ficava
 *   irrecuperável pela UI, só existindo no banco).
 *
 * Principais funções:
 * - buildReportData()
 * - saveReport()
 * - listReportsForPatient()
 *
 * Nota: "Objetivos adquiridos" conta o status atual (não uma contagem
 * "adquiridos neste período"), pois não há no schema uma data confiável de
 * quando o status mudou para 'adquirido' — evita inventar uma métrica não
 * validada com a clínica (mesma cautela já aplicada a Patient.evolution).
 *
 * Links:
 * - ver supabase/migrations/20260909100400_create_supervision_and_reports.sql
 *   (comentário original sobre indicadores ainda não validados)
 * - ver src/lib/reportPdf.ts (gráfico combinado e geração do PDF real)
 * - ver src/views/Reports.tsx (único consumidor)
 */

import { supabase } from '../lib/supabase';
import type { Objective } from '../types';
import { cleanText } from '../lib/sanitize';
import { startOfLocalDayIso } from '../lib/format';

export interface ReportScorePoint {
  date: string;
  score: number;
}

export interface ReportObjective {
  id: string;
  name: string;
  program: string;
  status: Objective['status'];
  target: number;
  scoresInPeriod: number[];
  /** Mesmos pontos de scoresInPeriod, com a data de cada sessão — usado pelo
   * gráfico combinado (ver src/lib/reportPdf.ts), que precisa de um eixo de
   * tempo real, não só a ordem dos registros. */
  scorePoints: ReportScorePoint[];
}

export interface ReportData {
  sessionsCount: number;
  totalMinutes: number;
  activeObjectivesCount: number;
  acquiredObjectivesCount: number;
  objectives: ReportObjective[];
}

interface ReportObjectiveRow {
  id: string;
  name: string;
  program_name: string;
  status: Objective['status'];
  target_value: number;
  session_objective_records: { score: number; sessions: { started_at: string } }[];
}

/**
 * periodEndExclusive deve ser o dia seguinte ao último dia do período
 * (período tratado como [periodStart, periodEndExclusive)). Os dois são
 * datas "YYYY-MM-DD" do calendário LOCAL — convertidas para o instante da
 * meia-noite local antes de comparar com started_at (ver startOfLocalDayIso).
 */
export async function buildReportData(
  patientId: string,
  periodStart: string,
  periodEndExclusive: string,
): Promise<ReportData> {
  const startIso = startOfLocalDayIso(periodStart);
  const endIso = startOfLocalDayIso(periodEndExclusive);
  const inPeriod = (startedAt: string) => {
    const t = new Date(startedAt).getTime();
    return t >= new Date(startIso).getTime() && t < new Date(endIso).getTime();
  };

  const [sessionsResult, objectivesResult] = await Promise.all([
    supabase
      .from('sessions')
      .select('id, duration_minutes')
      .eq('patient_id', patientId)
      .gte('started_at', startIso)
      .lt('started_at', endIso),
    supabase
      .from('objectives')
      .select(
        `id, name, program_name, status, target_value,
         session_objective_records(score, sessions(started_at)),
         intervention_plans!inner(patient_id)`,
      )
      .eq('intervention_plans.patient_id', patientId)
      .neq('status', 'em-espera')
      .order('created_at'),
  ]);

  if (sessionsResult.error) throw sessionsResult.error;
  if (objectivesResult.error) throw objectivesResult.error;

  const rows = objectivesResult.data as unknown as ReportObjectiveRow[];

  const objectives: ReportObjective[] = rows.map(row => {
    const recordsInPeriod = row.session_objective_records
      .filter(r => inPeriod(r.sessions.started_at))
      .sort((a, b) => new Date(a.sessions.started_at).getTime() - new Date(b.sessions.started_at).getTime());

    return {
      id: row.id,
      name: row.name,
      program: row.program_name,
      status: row.status,
      target: row.target_value,
      scoresInPeriod: recordsInPeriod.map(r => r.score * 10),
      scorePoints: recordsInPeriod.map(r => ({ date: r.sessions.started_at, score: r.score * 10 })),
    };
  });

  return {
    sessionsCount: sessionsResult.data.length,
    totalMinutes: sessionsResult.data.reduce((sum, s) => sum + s.duration_minutes, 0),
    activeObjectivesCount: objectives.length,
    acquiredObjectivesCount: objectives.filter(o => o.status === 'adquirido').length,
    objectives,
  };
}

export interface NewReportInput {
  clinicId: string;
  patientId: string;
  periodStart: string;
  periodEnd: string;
  analysis: string;
  generatedBy: string;
}

export async function saveReport(input: NewReportInput): Promise<void> {
  const { error } = await supabase.from('reports').insert({
    clinic_id: input.clinicId,
    patient_id: input.patientId,
    period_start: input.periodStart,
    period_end: input.periodEnd,
    analysis: cleanText(input.analysis, 20000),
    generated_by: input.generatedBy,
  });

  if (error) throw error;
}

export interface SavedReport {
  id: string;
  periodStart: string;
  periodEnd: string;
  analysis: string | null;
  generatedByName: string;
  createdAt: string;
}

interface SavedReportRow {
  id: string;
  period_start: string;
  period_end: string;
  analysis: string | null;
  created_at: string;
  generated_by_profile: { full_name: string } | null;
}

export async function listReportsForPatient(patientId: string): Promise<SavedReport[]> {
  const { data, error } = await supabase
    .from('reports')
    .select('id, period_start, period_end, analysis, created_at, generated_by_profile:profiles!reports_generated_by_fkey(full_name)')
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data as unknown as SavedReportRow[]).map(row => ({
    id: row.id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    analysis: row.analysis,
    generatedByName: row.generated_by_profile?.full_name ?? 'Não informado',
    createdAt: row.created_at,
  }));
}
