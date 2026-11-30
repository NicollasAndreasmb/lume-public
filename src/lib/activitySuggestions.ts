/**
 * Arquivo: activitySuggestions.ts
 *
 * Objetivo:
 * Sugerir, a partir de uma regra simples e explicável, objetivos do
 * paciente que ainda não têm nenhuma atividade cadastrada — nunca uma
 * atividade pronta gerada automaticamente.
 *
 * Princípio (mesmo de src/lib/objectiveSuggestions.ts — ver documento de
 * contexto do produto, seções 16 e 33): o sistema aponta um padrão
 * determinístico e reproduzível a partir dos próprios dados já registrados
 * (objetivos e atividades já cadastradas), mas não interpreta o texto livre
 * do Perfil do aluno/Anamnese nem decide o conteúdo da atividade pelo
 * profissional. Por isso a "análise do perfil" pedida no produto é feita
 * mostrando esse texto ao lado da sugestão (ver PatientProfile.tsx, aba
 * "Atividades") para o profissional ler, nunca por uma heurística oculta ou
 * chamada a um modelo de linguagem sobre dados de saúde do paciente.
 *
 * Responsabilidades:
 * - detectar objetivo "em-andamento" ou "adquirido" sem nenhuma atividade
 *   vinculada (activities.objective_id) ainda cadastrada.
 *
 * Principais funções:
 * - computeActivitySuggestions()
 *
 * Links:
 * - ver src/lib/objectiveSuggestions.ts (mesmo princípio, aplicado a status de objetivo)
 * - ver src/views/PatientProfile.tsx (aba "Atividades", único consumidor)
 */

import type { Activity, Objective } from '../types';

export interface ActivitySuggestion {
  id: string;
  objectiveId: string;
  program: string;
  message: string;
}

export function computeActivitySuggestions(objectives: Objective[], activities: Activity[]): ActivitySuggestion[] {
  const objectiveIdsWithActivity = new Set(
    activities.map(a => a.objectiveId).filter((id): id is string => id !== null),
  );

  return objectives
    .filter(o => (o.status === 'em-andamento' || o.status === 'adquirido') && !objectiveIdsWithActivity.has(o.id))
    .map(o => ({
      id: `atividade-${o.id}`,
      objectiveId: o.id,
      program: o.program,
      message:
        o.status === 'adquirido'
          ? `"${o.name}" (${o.program}) foi adquirido e ainda não tem nenhuma atividade registrada — considere documentar o que funcionou.`
          : `"${o.name}" (${o.program}) está em andamento e ainda não tem nenhuma atividade registrada.`,
    }));
}
