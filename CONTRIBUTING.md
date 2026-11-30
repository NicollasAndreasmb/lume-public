# Contribuindo com o L.U.M.E.

Obrigado pelo interesse. O L.U.M.E. lida com dados de crianças e
adolescentes em acompanhamento clínico, então as regras abaixo não são
burocracia: são o que mantém o sistema seguro e fiel ao produto.

> **Status de licença:** o repositório ainda não tem licença definida (ver
> [README](README.md#licença)). Até lá, contribuições externas não podem ser
> aceitas.

## Fonte de verdade

Em caso de dúvida, nesta ordem:

1. requisitos validados com a clínica;
2. [`docs/LUME-CONTEXTO-PRODUTO.md`](docs/LUME-CONTEXTO-PRODUTO.md);
3. documentação técnica (README, [`docs/MODELO-DE-DADOS.md`](docs/MODELO-DE-DADOS.md),
   cabeçalhos de arquivos e migrations);
4. comportamento já implementado e validado.

Quando uma conveniência técnica conflita com um requisito validado, o
requisito vence.

## Não invente requisitos

Não crie regra clínica, métrica, critério de evolução, interpretação
clínica, permissão ou fluxo que não esteja definido. Lacunas são marcadas
no código, em comentário ou no PR:

- **A VALIDAR** — decisão de produto ainda não confirmada com a clínica;
  implemente o mínimo e deixe pendente.
- **PROVISÓRIO** — solução técnica temporária, claramente identificada.
- **VALIDADO** — definido e confirmado; pode ser tratado como regra estável.

## Fora do escopo

Sem decisão de produto explícita, não adicione: financeiro/ERP, portal
familiar, chat, telemedicina, sistema escolar, diagnóstico ou prognóstico
automático, recomendação terapêutica, decisão clínica automatizada, IA
generativa clínica ou integrações externas novas.

Indicadores (sugestões, gráficos, contagens) devem ser **determinísticos**,
reproduzíveis e explicáveis a partir dos dados na tela — ver
`src/lib/objectiveSuggestions.ts` e `src/lib/activitySuggestions.ts`.

## Código

- TypeScript `strict`; evite `any` (se for inevitável, justifique em
  comentário).
- Toda leitura/escrita no banco passa por `src/services/*.ts` — nenhuma
  view chama o cliente Supabase diretamente.
- Uma checagem de papel na UI (`profile.role === 'admin'`) só **espelha** a
  RLS; a autorização real é sempre a do banco.
- Sem dependência nova sem necessidade real; sem código morto, import não
  usado ou abstração "por via das dúvidas".
- Comentários explicam decisões não óbvias, regras de negócio e
  limitações — não o que o código já diz. Arquivos de `src/` e migrations
  mantêm o cabeçalho `Arquivo / Objetivo / Responsabilidades / Principais
  funções / Links`.
- Estilo: tokens de `src/index.css` (`--primary`, `--muted`, …) com estilo
  inline consistente entre telas. Não faça redesign genérico.
- Todo estado é explícito: carregando, vazio, erro, sucesso e confirmação
  antes de ação destrutiva. Nunca mostre dado inventado como se fosse real.
- Acessibilidade: todo campo de formulário tem `<label htmlFor>` associado;
  elemento clicável que não é `<button>` precisa de `role`, `tabIndex` e
  suporte a Enter/Espaço.

## Banco de dados (Supabase)

- Migrations seguem a numeração cronológica de `supabase/migrations/`
  (`supabase migration new <descrição>`). **Nunca edite uma migration já
  aplicada** — correção é uma migration nova.
- Respeite FKs, constraints e os triggers de isolamento entre clínicas
  (`enforce_same_clinic_ref()`); toda tabela de negócio nova precisa de
  `clinic_id` (ou derivá-lo de uma tabela pai), de RLS e de um trigger
  `audit_trail_<tabela>` (ver [`docs/AUDITORIA.md`](docs/AUDITORIA.md)).
- Atualize [`docs/MODELO-DE-DADOS.md`](docs/MODELO-DE-DADOS.md) no mesmo PR
  de qualquer mudança de schema.
- Depois de mudar schema: `pnpm db:reset` e teste contra o banco local —
  inclusive tentando acessar dados da outra clínica do seed, quando a
  mudança afeta autorização.
- `role` e `clinic_id` vêm sempre de `app_metadata` (só a `service_role`
  escreve), nunca de `user_metadata` (controlado pelo cliente).
- A `service_role` só existe nas Edge Functions, nunca no frontend.
  Buckets com dados de paciente são sempre privados.

## Dados e LGPD

- Use **somente dados fictícios** — em código, seed, testes, screenshots,
  issues e documentação. Nunca dados reais de pacientes, responsáveis,
  profissionais ou clínicas.
- Minimize campos coletados e não duplique dado pessoal em um lugar novo
  sem motivo (cada informação tem uma fonte única).
- Escritas em dado clínico já são registradas automaticamente em
  `audit_trail` (triggers); use `logEvent()` (`audit_log`) para descrever
  a ação em linguagem de produto e para eventos que não são escrita
  (login, download). Nunca grave valores clínicos em auditoria.
- Nunca commite `.env`, tokens, senhas ou chaves.

## Testes

```bash
pnpm test        # vitest
pnpm exec tsc --noEmit
pnpm build
```

Os três precisam passar antes de abrir um PR (o CI roda os mesmos
comandos). `pnpm format` (oxfmt) pode reescrever arquivos inteiros —
revise o diff completo antes de commitar.

## Vulnerabilidades

Não abra issue pública para falhas de segurança — siga
[`SECURITY.md`](SECURITY.md).
