/**
 * Arquivo: audit.ts
 *
 * Objetivo:
 * Registrar e ler a trilha de auditoria de ações relevantes sobre dados
 * de pacientes (audit_log).
 *
 * Responsabilidades:
 * - registrar um evento de auditoria (quem fez o quê, sobre qual registro);
 * - listar o histórico para a aba "Histórico de alterações" (Configurações).
 *
 * Principais funções:
 * - logEvent()
 * - listAuditLog()
 *
 * Nota de acesso: audit_log só permite select para admin/supervisor (ver
 * policy audit_log_select_staff na migration de RLS) — um(a) aplicador(a) nunca
 * alcança esta tela porque "Configurações" já é oculto para o papel dele
 * em Nav.tsx. O insert só é permitido com actor_id = auth.uid(), então
 * logEvent() sempre grava em nome de quem está logado, nunca de terceiros.
 *
 * Links:
 * - ver supabase/migrations/20260909100500_create_audit_log.sql
 * - ver supabase/migrations/20260909100600_enable_row_level_security.sql#audit_log_select_staff
 * - chamado por src/views/Patients.tsx, PatientProfile.tsx, NewSession.tsx,
 *   Objectives.tsx, Supervision.tsx e Reports.tsx a cada mutação relevante
 * - lido por src/views/Settings.tsx (aba "Histórico de alterações")
 * - complementar à trilha automática do banco (audit_trail, gravada por
 *   triggers, independente deste arquivo) — ver docs/AUDITORIA.md
 */

import { supabase } from '../lib/supabase';

export async function logEvent(
  actorId: string,
  clinicId: string,
  action: string,
  entityType: string,
  entityId?: string | null,
  metadata?: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabase.from('audit_log').insert({
    actor_id: actorId,
    clinic_id: clinicId,
    action,
    entity_type: entityType,
    entity_id: entityId ?? null,
    metadata: metadata ?? null,
  });

  // Auditoria é best-effort: uma falha aqui não deve impedir a ação
  // principal do usuário (o registro do paciente/atendimento já foi salvo).
  if (error) console.error('Falha ao registrar evento de auditoria:', error.message);
}

export interface AuditLogEntry {
  id: number;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string | null;
  occurredAt: string;
  metadata: Record<string, unknown> | null;
}

interface AuditLogRow {
  id: number;
  action: string;
  entity_type: string;
  entity_id: string | null;
  occurred_at: string;
  metadata: Record<string, unknown> | null;
  actor: { full_name: string } | null;
}

export async function listAuditLog(limit = 100): Promise<AuditLogEntry[]> {
  const { data, error } = await supabase
    .from('audit_log')
    .select('id, action, entity_type, entity_id, occurred_at, metadata, actor:profiles(full_name)')
    .order('occurred_at', { ascending: false })
    .limit(limit);

  if (error) throw error;

  return (data as unknown as AuditLogRow[]).map(row => ({
    id: row.id,
    actorName: row.actor?.full_name ?? 'Sistema',
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    occurredAt: row.occurred_at,
    metadata: row.metadata,
  }));
}
