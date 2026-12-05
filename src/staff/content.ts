// Indicadores de conteúdo no Painel (5.2, FR-31, UX-DR154), do Criador e do
// Administrador: os números por `activityKey` de uma Unidade, juntados à Versão
// publicada (rotas da Prévia, 4.4) para nomear e ordenar as Atividades e marcar
// as removidas. Os números ficam em `['staff', 'content', unitKey]`: saem do
// cache com a equipe (`forgetStaff`). O App não calcula nenhum número: só junta,
// ordena e escreve a planilha.
import { useQuery } from '@tanstack/react-query';

import { getWithQuery, type GetData } from '../api/client';
import type { PreviewUnit, PreviewVersion } from './preview';
import { fileSaver, formatUsageValue, NO_VALUE, type UsageValue } from './usage';

export const CONTENT_PATH = '/api/v1/metrics/content';

export type ContentIndicators = GetData<typeof CONTENT_PATH>;
export type ActivityIndicators = ContentIndicators['activities'][number];

export const contentQueryKey = (unitKey: string) => ['staff', 'content', unitKey] as const;

/** Os números da Unidade; sem `retry` (o erro mostra TENTAR DE NOVO). */
export function useContentIndicators(unitKey: string | null) {
  return useQuery({
    queryKey: contentQueryKey(unitKey ?? ''),
    queryFn: ({ signal }) => getWithQuery(CONTENT_PATH, { unitKey: unitKey ?? '' }, { signal }),
    enabled: unitKey !== null,
    retry: false,
  });
}

/** A Versão que nomeia as linhas: a publicada, senão a mais recente (como a Prévia abre). */
export function publishedVersionId(unit: PreviewUnit | undefined): string | null {
  if (!unit) return null;
  return (unit.versions.find((version) => version.published) ?? unit.versions[0])?.versionId ?? null;
}

/** Uma linha da tabela. */
export type ContentRow = {
  activityKey: string;
  /** O Estágio e a posição na Versão publicada, contando de 1; `null` na removida. */
  stage: number | null;
  position: number | null;
  /** O Tipo: o da Versão publicada; na removida, o das conclusões (pode faltar). */
  type: string | null;
  /** Tem eventos, mas não está na Versão publicada. */
  removed: boolean;
  /** Os números; `null` sem nenhum evento (a linha toda com "—"). */
  numbers: ActivityIndicators | null;
};

/**
 * As linhas: as Atividades da Versão publicada, na ordem dela, com os números
 * de cada `activityKey` (ou nenhum); depois as `activityKey` com eventos que
 * não estão nela, na ordem da API, marcadas como removidas.
 */
export function contentRows(version: PreviewVersion, data: ContentIndicators): ContentRow[] {
  const byKey = new Map(data.activities.map((entry) => [entry.activityKey, entry]));
  const rows: ContentRow[] = [];
  const published = new Set<string>();
  version.stages.forEach((stage, stageIndex) => {
    stage.activities.forEach((activity, activityIndex) => {
      published.add(activity.activityKey);
      rows.push({
        activityKey: activity.activityKey,
        stage: stageIndex + 1,
        position: activityIndex + 1,
        type: activity.type,
        removed: false,
        numbers: byKey.get(activity.activityKey) ?? null,
      });
    });
  });
  for (const entry of data.activities) {
    if (published.has(entry.activityKey)) continue;
    rows.push({
      activityKey: entry.activityKey,
      stage: null,
      position: null,
      type: entry.activityType ?? null,
      removed: true,
      numbers: entry,
    });
  }
  return rows;
}

// Colunas, na ordem da tela e da planilha. [ASSUMPTION: copy]

/** O marcador da Atividade que saiu da Versão publicada. */
export const REMOVED_LABEL = 'Removida';

export type MetricKey =
  'started' | 'averageResultPct' | 'firstAttemptErrorPct' | 'abandonmentPct' | 'extraHelpPct' | 'cantSpeakPct';

export type MetricColumn = { key: MetricKey; label: string; kind: 'count' | 'pct' };

export const IDENTITY_COLUMNS = ['Estágio', 'Posição', 'Tipo', 'activityKey'] as const;

