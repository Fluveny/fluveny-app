import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { captureError } from '../observability/sentry';
import { Button, Card, TextField } from '../ui';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import { panelErrorFor } from './errors';
import { LOADING_LABEL, PanelShell, RETRY_LABEL } from './PanelShell';
import {
  brDate,
  DEFAULT_SHORTCUT,
  downloadUsageCsv,
  formatUsageValue,
  MAX_DAYS,
  parseBrDate,
  periodDays,
  SHORTCUTS,
  shortcutPeriod,
  todayInSaoPaulo,
  USAGE_GROUPS,
  useUsageIndicators,
  type ShortcutKey,
  type UsageIndicators,
  type UsagePeriod,
} from './usage';

// Copy dos Indicadores de uso (5.1, UX-DR155; layout aprovado na revisão de UX de 05/12, UX-DR159).
// [ASSUMPTION: copy] Todos os textos novos desta tela.
export const PERIOD_LABEL = 'Período';
export const FROM_FIELD = 'De';
export const TO_FIELD = 'Até';
export const DATE_PLACEHOLDER = 'DD/MM/AAAA';
export const APPLY_LABEL = 'APLICAR';
export const EXPORT_LABEL = 'EXPORTAR PLANILHA';
export const DATE_INVALID = 'Digite uma data válida (DD/MM/AAAA).';
export const TO_BEFORE_FROM = 'A data final vem antes da inicial.';
export const TO_IN_FUTURE = 'A data final não pode ser depois de hoje.';
export const PERIOD_TOO_LONG = `O período pode ter até ${MAX_DAYS} dias.`;
/** O 400 da API (o período que passou da validação local, como o dia que virou no meio). */
export const PERIOD_REFUSED = 'Período inválido. Confira as datas e tente de novo.';
export const periodSummary = (period: UsagePeriod) => `De ${brDate(period.from)} a ${brDate(period.to)}`;
export const activeWindow = (data: UsageIndicators) =>
  `Alunos ativos contam os 7 dias de ${brDate(data.activeFrom)} a ${brDate(data.to)}.`;
export const SM1_NOTE =
  'SM-1 é uma aproximação: conta quem concluiu uma Unidade em até 30 dias do cadastro. SM-1 e SM-4 olham também os dias depois do período.';

/** O erro da API em texto: o 400 do período tem o seu. */
function usageErrorFor(code: string): string {
  return code === 'VALIDATION_FAILED' ? PERIOD_REFUSED : panelErrorFor(code);
}

/** Os erros locais de De/Até; `period` só quando os dois valem. */
export function validatePeriod(
  fromText: string,
  toText: string,
  today: string,
): { fromError?: string; toError?: string; period?: UsagePeriod } {
  const from = parseBrDate(fromText);
  const to = parseBrDate(toText);
  const fromError = from ? undefined : DATE_INVALID;
  let toError = to ? undefined : DATE_INVALID;
  if (!from || !to) return { fromError, toError };
  if (to < from) toError = TO_BEFORE_FROM;
  else if (to > today) toError = TO_IN_FUTURE;
  if (toError) return { toError };
  if (periodDays({ from, to }) > MAX_DAYS) return { fromError: PERIOD_TOO_LONG };
  return { period: { from, to } };
}

/**
 * Indicadores de uso (5.1, FR-33, FR-34, UX-DR155), só do Administrador: o
 * período (atalhos e De/Até), os números em cartões agrupados e EXPORTAR
 * PLANILHA, que baixa o CSV do período escolhido. Tudo vem da API.
 */
export function UsageIndicatorsArea() {
  // O dia de hoje fica fixo enquanto a tela está aberta: os atalhos não mudam sozinhos.
  const today = useMemo(() => todayInSaoPaulo(), []);
  const [shortcut, setShortcut] = useState<ShortcutKey | null>(DEFAULT_SHORTCUT);
  const [period, setPeriod] = useState<UsagePeriod>(() => shortcutPeriod(DEFAULT_SHORTCUT, today));
  const [fromText, setFromText] = useState(() => brDate(period.from));
  const [toText, setToText] = useState(() => brDate(period.to));
  const [fromError, setFromError] = useState<string | undefined>();
  const [toError, setToError] = useState<string | undefined>();
  const usage = useUsageIndicators(period);

  const choose = (key: ShortcutKey) => {
    const next = shortcutPeriod(key, today);
    setShortcut(key);
    setPeriod(next);
    setFromText(brDate(next.from));
    setToText(brDate(next.to));
    setFromError(undefined);
    setToError(undefined);
  };

  const apply = () => {
    const checked = validatePeriod(fromText, toText, today);
    setFromError(checked.fromError);
    setToError(checked.toError);
    if (!checked.period) return;
    setPeriod(checked.period);
    setShortcut(SHORTCUTS.find(({ key }) => samePeriod(shortcutPeriod(key, today), checked.period!))?.key ?? null);
  };

  return (
    <View style={styles.page} testID="usage">
      <View style={styles.selector}>
        <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={PERIOD_LABEL}>
          <Text style={styles.label}>{PERIOD_LABEL}</Text>
          <View style={styles.options}>
            {SHORTCUTS.map(({ key, label }) => (
              <Card
                key={key}
                tone={shortcut === key ? 'selected' : 'neutral'}
                onPress={() => choose(key)}
                accessibilityLabel={label}
                accessibilityRole="radio"
                testID={`usage-shortcut-${key}`}
              >
                <Text style={styles.option}>{label}</Text>
              </Card>
            ))}
          </View>
        </View>
        <View style={styles.dates}>
          <View style={styles.date}>
            <TextField
              label={FROM_FIELD}
              value={fromText}
              onChangeText={(text) => {
                setFromError(undefined);
                setFromText(text);
              }}
              placeholder={DATE_PLACEHOLDER}
              maxLength={10}
              keyboardType="numbers-and-punctuation"
              autoComplete="off"
              error={fromError}
              errorRole="alert"
              onSubmitEditing={apply}
              testID="usage-from"
            />
          </View>
          <View style={styles.date}>
            <TextField
              label={TO_FIELD}
              value={toText}
              onChangeText={(text) => {
                setToError(undefined);
                setToText(text);
              }}
              placeholder={DATE_PLACEHOLDER}
              maxLength={10}
              keyboardType="numbers-and-punctuation"
              autoComplete="off"
              error={toError}
              errorRole="alert"
              onSubmitEditing={apply}
              testID="usage-to"
            />
          </View>
          <View style={styles.apply}>
            <Button label={APPLY_LABEL} small variant="ghost" onPress={apply} testID="usage-apply" />
          </View>
        </View>
      </View>
      <View style={styles.toolbar}>
        <Text style={styles.summary} testID="usage-period">
          {periodSummary(period)}
        </Text>
        <ExportButton period={period} />
      </View>
      <Numbers usage={usage} />
    </View>
  );
}

