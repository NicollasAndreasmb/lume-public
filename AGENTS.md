# L.U.M.E. — instruções para agentes

React + Vite + Tailwind CSS + Supabase. Aplicação standalone — sem
dependência de plataforma (previamente montado em Figma Make; essa
camada foi removida, ver histórico do git se precisar recuperá-la).

## Contexto do produto

O L.U.M.E. é uma plataforma de gestão psicopedagógica para clínicas de
intervenção ABA. O núcleo do produto é **centralizar o acompanhamento do
paciente para reduzir dispersão, retrabalho e dificuldade de consulta,
mantendo o profissional no controle das decisões clínicas e
pedagógicas**. A experiência desejada é: **entrar → localizar → registrar
→ consultar → acompanhar**, sem burocratizar um registro simples.

## Fonte de verdade

Nesta ordem, do mais para o menos autoritativo:

1. requisitos validados com a clínica;
2. [`docs/LUME-CONTEXTO-PRODUTO.md`](docs/LUME-CONTEXTO-PRODUTO.md);
3. documentação de produto/técnica existente (este arquivo, `README.md`,
   comentários de cabeçalho em código/migrations);
4. comportamento já validado do sistema (o que já está implementado e
   funcionando, quando não contradiz os itens acima);
5. especificação técnica;
6. segurança;
7. simplicidade;
8. fidelidade ao protótipo;
9. evolução futura.

Quando uma conveniência técnica conflita com um requisito validado, o
requisito vence.

## Regra fundamental: não inventar requisitos

Não invente requisitos, regras clínicas, metodologia ABA, métricas,
critérios de evolução/aquisição, interpretação clínica, permissão não
definida, fluxo que não existe ou decisão de produto. Quando encontrar uma
lacuna, use estas três marcações (e mantenha-as no código/comentário/PR,
não só na sua cabeça):

- **A VALIDAR** — decisão de produto/negócio ainda não confirmada com a
  clínica. Não a transforme em regra definitiva; implemente o mínimo
  necessário e marque como pendente.
- **PROVISÓRIO** — solução técnica temporária, claramente identificada
  como tal (ex.: uma constraint de banco que pode mudar quando a
  estrutura de objetivos for validada).
- **VALIDADO** — algo efetivamente definido e confirmado; pode ser
  tratado como regra estável.

Se uma tarefa pedir para transformar uma dessas lacunas numa decisão
definitiva sem que a clínica tenha validado, pare e pergunte em vez de
decidir sozinho.

## Escopo do MVP

Ver `README.md#escopo-do-mvp` e `docs/LUME-CONTEXTO-PRODUTO.md` (seções
6, 9–20) para a lista completa. Resumo: autenticação/autorização
multi-clínica, pacientes, sessões, planos/objetivos, atividades,
avaliações, supervisões, relatórios, agenda, anexos, auditoria, gestão de
clínica/usuários.

## Fora do escopo

Não adicione, sem decisão de produto explícita: financeiro/ERP completo,
agenda mais complexa do que já existe, portal familiar, chat/mensagens,
telemedicina, sistema escolar, diagnóstico automático, prognóstico,
recomendação terapêutica, decisão clínica automatizada, IA generativa
clínica, integrações externas novas. Ver `docs/LUME-CONTEXTO-PRODUTO.md`
seção 30.

## Regras de UX

- Priorize clareza, rapidez, organização, leitura, consistência e baixa
  fricção — nunca "parecer moderno" às custas de burocratizar um registro
  simples.
- O paciente é o centro de contexto: ao abrir um paciente, as informações
  relacionadas (histórico, sessões, objetivos, atividades, avaliações,
  relatórios, documentos) devem estar próximas e fáceis de encontrar —
  isso não significa uma única tela com tudo, significa não forçar o
  usuário a reconstruir contexto navegando por áreas desconectadas.
  `PatientProfile.tsx` é o lugar disso hoje; qualquer dado novo do
  paciente deve ganhar uma aba ali, não uma tela solta.
