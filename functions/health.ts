/**
 * Arquivo: functions/health.ts
 *
 * Objetivo:
 * Healthcheck de produção (GET /health) — Cloudflare Pages Function
 * (roteamento por arquivo: functions/health.ts vira a rota /health,
 * nativo do Pages, sem precisar de um Worker separado para isto).
 *
 * Responsabilidades:
 * - confirmar que a aplicação está no ar (responder é a própria prova);
 * - confirmar que o Supabase está acessível, com uma chamada extremamente
 *   leve (public.ping(), ver 20260912180000_create_health_ping.sql) e só a
 *   anon key — nunca a service role;
 * - nunca expor secrets, stack traces, dados de usuário ou detalhes do
 *   erro do Supabase — só { ok, api }.
 *
 * Também é o alvo do keep-alive (ver cron-keepalive/), quando aplicável
 * (plano Free do Supabase) — ver README.md#healthcheck-e-keep-alive.
 *
 * Variáveis de ambiente exigidas no projeto Cloudflare Pages (dashboard >
 * Settings > Environment variables — NÃO são as VITE_* do build do Vite,
 * que só existem em build-time; estas são lidas em runtime pela function):
 * - SUPABASE_URL
 * - SUPABASE_ANON_KEY
 *
 * Links:
 * - ver supabase/migrations/20260912180000_create_health_ping.sql
 * - ver cron-keepalive/src/index.ts (Worker que chama este endpoint)
 */

interface Env {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const json = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    // Aplicação está no ar (respondendo), só não consegue confirmar o
    // Supabase por falta de configuração — não é um 5xx, é um estado
    // reportável.
    return json({ ok: true, api: false, reason: 'not_configured' });
  }

  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/ping`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(5000),
    });
    return json({ ok: true, api: res.ok });
  } catch {
    return json({ ok: true, api: false });
  }
};
