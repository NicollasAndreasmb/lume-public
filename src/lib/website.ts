/**
 * Arquivo: lib/website.ts
 *
 * Objetivo:
 * URL do site institucional da L.U.M.E., usada no link "Voltar ao site".
 * Configurável por VITE_WEBSITE_URL (pública por natureza — não é segredo);
 * sem a variável, usa o endereço atual do site na Vercel.
 */

const DEFAULT_WEBSITE_URL = 'https://lume-website-three.vercel.app';

function normalize(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return DEFAULT_WEBSITE_URL;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return DEFAULT_WEBSITE_URL;
    return url.origin;
  } catch {
    return DEFAULT_WEBSITE_URL;
  }
}

export const WEBSITE_URL = normalize(import.meta.env.VITE_WEBSITE_URL);
