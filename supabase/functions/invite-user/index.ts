/**
 * Arquivo: supabase/functions/invite-user/index.ts
 *
 * Objetivo:
 * Convidar um novo usuário (cria a conta em auth.users e envia um e-mail
 * para definir a senha) — operação que exige a service role key e por isso
 * não pode ser feita pelo cliente com a chave anon.
 *
 * Segurança:
 * - só aceita a chamada se o token do requisitante pertencer a um usuário
 *   com role = 'admin' em public.profiles (mesma regra da policy
 *   profiles_manage_admin usada para gestão de usuários no resto do app);
 * - clinic_id do convidado é sempre o clinic_id do PRÓPRIO admin que está
 *   chamando — nunca um valor vindo do corpo da requisição. Um admin da
 *   Clínica A não consegue convidar ninguém para a Clínica B nem
 *   manipulando a chamada HTTP diretamente, porque esse valor nem é lido
 *   do body;
 * - role/clinic_id são gravados em app_metadata (nunca user_metadata) —
 *   handle_new_user() só confia em app_metadata, que só a Admin API com
 *   service role consegue setar (ver auditoria de segurança em
 *   20260912220000_read_signup_claims_from_app_metadata.sql: user_metadata
 *   é controlado livremente pelo cliente via signUp() direto, e era
 *   exatamente por onde um visitante não autenticado conseguia virar admin
 *   de qualquer clínica antes desta correção);
 * - por isso usamos auth.admin.createUser() (aceita app_metadata) em vez
 *   de auth.admin.inviteUserByEmail() (só aceita user_metadata), seguido
 *   de auth.resetPasswordForEmail() para mandar o e-mail de "defina sua
 *   senha" — reaproveita o fluxo de recuperação de senha já existente
 *   (ver src/views/SetNewPassword.tsx / evento PASSWORD_RECOVERY);
 * - a criação em si roda com a service role, mas só depois das checagens
 *   acima — a service role nunca é exposta ao cliente.
 *
 * Links:
 * - ver supabase/migrations/20260912220000_read_signup_claims_from_app_metadata.sql
 * - ver supabase/migrations/20260912150000_rewrite_rls_multi_tenant.sql#profiles_manage_admin
 * - ver src/services/users.ts#inviteUser (chamada cliente desta function)
 * - ver supabase/functions/_shared/cors.ts (CORS só para as origens do app)
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { withAllowedOrigin } from '../_shared/cors.ts';

const corsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const VALID_ROLES = ['admin', 'supervisor', 'aplicador'];

Deno.serve(withAllowedOrigin(async req => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Método não suportado.' }, 405);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return json({ error: 'Não autenticado.' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // Cliente com o token de quem chamou — só para descobrir quem é e
  // conferir o papel dele (respeitando RLS, sem privilégio nenhum extra).
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: userError } = await callerClient.auth.getUser();
  if (userError || !userData.user) {
    return json({ error: 'Sessão inválida ou expirada.' }, 401);
  }

  const { data: callerProfile, error: profileError } = await callerClient
    .from('profiles')
    .select('role, clinic_id')
    .eq('id', userData.user.id)
    .single();

  if (profileError || callerProfile?.role !== 'admin') {
    return json({ error: 'Apenas administradores podem convidar usuários.' }, 403);
  }

  let body: { email?: string; fullName?: string; role?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Corpo da requisição inválido.' }, 400);
  }

  const email = body.email?.trim().toLowerCase();
  const fullName = body.fullName?.trim();
  const role = body.role;

  if (!email || !fullName || !role || !VALID_ROLES.includes(role)) {
    return json({ error: 'Informe e-mail, nome completo e um papel válido (admin, supervisor ou aplicador).' }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  // Duas chamadas, nesta ordem, não uma: createUser() nesta versão do
  // GoTrue não aplica app_metadata (confirmado empiricamente na auditoria
  // de segurança) — só updateUserById() grava de fato em
  // raw_app_meta_data. handle_new_user() não cria o profile sem
  // clinic_id; on_auth_user_app_metadata_updated() o cria assim que o
  // update abaixo acontece (ver 20260912220000_read_signup_claims_from_app_metadata.sql).
  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (createError) {
    console.error('invite-user: createUser falhou', createError);
    const alreadyExists = createError.status === 422 || /already/i.test(createError.message);
    return json({ error: alreadyExists ? 'Já existe uma conta com este e-mail.' : 'Não foi possível criar a conta.' }, 400);
  }

  const { error: updateError } = await adminClient.auth.admin.updateUserById(created.user.id, {
    app_metadata: { role, clinic_id: callerProfile.clinic_id },
  });

  if (updateError) {
    console.error('invite-user: updateUserById falhou', updateError);
    return json({ error: 'Conta criada, mas falhou ao definir papel/clínica.', id: created.user.id }, 502);
  }

  const { error: resetError } = await adminClient.auth.resetPasswordForEmail(email);
  if (resetError) {
    // A conta já foi criada corretamente (role/clínica certos) — só o
    // e-mail falhou. Não é um erro de autorização, mas o admin precisa
    // saber que o convite não chegou para reenviar manualmente.
    console.error('invite-user: resetPasswordForEmail falhou', resetError);
    return json({ error: 'Conta criada, mas falhou o envio do e-mail de convite.', id: created.user.id }, 502);
  }

  return json({ id: created.user.id }, 200);
}));
