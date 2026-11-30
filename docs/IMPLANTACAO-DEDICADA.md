# Implantação dedicada

Como operar uma instância do L.U.M.E. exclusiva para uma clínica (ou
grupo), separada da instância SaaS multi-clínica. A implantação dedicada
roda o **mesmo código**, mas com infraestrutura, dados e credenciais
totalmente próprios.

> Status: orientação de planejamento. Nada aqui está provisionado.

## Princípio

Nenhum recurso é compartilhado com a instância SaaS: nem banco, nem
Storage, nem Auth, nem chaves, nem projeto na Vercel. Comprometer uma
instância não pode expor a outra.

## Componentes próprios

| Componente | O que criar |
| --- | --- |
| Repositório | repositório **privado** próprio, a partir de uma versão estável deste |
| Supabase | projeto próprio (PostgreSQL, Auth, Storage e Edge Functions isolados) |
| Banco | `supabase db push` com as migrations deste repositório; RLS idêntica |
| Storage | bucket `patient-attachments` criado pelas migrations (privado) |
| Auth | Site URL/Redirect URLs do domínio próprio; cadastro público desligado; política de senha igual (ver `docs/DEPLOY-VERCEL.md`) |
| Segredos | `SETUP_TOKEN` próprio; nenhuma chave reaproveitada do SaaS |
| Vercel | projeto próprio, com `VITE_SUPABASE_*` apontando só para o Supabase dedicado |
| Preview | projeto Supabase de homologação próprio (ou Previews desativados) |

## Dados

- Nunca copie dados de pacientes ou clínicas de outra instância.
- Ambientes de demonstração e homologação usam apenas dados fictícios
  (como `supabase/seeds/001_dev_seed.sql`) — o seed **nunca** roda em
  produção.
- Dados reais só entram pela própria aplicação, inseridos pelos usuários
  autorizados da clínica.

## Personalização

A personalização deve ficar em configuração (variáveis de ambiente, dados
da clínica em `clinics`) e não em alterações espalhadas pelo código, para
que atualizações do código-base possam ser trazidas sem conflito.

## Sincronização de atualizações

Sugestão: no repositório dedicado, configurar este repositório como
`upstream` e trazer versões estáveis por merge periódico, revisando as
migrations novas antes de `db push`. A instância dedicada não depende do
upstream em tempo de execução — ele é só a fonte de atualizações de código.
