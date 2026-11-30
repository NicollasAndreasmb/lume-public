/**
 * Arquivo: activitySuggestions.test.ts
 *
 * Objetivo:
 * Testes unitários da regra de src/lib/activitySuggestions.ts.
 *
 * Links:
 * - ver src/lib/activitySuggestions.ts (função testada)
 * - ver vitest.config.ts (config de execução — `pnpm test`)
 */

import { describe, expect, it } from 'vitest';
import { computeActivitySuggestions } from './activitySuggestions';
import type { Activity, Objective } from '../types';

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

function makeActivity(overrides: Partial<Activity>): Activity {
  return {
    id: 'a1',
    patientId: 'p1',
    objectiveId: null,
    objectiveName: null,
    programName: 'Programa A',
    name: 'Atividade',
    description: '',
    attachmentId: null,
    attachmentStoragePath: null,
    attachmentFileName: null,
    source: 'manual',
    createdByName: 'Aplicador(a)',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('computeActivitySuggestions', () => {
  it('não sugere nada para uma lista vazia', () => {
    expect(computeActivitySuggestions([], [])).toEqual([]);
  });

  it('sugere atividade para objetivo em andamento sem nenhuma atividade vinculada', () => {
    const o = makeObjective({ id: 'o1', status: 'em-andamento' });
    const result = computeActivitySuggestions([o], []);
    expect(result).toHaveLength(1);
    expect(result[0].objectiveId).toBe('o1');
  });

  it('sugere atividade para objetivo adquirido sem nenhuma atividade vinculada', () => {
    const o = makeObjective({ id: 'o1', status: 'adquirido' });
    const result = computeActivitySuggestions([o], []);
    expect(result).toHaveLength(1);
  });

  it('não sugere para objetivo em espera ou introduzido', () => {
    const espera = makeObjective({ id: 'o1', status: 'em-espera' });
    const introduzido = makeObjective({ id: 'o2', status: 'introduzido' });
    expect(computeActivitySuggestions([espera, introduzido], [])).toEqual([]);
  });

  it('não sugere quando o objetivo já tem uma atividade vinculada', () => {
    const o = makeObjective({ id: 'o1', status: 'em-andamento' });
    const a = makeActivity({ objectiveId: 'o1' });
    expect(computeActivitySuggestions([o], [a])).toEqual([]);
  });

  it('atividade vinculada a outro objetivo não afeta a sugestão deste', () => {
    const o = makeObjective({ id: 'o1', status: 'em-andamento' });
    const a = makeActivity({ objectiveId: 'o2' });
    const result = computeActivitySuggestions([o], [a]);
    expect(result).toHaveLength(1);
    expect(result[0].objectiveId).toBe('o1');
  });
});
