# L.U.M.E. — CONTEXTO COMPLETO DO PRODUTO

## 1. O QUE É O L.U.M.E.

O **L.U.M.E.** é uma plataforma de gestão psicopedagógica voltada para clínicas que trabalham com acompanhamento e intervenções baseadas em **Análise do Comportamento Aplicada (ABA)**.

O sistema está sendo desenvolvido pelo grupo **F.I.R.M.A.**, no contexto da disciplina de **Fábrica de Software IV**, da Faculdade Barão de Mauá.

O objetivo do L.U.M.E. é transformar uma rotina atualmente fragmentada entre papel, planilhas, documentos e armazenamento em nuvem em um fluxo digital mais organizado, centralizado, seguro e fácil de consultar.

O sistema não pretende substituir o trabalho dos profissionais.

Ele deve funcionar como uma ferramenta de **organização, registro, acompanhamento e consulta das informações**, permitindo que os profissionais encontrem com mais facilidade aquilo que já registram e utilizam em sua rotina.

A ideia central pode ser resumida como:

> **Centralizar as informações do acompanhamento do paciente para reduzir dispersão, retrabalho e dificuldade de consulta, mantendo o profissional no controle das decisões clínicas e pedagógicas.**

---

# 2. CONTEXTO DA CLÍNICA

O L.U.M.E. foi concebido a partir de informações obtidas junto a uma
clínica parceira de intervenção ABA.

> Nome da clínica e dos profissionais entrevistados omitidos deste
> documento por proteção de dados — ver política em `CONTRIBUTING.md#dados-e-lgpd` e
> `README.md#segurança`. O registro completo (nome da clínica e das
> pessoas entrevistadas) existe só em material interno não versionado.

A clínica trabalha com acompanhamento de crianças e adolescentes e utiliza intervenções baseadas em ABA.

As informações utilizadas para definir o sistema vieram principalmente de entrevistas realizadas com profissionais envolvidos diretamente com a rotina da clínica.

Foram considerados cinco profissionais, nas seguintes funções:

* Direção;
* Coordenação Pedagógica;
* Auxiliar de Coordenação;
* Coordenação/Aplicação;
* Coordenação.

Essas entrevistas não devem ser interpretadas como uma pesquisa estatística geral sobre clínicas de ABA.

Elas representam o levantamento realizado com os profissionais da **clínica parceira** e servem como base para entender a rotina específica que o L.U.M.E. pretende atender.

---

# 3. COMO A CLÍNICA TRABALHA ATUALMENTE

Um dos principais problemas identificados foi a distribuição das informações em diferentes meios.

Os profissionais relataram utilização de:

* papel;
* planilhas;
* Google Drive;
* documentos;
* pastas;
* PEIs/PIIs e outros registros utilizados pela clínica;
* diferentes arquivos para acompanhamento e documentação.

Consequentemente, uma informação relacionada ao mesmo paciente pode estar distribuída em vários locais.

Isso cria dificuldades para:

* localizar informações antigas;
* consultar a evolução;
* acompanhar objetivos;
* verificar registros de sessões;
* organizar supervisões;
* realizar reavaliações;
* produzir relatórios;
* evitar repetição de informações;
* manter o histórico organizado.

---

# 4. PRINCIPAL PROBLEMA IDENTIFICADO

O problema central não é simplesmente a ausência de um sistema.

O problema é a **fragmentação do fluxo de informação**.

Hoje, informações relacionadas a um mesmo paciente podem precisar ser consultadas em diferentes arquivos e ferramentas.

Isso aumenta o trabalho operacional.

Por exemplo, um profissional pode precisar:

1. localizar o paciente;
2. procurar registros anteriores;
3. consultar uma planilha;
4. verificar um documento;
5. procurar informações no Drive;
6. conferir objetivos;
7. consultar registros de sessões;
8. reunir informações para uma supervisão ou reavaliação;
9. utilizar essas informações novamente na elaboração de um relatório.

O sistema deve reduzir esse tipo de trabalho.

---

# 5. RETRABALHO

Outro ponto importante identificado foi a repetição de informações.

Informações relacionadas ao paciente podem acabar sendo registradas ou consultadas em diferentes documentos.

Isso aumenta o risco de:

* duplicidade;
* informações desatualizadas;
* inconsistências;
* perda de tempo;
* dificuldade de manutenção do histórico.

Por isso, um princípio importante do L.U.M.E. é:

> **Registrar uma informação uma vez e permitir que ela seja reutilizada nos contextos adequados.**

