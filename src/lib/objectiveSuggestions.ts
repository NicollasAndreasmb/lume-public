/**
 * Arquivo: objectiveSuggestions.ts
 *
 * Objetivo:
 * Sugerir, a partir de regras simples e explicáveis sobre os objetivos já
 * registrados de um paciente, possíveis próximos passos — nunca uma
 * decisão automática.
 *
 * Princípio (ver documento de contexto do produto, seções 16 e 33): o
 * sistema organiza informação e pode apontar padrões determinísticos e
 * reproduzíveis a partir dos próprios dados registrados, mas não
 * interpreta, diagnostica, nem decide pelo profissional. Por isso cada
 * sugestão aqui é 100% derivável dos objetivos já visíveis na tela (sem
 * IA, sem heurística oculta) e a UI (PatientProfile.tsx) apresenta isso
 * como sugestão dispensável, nunca como uma ação já tomada.
 *
 * Responsabilidades:
 * - detectar objetivo "em-andamento" que já atingiu a meta e ainda não foi
 *   marcado como adquirido;
 * - detectar paciente sem nenhum objetivo "em-andamento" ativo, com
 *   objetivos "em-espera" disponíveis para iniciar;
 * - detectar programa cujo objetivo mais recente foi adquirido sem nenhum
 *   objetivo novo cadastrado na sequência (possível próximo passo do
 *   mesmo programa).
 *
 * Principais funções:
 * - computeObjectiveSuggestions()
 *
 * Links:
 * - ver src/lib/objectiveSuggestions.test.ts (testes de cada regra)
 * - ver src/views/PatientProfile.tsx (aba "Objetivos", único consumidor)
 */

import type { Objective } from '../types';

export type SuggestionKind = 'promover' | 'iniciar' | 'proximo-passo';

export interface ObjectiveSuggestion {
  id: string;
  kind: SuggestionKind;
  objectiveId?: string;
  message: string;
}

export function computeObjectiveSuggestions(objectives: Objective[]): ObjectiveSuggestion[] {
  const suggestions: ObjectiveSuggestion[] = [];

  const emAndamento = objectives.filter(o => o.status === 'em-andamento');
  const emEspera = objectives.filter(o => o.status === 'em-espera');
  const adquiridos = objectives.filter(o => o.status === 'adquirido');

  emAndamento.forEach(o => {
    const last = o.recentScores[o.recentScores.length - 1];
    if (last !== undefined && last >= o.target) {
      suggestions.push({
        id: `promover-${o.id}`,
        kind: 'promover',
        objectiveId: o.id,
        message: `"${o.name}" atingiu a meta (${last}% de ${o.target}%) — considere atualizar o status para Adquirido.`,
      });
    }
  });

  if (emAndamento.length === 0 && emEspera.length > 0) {
    suggestions.push({
      id: 'iniciar-em-espera',
      kind: 'iniciar',
      objectiveId: emEspera[0].id,
      message: `Nenhum objetivo "Em andamento" no momento — "${emEspera[0].name}" está em espera e pode ser um próximo passo.`,
    });
  }

  const activeProgramNames = new Set(objectives.filter(o => o.status !== 'adquirido').map(o => o.program));
  adquiridos
    .filter(o => !activeProgramNames.has(o.program))
    .forEach(o => {
      suggestions.push({
        id: `proximo-passo-${o.id}`,
        kind: 'proximo-passo',
        objectiveId: o.id,
        message: `"${o.program}" não tem nenhum objetivo ativo depois de "${o.name}" ser adquirido — considere cadastrar o próximo passo do programa.`,
      });
    });

  return suggestions;
}