/** As colunas de números, ordenáveis. */
export const METRIC_COLUMNS: readonly MetricColumn[] = [
  { key: 'started', label: 'Iniciaram', kind: 'count' },
  { key: 'averageResultPct', label: 'Resultado médio', kind: 'pct' },
  { key: 'firstAttemptErrorPct', label: 'Erro na 1ª tentativa', kind: 'pct' },
  { key: 'abandonmentPct', label: 'Abandono', kind: 'pct' },
  { key: 'extraHelpPct', label: 'Extra Help', kind: 'pct' },
  { key: 'cantSpeakPct', label: 'Não posso falar agora', kind: 'pct' },
];

/** O número da coluna na linha; `null` sem valor (sem eventos ou denominador zero). */
export function metricValue(row: ContentRow, key: MetricKey): number | null {
  return row.numbers ? (row.numbers[key] ?? null) : null;
}

function usageValue(row: ContentRow, column: MetricColumn): UsageValue {
  const value = metricValue(row, column.key);
  return column.kind === 'count' && value !== null ? { kind: 'count', value } : { kind: 'pct', value };
}

/** O número como a tela mostra (o formato da 5.1): "—" sem valor. */
export function formatMetric(row: ContentRow, column: MetricColumn): string {
  return formatUsageValue(usageValue(row, column));
}

/** As células de identificação, como a tela mostra. */
export function identityCells(row: ContentRow): [string, string, string, string] {
  return [
    row.removed ? REMOVED_LABEL : String(row.stage),
    row.position === null ? NO_VALUE : String(row.position),
    row.type ?? NO_VALUE,
    row.activityKey,
  ];
}

// Ordenação: um clique ordena da maior para a menor; outro, inverte. Sem valor fica sempre no fim.

export type SortDirection = 'desc' | 'asc';
export type ContentSort = { key: MetricKey; direction: SortDirection } | null;

/** O próximo estado depois do clique no cabeçalho da coluna. */
export function nextSort(current: ContentSort, key: MetricKey): ContentSort {
  if (current?.key === key) return { key, direction: current.direction === 'desc' ? 'asc' : 'desc' };
  return { key, direction: 'desc' };
}

/** As linhas na ordem da tela: sem ordenação, a da Versão; com ela, estável e com "—" no fim. */
export function sortRows(rows: readonly ContentRow[], sort: ContentSort): ContentRow[] {
  if (!sort) return [...rows];
  const sign = sort.direction === 'desc' ? -1 : 1;
  return rows
    .map((row, index) => ({ row, index, value: metricValue(row, sort.key) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) {
        if (a.value === b.value) return a.index - b.index;
        return a.value === null ? 1 : -1;
      }
      return a.value === b.value ? a.index - b.index : sign * (a.value - b.value);
    })
    .map(({ row }) => row);
}

// Planilha: o formato da 5.1 (UTF-8 com BOM, `;`, vírgula decimal, CRLF), vazio onde a tela mostra "—".

/** O nome do arquivo. */
export function contentFilename(unitKey: string): string {
  return `indicadores-de-conteudo-${unitKey}.csv`;
}

function csvCell(text: string): string {
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvMetric(row: ContentRow, column: MetricColumn): string {
  const value = metricValue(row, column.key);
  if (value === null) return '';
  return column.kind === 'count' ? String(value) : value.toFixed(1).replace('.', ',');
}

/** O CSV das linhas, na ordem dada (a da tela), com as mesmas colunas. */
export function contentCsv(rows: readonly ContentRow[]): string {
  const lines = [[...IDENTITY_COLUMNS, ...METRIC_COLUMNS.map((column) => column.label)]];
  for (const row of rows) {
    lines.push([
      ...identityCells(row).map((cell) => (cell === NO_VALUE ? '' : cell)),
      ...METRIC_COLUMNS.map((column) => csvMetric(row, column)),
    ]);
  }
  return `\uFEFF${lines.map((cells) => `${cells.map(csvCell).join(';')}\r\n`).join('')}`;
}

/** Gera a planilha no navegador e a salva; nada vai à API. */
export function exportContentCsv(unitKey: string, rows: readonly ContentRow[]): void {
  const blob = new Blob([contentCsv(rows)], { type: 'text/csv;charset=utf-8' });
  fileSaver.save(blob, contentFilename(unitKey));
}
