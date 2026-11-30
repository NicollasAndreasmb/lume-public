/**
 * Arquivo: format.test.ts
 *
 * Objetivo:
 * Testes unitários das funções puras de src/lib/format.ts.
 *
 * Links:
 * - ver src/lib/format.ts (funções testadas)
 * - ver vitest.config.ts (config de execução — `pnpm test`)
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  ageFromBirthDate,
  dateInputOf,
  startOfLocalDayIso,
  formatDateTime,
  formatFullDate,
  formatMonthYear,
  formatRelativeOrDate,
  greetingForHour,
  initialsOf,
  matchesSearch,
} from './format';

describe('initialsOf', () => {
  it('pega a primeira letra dos dois primeiros nomes', () => {
    expect(initialsOf('Lucas Ferreira')).toBe('LF');
  });

  it('lida com nome único', () => {
    expect(initialsOf('Madonna')).toBe('M');
  });

  it('ignora espaços duplicados', () => {
    expect(initialsOf('Ana  Paula Rocha')).toBe('AP');
  });
});

describe('ageFromBirthDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-10T12:00:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('calcula a idade quando o aniversário já passou este ano', () => {
    expect(ageFromBirthDate('2019-03-10')).toBe(7);
  });

  it('não soma o ano ainda não completado (aniversário futuro)', () => {
    expect(ageFromBirthDate('2019-12-25')).toBe(6);
  });

  it('conta o aniversário no próprio dia', () => {
    expect(ageFromBirthDate('2019-09-10')).toBe(7);
  });
});

describe('formatMonthYear', () => {
  it('formata como "Mar/2024"', () => {
    expect(formatMonthYear('2024-03-01')).toBe('Mar/2024');
  });
});

describe('formatFullDate', () => {
  it('formata como dd/mm/aaaa', () => {
    expect(formatFullDate('2026-08-28T12:00:00')).toBe('28/08/2026');
  });
});

describe('formatDateTime', () => {
  it('inclui data e horário com zero à esquerda', () => {
    expect(formatDateTime('2026-08-28T09:05:00')).toBe('28/08/2026 09:05');
  });
});

describe('dateInputOf', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('não adianta a data à noite no horário de Brasília (bug: toISOString().slice(0,10) usaria UTC e já mostraria o dia seguinte)', () => {
    // 22h de 10/09 em America/Sao_Paulo (UTC-3) = 01h de 11/09 em UTC.
    vi.setSystemTime(new Date('2026-09-10T22:00:00-03:00'));
    expect(dateInputOf(new Date())).toBe('2026-09-10');
  });

  it('formata com zero à esquerda em mês e dia', () => {
    expect(dateInputOf(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('startOfLocalDayIso', () => {
  it('devolve a meia-noite LOCAL do dia (não a meia-noite UTC)', () => {
    const instant = new Date(startOfLocalDayIso('2026-11-16'));
    expect([instant.getFullYear(), instant.getMonth(), instant.getDate(), instant.getHours(), instant.getMinutes()]).toEqual([2026, 10, 16, 0, 0]);
  });

  it('um atendimento às 21h31 locais fica antes do início do dia seguinte', () => {
    const session = new Date(2026, 10, 16, 21, 31).toISOString();
    expect(session >= startOfLocalDayIso('2026-11-16')).toBe(true);
    expect(session < startOfLocalDayIso('2026-11-17')).toBe(true);
  });
});

describe('greetingForHour', () => {
  it('04h59 → Boa noite', () => {
    expect(greetingForHour(4)).toBe('Boa noite');
  });

  it('05h00 → Bom dia', () => {
    expect(greetingForHour(5)).toBe('Bom dia');
  });

  it('11h59 → Bom dia', () => {
    expect(greetingForHour(11)).toBe('Bom dia');
  });

  it('12h00 → Boa tarde', () => {
    expect(greetingForHour(12)).toBe('Boa tarde');
  });

  it('17h59 → Boa tarde', () => {
    expect(greetingForHour(17)).toBe('Boa tarde');
  });

  it('18h00 → Boa noite', () => {
    expect(greetingForHour(18)).toBe('Boa noite');
  });

  it('23h59 → Boa noite', () => {
    expect(greetingForHour(23)).toBe('Boa noite');
  });

  it('00h00 → Boa noite', () => {
    expect(greetingForHour(0)).toBe('Boa noite');
  });
});

describe('formatRelativeOrDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-10T18:00:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('retorna "Nunca" para valor nulo', () => {
    expect(formatRelativeOrDate(null)).toBe('Nunca');
  });

  it('retorna "Hoje" para a data atual', () => {
    expect(formatRelativeOrDate('2026-09-10T08:00:00')).toBe('Hoje');
  });

  it('retorna "Ontem" para o dia anterior', () => {
    expect(formatRelativeOrDate('2026-09-09T08:00:00')).toBe('Ontem');
  });

  it('retorna dd/mm para datas mais antigas', () => {
    expect(formatRelativeOrDate('2026-08-28T08:00:00')).toBe('28/08');
  });
});

describe('matchesSearch', () => {
  it('ignora maiúsculas e acentos', () => {
    expect(matchesSearch('comunicacao', 'Comunicação')).toBe(true);
    expect(matchesSearch('IMITAÇÃO', 'imitacao motora')).toBe(true);
  });

  it('exige todas as palavras, em qualquer um dos textos', () => {
    expect(matchesSearch('pedido verbal', 'Pedido de itens', 'Comunicação verbal')).toBe(true);
    expect(matchesSearch('pedido motora', 'Pedido de itens', 'Comunicação verbal')).toBe(false);
  });

  it('termo vazio ou só espaços casa com tudo', () => {
    expect(matchesSearch('', 'qualquer')).toBe(true);
    expect(matchesSearch('   ', 'qualquer')).toBe(true);
  });
});
