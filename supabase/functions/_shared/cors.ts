/**
 * Arquivo: supabase/functions/_shared/cors.ts
 *
 * Objetivo:
 * Responder ao navegador com CORS só para as origens do próprio app, em vez
 * de `Access-Control-Allow-Origin: *`.
 *
 * Responsabilidades:
 * - withAllowedOrigin(): envolve o handler da function e, em toda resposta
 *   (inclusive o preflight OPTIONS), devolve Access-Control-Allow-Origin
 *   igual à Origin da requisição quando ela está na lista; fora da lista,
 *   não devolve o cabeçalho e o navegador bloqueia a leitura da resposta;
 * - lista configurável pelo secret ALLOWED_ORIGINS (separada por vírgula);
 *   sem ele, vale a lista padrão abaixo.
 *
 * Observação: CORS só vale para navegadores. Scripts e servidores continuam
 * conseguindo chamar — a proteção real é o JWT (verify_jwt) e as checagens
 * de papel/token dentro de cada function.
 *
 * Principais exportações:
 * - withAllowedOrigin()
 *
 * Links:
 * - usado por supabase/functions/create-clinic, invite-user e lookup-cnpj
 */

const DEFAULT_ORIGINS = [
  'https://lumeclinicas.vercel.app',
  'http://localhost:8443',
  'http://127.0.0.1:8443',
];

function allowedOrigins(): string[] {
  const configured = Deno.env.get('ALLOWED_ORIGINS');
  if (!configured) return DEFAULT_ORIGINS;
  return configured.split(',').map(origin => origin.trim()).filter(Boolean);
}

export function withAllowedOrigin(handler: (req: Request) => Response | Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const response = await handler(req);
    const headers = new Headers(response.headers);
    headers.delete('Access-Control-Allow-Origin');
    const origin = req.headers.get('origin');
    if (origin && allowedOrigins().includes(origin)) headers.set('Access-Control-Allow-Origin', origin);
    headers.append('Vary', 'Origin');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}
