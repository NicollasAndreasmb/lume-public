/**
 * Arquivo: appointments.ts
 *
 * Objetivo:
 * Centralizar a leitura e a organização da agenda de atendimentos
 * (agendamentos futuros) — distinta de src/services/sessions.ts, que
 * registra o que já foi realizado.
 *
 * Responsabilidades:
 * - listar agendamentos num intervalo de datas (RLS já restringe
 *   o(a) aplicador(a) ao que lhe diz respeito);
 * - criar, reagendar e mudar o status de um agendamento (restrito a
 *   admin/supervisor pela policy de INSERT/UPDATE — ver migration).
 *
 * Principais funções:
 * - listAppointments()
 * - createAppointment()
 * - updateAppointment()
 *
 * Links:
 * - ver supabase/migrations/20260911150000_create_appointments.sql (schema e RLS)
 * - ver src/services/sessions.ts (registro do atendimento já realizado)
 * - ver src/views/Agenda.tsx (único consumidor)
 */

import { supabase } from '../lib/supabase';
import { cleanTextOrNull } from '../lib/sanitize';

export type AppointmentStatus = 'agendado' | 'concluido' | 'cancelado' | 'falta';

export interface AppointmentSummary {
  id: string;
  patientId: string;
  patientName: string;
  professionalId: string;
  professionalName: string;
  scheduledAt: string;
  durationMinutes: number;
  location: string;
  status: AppointmentStatus;
  notes: string | null;
}

interface AppointmentRow {
  id: string;
  patient_id: string;
  professional_id: string;
  scheduled_at: string;
  duration_minutes: number;
  location: string;
  status: AppointmentStatus;
  notes: string | null;
  patients: { full_name: string } | null;
  professional: { full_name: string } | null;
}

const APPOINTMENT_SELECT =
  'id, patient_id, professional_id, scheduled_at, duration_minutes, location, status, notes, patients(full_name), professional:profiles!appointments_professional_id_fkey(full_name)';

function mapAppointmentRow(row: AppointmentRow): AppointmentSummary {
  return {
    id: row.id,
    patientId: row.patient_id,
    patientName: row.patients?.full_name ?? '—',
    professionalId: row.professional_id,
    professionalName: row.professional?.full_name ?? '—',
    scheduledAt: row.scheduled_at,
    durationMinutes: row.duration_minutes,
    location: row.location,
    status: row.status,
    notes: row.notes,
  };
}

export interface ListAppointmentsFilter {
  from: string;
  to: string;
  professionalId?: string;
}

/** `from`/`to` são timestamps ISO — intervalo tratado como [from, to). */
export async function listAppointments(filter: ListAppointmentsFilter): Promise<AppointmentSummary[]> {
  let query = supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT)
    .gte('scheduled_at', filter.from)
    .lt('scheduled_at', filter.to)
    .order('scheduled_at');

  if (filter.professionalId) {
    query = query.eq('professional_id', filter.professionalId);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data as unknown as AppointmentRow[]).map(mapAppointmentRow);
}

export interface NewAppointmentInput {
  clinicId: string;
  patientId: string;
  professionalId: string;
  scheduledAt: string;
  durationMinutes: number;
  location: string;
  notes: string;
}

export async function createAppointment(input: NewAppointmentInput, createdBy: string): Promise<void> {
  const { error } = await supabase.from('appointments').insert({
    clinic_id: input.clinicId,
    patient_id: input.patientId,
    professional_id: input.professionalId,
    scheduled_at: input.scheduledAt,
    duration_minutes: input.durationMinutes,
    location: input.location,
    notes: cleanTextOrNull(input.notes, 2000),
    created_by: createdBy,
  });

  if (error) throw error;
}

export interface UpdateAppointmentInput {
  scheduledAt: string;
  durationMinutes: number;
  location: string;
  notes: string;
}

export async function updateAppointment(id: string, input: UpdateAppointmentInput): Promise<void> {
  const { error } = await supabase
    .from('appointments')
    .update({
      scheduled_at: input.scheduledAt,
      duration_minutes: input.durationMinutes,
      location: input.location,
      notes: cleanTextOrNull(input.notes, 2000),
    })
    .eq('id', id);

  if (error) throw error;
}

export async function updateAppointmentStatus(id: string, status: AppointmentStatus): Promise<void> {
  const { error } = await supabase.from('appointments').update({ status }).eq('id', id);
  if (error) throw error;
}
