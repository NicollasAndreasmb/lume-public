/**
 * Arquivo: vitest.config.ts
 *
 * Objetivo:
 * Configuração do vitest, separada de vite.config.ts (que traz plugins e
 * opções de dev server específicos da aplicação, sem relação com os testes).
 *
 * Links:
 * - ver vite.config.ts (config da aplicação, não reaproveitada aqui)
 * - ver src/lib/format.test.ts (teste que roda sob esta config)
 * - rodar com `pnpm test` (ver package.json)
 */

import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Os testes de data (ex.: dateInputOf em src/lib/format.test.ts) descrevem o
// comportamento no fuso do produto (America/Sao_Paulo). Fixar o TZ aqui torna
// a suíte determinística em qualquer máquina — o runner do GitHub Actions roda
// em UTC e fazia o teste de regressão falhar. Workers herdam process.env.
process.env.TZ = 'America/Sao_Paulo';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    env: { TZ: 'America/Sao_Paulo' },
  },
});