- Preserve a identidade visual existente (cores/tipografia/radius em
  `src/index.css`, estilo inline consistente entre telas) — não faça
  redesign genérico de dashboard. O L.U.M.E. deve continuar reconhecível
  em relação ao protótipo de alta fidelidade.
- Todo estado precisa ser explícito: loading, vazio, erro, sucesso,
  confirmação antes de ação destrutiva (`window.confirm`, mesmo padrão já
  usado em `Objectives.tsx`/`PatientProfile.tsx`/`Patients.tsx`). Nunca
  mostre dado fabricado/mock como se fosse real — prefira uma seção vazia
  ou ausente a uma com nomes/números inventados.

## Regras de código

- TypeScript em todo lugar; evite `any` — se for genuinamente necessário,
  justifique com um comentário curto.
- Nomes claros, funções pequenas, uma responsabilidade por função.
- Abstração só quando há repetição real e prevista — sem
  overengineering, sem componente genérico "por via das dúvidas", sem
  wrapper que só delega para outra coisa.
- Não adicione dependência nova sem necessidade real — este projeto tem
  propositalmente poucas (ver `package.json`).
- Não deixe código morto, import não utilizado ou TODO artificial (um TODO
  só faz sentido se descrever algo real e específico a resolver, nunca um
  placeholder genérico).
- O código deve ser simples o suficiente para uma equipe de estudantes
  entender e explicar linha por linha — se uma solução parece "esperta
  demais", prefira a mais simples.

## Comentários

Não comente linha a linha. Um comentário só se justifica para explicar:
decisão não óbvia, regra de negócio, limitação técnica, comportamento
temporário/provisório, ou o motivo de uma solução específica que não seria
óbvio só lendo o código. Arquivos importantes (a maioria de
`src/**/*.ts(x)` e migrations) devem manter o cabeçalho padrão já usado no
projeto: `Arquivo / Objetivo / Responsabilidades / Principais
funções(ou exportações) / Links` — siga esse padrão em arquivos novos.

## Regras de TypeScript

- `strict` já está ligado em `tsconfig.json` — não desligue nenhuma opção
  para "fazer passar".
- Prefira `interface`/`type` explícitos para o retorno de funções de
  `services/` — são o contrato entre banco e UI.
- `noUnusedLocals`/`noUnusedParameters` **não** estão ligados — isso não
  substitui a disciplina manual de remover imports/variáveis não usados
  antes de considerar uma mudança concluída.

## Regras de banco

SQL é código de produção. Toda migration nova:

- segue a numeração cronológica já usada em `supabase/migrations/`
  (`supabase migration new <descrição>`);
- nunca edita uma migration já aplicada/commitada — uma correção é uma
  migration nova;
- respeita constraints, FKs, índices e integridade referencial já
  existentes (ver `enforce_same_clinic_ref()` e o padrão de trigger
  dedicado quando a tabela referenciada não tem `clinic_id` próprio, como
  em `activities`);
- não congela como definitiva uma estrutura marcada como `A VALIDAR` no
  documento de produto (ex.: categorias/critérios de objetivo) — uma
  migration pode registrar uma estrutura provisória, mas deve deixar isso
  explícito no comentário de cabeçalho da migration.
- some ao seed (`supabase/seeds/001_dev_seed.sql`) só dado fictício,
  nunca real.

## Regras de Supabase

- Toda leitura/escrita passa por `src/services/*.ts` — nenhuma view chama
  `supabase` diretamente.
- Toda regra de acesso é a RLS do banco; uma checagem de papel na UI
  (`profile.role === 'admin'`) deve **espelhar** a policy real, nunca
  inventar uma regra própria que a RLS não reforça.
- `service_role` nunca aparece no frontend — só em Edge Functions,
  chamadas com o mínimo de validação necessária antes de agir (ver
  `invite-user`/`create-clinic`).
