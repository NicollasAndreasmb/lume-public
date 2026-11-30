/**
 * Arquivo: patients.ts
 *
 * Objetivo:
 * Centralizar as operações de leitura e cadastro de pacientes.
 *
 * Responsabilidades:
 * - listar pacientes (com aplicador(a) responsável e total de atendimentos);
 * - buscar um paciente por id;
 * - cadastrar um novo paciente;
 * - listar aplicadores(as) disponíveis para vínculo com o paciente.
 *
 * Principais funções:
 * - listPatients()
 * - getPatientById()
 * - createPatient()
 * - getPatientEditData()
 * - updatePatient()
 * - listAplicadores()
 * - getPatientProfileNotes() / updatePatientProfileNotes()
 *
 * Nota: profile_notes (perfil do aluno) e anamnesis são texto livre — ver
 * migration 20260911190000 sobre por que não têm estrutura fixa. Ficam de
 * fora de PATIENT_SELECT/listPatients() de propósito (podem ser grandes e
 * não são usados nas listagens) — só getPatientProfileNotes() os lê.
 *
 * Nota sobre "evolution": o indicador de tendência (seta ↑/→/↓) ainda não
 * tem fórmula validada com a clínica (ver seção de indicadores do escopo).
 * Por isso todo paciente real é retornado com evolution: 'pending' — a
 * seta neutra "○" já existente na interface — até essa métrica ser definida.
 *
 * Links:
 * - ver supabase/migrations/20260909100100_create_patients.sql (schema e
 *   comentário sobre guardian_name/archived_at)
 * - ver supabase/migrations/20260910120000_add_data_integrity_checks.sql
 *   (constraints de nome não-vazio e data de nascimento não-futura)
 * - ver src/views/Patients.tsx e src/views/PatientProfile.tsx (consumidores)
 */

import { supabase } from '../lib/supabase';
import type { Patient, PatientStatus } from '../types';
import { ageFromBirthDate, formatMonthYear, formatRelativeOrDate, initialsOf } from '../lib/format';
import { cleanText, cleanTextOrNull } from '../lib/sanitize';

interface PatientRow {
  id: string;
  full_name: string;
  birth_date: string;
  aba_level: string | null;
  status: PatientStatus;
  guardian_name: string;
  start_date: string;
  primary_aplicador: { full_name: string } | null;
  sessions: { started_at: string }[];
}

const PATIENT_SELECT =
  'id, full_name, birth_date, aba_level, status, guardian_name, start_date, primary_aplicador:profiles(full_name), sessions(started_at)';

function mapPatientRow(row: PatientRow): Patient {
  const aplicadorName = row.primary_aplicador?.full_name ?? 'Não atribuído';
  const sessionDates = row.sessions.map(s => s.started_at).sort();
  const lastSessionDate = sessionDates[sessionDates.length - 1] ?? null;

  return {
    id: row.id,
    name: row.full_name,
    initials: initialsOf(row.full_name),
    age: ageFromBirthDate(row.birth_date),
    level: row.aba_level ?? 'Não informado',
    aplicador: aplicadorName,
    aplicadorInitials: initialsOf(aplicadorName),
    guardian: row.guardian_name,
    status: row.status,
    lastSession: formatRelativeOrDate(lastSessionDate),
    startDate: formatMonthYear(row.start_date),
    evolution: 'pending',
    sessionsTotal: row.sessions.length,
  };
}

export async function listPatients(): Promise<Patient[]> {
  const { data, error } = await supabase
    .from('patients')
    .select(PATIENT_SELECT)
    .is('archived_at', null)
    .order('full_name');

  if (error) throw error;
  return (data as unknown as PatientRow[]).map(mapPatientRow);
}

export async function getPatientById(id: string): Promise<Patient | null> {
  const { data, error } = await supabase.from('patients').select(PATIENT_SELECT).eq('id', id).maybeSingle();

  if (error) throw error;
  return data ? mapPatientRow(data as unknown as PatientRow) : null;
}

export interface NewPatientInput {
  clinicId: string;
  fullName: string;
  birthDate: string;
  abaLevel: string;
  guardianName: string;
  primaryAplicadorId: string;
  startDate: string;
  profileNotes?: string;
  anamnesis?: string;
}

export async function createPatient(input: NewPatientInput): Promise<Patient> {
  const { data, error } = await supabase
    .from('patients')
    .insert({
      clinic_id: input.clinicId,
      full_name: cleanText(input.fullName, 200),
      birth_date: input.birthDate,
      aba_level: cleanTextOrNull(input.abaLevel ?? '', 100),
      guardian_name: cleanText(input.guardianName, 200),
      primary_aplicador_id: input.primaryAplicadorId,
      start_date: input.startDate,
      profile_notes: cleanTextOrNull(input.profileNotes ?? ''),
      anamnesis: cleanTextOrNull(input.anamnesis ?? ''),
    })
    .select(PATIENT_SELECT)
    .single();

  if (error) throw error;
  return mapPatientRow(data as unknown as PatientRow);
}

export interface PatientEditData {
  id: string;
  fullName: string;
  birthDate: string;
  abaLevel: string;
  guardianName: string;
  primaryAplicadorId: string;
  status: PatientStatus;
}

export async function getPatientEditData(id: string): Promise<PatientEditData> {
  const { data, error } = await supabase
    .from('patients')
    .select('id, full_name, birth_date, aba_level, guardian_name, primary_aplicador_id, status')
    .eq('id', id)
    .single();

  if (error) throw error;

  return {
    id: data.id,
    fullName: data.full_name,
    birthDate: data.birth_date,
    abaLevel: data.aba_level ?? '',
    guardianName: data.guardian_name,
    primaryAplicadorId: data.primary_aplicador_id,
    status: data.status,
  };
}

export interface UpdatePatientInput {
  fullName: string;
  birthDate: string;
  abaLevel: string;
  guardianName: string;
  primaryAplicadorId: string;
  status: PatientStatus;
}

export async function updatePatient(id: string, input: UpdatePatientInput): Promise<Patient> {
  const { data, error } = await supabase
    .from('patients')
    .update({
      full_name: cleanText(input.fullName, 200),
      birth_date: input.birthDate,
      aba_level: cleanTextOrNull(input.abaLevel ?? '', 100),
      guardian_name: cleanText(input.guardianName, 200),
      primary_aplicador_id: input.primaryAplicadorId,
      status: input.status,
    })
    .eq('id', id)
    .select(PATIENT_SELECT)
    .single();

  if (error) throw error;
  return mapPatientRow(data as unknown as PatientRow);
}

export interface AplicadorOption {
  id: string;
  fullName: string;
}

export async function listAplicadores(): Promise<AplicadorOption[]> {
  const { data, error } = await supabase.from('profiles').select('id, full_name').eq('role', 'aplicador').order('full_name');

  if (error) throw error;
  return data.map(row => ({ id: row.id, fullName: row.full_name }));
}

export interface PatientProfileNotes {
  profileNotes: string;
  anamnesis: string;
}

export async function getPatientProfileNotes(id: string): Promise<PatientProfileNotes> {
  const { data, error } = await supabase.from('patients').select('profile_notes, anamnesis').eq('id', id).single();

  if (error) throw error;
  return { profileNotes: data.profile_notes ?? '', anamnesis: data.anamnesis ?? '' };
}

export async function updatePatientProfileNotes(id: string, input: PatientProfileNotes): Promise<void> {
  const { error } = await supabase
    .from('patients')
    .update({ profile_notes: cleanTextOrNull(input.profileNotes), anamnesis: cleanTextOrNull(input.anamnesis) })
    .eq('id', id);

  if (error) throw error;
}
