// Indicadores de uso no Painel (5.1, FR-33, FR-34, UX-DR155), só do
// Administrador: o período, os números do período e a planilha CSV. Os números
// ficam em `['staff', 'usage', from, to]`: saem do cache com a equipe
// (`forgetStaff`). O App não calcula nada: tudo vem da API.
import { useQuery } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { getFile, getWithQuery, type GetData } from '../api/client';

export const USAGE_PATH = '/api/v1/metrics/usage';
export const USAGE_EXPORT_PATH = '/api/v1/metrics/usage/export';

export type UsageIndicators = GetData<typeof USAGE_PATH>;

/** Um período em dias de São Paulo, `AAAA-MM-DD`, os dois inclusivos. */
export type UsagePeriod = { from: string; to: string };

export const usageQueryKey = (period: UsagePeriod) => ['staff', 'usage', period.from, period.to] as const;

/** Os números do período; sem `retry` (o erro mostra TENTAR DE NOVO). */
export function useUsageIndicators(period: UsagePeriod) {
  return useQuery({
    queryKey: usageQueryKey(period),
    queryFn: ({ signal }) => getWithQuery(USAGE_PATH, period, { signal }),
    retry: false,
  });
}

/** O nome do arquivo, o mesmo do `Content-Disposition` da API. */
export function usageFilename(period: UsagePeriod): string {
  return `indicadores-de-uso-${period.from}-a-${period.to}.csv`;
}

/**
 * Quem salva o arquivo no navegador: um link `download` para o `Blob`. Num
 * objeto para o teste trocar (o jest não tem `document` de verdade).
 */
export const fileSaver = {
  save(blob: Blob, filename: string): void {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Depois do clique: o navegador já pegou o arquivo.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  },
};

/** Baixa a planilha do período; rejeita com o `ApiError` (400, 401, 403, rede). */
export async function downloadUsageCsv(period: UsagePeriod): Promise<void> {
  const blob = await getFile(USAGE_EXPORT_PATH, period, 'text/csv');
  fileSaver.save(blob, usageFilename(period));
}

// Datas: o dia de hoje e os atalhos são de São Paulo, como os dias da API.

const ZONE = 'America/Sao_Paulo';

/** O período mais longo que a API aceita, em dias. */
export const MAX_DAYS = 366;

/** Hoje em São Paulo, `AAAA-MM-DD`. */
export function todayInSaoPaulo(now: Date = new Date()): string {
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    now,
  );
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `AAAA-MM-DD` → dias desde 1970 (UTC, só para contar e somar dias). */
function dayNumber(iso: string): number {
  const [, y, m, d] = ISO.exec(iso)!;
  return Date.UTC(Number(y), Number(m) - 1, Number(d)) / 86_400_000;
}

