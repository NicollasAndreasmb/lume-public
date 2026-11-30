/**
 * Arquivo: format.ts
 *
 * Objetivo:
 * Funções pequenas de formatação reaproveitadas por componentes e serviços.
 *
 * Responsabilidades:
 * - calcular iniciais a partir de um nome;
 * - calcular idade a partir da data de nascimento;
 * - formatar datas no padrão usado nas telas (ex.: "Mar/2024");
 * - escolher a saudação ("Bom dia"/"Boa tarde"/"Boa noite") a partir da
 *   hora local do dispositivo;
 * - comparar um termo de busca com textos, sem diferenciar maiúsculas nem
 *   acentos.
 *
 * Principais funções:
 * - initialsOf()
 * - ageFromBirthDate()
 * - formatMonthYear()
 * - formatRelativeOrDate()
 * - formatFullDate()
 * - formatDateTime()
 * - dateInputOf()
 * - startOfLocalDayIso()
 * - greetingForHour()
 * - matchesSearch()
 *
 * Nota de fuso horário: uma string "YYYY-MM-DD" (sem horário) passada para
 * `new Date(...)` é interpretada como meia-noite UTC — em fusos atrás de
 * UTC (ex.: America/Sao_Paulo) isso "volta" um dia (e às vezes um mês) na
 * hora local. Colunas `date` do Postgres (birth_date, start_date, período
 * de relatório) chegam nesse formato, então toda função aqui usa
 * parseDateOnlyAsLocal() para essas datas, em vez de `new Date(str)` direto.
 *
 * O mesmo bug existe na direção oposta: `date.toISOString().slice(0, 10)`
 * (usado em vários formulários para preencher um <input type="date"> com
 * "hoje") também converte para UTC primeiro, então a partir de ~21h no
 * horário de Brasília ele já mostra o dia seguinte. dateInputOf() é o
 * substituto correto — nunca usar toISOString().slice(0, 10) para isso.
 *
 * Links:
 * - ver src/lib/format.test.ts (testes — foi um teste que achou o bug de fuso)
 * - usado por src/services/*.ts (mapeamento de linhas do banco) e por
 *   várias views para exibição
 */

const MONTH_ABBR = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function parseDateOnlyAsLocal(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return new Date(dateStr);
  const [, year, month, day] = match;
  return new Date(Number(year), Number(month) - 1, Number(day));
}

export function initialsOf(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0]?.toUpperCase())
    .join('');
}

export function ageFromBirthDate(birthDate: string): number {
  const birth = parseDateOnlyAsLocal(birthDate);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const hasNotHadBirthdayThisYear =
    today.getMonth() < birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (hasNotHadBirthdayThisYear) age -= 1;
  return age;
}

export function formatMonthYear(dateStr: string): string {
  const date = parseDateOnlyAsLocal(dateStr);
  return `${MONTH_ABBR[date.getMonth()]}/${date.getFullYear()}`;
}

export function formatRelativeOrDate(dateStr: string | null): string {
  if (!dateStr) return 'Nunca';

  const date = parseDateOnlyAsLocal(dateStr);
  const today = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(today) - startOfDay(date)) / 86_400_000);

  if (dayDiff === 0) return 'Hoje';
  if (dayDiff === 1) return 'Ontem';
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatFullDate(dateStr: string): string {
  const date = parseDateOnlyAsLocal(dateStr);
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

export function formatDateTime(dateStr: string): string {
  const date = new Date(dateStr);
  return `${formatFullDate(dateStr)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Formata um Date como "YYYY-MM-DD" no fuso local — ver nota de fuso no topo do arquivo. */
export function dateInputOf(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * "YYYY-MM-DD" → instante ISO (UTC) da meia-noite LOCAL desse dia. Use para
 * filtrar colunas timestamptz (started_at, scheduled_at) por dia do
 * calendário do usuário. Passar "YYYY-MM-DD" ou "YYYY-MM-DDT00:00:00" direto
 * ao banco faz o Postgres ler meia-noite em UTC: em Brasília (UTC-3) tudo o
 * que acontece depois das 21h caía no dia seguinte (bug real no relatório e
 * na agenda).
 */
export function startOfLocalDayIso(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toISOString();
}

/** Saudação a partir da hora local (0-23): 5h-12h "Bom dia", 12h-18h "Boa
 * tarde", resto "Boa noite". Recebe a hora (não um Date) para ser trivial
 * de testar sem mockar o relógio do sistema. */
export function greetingForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function foldForSearch(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** true se cada palavra do termo aparece em algum dos textos, sem
 * diferenciar maiúsculas nem acentos ("comunicacao verbal" acha
 * "Comunicação" + "Pedido verbal"). Termo vazio casa com tudo. */
export function matchesSearch(query: string, ...texts: string[]): boolean {
  const haystack = foldForSearch(texts.join(' '));
  return foldForSearch(query).split(/\s+/).filter(Boolean).every(word => haystack.includes(word));
}
