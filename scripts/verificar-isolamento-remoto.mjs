#!/usr/bin/env node
/**
 * Arquivo: scripts/verificar-isolamento-remoto.mjs
 *
 * Objetivo:
 * Verificar, contra um projeto Supabase REAL, autenticação e isolamento
 * multi-tenant usando somente a API pública (anon key + JWT do usuário),
 * exatamente como o navegador faz. Não usa service_role.
 *
 * Uso:
 *   SUPABASE_URL=... SUPABASE_ANON_KEY=... DEMO_CREDENTIALS=/caminho/demo-credenciais.json \
 *     node scripts/verificar-isolamento-remoto.mjs
 *
 * O arquivo de credenciais (fora do repositório) contém só contas FICTÍCIAS:
 *   { "users": [{ "clinic": "demo-aurora", "role": "admin", "email": "...", "password": "..." }, ...] }
 *
 * Efeitos colaterais: nenhum dado é criado. As tentativas de escrita cruzada
 * devem ser recusadas; se alguma for aceita, o teste falha e informa.
 */

import { readFileSync } from 'node:fs';

const URL_ = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY;
const creds = JSON.parse(readFileSync(process.env.DEMO_CREDENTIALS, 'utf8'));
if (!URL_ || !ANON) throw new Error('Defina SUPABASE_URL e SUPABASE_ANON_KEY.');

let failures = 0;
const check = (ok, msg) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!ok) failures++;
};

async function login(email, password) {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await r.json();
  if (!r.ok) throw new Error(`login ${email}: ${r.status} ${body.error_code ?? body.msg ?? ''}`);
  return body.access_token;
}

async function rest(path, token, init = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${token ?? ANON}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(init.headers ?? {}),
    },
  });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: r.status, body };
}

