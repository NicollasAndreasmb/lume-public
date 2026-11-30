/**
 * Arquivo: auth.ts
 *
 * Objetivo:
 * Centralizar as operações de autenticação, o bloqueio por tentativas de
 * login falhas e a verificação de identidade por e-mail (OTP), além da
 * leitura do perfil do usuário autenticado.
 *
 * Responsabilidades:
 * - autenticar por e-mail e senha;
 * - consultar/atualizar o estado de bloqueio de login (ver migration
 *   20260910130000_create_login_security.sql para as regras e limitações
 *   documentadas — em especial: isso é aplicado pela aplicação via
 *   functions do Postgres, não pelo GoTrue, então não substitui o rate
 *   limit por IP configurado em supabase/config.toml);
 * - enviar/verificar o código de verificação por e-mail exigido após um
 *   bloqueio;
 * - solicitar redefinição de senha e definir uma nova senha;
 * - encerrar a sessão;
 * - buscar nome e papel do usuário logado.
 *
 * Principais funções:
 * - signIn()
 * - signOut()
 * - getProfile()
 * - getLoginGate()
 * - registerLoginAttempt()
 * - requestLoginOtp() / verifyLoginOtp()
 * - requestPasswordReset() / updatePassword()
 *
 * Links:
 * - ver supabase/migrations/20260910130000_create_login_security.sql
 *   (login_attempts/login_lockouts e as functions get_login_gate/
 *   register_login_attempt/clear_login_verification chamadas aqui)
 * - ver supabase/config.toml#auth.rate_limit (limite por IP, complementar)
 * - ver src/views/Login.tsx e src/views/SetNewPassword.tsx (consumidores)
 * - ver src/App.tsx (trata o evento PASSWORD_RECOVERY)
 */

import { supabase } from '../lib/supabase';
import type { Profile } from '../types';

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

export async function signOut() {
  await supabase.auth.signOut();
}

export interface LoginGate {
  locked: boolean;
  lockedUntil: string | null;
  requiresVerification: boolean;
}

function mapGateRow(row: { locked: boolean; locked_until: string | null; requires_verification: boolean }): LoginGate {
  return { locked: row.locked, lockedUntil: row.locked_until, requiresVerification: row.requires_verification };
}

/** Consulta o estado de bloqueio de um e-mail antes de tentar autenticar. */
export async function getLoginGate(email: string): Promise<LoginGate> {
  const { data, error } = await supabase.rpc('get_login_gate', { p_email: email }).single();
  if (error) throw error;
  return mapGateRow(data as { locked: boolean; locked_until: string | null; requires_verification: boolean });
}

/** Registra o resultado de uma tentativa de login e retorna o novo estado de bloqueio. */
export async function registerLoginAttempt(email: string, succeeded: boolean): Promise<LoginGate> {
  const { data, error } = await supabase.rpc('register_login_attempt', { p_email: email, p_succeeded: succeeded }).single();
  if (error) throw error;
  return mapGateRow(data as { locked: boolean; locked_until: string | null; requires_verification: boolean });
}

/** Envia o código de verificação (OTP) por e-mail. Nunca cria conta nova. */
export async function requestLoginOtp(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) throw error;
}

/**
 * Confirma o código de verificação recebido por e-mail. Em caso de
 * sucesso, o Supabase já autentica a sessão com esse fator — não é
 * necessário repetir a senha depois.
 */
export async function verifyLoginOtp(email: string, token: string) {
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
  // Sem parâmetro: o banco identifica o e-mail pela sessão que o OTP acabou
  // de autenticar (ver 20261109225246_secure_clear_login_verification.sql).
  // Falha aqui não impede o login — a sessão já é válida.
  const { error: clearError } = await supabase.rpc('clear_login_verification');
  if (clearError) console.error('Falha ao limpar a verificação de login:', clearError.message);
  return data.session;
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
  if (error) throw error;
}

export async function updatePassword(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

interface ProfileRow {
  id: string;
  full_name: string;
  role: Profile['role'];
  clinic_id: string;
  clinic: { slug: string; legal_name: string; trade_name: string | null } | null;
}

export async function getProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role, clinic_id, clinic:clinics(slug, legal_name, trade_name)')
    .eq('id', userId)
    .single();

  if (error) throw error;

  const row = data as unknown as ProfileRow;
  return {
    id: row.id,
    fullName: row.full_name,
    role: row.role,
    clinicId: row.clinic_id,
    clinicSlug: row.clinic?.slug ?? '',
    clinicName: row.clinic?.trade_name || row.clinic?.legal_name || '',
  };
}
