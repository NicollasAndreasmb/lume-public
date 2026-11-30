/**
 * Arquivo: types.ts
 *
 * Objetivo:
 * Tipos de domínio compartilhados entre views e services.
 *
 * Responsabilidades:
 * - tipar as telas (View), entidades já consumidas por telas (Patient,
 *   SessionRecord, Objective, Activity, PatientAssessment) e entidades
 *   criadas na fundação do projeto para acompanhar o schema do banco, mesmo
 *   sem tela própria ainda (Profile, InterventionPlan, Supervision, Report,
 *   AuditEvent).
 *
 * Links:
 * - ver supabase/migrations/ (schema real por trás de cada entidade)
 * - ver src/services/*.ts (funções que mapeiam linhas do banco para estes tipos)
 */

export type View =
  | 'home'
  | 'patients'
  | 'patient-profile'
  | 'new-session'
  | 'objectives'
  | 'agenda'
  | 'supervision'
  | 'reports'
  | 'settings';

export type PatientStatus = 'ativo' | 'pausado' | 'inativo';
export type Evolution = 'up' | 'neutral' | 'down' | 'pending';

export interface Patient {
  id: string;
  name: string;
  initials: string;
  age: number;
  level: string;
  aplicador: string;
  aplicadorInitials: string;
  guardian: string;
  status: PatientStatus;
  lastSession: string;
  startDate: string;
  evolution: Evolution;
  sessionsTotal: number;
  pendingRecord?: boolean;
}

export interface SessionRecord {
  id: string;
  date: string;
  aplicador: string;
  duration: number;
  programs: string[];
  notes: string;
  pending?: boolean;
}

export interface Objective {
  id: string;
  name: string;
  program: string;
  status: 'em-andamento' | 'adquirido' | 'introduzido' | 'em-espera';
  recentScores: number[];
  lastSession: string;
  target: number;
}

export interface Activity {
  id: string;
  patientId: string;
  objectiveId: string | null;
  objectiveName: string | null;
  programName: string | null;
  name: string;
  description: string;
  attachmentId: string | null;
  attachmentStoragePath: string | null;
  attachmentFileName: string | null;
  source: 'manual' | 'importada';
  createdByName: string;
  createdAt: string;
}

export interface PatientAssessment {
  id: string;
  patientId: string;
  assessmentType: string;
  domain: string | null;
  assessmentDate: string;
  score: number | null;
  maxScore: number | null;
  level: string | null;
  notes: string | null;
  createdByName: string;
  createdAt: string;
}

// Entidades abaixo ainda não têm view própria — foram criadas na Etapa de
// Fundação para acompanhar o schema do banco (ver supabase/migrations) e
// serão consumidas conforme as próximas etapas do plano avançam.

export type UserRole = 'admin' | 'supervisor' | 'aplicador';

export interface Profile {
  id: string;
  fullName: string;
  role: UserRole;
  clinicId: string;
  clinicSlug: string;
  clinicName: string;
}

export interface InterventionPlan {
  id: string;
  patientId: string;
  title: string;
  status: 'ativo' | 'concluido' | 'suspenso';
  startedAt: string;
  notes?: string;
}

export interface Supervision {
  id: string;
  professionalId: string;
  supervisorId: string;
  occurredOn: string;
  notes?: string;
  nextSupervisionOn?: string;
}

export interface Report {
  id: string;
  patientId: string;
  periodStart: string;
  periodEnd: string;
  analysis?: string;
  generatedBy: string;
  createdAt: string;
}

export interface AuditEvent {
  id: number;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  occurredAt: string;
  metadata?: Record<string, unknown>;
}
