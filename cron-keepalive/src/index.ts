/**
 * Arquivo: cron-keepalive/src/index.ts
 *
 * Objetivo:
 * Manter o projeto Supabase de produção fora do auto-pause por inatividade
 * do plano Free (~7 dias sem atividade de API) — uma chamada HTTP por dia
 * ao próprio /health é suficiente; ver README.md#healthcheck-e-keep-alive
 * para frequência, custo esperado, motivo e como desativar.
 *
 * Este é um Worker Cloudflare separado da aplicação (Pages) de propósito:
 * Cron Triggers agendam a execução de um Worker, não de uma Pages Function
 * isoladamente — então o keep-alive precisa do seu próprio
 * deploy/wrangler.toml, mesmo chamando o /health que já vive no projeto
 * Pages. Se o Supabase de produção estiver no plano Pro (sem auto-pause),
 * este Worker é dispensável — não fazer o deploy dele já basta.
 *
 * Responsabilidades:
 * - a cada disparo do cron (ver wrangler.toml), um único GET ao endpoint
 *   de healthcheck da aplicação;
 * - nada além disso: sem chave de serviço, sem lógica de negócio, sem
 *   escrita em nenhuma tabela.
 *
 * Links:
 * - ver functions/health.ts (endpoint chamado)
 * - ver cron-keepalive/wrangler.toml (frequência e URL de destino)
 */

export interface Env {
  HEALTHCHECK_URL: string;
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env): Promise<void> {
    try {
      const res = await fetch(env.HEALTHCHECK_URL, { signal: AbortSignal.timeout(10000) });
      console.log(`keepalive: GET ${env.HEALTHCHECK_URL} -> ${res.status}`);
    } catch (err) {
      console.error('keepalive: falha ao chamar o healthcheck', err);
    }
  },
};
