import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { captureError } from '../observability/sentry';
import { Button, TextField } from '../ui';
import { color, layout, rounded, size, spacing, typography } from '../ui/tokens';
import {
  createUnit,
  draftQueryKey,
  refreshDrafts,
  stageCount,
  unitOrder,
  unitTitle,
  useDrafts,
  type DraftSummary,
  type UnitDraft,
} from './contentDrafts';
import { panelErrorFor } from './errors';
import { LOADING_LABEL, PanelShell, RETRY_LABEL } from './PanelShell';

// Copy da área Conteúdo (8.2; revisão de UX de 17/12, dentro do UX-DR173). Os erros, em `src/staff/errors.ts`.
// [ASSUMPTION: copy] Todos os textos novos desta tela.
export const NEW_UNIT_LABEL = 'NOVA UNIDADE';
export const UNIT_TITLE_FIELD = 'Título';
export const UNIT_ORDER_FIELD = 'Posição';
export const CREATE_LABEL = 'CRIAR';
export const SAVE_LABEL = 'SALVAR';
export const CANCEL_LABEL = 'CANCELAR';
export const OPEN_LABEL = 'ABRIR';
export const UNITS_TABLE_LABEL = 'Unidades em rascunho';
export const UNIT_COLUMNS = ['Posição', 'Unidade', 'Estágios', 'Ações'] as const;
export const COMING_SOON_TAG = 'Em breve';
export const NO_UNITS = 'Nenhuma Unidade em rascunho. Crie a primeira com NOVA UNIDADE.';
export const TITLE_EMPTY = 'Digite o título.';
export const ORDER_INVALID = 'Digite um número inteiro a partir de 1.';

/** O limite do contrato (`UnitDraftCreate.title`). */
export const TITLE_MAX = 200;

/** A página de uma Unidade do rascunho (`/painel/conteudo/<unitKey>`). */
export function unitDraftPath(unitKey: string) {
  return { pathname: '/painel/conteudo/[unitKey]', params: { unitKey } } as const;
}

/** A página de uma Atividade do rascunho (`/painel/conteudo/<unitKey>/<activityKey>`, 8.4). */
export function activityDraftPath(unitKey: string, activityKey: string) {
  return { pathname: '/painel/conteudo/[unitKey]/[activityKey]', params: { unitKey, activityKey } } as const;
}

/** A página das Expressões Úteis e dos Badges da Unidade (`/painel/conteudo/<unitKey>/unidade`, 8.7). */
export function unitContentPath(unitKey: string) {
  return { pathname: '/painel/conteudo/[unitKey]/unidade', params: { unitKey } } as const;
}

/** A página das Versões da Unidade (`/painel/conteudo/<unitKey>/versoes`, 8.9). */
export function unitVersionsPath(unitKey: string) {
  return { pathname: '/painel/conteudo/[unitKey]/versoes', params: { unitKey } } as const;
}

/** A Prévia de uma Versão gravada (`/painel/previa?unidade=<unitKey>&versao=<versionId>`, a rota da 4.4). */
export function versionPreviewPath(unitKey: string, versionId: string) {
  return { pathname: '/painel/previa', params: { unidade: unitKey, versao: versionId } } as const;
}

/**
 * A prévia do rascunho da Unidade (`/painel/previa/rascunho/<unitKey>`, 8.8): no início, ou já numa
 * Atividade (`?estagio=<stageKey>&atividade=<activityKey>`).
 */
export function draftPreviewPath(unitKey: string, at?: { stageKey: string; activityKey: string }) {
  return {
    pathname: '/painel/previa/rascunho/[unitKey]',
    params: at ? { unitKey, estagio: at.stageKey, atividade: at.activityKey } : { unitKey },
  } as const;
}

/** O texto da coluna Estágios: o número e, sem nenhum, "Em breve" (a Unidade aparece assim ao aluno). */
export function stagesLabel(count: number): string {
  return count === 0 ? `0 · ${COMING_SOON_TAG}` : String(count);
}

/** A posição digitada, ou `null` se não é um inteiro a partir de 1. */
export function parseOrder(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,6}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= 1 ? value : null;
}

/** O `code` do erro de uma escrita; o 401 fica com o `useStaffSessionExpiry` (`null`). */
export function writeFailure(error: unknown): string | null {
  if (!(error instanceof ApiError)) captureError(error);
  if (error instanceof ApiError && error.status === 401) return null;
  return error instanceof ApiError ? error.code : UNKNOWN_ERROR;
}