- Buckets de Storage com dado de paciente são sempre privados.
- Depois de qualquer mudança de schema: `pnpm db:reset` local e
  verificação contra o Supabase real (não só revisão estática) antes de
  considerar a tarefa concluída — inclui testar RLS ao vivo quando a
  mudança afeta autorização (ver exemplos em `AUDITORIA.md`, arquivo
  interno não versionado).

## Segurança

Nunca:

- commitar `.env`, senha, token, service key ou chave privada;
- usar dado real da clínica parceira ou de paciente em código, seed,
  screenshot ou documentação versionada;
- ler `role`/`clinic_id` de `user_metadata` (controlado pelo cliente) em
  vez de `app_metadata` (só `service_role` escreve) — ver
  `20260912220000_read_signup_claims_from_app_metadata.sql` para o motivo
  concreto dessa regra existir.

Sempre respeitar: autenticação real (nunca "confiar" no estado do
frontend), autorização por RLS, isolamento entre clínicas e ambientes, e
princípio do menor privilégio (uma Edge Function ou workflow de CI só
recebe a permissão mínima para o que precisa fazer).

## LGPD

O sistema trata dado de criança/adolescente, potencialmente sensível.
Minimize campos coletados, nunca copie dado para um lugar novo sem motivo
(uma informação deve ter uma fonte única — ver `docs/LUME-CONTEXTO-PRODUTO.md`
seção 32), e mantenha a auditoria (`audit_log`) cobrindo toda mutação
relevante de dado clínico.

## Dados fictícios

`supabase/seeds/` e qualquer exemplo em documentação usam só nome, CNPJ e
contato fictícios. Nunca copie o nome da clínica parceira real ou de
qualquer pessoa real associada a ela para dentro do repositório — nem em
código, nem em seed, nem em README/AGENTS.md/comentário.

## IA

IA generativa **não faz parte do MVP clínico**. Não adicione diagnóstico
automático, prognóstico, recomendação terapêutica, decisão clínica
automatizada ou geração automática de interpretação clínica. Indicadores
(sugestões, gráficos, contagens) devem ser sempre determinísticos,
reproduzíveis e explicáveis a partir dos dados já visíveis na tela — ver
`src/lib/objectiveSuggestions.ts` e `src/lib/activitySuggestions.ts` como
referência de como uma "sugestão" deve ser implementada aqui: regra
simples e citável, nunca um modelo ou heurística oculta.

## Testes

```bash
pnpm test        # vitest
tsc --noEmit     # typecheck
pnpm build       # build de produção
pnpm format      # oxfmt — só formata o que já está sintaticamente válido
```

Rode os três primeiros depois de qualquer mudança. Mudança de schema exige
também `pnpm db:reset` e verificação ao vivo (ver Regras de Supabase).
`pnpm format` (oxfmt) pode reescrever um arquivo inteiro de forma agressiva
(aspas, ponto-e-vírgula, quebra de linha) — rode antes de editar, nunca
depois, ou revise o diff inteiro antes de aceitar; já causou um bug real
de sintaxe neste projeto (semicolon de um object type literal removido por
engano) numa sessão anterior.

## Processo de alteração

Para qualquer mudança que não seja um fix pequeno e óbvio:

1. **Analisar** — leia o código e, quando a mudança tocar produto, o
   documento de contexto.
2. **Explicar** — diga o que vai mudar e por quê antes de mudar, em
   especial se a mudança tocar um item marcado `A VALIDAR`.
3. **Propor** — se houver mais de um caminho razoável, ou se a mudança
   alterar comportamento/escopo, pergunte antes de escolher por conta
   própria.
4. **Implementar** — o mínimo necessário para a tarefa, sem aproveitar
   para refatorar algo não pedido.
5. **Testar** — ver checklist final.
6. **Revisar** — releia o diff procurando por regressão, `any`, import
   morto, comentário artificial, e informação sensível.

