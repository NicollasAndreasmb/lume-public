/**
 * Arquivo: users.ts
 *
 * Objetivo:
 * Centralizar a leitura e a gestão de usuários (equipe da clínica) para a
 * aba "Usuários" de Configurações.
 *
 * Responsabilidades:
 * - listar usuários com e-mail, papel e último acesso (aproximado pelo
 *   evento de auditoria "Login" mais recente do usuário);
 * - alterar o papel de um usuário (restrito a admin — mesma regra da
 *   policy profiles_manage_admin);
 * - convidar um novo usuário via Edge Function invite-user (só ela tem a
 *   service role necessária para criar a conta em auth.users).
 *
 * Principais funções:
 * - listUsers()
 * - updateUserRole()
 * - inviteUser()
 *
 * Links:
 * - ver supabase/functions/invite-user/index.ts (Edge Function chamada por inviteUser)
 * - ver supabase/migrations/20260910140000_add_profiles_email_and_clinic_settings.sql
 *   (coluna profiles.email usada aqui)
 * - ver src/views/Settings.tsx (aba "Usuários")
 */

import { supabase } from '../lib/supabase';
import type { UserRole } from '../types';
import { formatRelativeOrDate } from '../lib/format';

export interface UserRow {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  lastAccess: string;
}

export async function listUsers(): Promise<UserRow[]> {
  const [profilesResult, loginsResult] = await Promise.all([
    supabase.from('profiles').select('id, full_name, email, role').order('full_name'),
    supabase.from('audit_log').select('actor_id, occurred_at').eq('action', 'Login').order('occurred_at', { ascending: false }),
  ]);

  if (profilesResult.error) throw profilesResult.error;
  if (loginsResult.error) throw loginsResult.error;

  const lastLoginByActor = new Map<string, string>();
  for (const row of loginsResult.data) {
    if (row.actor_id && !lastLoginByActor.has(row.actor_id)) {
      lastLoginByActor.set(row.actor_id, row.occurred_at);
    }
  }

  return profilesResult.data.map(p => ({
    id: p.id,
    fullName: p.full_name,
    email: p.email,
    role: p.role,
    lastAccess: formatRelativeOrDate(lastLoginByActor.get(p.id) ?? null),
  }));
}

export async function updateUserRole(id: string, role: UserRole): Promise<void> {
  const { error } = await supabase.from('profiles').update({ role }).eq('id', id);
  if (error) throw error;
}

export interface InviteUserInput {
  email: string;
  fullName: string;
  role: UserRole;
}

export async function inviteUser(input: InviteUserInput): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error('Não autenticado.');

  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/invite-user`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}) as { error?: string });
    throw new Error(body.error ?? 'Não foi possível convidar o usuário.');
  }
}