function samePeriod(a: UsagePeriod, b: UsagePeriod): boolean {
  return a.from === b.from && a.to === b.to;
}

/** EXPORTAR PLANILHA: baixa o CSV do período; o erro aparece abaixo e o botão volta. */
function ExportButton({ period }: { period: UsagePeriod }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const exportCsv = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await downloadUsageCsv(period);
    } catch (error) {
      if (!(error instanceof ApiError)) captureError(error);
      // O 401 já leva a Entrar (`useStaffSessionExpiry`).
      if (error instanceof ApiError && error.status === 401) return;
      if (mounted.current) setFailure(error instanceof ApiError ? error.code : UNKNOWN_ERROR);
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <View style={styles.export}>
      <Button label={EXPORT_LABEL} small busy={busy} onPress={() => void exportCsv()} testID="usage-export" />
      {failure ? (
        <Text style={styles.failure} accessibilityRole="alert" testID="usage-export-failure">
          {usageErrorFor(failure)}
        </Text>
      ) : null}
    </View>
  );
}

/** Os números: carregando, erro com TENTAR DE NOVO, ou os grupos de cartões (zeros não são erro). */
function Numbers({ usage }: { usage: ReturnType<typeof useUsageIndicators> }) {
  if (usage.data === undefined) {
    if (usage.isError) {
      const code = usage.error instanceof ApiError ? usage.error.code : UNKNOWN_ERROR;
      return (
        <View style={styles.status} testID="usage-error">
          <Text style={styles.failure} accessibilityRole="alert">
            {usageErrorFor(code)}
          </Text>
          <Button label={RETRY_LABEL} small onPress={() => void usage.refetch()} testID="usage-retry" />
        </View>
      );
    }
    return (
      <View style={styles.status} testID="usage-loading">
        <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
      </View>
    );
  }
  const data = usage.data;
  return (
    <View style={styles.numbers} testID="usage-numbers">
      {USAGE_GROUPS.map((group) => (
        <View key={group.title} style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {group.title}
          </Text>
          <View style={styles.grid}>
            {group.rows.map((row) => {
              const value = formatUsageValue(row.read(data));
              return (
                <View
                  key={row.label}
                  style={styles.stat}
                  accessible
                  accessibilityLabel={`${row.label}: ${value}`}
                  testID={`usage-stat-${row.label}`}
                >
                  <Card>
                    <Text style={styles.value}>{value}</Text>
                    <Text style={styles.statLabel}>{row.label}</Text>
                  </Card>
                </View>
              );
            })}
          </View>
        </View>
      ))}
      <Text style={styles.note}>{activeWindow(data)}</Text>
      <Text style={styles.note}>{SM1_NOTE}</Text>
    </View>
  );
}

/** A página `/painel/indicadores-de-uso`: o layout do Painel com os Indicadores de uso. */
export function PanelUsage() {
  return (
    <PanelShell area="indicadores-de-uso">
      <UsageIndicatorsArea />
    </PanelShell>
  );
}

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
  // Em cima: o erro de um campo não desalinha o outro.
  dates: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing[3] },
  date: { width: 200 },
  // O APLICAR na altura dos campos: o rótulo do `TextField`, o espaço e meia diferença de altura (54 − 46).
  apply: { paddingTop: (typography.bodyStrong.lineHeight ?? 0) + spacing[2] + spacing[1] },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[3],
  },
  summary: { ...typography.bodyStrong, color: color.ink },
  export: { alignItems: 'flex-end', gap: spacing[2] },
  status: { alignItems: 'flex-start', gap: spacing[4], paddingVertical: spacing[4] },
  failure: { ...typography.bodyStrong, color: color.redDk },
  numbers: { gap: spacing[6] },
  section: { gap: spacing[3] },
  sectionTitle: { ...typography.title, color: color.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  stat: { flexBasis: 220, flexGrow: 1, maxWidth: 360 },
  value: { ...typography.h1, color: color.ink },
  statLabel: { ...typography.meta, color: color.mutedStrong },
  note: { ...typography.caption, color: color.mutedStrong },
});
