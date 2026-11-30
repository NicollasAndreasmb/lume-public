# Deploy na Vercel

Guia de publicação do L.U.M.E. O frontend é uma SPA estática na Vercel; o
back-end (banco, Auth, Storage e Edge Functions) fica inteiramente no
Supabase.

> Status: **PREPARADO, NÃO EXECUTADO.** Nenhum projeto Vercel ou Supabase
> de produção foi criado. Itens **A VALIDAR** dependem de decisão dos
> responsáveis.

## 1. Arquitetura de produção

```
Navegador ──► Vercel (dist/ estático)  ──  lumeclinicas.vercel.app (provisório)
    │
    └──────► Supabase (projeto de produção)
               ├─ PostgreSQL + RLS
               ├─ Auth (cadastro público desligado; contas por convite)
               ├─ Storage (bucket privado patient-attachments)
               └─ Edge Functions: invite-user, lookup-cnpj, create-clinic
```

- Não há função server-side na Vercel nem necessidade de Docker em
  produção (Docker é só para o Supabase local).
- `/c/<slug>` e `/setup/new-clinic` são lidas do `pathname` pela própria
  aplicação; o `vercel.json` reescreve todo caminho sem arquivo
  correspondente para `/index.html`, senão essas URLs dariam 404 ao
  recarregar.

## 2. Ambientes

Nenhum deploy de Preview pode alcançar dados reais.

| Ambiente | Frontend | Supabase | Dados |
| --- | --- | --- | --- |
| Desenvolvimento | `pnpm dev` | local (`pnpm db:start`) | seed fictício |
| Preview (branches/PRs) | Vercel Preview | **projeto separado** de homologação | só fictícios |
| Produção | Vercel Production | projeto de produção | reais |

Na Vercel, cada variável é cadastrada **por ambiente**: `VITE_SUPABASE_*`
de *Production* apontam para o projeto de produção; as de *Preview*, para
o de homologação. Se ainda não existir um projeto de homologação,
**desative os Preview Deployments** (Project Settings → Git) até ele
existir — nunca reutilize as variáveis de produção em Preview.

Secrets das Edge Functions (`SETUP_TOKEN`) também são **diferentes** em
cada projeto Supabase.

## 3. Projeto Vercel

| Campo | Valor |
| --- | --- |
| Framework preset | Vite |
| Install command | `pnpm install --frozen-lockfile` |
| Build command | `pnpm build` |
| Output directory | `dist` |
| Node.js | 22.x (o Vite 8 exige 22.12+) |

Os quatro primeiros estão em `vercel.json`; a versão do Node fica em
*Project Settings → Build and Deployment*.

### Variáveis de ambiente

| Nome | Ambientes | Observação |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Production / Preview (valores diferentes) | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Production / Preview (valores diferentes) | chave anon (pública por natureza) |

São embutidas no bundle em tempo de **build**: alterar uma exige novo
deploy. Nunca cadastre a `service_role` na Vercel.

## 4. Supabase de produção

### Plano

**A VALIDAR.** Recomendação: plano **Pro** para dados clínicos reais — o
Free pausa o projeto após ~7 dias sem atividade e não tem backups
automáticos. Se o Free for mantido, um keep-alive pode ser criado depois
com Vercel Cron chamando um endpoint leve (o repositório já tem
`public.ping()`); não está implementado.

### Migrations e Edge Functions

```bash
supabase link --project-ref <ref-do-projeto>
supabase db push                         # aplica migrations; NÃO roda seed
supabase functions deploy invite-user
supabase functions deploy lookup-cnpj
supabase functions deploy create-clinic
supabase secrets set SETUP_TOKEN=<valor aleatório longo, ex.: openssl rand -hex 32>
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` são
injetadas automaticamente nas Edge Functions.

**Nunca** rode o seed em produção: ele cria usuários com senha conhecida.
Também nunca use `supabase db reset --linked` contra produção.

### Auth → URL Configuration

- **Site URL:** `https://lumeclinicas.vercel.app` (ou o domínio final). É o
  destino dos e-mails de convite enviados por `invite-user` e
  `create-clinic`.
- **Redirect URLs:** `https://lumeclinicas.vercel.app/**`.
  `src/services/auth.ts` usa `redirectTo: window.location.origin` na
  redefinição de senha.

### Auth → Sign In / Providers

Replicar no projeto hospedado o que `supabase/config.toml` define e foi
testado localmente:

- **Allow new users to sign up: desligado.** Contas nascem só pela Admin
  API (convite/setup), que ignora essa opção. Com ela ligada, qualquer
  pessoa podia criar um usuário pela API e ocupar antecipadamente o e-mail
  de um futuro convidado, fazendo o convite falhar. Não confundir com
  desabilitar o provedor *Email*, que bloquearia também o login.
- **Senha:** mínimo **8** caracteres, requisito *letters and digits* — a
  mesma regra de `src/lib/passwordPolicy.ts`.
- Depois de configurar: fazer login com uma conta existente, convidar um
  usuário e concluir a definição de senha pelo e-mail.

### CORS das Edge Functions

As funções respondem `Access-Control-Allow-Origin: *`. A autorização não
depende de CORS: é feita por JWT do usuário ou pelo header
`x-setup-token`, que um site de terceiros não consegue obter (não há
cookies de sessão). Restringir a origem seria só defesa adicional.

## 5. Checklist do primeiro deploy

- [ ] Plano do Supabase decidido (Pro recomendado)
- [ ] Projeto de produção criado; `db push`; Edge Functions publicadas
- [ ] `SETUP_TOKEN` definido (valor próprio por ambiente)
- [ ] Site URL / Redirect URLs com o domínio da Vercel
- [ ] Cadastro público desligado, política de senha aplicada, login e
      convite testados em seguida
- [ ] Projeto Supabase de homologação para Preview — ou Previews desativados
- [ ] Variáveis `VITE_*` cadastradas por ambiente na Vercel
- [ ] Após o deploy: recarregar `/c/<slug>` e `/setup/new-clinic`
      direto no navegador (rewrite) e conferir que o logo carrega