Por exemplo, uma informação registrada no histórico ou em uma sessão não deve precisar ser digitada novamente apenas porque será utilizada em outra tela ou relatório.

Isso não significa que tudo deve ser automaticamente copiado para todos os lugares.

O sistema deve manter uma fonte organizada para os dados e utilizar referências e consultas quando apropriado.

---

# 6. PRINCIPAIS NECESSIDADES IDENTIFICADAS

As necessidades consolidadas do projeto são:

### N1 — Centralização

Centralizar informações relevantes do acompanhamento em um único ambiente.

### N2 — Histórico

Permitir consulta organizada do histórico do paciente.

### N3 — Registro de sessões

Facilitar o registro das sessões realizadas.

### N4 — Planos e objetivos

Organizar planos de intervenção e objetivos/targets.

### N5 — Evolução

Permitir acompanhar a evolução ao longo do acompanhamento.

### N6 — Supervisões e reavaliações

Apoiar a organização e consulta das informações utilizadas em supervisões e reavaliações.

### N7 — Relatórios

Facilitar a organização e geração de relatórios.

### N8 — Redução de retrabalho

Reduzir repetição de informações e tarefas manuais.

### N9 — Simplicidade

O sistema precisa ser simples e rápido para utilização na rotina.

### N10 — Controle de acesso

As informações precisam ser protegidas de acordo com o perfil e as permissões do usuário.

---

# 7. QUEM UTILIZA O SISTEMA

Os usuários principais são profissionais e gestores da clínica.

Entre eles podem existir funções como:

* administração;
* coordenação;
* supervisão;
* profissionais/aplicadores;
* profissionais responsáveis pelo acompanhamento dos pacientes.

O sistema deve considerar que nem todo usuário necessariamente terá acesso às mesmas informações.

Por isso, autenticação e autorização fazem parte do núcleo do produto.

A criança/adolescente é o **paciente/beneficiário do acompanhamento**, mas não é considerada o usuário principal do sistema no MVP.

A família também é uma parte importante do contexto do atendimento, mas um portal específico para familiares não faz parte do MVP atual.

---

# 8. FLUXO CONCEITUAL DO ACOMPANHAMENTO

O sistema deve refletir, sem tentar impor uma metodologia clínica própria, o fluxo de trabalho identificado na clínica.

De maneira conceitual, o acompanhamento pode envolver:

```text
Paciente
   ↓
Anamnese / avaliação
   ↓
Planejamento individualizado
   ↓
Plano de intervenção
   ↓
Objetivos / targets
   ↓
Sessões
   ↓
Registros / coleta
   ↓
Evolução
   ↓
Supervisões
   ↓
Reavaliações
   ↓
Relatórios
```

Esse fluxo serve para compreender o domínio.

Não significa que todos esses elementos já estejam definidos como telas independentes ou que todos os campos estejam fechados.

---

# 9. PACIENTES

O paciente é uma das entidades centrais do L.U.M.E.

A plataforma deve permitir:

* cadastrar pacientes;
* consultar pacientes;
* visualizar informações;
* acessar histórico;
* consultar evolução;
* acessar registros relacionados;
* relacionar profissionais;
* relacionar responsáveis.

O cadastro deve ser construído pensando na rotina real da clínica e evitando excesso de campos desnecessários.

O sistema deve evitar duplicidade de informações.

---

# 10. RESPONSÁVEIS

O paciente pode possuir responsáveis.

A estrutura exata dos dados dos responsáveis ainda pode ser refinada conforme a validação da clínica.

Portanto, não inventar informações clínicas ou administrativas sem necessidade.

A implementação deve permitir evolução futura da estrutura.

---

# 11. PROFISSIONAIS

Profissionais podem estar vinculados a pacientes.

Essa relação é importante porque permite:

* identificar quem acompanha determinado paciente;
* controlar acesso;
* relacionar sessões;
* organizar responsabilidades;
* manter histórico das atividades.

A permissão de cada perfil deve ser determinada pela lógica de autorização definida para o sistema.

---

# 12. SESSÕES

A sessão representa um momento de atendimento/acompanhamento do paciente.

O sistema deve facilitar:

* registro;
* consulta;
* associação ao paciente;
* associação ao profissional;
* histórico.

O registro deve ser rápido.

Uma das preocupações levantadas pelos profissionais foi justamente evitar que o sistema gere mais burocracia do que a rotina atual.

Portanto:

> **A digitalização não pode transformar um registro simples em um formulário enorme.**

---

# 13. PLANOS DE INTERVENÇÃO

O L.U.M.E. deve permitir organizar planos relacionados ao acompanhamento individualizado.

