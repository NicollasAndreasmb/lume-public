/**
 * Arquivo: objectiveSuggestions.test.ts
 *
 * Objetivo:
 * Testes unitários das regras de src/lib/objectiveSuggestions.ts.
 *
 * Links:
 * - ver src/lib/objectiveSuggestions.ts (função testada)
 * - ver vitest.config.ts (config de execução — `pnpm test`)
 */

import { describe, expect, it } from 'vitest';
import { computeObjectiveSuggestions } from './objectiveSuggestions';
import type { Objective } from '../types';

function makeObjective(overrides: Partial<Objective>): Objective {
  return {
    id: 'o1',
    name: 'Objetivo',
    program: 'Programa A',
    status: 'em-andamento',
    recentScores: [],
    lastSession: '—',
    target: 80,
    ...overrides,
  };
}

describe('computeObjectiveSuggestions', () => {
  it('não sugere nada para uma lista vazia', () => {
    expect(computeObjectiveSuggestions([])).toEqual([]);
  });

  it('sugere promover quando o último score atinge a meta', () => {
    const o = makeObjective({ id: 'o1', status: 'em-andamento', target: 80, recentScores: [70, 82] });
    const result = computeObjectiveSuggestions([o]);
    expect(result).toHaveLength(1);
    expect(result[0].kind).toBe('promover');
    expect(result[0].objectiveId).toBe('o1');
  });

  it('não sugere promover quando o último score ainda não atingiu a meta', () => {
    const o = makeObjective({ status: 'em-andamento', target: 80, recentScores: [50, 60] });
    expect(computeObjectiveSuggestions([o])).toEqual([]);
  });

  it('não sugere promover objetivo sem nenhum registro de score', () => {
    const o = makeObjective({ status: 'em-andamento', target: 80, recentScores: [] });
    expect(computeObjectiveSuggestions([o])).toEqual([]);
  });

  it('sugere iniciar um objetivo em espera quando não há nenhum em andamento', () => {
    const o = makeObjective({ id: 'o2', status: 'em-espera' });
    const result = computeObjectiveSuggestions([o]);
    expect(result).toHaveLength(1);
    expect(result[0].kind).toBe('iniciar');
    expect(result[0].objectiveId).toBe('o2');
  });

  it('não sugere iniciar quando já existe objetivo em andamento', () => {
    const emAndamento = makeObjective({ id: 'o1', status: 'em-andamento', recentScores: [50] });
    const emEspera = makeObjective({ id: 'o2', status: 'em-espera' });
    const result = computeObjectiveSuggestions([emAndamento, emEspera]);
    expect(result.some(s => s.kind === 'iniciar')).toBe(false);
  });

  it('sugere próximo passo quando o programa não tem objetivo ativo após um adquirido', () => {
    const o = makeObjective({ id: 'o3', status: 'adquirido', program: 'Comunicação' });
    const result = computeObjectiveSuggestions([o]);
    expect(result).toHaveLength(1);
    expect(result[0].kind).toBe('proximo-passo');
    expect(result[0].objectiveId).toBe('o3');
  });

  it('não sugere próximo passo quando o programa já tem outro objetivo ativo', () => {
    const adquirido = makeObjective({ id: 'o3', status: 'adquirido', program: 'Comunicação' });
    const introduzido = makeObjective({ id: 'o4', status: 'introduzido', program: 'Comunicação', recentScores: [] });
    const result = computeObjectiveSuggestions([adquirido, introduzido]);
    expect(result.some(s => s.kind === 'proximo-passo')).toBe(false);
  });
});
