# Política de segurança

O L.U.M.E. armazena dados de saúde de crianças e adolescentes. Relatos de
vulnerabilidade são levados a sério e tratados com prioridade.

## Como reportar

**Não abra uma issue pública** nem publique detalhes da falha antes de uma
correção estar disponível.

Use o reporte privado do GitHub: na aba **Security** deste repositório,
clique em **Report a vulnerability**. O relato fica visível apenas para os
mantenedores.

> **PENDENTE:** o reporte privado de vulnerabilidades precisa ser habilitado
> nas configurações do repositório (Settings → Code security → Private
> vulnerability reporting) antes da publicação. Um canal alternativo
> (e-mail de segurança) ainda não foi definido pelos responsáveis.

Inclua, se possível:

- descrição da falha e impacto esperado;
- passos para reproduzir (contra um ambiente **local**, com o seed
  fictício — nunca contra dados de terceiros);
- versão/commit afetado.

## Escopo

Interessam especialmente:

- acesso a dados de outra clínica (quebra do isolamento multi-tenant/RLS);
- escalada de papel (`aplicador` → `supervisor`/`admin`);
- acesso a arquivos do bucket `patient-attachments` sem autorização;
- abuso das Edge Functions (`invite-user`, `lookup-cnpj`, `create-clinic`);
- exposição de segredos ou da `service_role`.

## Regras para pesquisa

- Teste apenas em um ambiente próprio (`pnpm db:start` + seed fictício).
- Não acesse, altere ou exporte dados reais de pacientes ou clínicas.
- Não execute testes de negação de serviço nem engenharia social.

## Versões suportadas

Apenas a versão mais recente do branch principal recebe correções de
segurança.