A necessidade de planos foi validada.

Entretanto, alguns detalhes ainda precisam ser definidos junto à clínica, como:

* campos;
* estrutura;
* estados;
* categorias;
* organização;
* forma de atualização.

Não inventar uma estrutura clínica definitiva.

---

# 14. OBJETIVOS E TARGETS

Os objetivos/targets representam aquilo que está sendo acompanhado dentro do plano.

O sistema deve permitir:

* registrar objetivos;
* associá-los ao plano/paciente;
* acompanhar seu desenvolvimento;
* relacioná-los aos registros de evolução quando aplicável.

Ainda existem detalhes a validar sobre:

* categorias;
* status;
* critérios de conclusão;
* campos específicos.

Essas decisões não devem ser inventadas.

---

# 15. COLETA E REGISTROS ABA

A necessidade de uma forma estruturada de registrar informações relacionadas à ABA foi identificada como importante.

Porém, existe uma regra fundamental:

> **O L.U.M.E. não deve inventar uma metodologia de coleta ABA.**

Ainda precisam ser validados com a clínica aspectos como:

* formato da coleta;
* tipos de resposta;
* campos;
* métricas;
* prompts;
* critérios;
* forma de apresentação.

O sistema deve ser tecnicamente preparado para suportar essa estrutura, mas sem transformar uma decisão técnica provisória em regra clínica.

---

# 16. INDICADORES E GRÁFICOS

Os profissionais demonstraram interesse em acompanhar evolução por meio de informações organizadas e visualizações.

O sistema pode utilizar indicadores derivados de registros existentes.

Esses indicadores devem ser:

* determinísticos;
* reproduzíveis;
* explicáveis;
* baseados nos dados registrados.

O sistema não deve utilizar os indicadores para:

* diagnosticar;
* prever resultados clínicos;
* recomendar tratamentos;
* substituir decisões profissionais.

Um indicador pode mostrar um resultado calculado a partir dos registros.

A interpretação continua sendo responsabilidade do profissional.

---

# 17. RELATÓRIOS

Os relatórios são uma parte importante do produto porque os profissionais relataram que sua elaboração pode consumir bastante tempo e envolver repetição de informações.

Em um dos relatos, foi mencionada uma situação em que a elaboração de um relatório poderia levar aproximadamente **2 a 4 dias**.

O L.U.M.E. deve reduzir esse trabalho através da organização das informações já existentes no sistema.

A ideia é permitir que o relatório seja construído a partir de dados registrados ao longo do acompanhamento.

Porém, o relatório deve continuar sujeito à revisão profissional.

O sistema não deve produzir uma conclusão clínica automática e apresentá-la como verdade.

---

# 18. GRÁFICOS NOS RELATÓRIOS

Durante o teste do protótipo surgiu uma pergunta específica da clínica:

> Os gráficos e indicadores apresentados no sistema poderão ser incluídos automaticamente nos relatórios?

Essa pergunta revelou uma necessidade de definir melhor a integração entre:

```text
registros
   ↓
indicadores
   ↓
gráficos
   ↓
relatórios
```

Essa integração é uma decisão de produto que precisa ser definida.

Não assumir automaticamente que todos os gráficos devem aparecer em todos os relatórios.

---

# 19. SUPERVISÕES E REAVALIAÇÕES

As entrevistas mostraram que supervisões e reavaliações são atividades relevantes na rotina.

O L.U.M.E. deve ajudar a organizar as informações relacionadas a esses momentos.

O objetivo não é criar um sistema complexo de gestão de supervisores.

O objetivo é permitir que as informações necessárias estejam disponíveis e organizadas.

Isso pode envolver:

* histórico;
* evolução;
* objetivos;
* registros;
* informações utilizadas durante supervisões;
* informações utilizadas em reavaliações.

---

# 20. AUDITORIA

Como o sistema trabalha com informações sensíveis, alterações relevantes precisam ser rastreáveis.

A auditoria deve permitir identificar eventos relevantes do sistema.

O objetivo é melhorar:

* segurança;
* rastreabilidade;
* responsabilidade;
* investigação de alterações.

Não transformar a auditoria em uma funcionalidade visual exageradamente complexa.

---

# 21. SEGURANÇA

O L.U.M.E. trabalha com informações relacionadas a crianças e adolescentes e potencialmente com dados sensíveis.

Por isso, segurança é uma preocupação estrutural.

O sistema deve considerar:

