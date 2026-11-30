/**
 * Arquivo: supabase.ts
 *
 * Objetivo:
 * Centralizar a criação do cliente Supabase usado por toda a aplicação.
 *
 * Responsabilidades:
 * - ler URL e chave pública das variáveis de ambiente;
 * - expor uma única instância do cliente (evita reconexões desnecessárias).
 *
 * Principais exportações:
 * - supabase
 *
 * Nota de segurança: só a chave anon (pública) é usada aqui — nunca a
 * service role. Toda restrição de acesso é aplicada pelo RLS do Postgres,
 * não por esta camada.
 *
 * Links:
 * - ver .env.example (variáveis exigidas) e src/vite-env.d.ts (tipos)
 * - ver supabase/migrations/20260909100600_enable_row_level_security.sql
 *   (RLS que de fato restringe o que este cliente consegue ler/escrever)
 * - importado por todo src/services/*.ts
 */

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY são obrigatórias. Copie .env.example para .env e preencha com os valores de `pnpm db:status`.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
