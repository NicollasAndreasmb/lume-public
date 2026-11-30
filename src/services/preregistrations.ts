/**
 * Arquivo: preregistrations.ts
 *
 * Objetivo:
 * Centralizar a triagem (pré-cadastro) de um paciente novo, anterior ao
 * cadastro completo em `patients`, e o checklist fixo de admissão gerado
 * automaticamente para cada pré-cadastro.
 *
 * Responsabilidades:
 * - listar/criar pré-cadastros (restrito a admin/supervisor pela RLS);
 * - listar as 4 tarefas fixas do checklist de um pré-cadastro, atribuir
 *   responsável/prazo e marcar como concluída;
 * - descartar um pré-cadastro (mudança de status, nunca exclusão);
 * - marcar um pré-cadastro como convertido depois que o cadastro completo
 *   (patients, via src/services/patients.ts#createPatient) for criado —
 *   esta função nunca cria o paciente ela mesma, só registra o vínculo.
 *
 * Principais funções:
 * - listPreregistrations()
 * - createPreregistration()
 * - listTasksForPreregistration()
 * - updateTask()
 * - discardPreregistration()
 * - markConverted()
 *
 * Links:
 * - ver supabase/migrations/20260912100000_create_patient_preregistrations.sql
 *   (schema, trigger do checklist fixo e RLS)
 * - ver src/services/patients.ts#createPatient (cria o cadastro completo na conversão)
 * - ver src/views/Patients.tsx (único consumidor)
 */

import { supabase } from '../lib/supabase';
import { cleanText, cleanTextOrNull } from '../lib/sanitize';

export type PreregistrationStatus = 'em-triagem' | 'convertido' | 'descartado';
export type TaskType = 'confirmar_dados' | 'agendar_avaliacao' | 'realizar_anamnese' | 'definir_aplicador';
export type TaskStatus = 'pendente' | 'concluido';

export const TASK_LABELS: Record<TaskType, string> = {
  confirmar_dados: 'Confirmar dados com a família',
  agendar_avaliacao: 'Agendar avaliação inicial',
  realizar_anamnese: 'Realizar anamnese',
  definir_aplicador: 'Definir aplicador(a) responsável',
};

export interface Preregistration {
  id: string;
  fullName: string;
  guardianName: string;
  guardianContact: string;
  referralReason: string;
  notes: string;
  status: PreregistrationStatus;
  convertedPatientId: string | null;
  createdAt: string;
  pendingTasksCount: number;
  totalTasksCount: number;
}

interface PreregistrationRow {
  id: string;
  full_name: string;
  guardian_name: string;
  guardian_contact: string | null;
  referral_reason: string | null;
  notes: string | null;
  status: PreregistrationStatus;
  converted_patient_id: string | null;
  created_at: string;
  preregistration_tasks: { status: TaskStatus }[];
}

export async function listPreregistrations(): Promise<Preregistration[]> {
  const { data, error } = await supabase
    .from('patient_preregistrations')
    .select('id, full_name, guardian_name, guardian_contact, referral_reason, notes, status, converted_patient_id, created_at, preregistration_tasks(status)')
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data as unknown as PreregistrationRow[]).map(row => ({
    id: row.id,
    fullName: row.full_name,
    guardianName: row.guardian_name,
    guardianContact: row.guardian_contact ?? '',
    referralReason: row.referral_reason ?? '',
    notes: row.notes ?? '',
    status: row.status,
    convertedPatientId: row.converted_patient_id,
    createdAt: row.created_at,
    pendingTasksCount: row.preregistration_tasks.filter(t => t.status === 'pendente').length,
    totalTasksCount: row.preregistration_tasks.length,
  }));
}

export interface NewPreregistrationInput {
  clinicId: string;
  fullName: string;
  guardianName: string;
  guardianContact: string;
  referralReason: string;
}

export async function createPreregistration(input: NewPreregistrationInput, createdBy: string): Promise<void> {
  const { error } = await supabase.from('patient_preregistrations').insert({
    clinic_id: input.clinicId,
    full_name: cleanText(input.fullName, 200),
    guardian_name: cleanText(input.guardianName, 200),
    guardian_contact: cleanTextOrNull(input.guardianContact, 200),
    referral_reason: cleanTextOrNull(input.referralReason, 2000),
    created_by: createdBy,
  });

  if (error) throw error;
}

export async function discardPreregistration(id: string): Promise<void> {
  const { error } = await supabase.from('patient_preregistrations').update({ status: 'descartado' }).eq('id', id);
  if (error) throw error;
}

export async function markConverted(id: string, patientId: string): Promise<void> {
  const { error } = await supabase
    .from('patient_preregistrations')
    .update({ status: 'convertido', converted_patient_id: patientId })
    .eq('id', id);

  if (error) throw error;
}

export interface PreregistrationTask {
  id: string;
  taskType: TaskType;
  status: TaskStatus;
  assignedTo: string | null;
  assignedToName: string;
  dueDate: string | null;
}

interface TaskRow {
  id: string;
  task_type: TaskType;
  status: TaskStatus;
  assigned_to: string | null;
  due_date: string | null;
  assignee: { full_name: string } | null;
}

export async function listTasksForPreregistration(preregistrationId: string): Promise<PreregistrationTask[]> {
  const { data, error } = await supabase
    .from('preregistration_tasks')
    .select('id, task_type, status, assigned_to, due_date, assignee:profiles!preregistration_tasks_assigned_to_fkey(full_name)')
    .eq('preregistration_id', preregistrationId)
    .order('created_at');

  if (error) throw error;

  return (data as unknown as TaskRow[]).map(row => ({
    id: row.id,
    taskType: row.task_type,
    status: row.status,
    assignedTo: row.assigned_to,
    assignedToName: row.assignee?.full_name ?? '',
    dueDate: row.due_date,
  }));
}

export interface UpdateTaskInput {
  assignedTo?: string | null;
  dueDate?: string | null;
  status?: TaskStatus;
  completedBy?: string;
}

export async function updateTask(taskId: string, input: UpdateTaskInput): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (input.assignedTo !== undefined) payload.assigned_to = input.assignedTo;
  if (input.dueDate !== undefined) payload.due_date = input.dueDate;
  if (input.status !== undefined) {
    payload.status = input.status;
    payload.completed_at = input.status === 'concluido' ? new Date().toISOString() : null;
    payload.completed_by = input.status === 'concluido' ? (input.completedBy ?? null) : null;
  }

  const { error } = await supabase.from('preregistration_tasks').update(payload).eq('id', taskId);
  if (error) throw error;
}