* autenticação;
* autorização;
* controle por função/permissão;
* proteção de dados;
* RLS quando aplicável;
* buckets privados para arquivos;
* variáveis de ambiente;
* separação entre ambientes;
* dados fictícios durante desenvolvimento.

Nunca utilizar dados reais da clínica no desenvolvimento, screenshots, seeds públicas ou Git.

---

# 22. IA

A IA generativa **não faz parte do MVP atual**.

Isso é intencional.

O projeto trabalha com dados potencialmente sensíveis de crianças e adolescentes.

Além disso, funcionalidades clínicas automatizadas poderiam gerar problemas relacionados a:

* privacidade;
* segurança;
* governança;
* responsabilidade profissional;
* interpretação;
* custo;
* confiabilidade.

Portanto, o L.U.M.E. pode eventualmente possuir recursos inteligentes no futuro, mas isso não deve ser tratado como parte do MVP.

Os indicadores atuais devem ser determinísticos.

---

# 23. FEEDBACK DO PROTÓTIPO

Depois que o protótipo de alta fidelidade foi apresentado aos profissionais da clínica, o retorno foi positivo.

O feedback principal foi:

> "O programa atendeu às nossas expectativas e acredito que vai ser muito funcional no nosso dia a dia."

Esse retorno é importante porque indica que a proposta central do produto — organizar e centralizar a rotina — foi compreendida e considerada útil.

Porém, o teste também trouxe novas ideias.

---

# 24. SUGESTÕES RECEBIDAS DA CLÍNICA

Durante o teste, os profissionais sugeriram:

### 1. Anexos

Um local para anexar:

* laudos;
* relatórios médicos;
* documentos;
* relatórios de outros profissionais.

### 2. Perfil do aluno

Um espaço específico para registrar informações relacionadas ao perfil do aluno/paciente.

### 3. Agenda

Uma agenda para organizar os atendimentos.

### 4. Anamnese

Um espaço específico para anamnese.

### 5. Financeiro

Possibilidade de incluir funcionalidades financeiras para a gestão da clínica.

### 6. Gráficos nos relatórios

Foi levantada a possibilidade de integrar os gráficos e indicadores aos relatórios.

---

# 25. COMO INTERPRETAR O FEEDBACK

Essas sugestões são importantes, mas não devem ser interpretadas automaticamente como requisitos definitivos do MVP.

O teste mostrou algo importante:

O problema percebido pelos profissionais é maior do que simplesmente "ter uma tela para registrar sessões".

Eles enxergaram o L.U.M.E. como uma possível plataforma central para diferentes informações da clínica.

Isso representa uma oportunidade de evolução.

Porém, também representa um risco de aumento excessivo de escopo.

Por isso, deve existir uma separação entre:

### MVP

Funcionalidades necessárias para resolver o problema principal.

### Evolução

Funcionalidades sugeridas pelos usuários que precisam ser analisadas e priorizadas.

### Futuro

Funcionalidades que podem fazer parte de versões posteriores.

---

# 26. PRINCIPAL APRENDIZADO DO PROTÓTIPO

Antes do protótipo, a equipe tinha como foco principal centralizar:

* pacientes;
* sessões;
* planos;
* objetivos;
* evolução;
* supervisões;
* relatórios.

Depois de apresentar o protótipo, percebeu-se que os profissionais enxergam valor em centralizar também informações complementares.

Isso mudou parcialmente a visão do produto.

O sistema não precisa necessariamente implementar tudo imediatamente.

Mas sua arquitetura deve evitar impedir essas evoluções.

Por exemplo, se futuramente a clínica decidir incluir documentos e laudos, a arquitetura não deve tornar isso impossível.

---

# 27. O QUE NÃO MUDOU

Apesar das novas sugestões, o problema principal continua o mesmo.

O núcleo do L.U.M.E. continua sendo:

```text
Centralização
      +
Organização
      +
Histórico
      +
Redução de retrabalho
      +
Facilidade de acompanhamento
      +
Segurança
```

As novas funcionalidades não devem desviar o produto desse objetivo.

---

# 28. VISÃO DO PRODUTO

A visão de longo prazo do L.U.M.E. é funcionar como um ambiente central de gestão das informações relacionadas ao acompanhamento psicopedagógico da clínica.

Imagine a situação:

Um profissional entra no sistema.

Ele consegue visualizar os pacientes aos quais possui acesso.

Seleciona um paciente.

A partir desse paciente consegue encontrar:

* informações cadastrais;
* responsáveis;
* profissionais vinculados;
* histórico;
* sessões;
* planos;
* objetivos;
* evolução;
* supervisões;
* reavaliações;
* relatórios.