function isoOf(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

/** O dia `iso` mais `days` dias. */
export function addDays(iso: string, days: number): string {
  return isoOf(dayNumber(iso) + days);
}

/** Quantos dias o período tem, contando as duas pontas. */
export function periodDays(period: UsagePeriod): number {
  return dayNumber(period.to) - dayNumber(period.from) + 1;
}

export type ShortcutKey = 'last7' | 'last30' | 'semester' | 'previousSemester';

/** Os atalhos de período, na ordem do seletor; o padrão é "Últimos 30 dias". */
export const SHORTCUTS: readonly { key: ShortcutKey; label: string }[] = [
  { key: 'last7', label: 'Últimos 7 dias' },
  { key: 'last30', label: 'Últimos 30 dias' },
  { key: 'semester', label: 'Este semestre' },
  { key: 'previousSemester', label: 'Semestre anterior' },
];

export const DEFAULT_SHORTCUT: ShortcutKey = 'last30';

/**
 * O período do atalho, até `today`: os últimos 7 ou 30 dias contando hoje; o
 * semestre de hoje (1º jan–30 jun ou 1º jul–31 dez) até hoje; o semestre
 * anterior inteiro.
 */
export function shortcutPeriod(key: ShortcutKey, today: string): UsagePeriod {
  const year = Number(today.slice(0, 4));
  const firstHalf = Number(today.slice(5, 7)) <= 6;
  switch (key) {
    case 'last7':
      return { from: addDays(today, -6), to: today };
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'semester':
      return { from: firstHalf ? `${year}-01-01` : `${year}-07-01`, to: today };
    case 'previousSemester':
      return firstHalf
        ? { from: `${year - 1}-07-01`, to: `${year - 1}-12-31` }
        : { from: `${year}-01-01`, to: `${year}-06-30` };
  }
}

/** `AAAA-MM-DD` → `DD/MM/AAAA`. */
export function brDate(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** `DD/MM/AAAA` (com ou sem zeros à esquerda) → `AAAA-MM-DD`; `null` se não é uma data que existe. */
export function parseBrDate(text: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

// Os números na tela e os rótulos: os mesmos da planilha (`UsageLabels.java`
// na API). Mudou aqui, mude lá. [ASSUMPTION: copy]

export type UsageValue = { kind: 'count'; value: number } | { kind: 'pct' | 'decimal'; value: number | null };

export type UsageRow = { label: string; read: (data: UsageIndicators) => UsageValue };

export type UsageGroup = { title: string; rows: readonly UsageRow[] };

const count = (value: number): UsageValue => ({ kind: 'count', value });
const pct = (value: number | null): UsageValue => ({ kind: 'pct', value });
const decimal = (value: number | null): UsageValue => ({ kind: 'decimal', value });

/** Os grupos de cartões, na ordem da tela. */
export const USAGE_GROUPS: readonly UsageGroup[] = [
  {
    title: 'Métricas de sucesso',
    rows: [
      {
        label: 'SM-1 Concluíram uma Unidade em até 30 dias (aproximação, %)',
        read: (d) => pct(d.successMetrics.sm1UnitWithin30DaysPct),
      },
      { label: 'SM-2 Conversão de Visitante (%)', read: (d) => pct(d.successMetrics.sm2VisitorConversionPct) },
      { label: 'SM-3 Alcance (Alunos cadastrados)', read: (d) => count(d.successMetrics.sm3Registrations) },
      { label: 'SM-4 Voltaram em 2 dias na primeira semana (%)', read: (d) => pct(d.successMetrics.sm4ReturnPct) },
      { label: 'SM-5 Falas respondidas (%)', read: (d) => pct(d.successMetrics.sm5SpeechAnsweredPct) },
      { label: 'SM-6 Confiança 4 ou 5 (%)', read: (d) => pct(d.successMetrics.sm6ConfidencePct) },
    ],
  },
  {
    title: 'Cadastros',
    rows: [
      { label: 'Alunos cadastrados', read: (d) => count(d.registrations.students) },
      { label: 'Cadastros vindos do Visitante', read: (d) => count(d.registrations.fromVisitor) },
    ],
  },
  {
    title: 'Visitantes',
    rows: [
      { label: 'Sessões de Visitante', read: (d) => count(d.visitors.sessions) },
      { label: 'Visitantes que concluíram o Estágio 1', read: (d) => count(d.visitors.stage1Completions) },
    ],
  },
  {
    title: 'Progresso',
    rows: [
      { label: 'Alunos ativos (7 dias até o fim do período)', read: (d) => count(d.progress.activeStudents) },
      { label: 'Estágios concluídos por Alunos', read: (d) => count(d.progress.stageCompletions) },
      { label: 'Unidades concluídas', read: (d) => count(d.progress.unitCompletions) },
      {
        label: 'Dias com Atividade concluída por Aluno (média)',
        read: (d) => decimal(d.progress.averageActivityDays),
      },
    ],
  },
  {
    title: 'Fala',
    rows: [
      { label: 'Falas respondidas', read: (d) => count(d.speech.answered) },
      { label: 'Falas puladas', read: (d) => count(d.speech.skipped) },
    ],
  },
  {
    title: 'Pesquisa',
    rows: [
      { label: 'Respostas da pesquisa', read: (d) => count(d.survey.responses) },
      { label: 'Confiança (média)', read: (d) => decimal(d.survey.averageConfidence) },
      { label: 'Nota geral (média)', read: (d) => decimal(d.survey.averageOverall) },
    ],
  },
];

/** Sem valor (denominador zero): o traço. */
export const NO_VALUE = '—';

/** O número como a tela mostra: inteiro com milhar, uma casa com vírgula, `%` nas porcentagens, "—" sem valor. */
export function formatUsageValue(value: UsageValue): string {
  if (value.value === null) return NO_VALUE;
  if (value.kind === 'count') return value.value.toLocaleString('pt-BR');
  const text = value.value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return value.kind === 'pct' ? `${text}%` : text;
}
