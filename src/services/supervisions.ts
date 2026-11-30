/**
 * Arquivo: supervisions.ts
 *
 * Objetivo:
 * Centralizar a leitura e o registro de supervisões clínicas.
 *
 * Responsabilidades:
 * - listar aplicadores(as) e seus pacientes vinculados;
 * - listar as supervisões já registradas para um(a) aplicador(a);
 * - registrar uma nova supervisão.
 *
 * Principais funções:
 * - listAplicadoresWithPatients()
 * - listSupervisionsForProfessional()
 * - createSupervision()
 *
 * Nota de RLS: a tabela supervisions só aceita insert de admin/supervisor
 * (ver migration 20260909100600). A tela deve restringir "Registrar
 * supervisão" a esses papéis; um(a) aplicador(a) autenticado(a) só enxerga a si
 * mesmo em listAplicadoresWithPatients(), pois profiles é restrito por RLS.
 *
 * Links:
 * - ver supabase/migrations/20260909100400_create_supervision_and_reports.sql
 * - ver supabase/migrations/20260909100600_enable_row_level_security.sql#supervisions_manage_staff
 * - ver src/views/Supervision.tsx (único consumidor)
 */

import { supabase } from '../lib/supabase';
import type { PatientStatus } from '../types';
import { cleanTextOrNull } from '../lib/sanitize';

export interface AplicadorPatientSummary {
  id: string;
  name: string;
  status: PatientStatus;
}

export interface AplicadorWithPatients {
  id: string;
  fullName: string;
  patients: AplicadorPatientSummary[];
}

interface AplicadorRow {
  id: string;
  full_name: string;
  patients: { id: string; full_name: string; status: PatientStatus }[];
}

export async function listAplicadoresWithPatients(): Promise<AplicadorWithPatients[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, patients:patients!primary_aplicador_id(id, full_name, status)')
    .eq('role', 'aplicador')
    .order('full_name');

  if (error) throw error;

  return (data as unknown as AplicadorRow[]).map(row => ({
    id: row.id,
    fullName: row.full_name,
    patients: row.patients.map(p => ({ id: p.id, name: p.full_name, status: p.status })),
  }));
}

export interface SupervisionRecord {
  id: string;
  professionalId: string;
  supervisorId: string;
  supervisorName: string;
  occurredOn: string;
  notes: string | null;
  nextSupervisionOn: string | null;
}

interface SupervisionRow {
  id: string;
  professional_id: string;
  supervisor_id: string;
  occurred_on: string;
  notes: string | null;
  next_supervision_on: string | null;
  supervisor: { full_name: string } | null;
}

export async function listSupervisionsForProfessional(professionalId: string): Promise<SupervisionRecord[]> {
  const { data, error } = await supabase
    .from('supervisions')
    .select(
      `id, professional_id, supervisor_id, occurred_on, notes, next_supervision_on,
       supervisor:profiles!supervisions_supervisor_id_fkey(full_name)`,
    )
    .eq('professional_id', professionalId)
    .order('occurred_on', { ascending: false });

  if (error) throw error;

  return (data as unknown as SupervisionRow[]).map(row => ({
    id: row.id,
    professionalId: row.professional_id,
    supervisorId: row.supervisor_id,
    supervisorName: row.supervisor?.full_name ?? '—',
    occurredOn: row.occurred_on,
    notes: row.notes,
    nextSupervisionOn: row.next_supervision_on,
  }));
}

export interface NewSupervisionInput {
  clinicId: string;
  professionalId: string;
  supervisorId: string;
  occurredOn: string;
  notes: string;
  nextSupervisionOn: string;
}

export async function createSupervision(input: NewSupervisionInput): Promise<void> {
  const { error } = await supabase.from('supervisions').insert({
    clinic_id: input.clinicId,
    professional_id: input.professionalId,
    supervisor_id: input.supervisorId,
    occurred_on: input.occurredOn,
    notes: cleanTextOrNull(input.notes, 4000),
    next_supervision_on: input.nextSupervisionOn || null,
  });

  if (error) throw error;
}
