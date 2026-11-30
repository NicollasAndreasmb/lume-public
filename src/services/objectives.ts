/**
 * Arquivo: objectives.ts
 *
 * Objetivo:
 * Centralizar a leitura e o cadastro de objetivos terapêuticos.
 *
 * Responsabilidades:
 * - listar os objetivos ativos (não "em espera") de um paciente, com o
 *   histórico recente de desempenho por sessão — usada onde faz sentido
 *   trabalhar só objetivos já iniciados (NewSession.tsx);
 * - listar TODOS os objetivos de um paciente, "em espera" incluído — usada
 *   onde a tela precisa das quatro categorias (PatientProfile.tsx);
 * - listar os objetivos de todos os pacientes visíveis ao usuário (RLS
 *   restringe aplicadores(as) aos próprios pacientes);
 * - cadastrar um novo objetivo, criando um plano de intervenção "ativo"
 *   para o paciente quando ainda não existir um;
 * - listar os nomes de programa já usados por um paciente (sugestão no
 *   cadastro de objetivo, sem forçar um catálogo fixo de programas);
 * - editar (inclusive só o status, para ativar/desativar) e excluir objetivos.
 *
 * Principais funções:
 * - listActiveObjectivesForPatient()
 * - listObjectivesForPatient()
 * - listAllObjectives()
 * - listProgramNamesForPatient()
 * - createObjectiveForPatient()
 * - updateObjective()
 * - deleteObjective()
 *
 * Nota: os "recentScores" vêm de session_objective_records.score (escala
 * 0-10, ver nota de "A VALIDAR" na migration de sessions) convertidos para
 * percentual (score * 10) apenas para exibição, mantendo a mesma escala
 * 0-100 já usada nas telas.
 *
 * Links:
 * - ver supabase/migrations/20260909100200_create_intervention_plans.sql
 * - ver supabase/migrations/20260909100300_create_sessions.sql (nota "A
 *   VALIDAR" sobre a escala 0-10 de session_objective_records.score)
 * - ver supabase/migrations/20260910120000_add_data_integrity_checks.sql
 *   (constraint de target_value entre 0 e 100)
 * - ver src/views/Objectives.tsx e src/views/PatientProfile.tsx (consumidores)
 */

import { supabase } from '../lib/supabase';
import type { Objective } from '../types';
import { formatRelativeOrDate } from '../lib/format';
import { cleanText } from '../lib/sanitize';

interface ObjectiveRow {
  id: string;
  name: string;
  program_name: string;
  status: Objective['status'];
  target_value: number;
  session_objective_records: { score: number; sessions: { started_at: string } }[];
}

function mapObjectiveRow(row: ObjectiveRow): Objective {
  const history = [...row.session_objective_records].sort(
    (a, b) => new Date(a.sessions.started_at).getTime() - new Date(b.sessions.started_at).getTime(),
  );
  const lastEntry = history[history.length - 1];

  return {
    id: row.id,
    name: row.name,
    program: row.program_name,
    status: row.status,
    recentScores: history.map(h => h.score * 10),
    lastSession: lastEntry ? formatRelativeOrDate(lastEntry.sessions.started_at) : '—',
    target: row.target_value,
  };
}

export async function listActiveObjectivesForPatient(patientId: string): Promise<Objective[]> {
  const { data, error } = await supabase
    .from('objectives')
    .select(
      `id, name, program_name, status, target_value,
       session_objective_records(score, sessions(started_at)),
       intervention_plans!inner(patient_id)`,
    )
    .eq('intervention_plans.patient_id', patientId)
    .neq('status', 'em-espera')
    .order('created_at');

  if (error) throw error;
  return (data as unknown as ObjectiveRow[]).map(mapObjectiveRow);
}

/**
 * Todos os objetivos do paciente, incluindo os "em espera" — diferente de
 * listActiveObjectivesForPatient() (que exclui "em espera" porque é usada
 * no passo 2 de NewSession.tsx, onde só faz sentido escolher objetivos já
 * iniciados). Usada por PatientProfile.tsx, cuja aba "Objetivos" precisa
 * exibir as quatro categorias, "Em espera" incluída.
 */
export async function listObjectivesForPatient(patientId: string): Promise<Objective[]> {
  const { data, error } = await supabase
    .from('objectives')
    .select(
      `id, name, program_name, status, target_value,
       session_objective_records(score, sessions(started_at)),
       intervention_plans!inner(patient_id)`,
    )
    .eq('intervention_plans.patient_id', patientId)
    .order('created_at');

  if (error) throw error;
  return (data as unknown as ObjectiveRow[]).map(mapObjectiveRow);
}

export interface ObjectiveWithPatient extends Objective {
  patientId: string;
  patientName: string;
}

interface ObjectiveRowWithPatient extends ObjectiveRow {
  intervention_plans: { patient_id: string; patients: { full_name: string } | null };
}