Em vez de procurar essas informações em diferentes documentos, elas ficam relacionadas dentro do mesmo sistema.

---

# 29. EXPERIÊNCIA DE USO

O L.U.M.E. não deve parecer um sistema burocrático.

A experiência desejada é:

**Entrar → localizar → registrar → consultar → acompanhar.**

Os profissionais precisam conseguir executar tarefas comuns sem navegar por uma quantidade excessiva de telas.

A interface deve priorizar:

* clareza;
* rapidez;
* organização;
* leitura;
* consistência;
* baixa fricção.

---

# 30. O QUE O L.U.M.E. NÃO É

O L.U.M.E. não deve ser tratado como:

* um sistema financeiro completo;
* um ERP;
* um sistema de agenda completo;
* um sistema hospitalar;
* um sistema de diagnóstico;
* um sistema de recomendação clínica;
* uma IA médica;
* um portal para familiares;
* um aplicativo de mensagens;
* um sistema escolar;
* uma plataforma de telemedicina.

Essas áreas podem eventualmente ser consideradas em versões futuras, mas não definem o núcleo atual do produto.

---

# 31. PRINCÍPIO DE DESIGN DO PRODUTO

Toda funcionalidade nova deve responder a uma pergunta:

> **Isso ajuda o profissional a organizar, registrar, consultar ou acompanhar as informações do paciente de maneira mais simples e segura?**

Se a resposta for não, a funcionalidade deve ser questionada antes de entrar no produto.

---

# 32. PRINCÍPIO DE DADOS

Sempre que possível:

> **Uma informação deve possuir uma fonte única e organizada.**

Outras telas devem consumir essa informação em vez de criar cópias independentes.

Isso é especialmente importante para:

* histórico;
* evolução;
* sessões;
* objetivos;
* relatórios;
* indicadores.

Essa abordagem reduz:

* duplicidade;
* inconsistência;
* retrabalho;
* manutenção manual.

---

# 33. PRINCÍPIO CLÍNICO

O sistema organiza informações.

O sistema não decide pelo profissional.

Por isso, qualquer funcionalidade que envolva:

* interpretação;
* diagnóstico;
* recomendação;
* prognóstico;
* decisão terapêutica

deve ser tratada como algo fora do escopo atual e submetida a uma decisão específica antes de implementação.

---

# 34. PRINCÍPIO DE EVOLUÇÃO

O L.U.M.E. está sendo desenvolvido em etapas.

Nem todas as decisões do produto estão fechadas.

Isso é esperado.

Alguns pontos ainda precisam ser validados com a clínica, principalmente:

* formato detalhado da coleta ABA;
* tipos de resposta;
* métricas;
* indicadores;
* estrutura de planos;
* estrutura dos objetivos;
* detalhes dos responsáveis;
* permissões;
* arquivamento;
* estrutura definitiva dos relatórios;
* integração de gráficos nos relatórios;
* necessidade e formato de anexos;
* necessidade de agenda;
* necessidade de anamnese;
* necessidade de funcionalidades financeiras.

O código deve ser preparado para evolução sem transformar essas decisões abertas em regras rígidas.

---

# 35. OBJETIVO FINAL DA IMPLEMENTAÇÃO

A implementação não deve simplesmente reproduzir telas.

Ela deve transformar o protótipo em um sistema funcional mantendo a intenção original.

O resultado desejado é:

```text
Protótipo de alta fidelidade
          ↓
Interface funcional
          ↓
Dados reais persistidos
          ↓
Autenticação
          ↓
Autorização
          ↓
Fluxos reais
          ↓
Histórico
          ↓
Evolução
          ↓
Relatórios
          ↓
Segurança e auditoria
```

A interface deve continuar reconhecível para quem viu o protótipo.

A diferença é que os dados deixarão de ser apenas demonstrações e passarão a existir em uma estrutura real.

---

# 36. CRITÉRIO MAIS IMPORTANTE

Ao tomar uma decisão durante o desenvolvimento, considere esta ordem:

1. **O que foi validado com a clínica;**
2. **O que está documentado nos requisitos;**
3. **O que está definido na especificação técnica;**
4. **Segurança e proteção dos dados;**
5. **Simplicidade da implementação;**
6. **Fidelidade ao protótipo;**
7. **Facilidade de evolução futura.**

Quando houver conflito entre uma implementação conveniente e um requisito validado, o requisito deve prevalecer.

Quando não houver requisito definido, não invente uma regra de negócio apenas para preencher a lacuna.

Pergunte ou implemente uma solução técnica provisória claramente identificada como tal.
