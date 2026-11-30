/**
 * Arquivo: supabase/functions/_shared/setupToken.ts
 *
 * Objetivo:
 * Conferir o token de setup (SETUP_TOKEN) enviado no header x-setup-token,
 * usado pelas Edge Functions da ferramenta interna de cadastro de clínica.
 *
 * Responsabilidades:
 * - distinguir "token não configurado no ambiente" de "token inválido";
 * - comparar em tempo constante: os dois valores passam por SHA-256 (mesmo
 *   tamanho) e são comparados byte a byte sem retorno antecipado, para o
 *   tempo de resposta não revelar quantos caracteres iniciais acertaram.
 *
 * Principais exportações:
 * - verifySetupToken()
 *
 * Links:
 * - usado por supabase/functions/create-clinic e supabase/functions/lookup-cnpj
 */

export type SetupTokenCheck = 'ok' | 'not_configured' | 'invalid';

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

export async function verifySetupToken(provided: string | null): Promise<SetupTokenCheck> {
  const expected = Deno.env.get('SETUP_TOKEN');
  if (!expected) return 'not_configured';
  if (!provided) return 'invalid';

  const [a, b] = await Promise.all([sha256(provided), sha256(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0 ? 'ok' : 'invalid';
}
