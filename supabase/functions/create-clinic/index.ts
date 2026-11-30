/**
 * Arquivo: supabase/functions/create-clinic/index.ts
 *
 * Objetivo:
 * Criar uma clínica nova e o primeiro admin dela — ferramenta INTERNA,
 * protegida por um token de setup, não uma tela pública de auto-cadastro
 * (decisão de negócio confirmada explicitamente: nenhum usuário
 * autenticado comum, nem admin de uma clínica existente, cria clínicas
 * pelo painel).
 *
 * Segurança:
 * - exige o header x-setup-token, comparado em tempo constante contra o
 *   secret SETUP_TOKEN (`supabase secrets set SETUP_TOKEN=...`) — não está
 *   ligado a nenhuma sessão Supabase (não há admin autenticado ainda para
 *   a clínica nova);
 * - mensagens de erro do banco/Auth vão só para o log da function
 *   (console.error); o cliente recebe uma mensagem genérica;
 * - cnpj_data guarda só os dados cadastrais da empresa — nunca o e-mail e
 *   o nome do admin, que já têm lugar próprio (auth.users/profiles);
 * - não aceita nenhum dado de CNPJ vindo "cru" do cliente sem revalidar —
 *   o operador já confirmou os dados na tela (ver
 *   src/views/NewClinicSetup.tsx), mas o formato/checksum do CNPJ e a
 *   unicidade (cnpj/slug) são conferidos de novo aqui, servidor a servidor;
 * - roda inteiramente com service role — nunca exposto ao browser.
 *
 * Responsabilidades:
 * - gerar um slug público único a partir do nome da clínica;
 * - inserir a linha em clinics;
 * - criar o primeiro admin via auth.admin.createUser(), com role/clinic_id
 *   em app_metadata (nunca user_metadata — ver auditoria de segurança em
 *   20260912220000_read_signup_claims_from_app_metadata.sql: handle_new_user()
 *   só confia em app_metadata, que só a Admin API com service role
 *   consegue setar), seguido de auth.resetPasswordForEmail() para o
 *   e-mail de "defina sua senha".
 *
 * Links:
 * - ver supabase/migrations/20260912110000_create_clinics.sql
 * - ver supabase/migrations/20260912220000_read_signup_claims_from_app_metadata.sql
 * - ver supabase/functions/lookup-cnpj (dados que o operador confirma antes
 *   de chamar esta function)
 * - ver supabase/functions/_shared/setupToken.ts
 * - ver supabase/functions/_shared/cors.ts (CORS só para as origens do app)
 * - ver src/services/clinics.ts#createClinic (chamada cliente desta function)
 * - ver src/views/NewClinicSetup.tsx (única tela que chama isto)
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { verifySetupToken } from '../_shared/setupToken.ts';
import { withAllowedOrigin } from '../_shared/cors.ts';

const corsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-setup-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isValidCnpj(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;

  const nums = digits.split('').map(Number);
  const calcCheck = (length: number, firstWeight: number) => {
    let sum = 0;
    let weight = firstWeight;
    for (let i = 0; i < length; i++) {
      sum += nums[i] * weight;
      weight = weight === 2 ? 9 : weight - 1;
    }
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };

  return calcCheck(12, 5) === nums[12] && calcCheck(13, 6) === nums[13];
}

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'clinica';
}

interface CreateClinicBody {
  cnpj?: string;
  legalName?: string;
  tradeName?: string;
  registrationStatus?: string;
  street?: string;
  number?: string;
  complement?: string;
  district?: string;
  city?: string;
  state?: string;
  zip?: string;
  phone?: string;
  email?: string;
  cnae?: string;
  cnpjSource?: string;
  adminEmail?: string;
  adminFullName?: string;
}

Deno.serve(withAllowedOrigin(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não suportado.' }, 405);

  const tokenCheck = await verifySetupToken(req.headers.get('x-setup-token'));
  if (tokenCheck === 'not_configured') {
    return json({ error: 'Ferramenta de setup não configurada neste ambiente (SETUP_TOKEN ausente).' }, 500);
  }
  if (tokenCheck === 'invalid') {
    return json({ error: 'Token de setup inválido.' }, 401);
  }

  let body: CreateClinicBody;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Corpo da requisição inválido.' }, 400);
  }

  const cnpjDigits = (body.cnpj ?? '').replace(/\D/g, '');
  const legalName = body.legalName?.trim();
  const adminEmail = body.adminEmail?.trim().toLowerCase();
  const adminFullName = body.adminFullName?.trim();

  if (!isValidCnpj(cnpjDigits)) {
    return json({ error: 'CNPJ inválido.' }, 400);
  }
  if (!legalName) {
    return json({ error: 'Razão social é obrigatória.' }, 400);
  }
  if (!adminEmail || !adminFullName) {
    return json({ error: 'Informe e-mail e nome completo do administrador inicial.' }, 400);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const db = createClient(supabaseUrl, serviceRoleKey);

  const { data: existingCnpj } = await db.from('clinics').select('id').eq('cnpj', cnpjDigits).maybeSingle();
  if (existingCnpj) {
    return json({ error: 'Já existe uma clínica cadastrada com este CNPJ.' }, 409);
  }

  const baseSlug = slugify(body.tradeName || legalName);
  let slug = baseSlug;
  for (let suffix = 2; ; suffix++) {
    const { data: taken } = await db.from('clinics').select('id').eq('slug', slug).maybeSingle();
    if (!taken) break;
    slug = `${baseSlug}-${suffix}`;
  }

  const { data: clinic, error: clinicError } = await db
    .from('clinics')
    .insert({
      slug,
      cnpj: cnpjDigits,
      legal_name: legalName,
      trade_name: body.tradeName || null,
      registration_status: body.registrationStatus || null,
      address_street: body.street || null,
      address_number: body.number || null,
      address_complement: body.complement || null,
      address_district: body.district || null,
      address_city: body.city || null,
      address_state: body.state || null,
      address_zip: body.zip || null,
      phone: body.phone || null,
      email: body.email || null,
      cnae: body.cnae || null,
      cnpj_data: {
        cnpj: cnpjDigits,
        legalName,
        tradeName: body.tradeName ?? '',
        registrationStatus: body.registrationStatus ?? '',
        street: body.street ?? '',
        number: body.number ?? '',
        complement: body.complement ?? '',
        district: body.district ?? '',
        city: body.city ?? '',
        state: body.state ?? '',
        zip: body.zip ?? '',
        phone: body.phone ?? '',
        email: body.email ?? '',
        cnae: body.cnae ?? '',
        source: body.cnpjSource ?? '',
      },
      cnpj_source: body.cnpjSource || null,
      cnpj_fetched_at: new Date().toISOString(),
    })
    .select('id, slug')
    .single();

  if (clinicError) {
    console.error('create-clinic: insert em clinics falhou', clinicError);
    return json({ error: 'Não foi possível criar a clínica.' }, 500);
  }

  // app_metadata (não user_metadata) é essencial aqui — ver auditoria de
  // segurança em 20260912220000_read_signup_claims_from_app_metadata.sql.
  // Duas chamadas, nesta ordem: createUser() nesta versão do GoTrue não
  // aplica app_metadata (confirmado empiricamente) — só updateUserById()
  // grava de fato em raw_app_meta_data, e é o que dispara a criação do
  // profile (handle_new_user() não cria sem clinic_id;
  // on_auth_user_app_metadata_updated() cria assim que o update acontece).
  const { data: createdAdmin, error: createAdminError } = await db.auth.admin.createUser({
    email: adminEmail,
    email_confirm: true,
    user_metadata: { full_name: adminFullName },
  });

  if (createAdminError) {
    // Clínica já existe sem admin — melhor deixar assim (visível, corrigível
    // manualmente) do que apagar dado já persistido.
    console.error('create-clinic: createUser falhou', createAdminError);
    return json({ error: 'Clínica criada, mas falhou a criação do admin inicial (o e-mail já pode estar em uso).', clinicId: clinic.id, slug: clinic.slug }, 502);
  }

  const { error: updateAdminError } = await db.auth.admin.updateUserById(createdAdmin.user.id, {
    app_metadata: { role: 'admin', clinic_id: clinic.id },
  });

  if (updateAdminError) {
    console.error('create-clinic: updateUserById falhou', updateAdminError);
    return json({ error: 'Clínica e conta criadas, mas falhou ao definir papel/clínica do admin.', clinicId: clinic.id, slug: clinic.slug, adminId: createdAdmin.user.id }, 502);
  }

  const { error: resetError } = await db.auth.resetPasswordForEmail(adminEmail);
  if (resetError) {
    console.error('create-clinic: resetPasswordForEmail falhou', resetError);
    return json({ error: 'Clínica e admin criados, mas falhou o envio do e-mail de definição de senha.', clinicId: clinic.id, slug: clinic.slug, adminId: createdAdmin.user.id }, 502);
  }

  return json({ clinicId: clinic.id, slug: clinic.slug }, 200);
}));
