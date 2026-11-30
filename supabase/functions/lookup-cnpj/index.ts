/**
 * Arquivo: supabase/functions/lookup-cnpj/index.ts
 *
 * Objetivo:
 * Consultar dados cadastrais públicos de uma empresa a partir do CNPJ,
 * usados para pré-preencher (nunca travar) o cadastro de uma clínica nova
 * — ver src/views/NewClinicSetup.tsx e a Edge Function create-clinic, que
 * consome o resultado desta depois que o operador confirma os dados.
 *
 * Fonte de dados:
 * Não existe uma integração direta com a Receita Federal (a Receita não
 * expõe uma API pública própria) — usamos provedores públicos que
 * republicam o mesmo cadastro (CNPJ) da Receita Federal:
 * - BrasilAPI (https://brasilapi.com.br/api/cnpj/v1/{cnpj}) — primário,
 *   sem chave, mantido pela comunidade;
 * - ReceitaWS (https://www.receitaws.com.br/v1/cnpj/{cnpj}) — fallback, se
 *   o primário estiver fora do ar ou não encontrar o CNPJ.
 * Os dois retornam formatos diferentes — normalizeProvider() unifica isso
 * num formato interno único (CnpjData), então trocar/adicionar um provedor
 * no futuro não exige mudar nenhum outro lugar do sistema (nem o schema de
 * clinics, nem o frontend).
 *
 * Responsabilidades:
 * - validar formato + checksum do CNPJ antes de gastar uma chamada externa;
 * - consultar cnpj_lookup_cache primeiro (dado cadastral muda raramente —
 *   cache de 30 dias evita bater no provedor de novo e funciona como rate
 *   limit natural);
 * - tentar o provedor primário, cair para o fallback só se o primário
 *   falhar (erro de rede, timeout, indisponibilidade) — CNPJ "não
 *   encontrado" de um provedor não aciona o fallback, é resposta válida;
 * - timeout curto (8s) em cada tentativa — nunca deixar o cliente esperando
 *   indefinidamente por um provedor fora do ar;
 * - nunca requer nem expõe nenhuma chave secreta (nenhum dos dois
 *   provedores exige uma para consulta unitária);
 * - só atender quem tem motivo para consultar: o operador da ferramenta
 *   de setup (header x-setup-token válido) ou um admin autenticado de
 *   alguma clínica (botão "Reconsultar CNPJ" em Configurações). A anon key
 *   é pública, então sem esta checagem qualquer pessoa poderia usar a
 *   função como proxy gratuito para os provedores e encher o cache.
 *
 * Links:
 * - ver supabase/migrations/20260912110000_create_clinics.sql (is_valid_cnpj)
 * - ver supabase/migrations/20260912170000_create_cnpj_lookup_cache.sql
 * - ver src/services/cnpj.ts (único consumidor)
 * - ver supabase/functions/create-clinic (consome o resultado confirmado)
 * - ver supabase/functions/_shared/setupToken.ts
 * - ver supabase/functions/_shared/cors.ts (CORS só para as origens do app)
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

const CACHE_TTL_DAYS = 30;

/** true se quem chama é um admin autenticado (checado com o token dele,
 * respeitando RLS — o service_role nunca decide quem é o usuário). */
async function callerIsAdmin(supabaseUrl: string, anonKey: string, authHeader: string | null): Promise<boolean> {
  if (!authHeader) return false;
  const callerClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData } = await callerClient.auth.getUser();
  if (!userData?.user) return false;
  const { data: profile } = await callerClient.from('profiles').select('role').eq('id', userData.user.id).maybeSingle();
  return profile?.role === 'admin';
}
const FETCH_TIMEOUT_MS = 8000;

// Mesmo checksum mod-11 usado em is_valid_cnpj() (ver
// 20260912110000_create_clinics.sql) — duplicado aqui de propósito: o
// formulário/edge function dão feedback imediato sem round-trip ao banco;
// a constraint no banco é a defesa em profundidade, não a única checagem.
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

export interface CnpjData {
  cnpj: string;
  legalName: string;
  tradeName: string;
  registrationStatus: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  email: string;
  cnae: string;
  source: string;
}

