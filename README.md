# L.U.M.E.

> **Cópia pública.** Este repositório é a versão pública e organizada do projeto, com histórico consolidado em um único commit. O desenvolvimento acontece no repositório privado `lume`. Todos os dados de exemplo (clínicas, pessoas, CNPJs, e-mails) são fictícios.

Plataforma de gestão psicopedagógica para clínicas que trabalham com
acompanhamento e intervenções baseadas em **Análise do Comportamento
Aplicada (ABA)**. Multi-clínica (SaaS), com isolamento de dados por clínica
garantido no banco.

> A fonte de verdade sobre o produto — problema, usuários, necessidades,
> princípios e o que está fora de escopo — está em
> [`docs/LUME-CONTEXTO-PRODUTO.md`](docs/LUME-CONTEXTO-PRODUTO.md). Em caso
> de conflito, aquele documento prevalece sobre este README.

## Sumário

- [Sobre](#sobre) · [Funcionalidades](#funcionalidades) · [Arquitetura](#arquitetura)
- [Requisitos](#requisitos) · [Desenvolvimento local](#desenvolvimento-local) · [Variáveis de ambiente](#variáveis-de-ambiente)
- [Testes e build](#testes-e-build) · [Deploy](#deploy) · [Segurança](#segurança) · [LGPD](#lgpd)
- [Contribuição](#contribuição) · [Licença](#licença)

## Sobre

O L.U.M.E. transforma uma rotina fragmentada entre papel, planilhas,
documentos e pastas na nuvem num fluxo digital único, organizado e seguro.
O sistema não substitui o trabalho clínico ou pedagógico — ele organiza,
registra e permite consultar o que os profissionais já fazem.

> Centralizar as informações do acompanhamento do paciente para reduzir
> dispersão, retrabalho e dificuldade de consulta, mantendo o profissional
> no controle das decisões clínicas e pedagógicas.

**Público:** direção, coordenação, supervisão e aplicadores(as) de clínicas
ABA. A criança/adolescente é o beneficiário do acompanhamento, não usuário
do sistema.

### Contexto acadêmico

O L.U.M.E. foi desenvolvido pelo grupo **F.I.R.M.A.**, na disciplina de
**Fábrica de Software IV** da Faculdade Barão de Mauá, em parceria com uma
clínica de intervenção ABA que forneceu o levantamento de requisitos e
testou o protótipo. Por proteção de dados, este repositório não cita o
nome da clínica nem de profissionais.

## Funcionalidades

Implementadas e consumindo dados reais do Supabase (sem mock):

- **Acesso:** login por e-mail/senha, bloqueio por tentativas com
  verificação por e-mail, redefinição de senha, logout por inatividade;
  papéis `admin`, `supervisor` e `aplicador`, sempre dentro da clínica.
- **Pacientes:** cadastro e busca, pré-cadastro/triagem com checklist de
  admissão, perfil do aluno e anamnese (texto livre).
- **Atendimentos:** registro de sessão com desempenho por objetivo.
- **Planos e objetivos:** planos de intervenção e objetivos/targets com
  histórico de desempenho.
- **Atividades:** exercício aplicado em sessão (distinto do objetivo), com
  criação manual ou por importação de PDF e sugestão determinística de
  "objetivo sem atividade".
- **Avaliações:** tipo/instrumento, domínio, data, score/nível e notas.
- **Supervisões:** registro e consulta por aplicador(a).
- **Relatórios de evolução:** gerados a partir dos dados do período, com
  análise profissional obrigatória, salvos e exportáveis em PDF.
- **Agenda:** visualização por dia/semana/mês; organização restrita a
  admin/supervisor.
- **Documentos:** anexos do paciente em bucket privado.
- **Auditoria:** histórico de ações em Configurações (gravado pela
  aplicação) e trilha automática no banco de toda escrita nas tabelas
  clínicas, sem copiar valores — ver [`docs/AUDITORIA.md`](docs/AUDITORIA.md).
- **Gestão da clínica:** convite de usuários e papéis, dados cadastrais
  (com consulta de CNPJ) e link de identificação `/c/<slug>`.

### Em validação

Estruturas que existem mas cujo formato final **não está fechado** com a
clínica (tratadas como provisórias): formato de coleta ABA (escala, níveis
de ajuda), estrutura de planos e objetivos (categorias, critério de
"adquirido"), dados de responsáveis, permissões mais finas por papel,
arquivamento, conteúdo automático dos relatórios (gráficos) e o escopo da
agenda. Ver [`docs/MODELO-DE-DADOS.md`](docs/MODELO-DE-DADOS.md) (itens
**PROVISÓRIO**).

### Fora do escopo

Financeiro/ERP, portal para famílias, sistema escolar, telemedicina, chat,
diagnóstico ou prognóstico automático, recomendação clínica automatizada e
qualquer uso de IA generativa em decisão clínica.

## Arquitetura

```
Navegador ──► SPA estática (React + Vite) ── hospedada na Vercel
    │
    └──────► Supabase
               ├─ PostgreSQL + Row Level Security (isolamento por clinic_id)
               ├─ Auth (e-mail/senha; contas criadas só por convite)
               ├─ Storage (bucket privado patient-attachments)
               └─ Edge Functions (Deno): invite-user, lookup-cnpj, create-clinic
```

- **Sem back-end próprio.** Toda autorização é feita por **RLS no banco**;
  a UI apenas espelha as regras. Mesmo uma chamada direta à API REST do
  Supabase não lê nem grava dados de outra clínica.
- **Multi-clínica:** toda tabela de negócio pertence a uma clínica; as
  policies exigem `clinic_id = current_clinic_id()` e triggers
  (`enforce_same_clinic_ref()`) impedem referências cruzadas. O vínculo
  usuário → clínica e o papel vêm de `app_metadata`, que só a
  `service_role` grava. Modelo completo em
  [`docs/MODELO-DE-DADOS.md`](docs/MODELO-DE-DADOS.md).
- **Acesso a dados:** todo acesso passa por `src/services/*.ts`; nenhuma
  view chama o cliente Supabase diretamente.
- **Roteamento:** sem router — a tela vem do estado em `src/App.tsx`. Só
  `/c/<slug>` (contexto visual da clínica no login, nunca autorização) e
  `/setup/new-clinic` (ferramenta interna) são lidas da URL.

### Cadastro de clínica nova

Operação **interna**, não auto-cadastro público:

1. Acesse `/setup/new-clinic` e informe o **token de setup**
   (`SETUP_TOKEN`) e o CNPJ.
2. A Edge Function `lookup-cnpj` consulta a BrasilAPI (com ReceitaWS como
   fallback) e guarda o resultado em cache por 30 dias.
3. Confira os dados e informe o e-mail e nome do primeiro admin.
4. A Edge Function `create-clinic` cria a clínica, gera o `slug` e envia o
   convite ao admin.

### Stack

| Camada | Tecnologia |
| --- | --- |
| Frontend | React 19, TypeScript 5.9 (`strict`), Vite 8, Tailwind CSS v4 |
| Back-end | Supabase: PostgreSQL, Auth, Storage, Edge Functions (Deno 2) |
| PDF | jsPDF |
| Testes | Vitest |
| Formatação | oxfmt |
| Pacotes | pnpm 10 |
| Deploy | Vercel (frontend) + Supabase (back-end) |

### Estrutura

```
src/
├── App.tsx         raiz: sessão, profile, roteamento por estado
├── components/     Nav, Icons, AttachmentsPanel, AccessibilityMenu
├── views/          uma tela por arquivo
├── services/       todo acesso ao Supabase
├── lib/            cliente Supabase, formatação, sanitização, política de
│                   senha, sugestões determinísticas, gráfico/PDF
└── types.ts        tipos de domínio
supabase/
├── migrations/     schema e RLS, em ordem de aplicação
├── seeds/          dados fictícios (2 clínicas de teste)
├── functions/      Edge Functions (+ _shared/)
└── config.toml     configuração do Supabase local
docs/
├── LUME-CONTEXTO-PRODUTO.md   fonte de verdade do produto
├── MODELO-DE-DADOS.md         MER/DER do banco atual
├── AUDITORIA.md               o que é (e o que não é) auditado
├── DEPLOY-VERCEL.md           guia de publicação
└── IMPLANTACAO-DEDICADA.md    instância exclusiva para uma clínica
```

## Requisitos

- Node.js **22.12+** (ver `.mise.toml`)
- pnpm **10** (`corepack enable` ou `npx pnpm@10.34.3 <comando>`)
- Docker (só para o Supabase local)

## Desenvolvimento local

```bash
pnpm install
cp .env.example .env
pnpm db:start        # sobe Postgres, Auth, Storage, Studio e Edge Functions; aplica migrations e seed
pnpm db:status       # copie API URL e anon key para o .env
pnpm dev             # http://127.0.0.1:8443
```

Comandos do banco:

```bash
pnpm db:reset        # recria o banco: todas as migrations + seed
pnpm db:stop         # encerra os containers
```

O Studio local fica em `http://127.0.0.1:54323`. Para usar a ferramenta de
setup localmente, crie `supabase/functions/.env` (ignorado pelo Git) com
`SETUP_TOKEN=<valor qualquer>` e reinicie com `pnpm db:stop && pnpm db:start`.

**Contas de teste** (senha `senha123`), criadas pelo seed:

| Clínica | E-mail | Papel |
| --- | --- | --- |
| Clínica L.U.M.E. | `mariana@lume.example.com` | admin |
| Clínica L.U.M.E. | `ana.paula@lume.example.com` | supervisor |
| Clínica L.U.M.E. | `camila@lume.example.com`, `rafael@lume.example.com` | aplicador |
| Clínica Girassol | `beatriz@girassol.example.com` | admin |
| Clínica Girassol | `diego@girassol.example.com` | aplicador |

Todos os dados do seed são fictícios.

## Variáveis de ambiente

| Variável | Onde | Descrição |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `.env` / Vercel | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | `.env` / Vercel | chave anon (pública; limitada pela RLS) |
| `SETUP_TOKEN` | segredo das Edge Functions | token da ferramenta de cadastro de clínica |

As variáveis `VITE_*` são embutidas no bundle no **build** — nunca coloque
nelas uma chave secreta. `SUPABASE_URL`, `SUPABASE_ANON_KEY` e
`SUPABASE_SERVICE_ROLE_KEY` são injetadas automaticamente pelo Supabase nas
Edge Functions.

## Testes e build

```bash
pnpm test                 # Vitest
pnpm exec tsc --noEmit    # typecheck
pnpm build                # build de produção em dist/
```

O CI (`.github/workflows/ci.yml`) roda os três em todo push e PR.

## Deploy

Frontend estático na **Vercel** (`vercel.json`: build `pnpm build`, saída
`dist`, rewrite de SPA) e back-end no **Supabase** (migrations com
`supabase db push`, Edge Functions com `supabase functions deploy`). Passo
a passo, configuração de Auth e estratégia de ambientes em
[`docs/DEPLOY-VERCEL.md`](docs/DEPLOY-VERCEL.md).

## Segurança

- Autorização real por RLS no Postgres, inclusive entre clínicas.
- Cadastro público desativado: contas nascem só por convite (`invite-user`)
  ou pela ferramenta de setup (`create-clinic`), via Admin API.
- `lookup-cnpj` e `create-clinic` exigem o token de setup (comparado em
  tempo constante) — `lookup-cnpj` aceita também um admin autenticado.
- Senha: mínimo de 8 caracteres, com letra e número (mesma regra no
  Supabase Auth e no frontend).
- Anexos em bucket privado; `service_role` nunca chega ao navegador.
- Trilha de auditoria no banco (`audit_trail`): toda escrita nas tabelas
  clínicas é registrada por trigger, sem valores e sem possibilidade de
  escrita pela API. Leituras não são registradas — ver
  [`docs/AUDITORIA.md`](docs/AUDITORIA.md).
- O desbloqueio após verificação por e-mail só vale para o próprio usuário
  autenticado (`clear_login_verification()` sem parâmetro).

Para reportar vulnerabilidades, veja [`SECURITY.md`](SECURITY.md).

## LGPD

O sistema trata dados de saúde de crianças e adolescentes. Diretrizes
seguidas pelo produto: minimização de campos, finalidade exclusiva de
acompanhamento clínico/pedagógico, controle de acesso por papel e por
clínica, auditoria das escritas em dados clínicos (sem cópia dos valores) e
nenhuma decisão automatizada —
indicadores são determinísticos e sujeitos à leitura do profissional.

Isto descreve o comportamento do software e **não substitui** uma análise
jurídica de conformidade, que cabe a quem opera cada implantação.

## Contribuição

Leia [`CONTRIBUTING.md`](CONTRIBUTING.md) antes de propor mudanças.

## Licença

**A definir.** Ainda não há licença neste repositório — até que uma seja
adicionada, nenhum direito de uso, cópia, modificação ou distribuição é
concedido além do que a lei permite. A titularidade do projeto está em
alinhamento entre os integrantes do grupo F.I.R.M.A.