async function fn(name, token, payload) {
  const r = await fetch(`${URL_}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: ANON, Authorization: `Bearer ${token ?? ANON}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return r.status;
}

const users = Object.fromEntries(creds.users.map(u => [`${u.clinic}:${u.role}`, u]));
const tokens = {};
for (const [key, u] of Object.entries(users)) {
  tokens[key] = await login(u.email, u.password);
  check(!!tokens[key], `login real (Supabase Auth) ${u.role} de ${u.clinic}`);
}

// Senha errada é recusada.
let wrongRejected = false;
try { await login(users['demo-aurora:admin'].email, 'senha-errada-123'); } catch { wrongRejected = true; }
check(wrongRejected, 'senha errada é recusada');

const clinicsBySlug = {};
for (const slug of ['demo-aurora', 'demo-girassol']) {
  const { body } = await rest('clinics?select=id,slug,trade_name', tokens[`${slug}:admin`]);
  check(Array.isArray(body) && body.length === 1 && body[0].slug === slug, `admin de ${slug} vê só a própria clínica (${JSON.stringify(body.map?.(c => c.slug))})`);
  clinicsBySlug[slug] = body[0]?.id;
}

const pairs = [['demo-aurora', 'demo-girassol'], ['demo-girassol', 'demo-aurora']];
for (const [own, other] of pairs) {
  for (const role of ['admin', 'supervisor', 'aplicador']) {
    const t = tokens[`${own}:${role}`];
    const all = await rest('patients?select=id,clinic_id,full_name', t);
    check(all.status === 200 && all.body.length > 0 && all.body.every(p => p.clinic_id === clinicsBySlug[own]),
      `${role} de ${own}: ${all.body.length} paciente(s), todos da própria clínica`);
    const cross = await rest(`patients?select=id&clinic_id=eq.${clinicsBySlug[other]}`, t);
    check(cross.status === 200 && cross.body.length === 0, `${role} de ${own} não lê pacientes de ${other} filtrando pelo clinic_id`);
    const prof = await rest(`profiles?select=id&clinic_id=eq.${clinicsBySlug[other]}`, t);
    check(prof.body.length === 0, `${role} de ${own} não lê perfis de ${other}`);
  }

  const adminT = tokens[`${own}:admin`];
  // Para as tentativas de escrita, o "alvo" é um paciente da outra clínica,
  // cujo id é obtido com o token do admin da outra clínica.
  const { body: otherPatients } = await rest('patients?select=id&limit=1', tokens[`${other}:admin`]);
  const targetId = otherPatients[0].id;
  const upd = await rest(`patients?id=eq.${targetId}`, adminT, { method: 'PATCH', body: JSON.stringify({ full_name: 'ALTERADO' }) });
  check(upd.status === 200 && Array.isArray(upd.body) && upd.body.length === 0, `admin de ${own} não altera paciente de ${other} (0 linhas)`);
  const del = await rest(`patients?id=eq.${targetId}`, adminT, { method: 'DELETE' });
  check(del.status === 200 && Array.isArray(del.body) && del.body.length === 0, `admin de ${own} não exclui paciente de ${other} (0 linhas)`);
  const ins = await rest('patients', adminT, {
    method: 'POST',
    body: JSON.stringify({ clinic_id: clinicsBySlug[other], full_name: 'Intruso Fictício', birth_date: '2018-01-01', guardian_name: 'X' }),
  });
  check(ins.status >= 400, `admin de ${own} não insere paciente em ${other} (HTTP ${ins.status})`);
  const moveClinic = await rest(`clinics?id=eq.${clinicsBySlug[other]}`, adminT, { method: 'PATCH', body: JSON.stringify({ trade_name: 'X' }) });
  check(Array.isArray(moveClinic.body) && moveClinic.body.length === 0, `admin de ${own} não altera cadastro de ${other}`);
}

// Escalada de privilégio: aplicador tentando virar admin.
const apl = tokens['demo-aurora:aplicador'];
const me = JSON.parse(Buffer.from(apl.split('.')[1], 'base64url').toString()).sub;
const esc = await rest(`profiles?id=eq.${me}`, apl, { method: 'PATCH', body: JSON.stringify({ role: 'admin' }) });
check(!(Array.isArray(esc.body) && esc.body.some(p => p.role === 'admin')), `aplicador não se promove a admin (HTTP ${esc.status})`);
const escClinic = await rest(`profiles?id=eq.${me}`, apl, { method: 'PATCH', body: JSON.stringify({ clinic_id: clinicsBySlug['demo-girassol'] }) });
check(!(Array.isArray(escClinic.body) && escClinic.body.length > 0), `aplicador não troca de clínica (HTTP ${escClinic.status})`);

// Anônimo (só anon key).
const anonPatients = await rest('patients?select=id', null);
check(Array.isArray(anonPatients.body) && anonPatients.body.length === 0, 'anônimo não lê pacientes');
const anonClinics = await rest('clinics?select=id', null);
check(Array.isArray(anonClinics.body) && anonClinics.body.length === 0, 'anônimo não lista clínicas');
const pub = await rest('rpc/get_clinic_public_info', null, { method: 'POST', body: JSON.stringify({ p_slug: 'demo-aurora' }) });
check(pub.status === 200 && pub.body[0]?.name && !('cnpj' in pub.body[0]), 'RPC pública por slug devolve só nome/status (sem CNPJ)');

// Edge Functions: autorização.
check((await fn('invite-user', tokens['demo-aurora:aplicador'], { email: 'x@example.com', fullName: 'X', role: 'admin' })) === 403,
  'invite-user recusa aplicador (403)');
check((await fn('invite-user', tokens['demo-aurora:admin'], { email: '', fullName: '', role: 'dono' })) === 400,
  'invite-user aceita admin autenticado e valida o corpo (400 com corpo inválido, nada criado)');
check((await fn('lookup-cnpj', tokens['demo-aurora:supervisor'], { cnpj: '11222333000181' })) === 403,
  'lookup-cnpj recusa não-admin (403)');
check([401, 500].includes(await fn('create-clinic', null, { cnpj: '11222333000181' })),
  'create-clinic sem token de setup é recusada');

console.log(failures === 0 ? '\nISOLAMENTO_REMOTO_OK' : `\n${failures} FALHA(S)`);
process.exit(failures === 0 ? 0 : 1);
