# Auditoria

O L.U.M.E. tem **duas trilhas complementares**. Nenhuma das duas, sozinha
ou em conjunto, registra *todas* as ações: veja [Limitações](#limitações).

| | `audit_trail` (banco) | `audit_log` (aplicação) |
| --- | --- | --- |
| Quem grava | triggers no PostgreSQL | o frontend, via `logEvent()` (`src/services/audit.ts`) |
| O que registra | toda escrita (INSERT/UPDATE/DELETE) nas tabelas auditadas | ações descritas em linguagem de produto, login/logout, download de PDF |
| Pode ser omitida pelo cliente? | **não** — independe do frontend | sim (best-effort) |
| Pode ser forjada pelo cliente? | **não** — sem policy nem privilégio de escrita | o usuário pode gravar eventos em nome próprio, na própria clínica |
| Onde aparece | consulta via API/SQL (sem tela ainda — **A VALIDAR**) | Configurações → Histórico de alterações e exportação CSV |

Migration: `supabase/migrations/20261109225243_create_audit_trail.sql`.

## `audit_trail`

### Tabelas auditadas

`patients`, `intervention_plans`, `objectives`, `sessions`,
`session_objective_records`, `activities`, `patient_assessments`,
`patient_attachments`, `appointments`, `supervisions`, `reports`,
`patient_preregistrations`, `preregistration_tasks`, `profiles`, `clinics`.

Fora de propósito: `audit_trail` e `audit_log` (recursão/redundância),
`login_attempts` e `login_lockouts` (técnicas, alto volume, sem clínica),
`cnpj_lookup_cache` (dado público de empresa).

### Estrutura de um registro

| Coluna | Conteúdo |
| --- | --- |
| `id` | sequencial |
| `occurred_at` | instante da transação |
| `actor_id` | `auth.uid()` de quem fez a escrita — lido do JWT validado, nunca de um valor enviado pelo cliente |
| `actor_role` | papel do JWT (`authenticated`, `service_role`); `NULL` fora de uma requisição da API |
| `clinic_id` | clínica do registro afetado |
| `table_name` | tabela afetada |
| `record_id` | `id` do registro afetado |
| `operation` | `INSERT`, `UPDATE` ou `DELETE` |
| `changed_fields` | só em UPDATE: **nomes** das colunas alteradas (`updated_at` ignorado) |

### O que é deliberadamente omitido

- **Nenhum valor** é gravado: nem o registro antes/depois, nem os valores
  das colunas alteradas. Nomes de pacientes, anamnese, observações etc.
  nunca entram na trilha (verificado por teste com marcador).
- UPDATE que não muda nada não gera registro.
- Senhas, tokens e credenciais não passam por estas tabelas.

### Autor

- Usuário logado: `actor_id` = id do usuário; `actor_role` = `authenticated`.
- Edge Functions com `service_role` (ex.: `create-clinic`, cascatas
  disparadas por elas): `actor_id` = `NULL`, `actor_role` = `service_role`.
- Escritas do próprio Auth (ex.: profile criado no convite), triggers
  internos, migrations e seed: `actor_id` e `actor_role` = `NULL`.
- O ator nunca é inventado nem inferido.

### Clínica

- Tabelas com `clinic_id`: o valor da linha (OLD em DELETE, NEW em INSERT).
- `clinics`: o próprio id.
- Tabelas sem `clinic_id` (planos, objetivos, coletas, tarefas de
  admissão): derivada da tabela pai. Em exclusão em cascata o pai já foi
  removido; nesse caso usa a clínica do usuário logado (a RLS garante que
  ele só altera a própria clínica). Sem usuário logado, fica `NULL`.
- UPDATE que troca `clinic_id` gera **duas** linhas — uma para a clínica
  anterior, outra para a nova — para nenhuma das duas perder o histórico.

### Acesso

- Leitura: só `admin` e `supervisor`, e só da própria clínica (RLS).
  `aplicador` e anônimo não leem.
- Escrita: ninguém pela API — não há policy de INSERT/UPDATE/DELETE e os
  privilégios de escrita foram revogados de `anon`, `authenticated` e
  `service_role`. Só a função de trigger (`SECURITY DEFINER`,
  `search_path` vazio, não executável pela API) grava.
- `audit_log` também perdeu `UPDATE`/`DELETE`/`TRUNCATE` para `anon` e
  `authenticated`; `INSERT` continua (é o que `logEvent()` usa).

## Limitações

- **Leituras não são registradas** (abrir um paciente, ver relatório).
- Downloads de PDF e de anexos só aparecem se o frontend registrar via
  `logEvent()`.
- Objetos do Storage (arquivos) não são auditados pelo banco; só a linha em
  `patient_attachments`.
- `TRUNCATE` não é capturado (não é exposto pela API).
- **Não é retroativa:** registros criados antes da migration não têm INSERT
  na trilha.
- Sem política de retenção: a tabela cresce indefinidamente — **A VALIDAR**
  prazo de guarda com a clínica e com assessoria jurídica.
- Sem tela para consultar `audit_trail` — **A VALIDAR** se e como expor.
- Os dois registros convivem: uma ação feita pela interface pode gerar uma
  linha em `audit_log` (descrição) e várias em `audit_trail` (escritas).
  `logEvent()` de alguns fluxos só dispara ao concluir uma etapa (ex.:
  cadastro de paciente só registra ao clicar em "Concluir"); a trilha do
  banco registra a escrita independentemente disso.
- `audit_log.metadata` (gravado pelo frontend) pode conter nome do
  paciente — comportamento anterior, mantido por compatibilidade.

Isto descreve o comportamento técnico; não é uma declaração de
conformidade com a LGPD.

## Rollback

O SQL de reversão está no cabeçalho da migration (testado no Supabase
local). Remover a trilha **descarta os registros gravados** — exporte antes.
