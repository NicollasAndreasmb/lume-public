/**
 * Arquivo: vite.config.ts
 *
 * Objetivo:
 * Configuração do Vite para a aplicação (dev server, build).
 *
 * Responsabilidades:
 * - registrar os plugins React e Tailwind v4;
 * - definir o alias "@" para src/ (ver também tsconfig.json#paths, que
 *   cobre apenas checagem de tipos — a resolução real em build/dev é esta);
 * - configurar host/porta do dev server e do preview ($PORT, default 8443).
 *
 * Links:
 * - ver tsconfig.json (paths "@/*" para checagem de tipos)
 * - ver vitest.config.ts (config separada para os testes, não esta)
 * - ver docs/DEPLOY-VERCEL.md (build command/output usados na Vercel)
 */

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: parseInt(process.env.PORT || '8443'),
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: parseInt(process.env.PORT || '8443'),
  },
});
