# L.U.M.E. — Modelo de dados (MER e DER)

Derivado do schema real em `supabase/migrations/` (última migration:
`20261109225246_secure_clear_login_verification.sql`) e conferido contra
um banco local recém-migrado (colunas, constraints e regras de `ON DELETE`).
Onde o código implementa uma estrutura que o produto ainda marca como
**A VALIDAR**, ela aparece aqui como **PROVISÓRIO** — o diagrama descreve o
que existe, não congela a regra. As referências `RFxx` remetem aos
requisitos funcionais da especificação de produto (documento interno, não
versionado).

Ao criar uma migration que altere o schema, atualize este arquivo no mesmo
commit.

---

## 1. MER — Modelo Entidade-Relacionamento (conceitual)

Notação Chen adaptada: retângulo = entidade, losango = relacionamento,
rótulo da aresta = cardinalidade daquele lado.

```mermaid
flowchart LR
    %% Entidades
    CLI[Clínica]
    USU[Usuário]
    PAC[Paciente]
    PLA[Plano de intervenção]
    OBJ[Objetivo / Target]
    SES[Sessão]
    COL[Registro de coleta ABA]
    ATI[Atividade]
    AVA[Avaliação]
    ANE[Anexo]
    AGE[Agendamento]
    SUP[Supervisão]
    REL[Relatório]
    PRE[Pré-cadastro]
    TAR[Tarefa de admissão]
    AUD[Evento de auditoria]

    %% Relacionamentos
    R1{possui}
    R2{atende}
    R3{é aplicador principal de}
    R4{tem}
    R5{contém}
    R6{recebe}
    R7{realiza}
    R8{registra}
    R9{mede}
    R10{tem}
    R11{trabalha}
    R12{ilustra}
    R13{tem}
    R14{tem}
    R15{tem}
    R16{marca}
    R17{supervisiona}
    R18{é supervisionado em}
    R19{tem}
    R20{gera}
    R21{triagem de}
    R22{converte em}
    R23{checklist de}
    R24{responde por}
    R25{executa}
    R26{registra}

    CLI -- "1" --- R1 -- "N" --- USU
    CLI -- "1" --- R2 -- "N" --- PAC
    USU -- "0..1" --- R3 -- "N" --- PAC

    PAC -- "1" --- R4 -- "N" --- PLA
    PLA -- "1" --- R5 -- "N" --- OBJ

    PAC -- "1" --- R6 -- "N" --- SES
    USU -- "1" --- R7 -- "N" --- SES

    SES -- "1" --- R8 -- "N" --- COL
    OBJ -- "1" --- R9 -- "N" --- COL

    PAC -- "1" --- R10 -- "N" --- ATI
    OBJ -- "0..1" --- R11 -- "N" --- ATI
    ANE -- "0..1" --- R12 -- "N" --- ATI

    PAC -- "1" --- R13 -- "N" --- AVA
    PAC -- "1" --- R14 -- "N" --- ANE
    PAC -- "1" --- R15 -- "N" --- AGE
    USU -- "1" --- R16 -- "N" --- AGE

    USU -- "1" --- R17 -- "N" --- SUP
    USU -- "1" --- R18 -- "N" --- SUP

    PAC -- "1" --- R19 -- "N" --- REL
    USU -- "1" --- R20 -- "N" --- REL

    CLI -- "1" --- R21 -- "N" --- PRE
    PRE -- "0..1" --- R22 -- "0..1" --- PAC
    PRE -- "1" --- R23 -- "N" --- TAR
    USU -- "0..1" --- R24 -- "N" --- TAR

    USU -- "0..1" --- R25 -- "N" --- AUD
    CLI -- "0..1" --- R26 -- "N" --- AUD
```

Notas do MER:

- **Sessão × Objetivo** é N:N, resolvido pela entidade associativa
  *Registro de coleta ABA* (no máximo um registro por objetivo por
  sessão).
- **Responsável** não é entidade no código: é atributo do Paciente
  (`guardian_name`, `guardian_contact`) — **PROVISÓRIO**, RF04 segue
  **A VALIDAR**.