async function fetchWithTimeout(url: string): Promise<Response> {
  return fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { Accept: 'application/json' } });
}

async function fetchBrasilApi(digits: string): Promise<CnpjData | null> {
  const res = await fetchWithTimeout(`https://brasilapi.com.br/api/cnpj/v1/${digits}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`BrasilAPI respondeu ${res.status}`);

  const data = await res.json();
  return {
    cnpj: digits,
    legalName: data.razao_social ?? '',
    tradeName: data.nome_fantasia ?? '',
    registrationStatus: data.descricao_situacao_cadastral ?? '',
    street: data.logradouro ?? '',
    number: data.numero ?? '',
    complement: data.complemento ?? '',
    district: data.bairro ?? '',
    city: data.municipio ?? '',
    state: data.uf ?? '',
    zip: data.cep ?? '',
    phone: data.ddd_telefone_1 ?? '',
    email: data.email ?? '',
    cnae: data.cnae_fiscal_descricao ?? '',
    source: 'brasilapi',
  };
}

async function fetchReceitaWs(digits: string): Promise<CnpjData | null> {
  const res = await fetchWithTimeout(`https://www.receitaws.com.br/v1/cnpj/${digits}`);
  if (!res.ok) throw new Error(`ReceitaWS respondeu ${res.status}`);

  const data = await res.json();
  if (data.status === 'ERROR') return null;

  return {
    cnpj: digits,
    legalName: data.nome ?? '',
    tradeName: data.fantasia ?? '',
    registrationStatus: data.situacao ?? '',
    street: data.logradouro ?? '',
    number: data.numero ?? '',
    complement: data.complemento ?? '',
    district: data.bairro ?? '',
    city: data.municipio ?? '',
    state: data.uf ?? '',
    zip: data.cep ?? '',
    phone: data.telefone ?? '',
    email: data.email ?? '',
    cnae: Array.isArray(data.atividade_principal) ? (data.atividade_principal[0]?.text ?? '') : '',
    source: 'receitaws',
  };
}

Deno.serve(withAllowedOrigin(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não suportado.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const tokenCheck = await verifySetupToken(req.headers.get('x-setup-token'));
  if (tokenCheck !== 'ok' && !(await callerIsAdmin(supabaseUrl, anonKey, req.headers.get('Authorization')))) {
    return json({ error: 'Consulta de CNPJ disponível só para a ferramenta de setup ou para administradores.' }, 403);
  }

  let body: { cnpj?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Corpo da requisição inválido.' }, 400);
  }

  const digits = (body.cnpj ?? '').replace(/\D/g, '');
  if (!isValidCnpj(digits)) {
    return json({ error: 'CNPJ inválido — confira os dígitos informados.' }, 400);
  }

  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const db = createClient(supabaseUrl, serviceRoleKey);

  const { data: cached } = await db
    .from('cnpj_lookup_cache')
    .select('raw_data, expires_at')
    .eq('cnpj', digits)
    .maybeSingle();

  if (cached && new Date(cached.expires_at).getTime() > Date.now()) {
    return json(cached.raw_data, 200);
  }

  let result: CnpjData | null = null;
  let lastError: unknown = null;

  try {
    result = await fetchBrasilApi(digits);
  } catch (err) {
    lastError = err;
  }

  if (result === null && lastError !== null) {
    // Primário indisponível (erro/timeout, não "não encontrado") — tenta o
    // fallback antes de desistir.
    try {
      result = await fetchReceitaWs(digits);
      lastError = null;
    } catch (err) {
      lastError = err;
    }
  }

  if (lastError !== null) {
    console.error('Falha ao consultar provedores de CNPJ:', lastError);
    return json({ error: 'Não foi possível consultar o CNPJ agora. Tente novamente em instantes.' }, 502);
  }

  if (result === null) {
    return json({ error: 'CNPJ não encontrado na base pública consultada.' }, 404);
  }

  const expiresAt = new Date(Date.now() + CACHE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await db.from('cnpj_lookup_cache').upsert({
    cnpj: digits,
    source: result.source,
    raw_data: result,
    fetched_at: new Date().toISOString(),
    expires_at: expiresAt,
  });

  return json(result, 200);
}));
