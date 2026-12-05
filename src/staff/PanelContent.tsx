import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { renderPlain } from '../renderer';
import { Button, Card } from '../ui';
import { focusRingProps } from '../ui/focusRing';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import {
  contentRows,
  exportContentCsv,
  formatMetric,
  identityCells,
  IDENTITY_COLUMNS,
  METRIC_COLUMNS,
  nextSort,
  publishedVersionId,
  sortRows,
  useContentIndicators,
  type ContentRow,
  type ContentSort,
  type MetricColumn,
} from './content';
import { panelErrorFor } from './errors';
import { LOADING_LABEL, PanelShell, RETRY_LABEL } from './PanelShell';
import { usePreviewUnits, usePreviewVersion, type PreviewUnit } from './preview';

// Copy dos Indicadores de conteúdo (5.2, UX-DR154; layout aprovado como revisão de UX em 05/12, UX-DR159).
// [ASSUMPTION: copy] Todos os textos novos desta tela; os rótulos das colunas ficam em `content.ts`.
export const UNIT_LABEL = 'Unidade';
export const EXPORT_LABEL = 'EXPORTAR PLANILHA';
export const TABLE_LABEL = 'Indicadores por Atividade';
export const NO_UNITS = 'Nenhuma Unidade publicada neste ambiente.';
export const NO_EVENTS = 'Ainda não há eventos nesta Unidade. Os números aparecem quando os alunos começarem.';
export const SORT_HINT = 'Clique no cabeçalho de uma coluna para ordenar; clique de novo para inverter.';
export const STUDENTS_NOTE =
  'Só contam eventos de Alunos com conta, de todas as Versões. Resultado e Erro olham a primeira tentativa corrigida; Abandono conta quem parou nesta Atividade há 7 dias ou mais.';

/** O rótulo do botão de ordenar, com o estado da ordenação. */
export function sortLabel(column: MetricColumn, sort: ContentSort): string {
  if (sort?.key !== column.key) return `Ordenar por ${column.label}`;
  return sort.direction === 'desc'
    ? `${column.label}, da maior para a menor. Clique para inverter.`
    : `${column.label}, da menor para a maior. Clique para inverter.`;
}

/** O `code` da falha da consulta, para o catálogo do Painel. */
const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : UNKNOWN_ERROR);

/** O título da Unidade em texto puro; conteúdo malformado cai na chave. */
function unitTitle(unit: PreviewUnit): string {
  try {
    return renderPlain(unit.title, {}, 'they') || unit.unitKey;
  } catch {
    return unit.unitKey;
  }
}

function Failure({
  error,
  onRetry,
  busy,
  testID,
}: {
  error: unknown;
  onRetry: () => void;
  busy: boolean;
  testID: string;
}) {
  return (
    <View style={styles.status} testID={testID}>
      <Text style={styles.failure} accessibilityRole="alert">
        {panelErrorFor(codeOf(error))}
      </Text>
      <Button label={RETRY_LABEL} small busy={busy} onPress={onRetry} testID={`${testID}-retry`} />
    </View>
  );
}

function Loading({ testID }: { testID: string }) {
  return (
    <View style={styles.status} testID={testID}>
      <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
    </View>
  );
}

/**
 * Indicadores de conteúdo (5.2, FR-31, UX-DR154), do Criador e do
 * Administrador: a Unidade (as da Prévia), a tabela por Atividade da Versão
 * publicada, ordenável por coluna, com as removidas no fim, e EXPORTAR
 * PLANILHA, que gera o CSV no navegador com as linhas na ordem da tela.
 */
export function ContentIndicatorsArea() {
  const units = usePreviewUnits();
  const [unitKey, setUnitKey] = useState<string | null>(null);
  const list = useMemo(() => units.data ?? [], [units.data]);
  const unit = list.find((entry) => entry.unitKey === unitKey) ?? list[0];

  if (units.isPending) return <Loading testID="content-loading" />;
  if (units.isError) {
    return (
      <Failure
        error={units.error}
        busy={units.isFetching}
        onRetry={() => void units.refetch()}
        testID="content-units-error"
      />
    );
  }
  if (!unit) return <Text style={styles.body}>{NO_UNITS}</Text>;

  return (
    <View style={styles.page} testID="content">
      <View style={styles.selector}>
        <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={UNIT_LABEL}>
          <Text style={styles.label}>{UNIT_LABEL}</Text>
          <View style={styles.options}>
            {list.map((entry) => {
              const title = unitTitle(entry);
              return (
                <Card
                  key={entry.unitKey}
                  tone={entry.unitKey === unit.unitKey ? 'selected' : 'neutral'}
                  onPress={() => setUnitKey(entry.unitKey)}
                  accessibilityLabel={title}
                  accessibilityRole="radio"
                  testID={`content-unit-${entry.unitKey}`}
                >
                  <Text style={styles.option}>{title}</Text>
                </Card>
              );
            })}
          </View>
        </View>
      </View>
      <UnitIndicators key={unit.unitKey} unit={unit} />
    </View>
  );
}