export async function listAllObjectives(): Promise<ObjectiveWithPatient[]> {
  const { data, error } = await supabase
    .from('objectives')
    .select(
      `id, name, program_name, status, target_value,
       session_objective_records(score, sessions(started_at)),
       intervention_plans!inner(patient_id, patients(full_name))`,
    )
    .order('created_at');

  if (error) throw error;

  return (data as unknown as ObjectiveRowWithPatient[]).map(row => ({
    ...mapObjectiveRow(row),
    patientId: row.intervention_plans.patient_id,
    patientName: row.intervention_plans.patients?.full_name ?? '—',
  }));
}

/**
 * Nomes de programa já usados em objetivos deste paciente, sem repetição —
 * alimenta a sugestão de "programas já trabalhados" no cadastro de novo
 * objetivo (Objectives.tsx), sem impedir que um programa novo seja digitado
 * livremente. Não é um catálogo de programas próprio — program_name
 * continua texto livre por objetivo; isso só lê os valores já usados.
 */
export async function listProgramNamesForPatient(patientId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('objectives')
    .select('program_name, intervention_plans!inner(patient_id)')
    .eq('intervention_plans.patient_id', patientId);

  if (error) throw error;

  const names = new Set((data as unknown as { program_name: string }[]).map(row => row.program_name));
  return [...names].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export interface NewObjectiveInput {
  patientId: string;
  name: string;
  programName: string;
  status: Objective['status'];
  targetValue: number;
}

export async function createObjectiveForPatient(input: NewObjectiveInput): Promise<Objective & { patientId: string }> {
  const { data: existingPlan, error: planLookupError } = await supabase
    .from('intervention_plans')
    .select('id')
    .eq('patient_id', input.patientId)
    .eq('status', 'ativo')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (planLookupError) throw planLookupError;

  let planId = existingPlan?.id as string | undefined;

  if (!planId) {
    const { data: newPlan, error: planError } = await supabase
      .from('intervention_plans')
      .insert({ patient_id: input.patientId, title: 'Plano de intervenção' })
      .select('id')
      .single();

    if (planError) throw planError;
    planId = newPlan.id;
  }

  const { data, error } = await supabase
    .from('objectives')
    .insert({
      intervention_plan_id: planId,
      name: cleanText(input.name, 200),
      program_name: cleanText(input.programName, 200),
      status: input.status,
      target_value: input.targetValue,
    })
    .select('id, name, program_name, status, target_value')
    .single();

  if (error) throw error;

  return {
    id: data.id,
    name: data.name,
    program: data.program_name,
    status: data.status,
    recentScores: [],
    lastSession: '—',
    target: data.target_value,
    patientId: input.patientId,
  };
}

export interface NewObjectiveForPatientsInput {
  patientIds: string[];
  name: string;
  programName: string;
  status: Objective['status'];
  targetValue: number;
}

/**
 * Cadastra o mesmo objetivo (nome/programa/meta) para vários pacientes de
 * uma vez — cada paciente recebe uma linha própria e totalmente
 * independente em `objectives` (progresso/pontuação nunca são
 * compartilhados entre pacientes; ver decisão registrada na conversa que
 * pediu este recurso). Não é uma "vinculação" real a nível de banco — é só
 * conveniência para não repetir o cadastro manualmente várias vezes.
 * Falhas parciais (ex.: um paciente sem RLS de acesso) não interrompem os
 * demais — o chamador recebe os que deram certo e pode reportar o resto.
 */
export async function createObjectiveForPatients(
  input: NewObjectiveForPatientsInput,
): Promise<(Objective & { patientId: string })[]> {
  const results: (Objective & { patientId: string })[] = [];
  for (const patientId of input.patientIds) {
    const created = await createObjectiveForPatient({
      patientId,
      name: input.name,
      programName: input.programName,
      status: input.status,
      targetValue: input.targetValue,
    });
    results.push(created);
  }
  return results;
}

export interface ObjectiveChanges {
  name?: string;
  programName?: string;
  status?: Objective['status'];
  targetValue?: number;
}

/**
 * Atualiza só os campos informados — usada tanto pelos atalhos de
 * ativar/desativar (só `status`) quanto pela edição detalhada (todos os
 * campos) em Objectives.tsx. A RLS `objectives_access` (for all) restringe
 * a escrita aos mesmos usuários que já podem ler/excluir o objetivo.
 */
export async function updateObjective(id: string, changes: ObjectiveChanges): Promise<void> {
  const row: Record<string, string | number> = {};
  if (changes.name !== undefined) row.name = cleanText(changes.name, 200);
  if (changes.programName !== undefined) row.program_name = cleanText(changes.programName, 200);
  if (changes.status !== undefined) row.status = changes.status;
  if (changes.targetValue !== undefined) row.target_value = changes.targetValue;

  const { error } = await supabase.from('objectives').update(row).eq('id', id);
  if (error) throw error;
}

export async function deleteObjective(id: string): Promise<void> {
  const { error } = await supabase.from('objectives').delete().eq('id', id);
  if (error) throw error;
}