## Checklist final

Antes de considerar uma tarefa concluída:

- [ ] `tsc --noEmit` limpo;
- [ ] `pnpm test` passando;
- [ ] `pnpm build` passando;
- [ ] mudança de schema aplicada com `pnpm db:reset` e verificada contra
      o Supabase local real;
- [ ] sem `any` novo sem justificativa;
- [ ] sem import não utilizado nem código morto;
- [ ] sem segredo/dado real de paciente ou clínica em nenhum arquivo
      versionado;
- [ ] toda lacuna de produto nova marcada `A VALIDAR`, não decidida
      sozinho;
- [ ] revisado o impacto no produto (a mudança respeita
      `docs/LUME-CONTEXTO-PRODUTO.md`?).

## Estrutura do projeto

- `src/main.tsx` — entrypoint React; importa `src/index.css` e monta
  `src/App.tsx`.
- `src/App.tsx` — componente raiz: sessão/profile, logout por
  inatividade, roteamento por estado (sem router).
- `src/views/` — uma tela por arquivo: Login, NewClinicSetup,
  SetNewPassword, Home, Patients, PatientProfile, NewSession, Objectives,
  Agenda, Supervision, Reports, Settings.
- `src/components/` — UI reutilizável: Icons, Nav, AttachmentsPanel.
- `src/services/` — todo acesso ao Supabase (um arquivo por domínio: auth,
  patients, objectives, activities, assessments, sessions, appointments,
  supervisions, reports, attachments, audit, users, clinics, cnpj,
  preregistrations). Views nunca chamam `supabase` diretamente.
- `src/lib/` — cliente Supabase, formatação, sanitização, logout por
  inatividade, sugestões determinísticas (`objectiveSuggestions.ts`,
  `activitySuggestions.ts`), gráfico/PDF de relatório.
- `src/types.ts` — tipos de domínio compartilhados.
- `supabase/migrations/` — schema e RLS, em ordem de aplicação.
- `supabase/seeds/` — dado fictício de desenvolvimento.
- `supabase/functions/` — Edge Functions: `invite-user`, `lookup-cnpj`,
  `create-clinic`.
- `docs/LUME-CONTEXTO-PRODUTO.md` — fonte de verdade de produto.
- `src/index.css` — entrypoint de CSS global e tokens de tema.
- `package.json` — scripts: `dev`, `build`, `preview`, `test`, `format`,
  `db:*`.
- `vite.config.ts` — Vite + React + Tailwind v4 + alias `@` para `src`.
- `vitest.config.ts` — config separada para os testes.
- `.mise.toml` — versões de Node.js/pnpm.

## Dependências

Runtime: React 19, React DOM 19, `@supabase/supabase-js`, `jspdf`. Build:
Vite 8, TypeScript 5.7, `@vitejs/plugin-react`, Tailwind CSS v4. Teste:
Vitest. Formatação: oxfmt. Backend: Supabase (Postgres + Auth + Storage +
RLS + 3 Edge Functions), local via CLI/Docker em desenvolvimento.

## Estilo

Tailwind CSS v4 via `@tailwindcss/vite` (`vite.config.ts`); `src/index.css`
importa com `@import 'tailwindcss';`. Sem `tailwind.config`/PostCSS
próprios. A maior parte do estilo do projeto é inline (`style={{...}}`)
seguindo os tokens de `src/index.css` (`--primary`, `--bg`, `--surface`,
`--border`, `--muted`, etc.) — mantenha esse padrão em vez de introduzir
classes Tailwind soltas sem tokens, para não fragmentar a identidade
visual entre telas.

## Deploy

Build estático, Cloudflare Pages. Build command `pnpm build`, output
`dist`. `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` como variáveis de
build. Edge Functions publicadas à parte via Supabase CLI/dashboard — não
fazem parte do build da Cloudflare.