/**
 * O formulário de título e posição da Unidade, na página (criar e editar): a
 * validação local é de preenchimento; a posição ocupada (`409 UNIT_ORDER_TAKEN`)
 * aparece no campo da posição. `submit` devolve o `code` da falha (ou `null`,
 * sem texto: o conflito tem a faixa própria e o 401 leva a Entrar).
 */
export function UnitForm({
  initialTitle = '',
  initialOrder,
  submitLabel,
  onSubmit,
  onCancel,
  testID,
}: {
  initialTitle?: string;
  /** Sem posição gravada, o campo começa vazio. */
  initialOrder: number | null;
  submitLabel: string;
  onSubmit: (title: string, order: number) => Promise<string | null | 'ok'>;
  onCancel: () => void;
  testID: string;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [order, setOrder] = useState(initialOrder === null ? '' : String(initialOrder));
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useMounted();

  const position = parseOrder(order);
  const titleError = tried && !title.trim() ? TITLE_EMPTY : undefined;
  const orderError = !tried
    ? undefined
    : position === null
      ? ORDER_INVALID
      : failure === 'UNIT_ORDER_TAKEN'
        ? panelErrorFor(failure)
        : undefined;

  const submit = async () => {
    if (inFlight.current) return;
    setTried(true);
    setFailure(null);
    if (!title.trim() || position === null) return;
    inFlight.current = true;
    setSending(true);
    try {
      const result = await onSubmit(title.trim(), position);
      if (mounted.current && result !== 'ok') setFailure(result);
    } finally {
      inFlight.current = false;
      if (mounted.current) setSending(false);
    }
  };

  return (
    <View style={styles.form} testID={testID}>
      <TextField
        label={UNIT_TITLE_FIELD}
        value={title}
        onChangeText={(text) => {
          setFailure(null);
          setTitle(text);
        }}
        autoComplete="off"
        maxLength={TITLE_MAX}
        error={titleError}
        errorRole="alert"
        testID={`${testID}-title`}
      />
      <TextField
        label={UNIT_ORDER_FIELD}
        value={order}
        onChangeText={(text) => {
          setFailure(null);
          setOrder(text);
        }}
        keyboardType="number-pad"
        autoComplete="off"
        maxLength={6}
        error={orderError}
        errorRole="alert"
        testID={`${testID}-order`}
      />
      {failure && failure !== 'UNIT_ORDER_TAKEN' ? (
        <Text style={styles.failure} accessibilityRole="alert" testID={`${testID}-failure`}>
          {panelErrorFor(failure)}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button label={submitLabel} small busy={sending} onPress={() => void submit()} testID={`${testID}-submit`} />
        <Button
          label={CANCEL_LABEL}
          variant="ghost"
          small
          disabled={sending}
          onPress={onCancel}
          testID={`${testID}-cancel`}
        />
      </View>
    </View>
  );
}

/** Se o componente ainda está montado (para não mexer no estado depois de uma resposta tardia). */
export function useMounted() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}

/** A próxima posição livre: uma depois da maior. */
function nextOrder(units: readonly DraftSummary[]): number {
  return units.reduce((max, unit) => Math.max(max, unitOrder(unit.unit) ?? 0), 0) + 1;
}

/**
 * A lista de Unidades em rascunho (8.2): NOVA UNIDADE (título e posição, num
 * formulário na página) e a tabela pela `order`, com o título, o número de
 * Estágios ("Em breve" sem nenhum) e ABRIR, que leva à página da Unidade.
 */
export function ContentDrafts() {
  const client = useQueryClient();
  const router = useRouter();
  const drafts = useDrafts();
  const [creating, setCreating] = useState(false);

  if (drafts.data === undefined) {
    if (drafts.isError) {
      const code = drafts.error instanceof ApiError ? drafts.error.code : UNKNOWN_ERROR;
      return (
        <View style={styles.status} testID="content-drafts-error">
          <Text style={styles.failure} accessibilityRole="alert">
            {panelErrorFor(code)}
          </Text>
          <Button label={RETRY_LABEL} small onPress={() => void drafts.refetch()} testID="content-drafts-retry" />
        </View>
      );
    }
    return (
      <View style={styles.status} testID="content-drafts-loading">
        <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
      </View>
    );
  }

  const units = drafts.data;

  const create = async (title: string, order: number): Promise<string | null | 'ok'> => {
    let created: UnitDraft;
    try {
      created = await createUnit({ title, order });
    } catch (error) {
      return writeFailure(error);
    }
    client.setQueryData(draftQueryKey(created.unitKey), created);
    void refreshDrafts(client);
    // Fecha o formulário: na volta à lista, NOVA UNIDADE começa de novo.
    setCreating(false);
    router.push(unitDraftPath(created.unitKey));
    return 'ok';
  };

  return (
    <View style={styles.page} testID="content-drafts">
      {creating ? (
        <UnitForm
          initialOrder={nextOrder(units)}
          submitLabel={CREATE_LABEL}
          onSubmit={create}
          onCancel={() => setCreating(false)}
          testID="content-new-unit"
        />
      ) : (
        <View style={styles.toolbar}>
          <Button label={NEW_UNIT_LABEL} small onPress={() => setCreating(true)} testID="content-new-unit-open" />
        </View>
      )}
      {units.length === 0 ? (
        <Text style={styles.muted} testID="content-drafts-empty">
          {NO_UNITS}
        </Text>
      ) : (
        <View role="table" aria-label={UNITS_TABLE_LABEL} style={styles.table} testID="content-drafts-table">
          <View role="row" style={[styles.row, styles.head]}>
            {UNIT_COLUMNS.map((column, index) => (
              <View key={column} role="columnheader" style={[styles.cell, CELL_WIDTHS[index]]}>
                <Text style={styles.headText}>{column}</Text>
              </View>
            ))}
          </View>
          {units.map((unit) => {
            const title = unitTitle(unit.unitKey, unit.unit);
            const count = stageCount(unit.unit);
            return (
              <View key={unit.unitKey} role="row" style={styles.row} testID={`content-unit-${unit.unitKey}`}>
                <View role="cell" style={[styles.cell, CELL_WIDTHS[0]]}>
                  <Text style={styles.text}>{unitOrder(unit.unit) ?? '—'}</Text>
                </View>
                <View role="cell" style={[styles.cell, CELL_WIDTHS[1]]}>
                  <Text style={styles.name}>{title}</Text>
                  <Text style={styles.key}>{unit.unitKey}</Text>
                </View>
                <View role="cell" style={[styles.cell, CELL_WIDTHS[2]]}>
                  <Text style={count === 0 ? styles.muted : styles.text}>{stagesLabel(count)}</Text>
                </View>
                <View role="cell" style={[styles.cell, CELL_WIDTHS[3]]}>
                  <Button
                    label={OPEN_LABEL}
                    variant="ghost"
                    small
                    accessibilityLabel={`${OPEN_LABEL} ${title}`}
                    onPress={() => router.push(unitDraftPath(unit.unitKey))}
                    testID={`content-unit-open-${unit.unitKey}`}
                  />
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

/** A página `/painel/conteudo`: o layout do Painel com a lista de Unidades em rascunho. */
export function PanelContentDrafts() {
  return (
    <PanelShell area="conteudo">
      <ContentDrafts />
    </PanelShell>
  );
}

/** A largura relativa de cada coluna: Posição, Unidade, Estágios, Ações. */
const CELL_WIDTHS = [{ flex: 1 }, { flex: 5 }, { flex: 2 }, { flex: 2 }] as const;

export const styles = StyleSheet.create({
  page: { gap: spacing[4] },
  toolbar: { flexDirection: 'row' },
  status: { alignItems: 'flex-start', gap: spacing[4], paddingVertical: spacing[4] },
  failure: { ...typography.bodyStrong, color: color.redDk },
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
    minHeight: size.touchMin + spacing[3],
    borderTopWidth: size.border,
    borderTopColor: color.line,
  },
  head: { borderTopWidth: 0, backgroundColor: color.canvas, minHeight: size.touchMin },
  cell: { paddingHorizontal: spacing[3], paddingVertical: spacing[2], justifyContent: 'center' },
  headText: { ...typography.meta, color: color.mutedStrong },
  name: { ...typography.item, color: color.ink },
  key: { ...typography.caption, color: color.mutedStrong },
  text: { ...typography.body, color: color.ink },
  muted: { ...typography.body, color: color.mutedStrong },
  form: {
    gap: spacing[4],
    padding: spacing[6],
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
    maxWidth: layout.columnMax,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
});