function UnitIndicators({ unit }: { unit: PreviewUnit }) {
  const versionId = publishedVersionId(unit);
  const version = usePreviewVersion(versionId);
  const indicators = useContentIndicators(unit.unitKey);
  const [sort, setSort] = useState<ContentSort>(null);

  const rows = useMemo(
    () => (version.data && indicators.data ? sortRows(contentRows(version.data, indicators.data), sort) : null),
    [version.data, indicators.data, sort],
  );

  if (versionId !== null && version.isError) {
    return (
      <Failure
        error={version.error}
        busy={version.isFetching}
        onRetry={() => void version.refetch()}
        testID="content-error"
      />
    );
  }
  if (indicators.isError) {
    return (
      <Failure
        error={indicators.error}
        busy={indicators.isFetching}
        onRetry={() => void indicators.refetch()}
        testID="content-error"
      />
    );
  }
  if (!rows || !indicators.data) return <Loading testID="content-loading" />;

  return (
    <View style={styles.page}>
      <View style={styles.toolbar}>
        <Text style={styles.meta}>{SORT_HINT}</Text>
        <Button
          label={EXPORT_LABEL}
          small
          onPress={() => exportContentCsv(unit.unitKey, rows)}
          testID="content-export"
        />
      </View>
      {indicators.data.activities.length === 0 ? (
        <Text style={styles.body} testID="content-empty">
          {NO_EVENTS}
        </Text>
      ) : null}
      <Table rows={rows} sort={sort} onSort={(key) => setSort((current) => nextSort(current, key))} />
      <Text style={styles.note}>{STUDENTS_NOTE}</Text>
    </View>
  );
}

function Table({
  rows,
  sort,
  onSort,
}: {
  rows: ContentRow[];
  sort: ContentSort;
  onSort: (key: MetricColumn['key']) => void;
}) {
  // A largura da área: a tabela a ocupa toda, e só rola de lado abaixo do mínimo.
  const [width, setWidth] = useState(0);
  return (
    // Numa janela estreita, a tabela rola de lado em vez de espremer as colunas.
    <ScrollView horizontal onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View
        role="table"
        aria-label={TABLE_LABEL}
        style={[styles.table, { width: Math.max(TABLE_MIN_WIDTH, width) }]}
        testID="content-table"
      >
        <View role="row" style={[styles.row, styles.head]}>
          {IDENTITY_COLUMNS.map((column, index) => (
            <View key={column} role="columnheader" style={[styles.cell, IDENTITY_WIDTHS[index]]}>
              <Text style={[styles.headText, styles.headLeft]}>{column}</Text>
            </View>
          ))}
          {METRIC_COLUMNS.map((column) => {
            const active = sort?.key === column.key;
            return (
              <View
                key={column.key}
                role="columnheader"
                aria-sort={active ? (sort.direction === 'desc' ? 'descending' : 'ascending') : 'none'}
                style={[styles.cell, styles.metric]}
              >
                <Pressable
                  {...focusRingProps()}
                  accessibilityRole="button"
                  accessibilityLabel={sortLabel(column, sort)}
                  onPress={() => onSort(column.key)}
                  style={styles.sort}
                  testID={`content-sort-${column.key}`}
                >
                  <Text style={[styles.headText, active ? styles.headActive : null]}>
                    {column.label}
                    {active ? (sort.direction === 'desc' ? ' ↓' : ' ↑') : ''}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
        {rows.map((row) => {
          const identity = identityCells(row);
          return (
            <View key={row.activityKey} role="row" style={styles.row} testID={`content-row-${row.activityKey}`}>
              {identity.map((cell, index) => (
                <View key={IDENTITY_COLUMNS[index]} role="cell" style={[styles.cell, IDENTITY_WIDTHS[index]]}>
                  <Text style={index === 0 && row.removed ? styles.removed : styles.text}>{cell}</Text>
                </View>
              ))}
              {METRIC_COLUMNS.map((column) => (
                <View key={column.key} role="cell" style={[styles.cell, styles.metric]}>
                  <Text style={styles.number} testID={`content-cell-${row.activityKey}-${column.key}`}>
                    {formatMetric(row, column)}
                  </Text>
                </View>
              ))}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

/** A página `/painel/indicadores-de-conteudo`: o layout do Painel com os Indicadores de conteúdo. */
export function PanelContent() {
  return (
    <PanelShell area="indicadores-de-conteudo">
      <ContentIndicatorsArea />
    </PanelShell>
  );
}

/** Abaixo disso, a tabela rola de lado. */
const TABLE_MIN_WIDTH = 884;

// Dez colunas na área do Painel (1200 px menos a lateral): as de número dividem o que sobra.
const IDENTITY_WIDTHS = [{ width: 112 }, { width: 84 }, { width: 96 }, { flex: 1.6, minWidth: 124 }] as const;

const styles = StyleSheet.create({
  page: { gap: spacing[6] },
  selector: {
    gap: spacing[4],
    padding: spacing[6],
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
  },
  group: { gap: spacing[2] },
  label: { ...typography.meta, color: color.ink },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  option: { ...typography.item, color: color.ink },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[3],
  },
  status: { alignItems: 'flex-start', gap: spacing[4], paddingVertical: spacing[4] },
  failure: { ...typography.bodyStrong, color: color.redDk },
  body: { ...typography.body, color: color.ink },
  meta: { ...typography.caption, color: color.mutedStrong, flexShrink: 1 },
  note: { ...typography.caption, color: color.mutedStrong },
  table: {
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: size.touchMin,
    borderTopWidth: size.border,
    borderTopColor: color.line,
  },
  head: { borderTopWidth: 0, backgroundColor: color.canvas, alignItems: 'stretch' },
  cell: { paddingHorizontal: spacing[3], paddingVertical: spacing[2], justifyContent: 'center' },
  metric: { flex: 1, minWidth: 78, alignItems: 'flex-end' },
  sort: { minHeight: size.touchMin, justifyContent: 'center' },
  headText: { ...typography.meta, color: color.mutedStrong, textAlign: 'right' },
  headLeft: { textAlign: 'left' },
  headActive: { color: color.ink },
  text: { ...typography.body, color: color.ink },
  removed: { ...typography.bodyStrong, color: color.redDk },
  number: { ...typography.body, color: color.ink, textAlign: 'right' },
});