- **Vínculo Profissional–Paciente** não é N:N no código: é um
  aplicador principal por paciente (`primary_aplicador_id`) —
  **PROVISÓRIO**, matriz de vínculo segue **A VALIDAR**.
- **Indicador** não é entidade persistida: é calculado sob demanda a
  partir das coletas (`src/lib/objectiveSuggestions.ts`,
  `src/lib/reportChart.ts`).
- Toda entidade de negócio pertence a uma Clínica (isolamento
  multi-clínica); no MER aparece só onde a relação é direta e
  semântica — as demais herdam a clínica pelo Paciente.

---

## 2. DER — Diagrama Entidade-Relacionamento (lógico/físico)

Notação pé-de-galinha, tabelas e colunas como estão no Postgres.
`clinic_id` redundante em tabelas filhas é validado por trigger
(`enforce_same_clinic_ref()`), não só pela FK.

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "autentica"
    CLINICS ||--o{ PROFILES : "tem"
    CLINICS ||--o{ PATIENTS : "tem"
    PROFILES |o--o{ PATIENTS : "aplicador principal"

    PATIENTS ||--o{ INTERVENTION_PLANS : "tem"
    INTERVENTION_PLANS ||--o{ OBJECTIVES : "contém"

    CLINICS ||--o{ SESSIONS : "tem"
    PATIENTS ||--o{ SESSIONS : "recebe"
    PROFILES ||--o{ SESSIONS : "profissional / created_by"
    SESSIONS ||--o{ SESSION_OBJECTIVE_RECORDS : "registra"
    OBJECTIVES ||--o{ SESSION_OBJECTIVE_RECORDS : "é medido em"

    CLINICS ||--o{ ACTIVITIES : "tem"
    PATIENTS ||--o{ ACTIVITIES : "tem"
    OBJECTIVES |o--o{ ACTIVITIES : "trabalha"
    PATIENT_ATTACHMENTS |o--o{ ACTIVITIES : "origem importada"
    PROFILES ||--o{ ACTIVITIES : "created_by"

    CLINICS ||--o{ PATIENT_ASSESSMENTS : "tem"
    PATIENTS ||--o{ PATIENT_ASSESSMENTS : "tem"
    PROFILES ||--o{ PATIENT_ASSESSMENTS : "created_by"

    CLINICS ||--o{ PATIENT_ATTACHMENTS : "tem"
    PATIENTS ||--o{ PATIENT_ATTACHMENTS : "tem"
    PROFILES ||--o{ PATIENT_ATTACHMENTS : "uploaded_by"

    CLINICS ||--o{ APPOINTMENTS : "tem"
    PATIENTS ||--o{ APPOINTMENTS : "tem"
    PROFILES ||--o{ APPOINTMENTS : "profissional / created_by"

    CLINICS ||--o{ SUPERVISIONS : "tem"
    PROFILES ||--o{ SUPERVISIONS : "professional_id / supervisor_id"

    CLINICS ||--o{ REPORTS : "tem"
    PATIENTS ||--o{ REPORTS : "tem"
    PROFILES ||--o{ REPORTS : "generated_by"

    CLINICS ||--o{ PATIENT_PREREGISTRATIONS : "tem"
    PROFILES ||--o{ PATIENT_PREREGISTRATIONS : "created_by"
    PATIENTS |o--o| PATIENT_PREREGISTRATIONS : "converted_patient_id"
    PATIENT_PREREGISTRATIONS ||--o{ PREREGISTRATION_TASKS : "checklist"
    PROFILES |o--o{ PREREGISTRATION_TASKS : "assigned_to / completed_by"

    CLINICS |o--o{ AUDIT_LOG : "clinic_id"
    PROFILES |o--o{ AUDIT_LOG : "actor_id"

    AUTH_USERS {
        uuid id PK
        text email
        jsonb raw_app_meta_data "role, clinic_id (só service_role escreve)"
    }

    CLINICS {
        uuid id PK
        text slug UK "lower(slug) único, formato kebab"
        text cnpj UK "is_valid_cnpj()"
        text legal_name "not blank"
        text trade_name
        text registration_status
        text address_street
        text address_number
        text address_complement
        text address_district
        text address_city
        text address_state
        text address_zip
        text phone
        text email
        text cnae
        text technical_responsible
        text status "ativa | inativa"
        jsonb cnpj_data
        text cnpj_source
        timestamptz cnpj_fetched_at
        timestamptz created_at
        timestamptz updated_at
    }

    PROFILES {
        uuid id PK, FK "auth.users.id"
        uuid clinic_id FK
        text full_name
        text email
        text role "admin | supervisor | aplicador"
        timestamptz created_at
    }

    PATIENTS {
        uuid id PK
        uuid clinic_id FK
        text full_name "not blank"
        date birth_date "<= hoje"
        text aba_level
        text status "ativo | pausado | inativo"
        text guardian_name "PROVISÓRIO (RF04)"
        text guardian_contact "PROVISÓRIO (RF04)"
        uuid primary_aplicador_id FK "PROVISÓRIO (RF05)"
        date start_date
        text profile_notes
        text anamnesis
        timestamptz archived_at
        timestamptz created_at
        timestamptz updated_at
    }

    INTERVENTION_PLANS {
        uuid id PK
        uuid patient_id FK
        text title
        text status "ativo | concluido | suspenso — PROVISÓRIO"
        date started_at
        text notes
        timestamptz created_at
    }

    OBJECTIVES {
        uuid id PK
        uuid intervention_plan_id FK
        text name "not blank"
        text program_name
        text status "em-andamento | adquirido | introduzido | em-espera — PROVISÓRIO"
        numeric target_value "0 < x <= 100, default 80 — PROVISÓRIO"
        timestamptz created_at
        timestamptz updated_at
    }

    SESSIONS {
        uuid id PK
        uuid clinic_id FK
        uuid patient_id FK "on delete restrict"
        uuid professional_id FK
        timestamptz started_at
        integer duration_minutes "1..480"
        text location "Clínica | Domicílio | Escola | Remoto"
        text_array behaviors
        text observations "obrigatório"
        text intercurrences
        text general_notes
        uuid created_by FK
        timestamptz created_at
    }

    SESSION_OBJECTIVE_RECORDS {
        uuid id PK
        uuid session_id FK "UK (session_id, objective_id)"
        uuid objective_id FK
        numeric score "0..10 — PROVISÓRIO (RF09)"
        text help_level "PROVISÓRIO (RF09)"
    }

    ACTIVITIES {
        uuid id PK
        uuid clinic_id FK
        uuid patient_id FK
        uuid objective_id FK "nullable, set null"
        uuid attachment_id FK "nullable, set null"
        text program_name
        text name "not blank"
        text description
        text source "manual | importada"
        uuid created_by FK
        timestamptz created_at
    }

    PATIENT_ASSESSMENTS {
        uuid id PK
        uuid clinic_id FK
        uuid patient_id FK
        text assessment_type "not blank"
        text domain
        date assessment_date "<= hoje"
        numeric score ">= 0, <= max_score"
        numeric max_score "> 0"
        text level
        text notes
        uuid created_by FK
        timestamptz created_at
    }

    PATIENT_ATTACHMENTS {
        uuid id PK
        uuid clinic_id FK
        uuid patient_id FK
        text storage_path UK "bucket privado"
        text file_name
        text category
        uuid uploaded_by FK
        timestamptz created_at
    }

    APPOINTMENTS {
        uuid id PK
        uuid clinic_id FK
        uuid patient_id FK
        uuid professional_id FK
        timestamptz scheduled_at
        integer duration_minutes "1..480"
        text location "Clínica | Domicílio | Escola | Remoto"
        text status "agendado | concluido | cancelado | falta"
        text notes
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    SUPERVISIONS {
        uuid id PK
        uuid clinic_id FK
        uuid professional_id FK
        uuid supervisor_id FK
        date occurred_on
        text notes
        date next_supervision_on
        timestamptz created_at
    }

    REPORTS {
        uuid id PK
        uuid clinic_id FK
        uuid patient_id FK
        date period_start
        date period_end
        text analysis "obrigatório"
        uuid generated_by FK
        timestamptz created_at
    }

    PATIENT_PREREGISTRATIONS {
        uuid id PK
        uuid clinic_id FK
        text full_name "not blank"
        text guardian_name "not blank"
        text guardian_contact
        text referral_reason
        text notes
        text status "em-triagem | convertido | descartado"
        uuid converted_patient_id FK "nullable"
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    PREREGISTRATION_TASKS {
        uuid id PK
        uuid preregistration_id FK "UK (preregistration_id, task_type)"
        text task_type "confirmar_dados | agendar_avaliacao | realizar_anamnese | definir_aplicador"
        text status "pendente | concluido"
        uuid assigned_to FK "nullable"
        date due_date
        timestamptz completed_at
        uuid completed_by FK "nullable"
        timestamptz created_at
    }

    AUDIT_LOG {
        bigint id PK "identity"
        uuid clinic_id FK "nullable"
        uuid actor_id FK "nullable"
        text action
        text entity_type
        uuid entity_id "referência lógica, sem FK"
        timestamptz occurred_at
        jsonb metadata
    }
```

### 2.1 Tabelas técnicas (sem relacionamento com o domínio)

Suporte a segurança de login, à Edge Function `lookup-cnpj` e à trilha de
auditoria automática. Não guardam dado de paciente. `audit_trail` é só
leitura para admin/supervisor da própria clínica (ver
[`AUDITORIA.md`](AUDITORIA.md)); as demais não são acessíveis pelo
frontend via RLS. `audit_trail` não tem FK de propósito (`actor_id`,
`clinic_id` e `record_id` são referências lógicas): a trilha sobrevive à
exclusão do usuário, da clínica ou do registro.

```mermaid
erDiagram
    LOGIN_ATTEMPTS {
        bigint id PK "identity"
        text email
        boolean succeeded
        timestamptz created_at
    }
    LOGIN_LOCKOUTS {
        text email PK
        timestamptz locked_until
        boolean requires_verification
        timestamptz updated_at
    }
    CNPJ_LOOKUP_CACHE {
        text cnpj PK "is_valid_cnpj()"
        text source
        jsonb raw_data
        timestamptz fetched_at
        timestamptz expires_at
    }
    AUDIT_TRAIL {
        bigint id PK "identity"
        timestamptz occurred_at
        uuid actor_id "auth.uid(); referência lógica"
        text actor_role "papel do JWT"
        uuid clinic_id "referência lógica"
        text table_name
        uuid record_id "referência lógica"
        text operation "INSERT | UPDATE | DELETE"
        text_array changed_fields "só nomes, só em UPDATE"
    }
```

### 2.2 Regras de integridade que o diagrama não mostra

- `enforce_same_clinic_ref()` — trigger que impede referenciar paciente,
  profissional ou pré-cadastro de outra clínica; `activities` tem
  trigger dedicada que também exige que objetivo e anexo sejam do mesmo
  paciente.
- RLS em todas as tabelas: `admin`/`supervisor` enxergam a clínica
  inteira; `aplicador` enxerga só pacientes onde é
  `primary_aplicador_id` (`is_own_patient()`) e sessões em que é o
  profissional.
- `profiles.role`/`clinic_id` vêm de `auth.users.raw_app_meta_data`
  (nunca de `user_metadata`).
- Triggers `audit_trail_*` (AFTER INSERT/UPDATE/DELETE) em todas as
  tabelas de domínio acima, inclusive `profiles` e `clinics`, gravam em
  `audit_trail` sem copiar valores.
- `ON DELETE CASCADE`: excluir um objetivo apaga os registros de coleta
  dele; excluir um plano apaga objetivos e coletas; `sessions.patient_id`
  é `RESTRICT` (paciente com sessão não pode ser apagado).

