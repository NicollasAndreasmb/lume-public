/**
 * Arquivo: vite-env.d.ts
 *
 * Objetivo:
 * Declarar os tipos das variáveis de ambiente expostas pelo Vite
 * (import.meta.env), para checagem estática nos arquivos que as usam.
 *
 * Links:
 * - ver .env.example (lista as variáveis esperadas)
 * - ver src/lib/supabase.ts (lê VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY)
 * - ver src/services/users.ts (lê as mesmas variáveis para chamar a Edge Function)
 */

/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  /** Site institucional (link "Voltar ao site"); opcional. */
  readonly VITE_WEBSITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
