# Instruções para o GitHub Copilot neste repositório

As regras gerais deste projeto estão em [`AGENTS.md`](../AGENTS.md) — leia
esse arquivo por completo antes de propor ou aplicar qualquer mudança.
Este arquivo não repete o conteúdo dele, só destaca o que é mais fácil de
esquecer:

- A fonte de verdade de produto é
  [`docs/LUME-CONTEXTO-PRODUTO.md`](../docs/LUME-CONTEXTO-PRODUTO.md).
  Nunca invente requisito, regra clínica ou métrica — o que não está
  definido é `A VALIDAR`, não uma decisão sua.
- Toda leitura/escrita ao banco passa por `src/services/*.ts`; a regra de
  acesso é sempre a RLS do banco (`supabase/migrations/`), nunca uma
  checagem inventada na UI.
- Depois de qualquer mudança, rode `tsc --noEmit`, `pnpm test` e
  `pnpm build` (ver o workflow em `.github/workflows/ci.yml`, que roda os
  três em todo PR).
- Nunca inclua dado real de paciente ou da clínica parceira em código,
  seed ou documentação.
