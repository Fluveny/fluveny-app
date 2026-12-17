import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { Button, StatusBanner, TextField } from '../ui';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import { ConfirmDialog, panelFocus, type Focusable } from './ConfirmDialog';
import {
  activityTitle,
  createStage,
  DRAFT_CONFLICT,
  isDraftsDisabled,
  moved,
  refreshDrafts,
  removeStage,
  reorderStages,
  saveStage,
  saveUnit,
  stageCompletion,
  stageTitle,
  unitOrder,
  unitTitle,
  useUnitDraft,
  type DraftProblem,
  type StageDraft,
  type UnitDraft,
} from './contentDrafts';
import { panelErrorFor } from './errors';
import {
  CANCEL_LABEL,
  CREATE_LABEL,
  SAVE_LABEL,
  styles as listStyles,
  TITLE_EMPTY,
  TITLE_MAX,
  UnitForm,
  useMounted,
  writeFailure,
} from './PanelContentDrafts';
import { LOADING_LABEL, PanelShell, RETRY_LABEL } from './PanelShell';
import { PANEL_ROOT } from './paths';

// Copy da página da Unidade (8.2; revisão de UX de 17/12, dentro do UX-DR173). Os erros, em `src/staff/errors.ts`.
// [ASSUMPTION: copy] Os textos novos desta tela, menos a faixa de conflito e a pergunta de remover (da spec).
export const BACK_LABEL = 'VOLTAR ÀS UNIDADES';
export const EDIT_UNIT_LABEL = 'EDITAR UNIDADE';
export const EDIT_LABEL = 'EDITAR';
export const UP_LABEL = 'SUBIR';
export const DOWN_LABEL = 'DESCER';
export const REMOVE_LABEL = 'REMOVER';
export const NEW_STAGE_LABEL = 'NOVO ESTÁGIO';
export const RELOAD_LABEL = 'RECARREGAR';
export const STAGES_TITLE = 'Estágios';
export const PROBLEMS_TITLE = 'Pendências';
export const STAGE_TITLE_FIELD = 'Título do Estágio';
export const COMPLETION_FIELD = 'Frase de conclusão (opcional)';
export const COMPLETION_HINT = 'Aparece no fim do Estágio: o que o aluno aprendeu.';
export const COMPLETION_PRONOUNS_NOTE =
  'Esta frase tem formas de pronome (he, she, they) e será editada no formulário completo (8.5).';
export const NO_STAGES = 'Nenhum Estágio ainda. Crie o primeiro com NOVO ESTÁGIO.';
export const NO_ACTIVITIES = 'Sem Atividades.';
export const NO_PROBLEMS = 'Nenhuma pendência.';
export const CONFLICT_TEXT = 'Outra pessoa mudou esta Unidade enquanto você editava.';
export const TREE_LABEL = 'Estágios e Atividades da Unidade';

/** O cabeçalho da página: "Unidade 2 · Second day". */
export const unitHeading = (order: number | null, title: string) =>
  order === null ? title : `Unidade ${order} · ${title}`;
/** O rótulo do Estágio na árvore, pela posição. */
export const stageHeading = (position: number, title: string) => `Estágio ${position} · ${title}`;
/** O contador de pendências. */
export const problemsCount = (count: number) => (count === 1 ? '1 pendência' : `${count} pendências`);
/** A pergunta de remover o Estágio. */
export const removeTitle = (title: string) => `Remover o Estágio “${title}”?`;
/** O que sai junto com o Estágio. */
export function removeBody(activities: number): string {
  const what =
    activities === 0
      ? 'Nenhuma Atividade sai junto.'
      : activities === 1
        ? '1 Atividade sai junto.'
        : `${activities} Atividades saem junto.`;
  return `${what} O que já foi publicado não muda.`;
}

/** Erros que dizem que a página está velha: a resposta vira texto e o rascunho é relido. */
const STALE_CODES: ReadonlySet<string> = new Set(['STAGE_NOT_FOUND', 'STAGE_ORDER_MISMATCH', 'DRAFT_NOT_FOUND']);

/** Uma escrita: `ok`, o `code` da falha, ou `null` (o conflito tem a faixa; o 401 leva a Entrar). */
type WriteResult = 'ok' | string | null;

/**
 * O formulário do Estágio, na árvore (criar e editar): título e a frase de
 * conclusão opcional. A validação local é de preenchimento do título.
 */
function StageForm({
  initialTitle = '',
  initialCompletion = '',
  completionEditable = true,
  submitLabel,
  onSubmit,
  onCancel,
  testID,
}: {
  initialTitle?: string;
  initialCompletion?: string;
  /** Falso quando a frase gravada tem as formas de pronome: só leitura (edição na 8.5). */
  completionEditable?: boolean;
  submitLabel: string;
  /** `completion` vem `undefined` quando o campo não mudou: a API mantém a frase gravada. */
  onSubmit: (title: string, completion: string | undefined) => Promise<WriteResult>;
  onCancel: () => void;
  testID: string;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [completion, setCompletion] = useState(initialCompletion);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useMounted();

  const submit = async () => {
    if (inFlight.current) return;
    setTried(true);
    setFailure(null);
    if (!title.trim()) return;
    inFlight.current = true;
    setSending(true);
    try {
      const changed = completionEditable && completion !== initialCompletion;
      const result = await onSubmit(title.trim(), changed ? completion.trim() : undefined);
      if (mounted.current && result !== 'ok') setFailure(result);
    } finally {
      inFlight.current = false;
      if (mounted.current) setSending(false);
    }
  };

  return (
    <View style={listStyles.form} testID={testID}>
      <TextField
        label={STAGE_TITLE_FIELD}
        value={title}
        onChangeText={(text) => {
          setFailure(null);
          setTitle(text);
        }}
        autoComplete="off"
        maxLength={TITLE_MAX}
        error={tried && !title.trim() ? TITLE_EMPTY : undefined}
        errorRole="alert"
        testID={`${testID}-title`}
      />
      <TextField
        label={COMPLETION_FIELD}
        value={completion}
        onChangeText={(text) => {
          setFailure(null);
          setCompletion(text);
        }}
        autoComplete="off"
        maxLength={TITLE_MAX}
        editable={completionEditable}
        hint={completionEditable ? COMPLETION_HINT : COMPLETION_PRONOUNS_NOTE}
        testID={`${testID}-completion`}
      />
      {failure ? (
        <Text style={listStyles.failure} accessibilityRole="alert" testID={`${testID}-failure`}>
          {panelErrorFor(failure)}
        </Text>
      ) : null}
      <View style={listStyles.actions}>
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

/**
 * A página da Unidade do rascunho (8.2, UX-DR173 em duas colunas): à esquerda,
 * a árvore Estágio › Atividade (as Atividades só leitura, com o Tipo e a
 * chave) com NOVO ESTÁGIO, EDITAR, SUBIR, DESCER e REMOVER; à direita, as
 * pendências do rascunho. Toda escrita manda a revisão lida; o
 * `409 DRAFT_CONFLICT` mostra a faixa com RECARREGAR, que relê o rascunho e
 * descarta os formulários abertos.
 */
export function ContentUnit({ unitKey }: { unitKey: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const draft = useUnitDraft(unitKey);
  const mounted = useMounted();
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  // Trocar a chave descarta os formulários abertos (RECARREGAR).
  const [formsKey, setFormsKey] = useState(0);

  const write = async (action: () => Promise<unknown>): Promise<WriteResult> => {
    try {
      await action();
    } catch (error) {
      const code = writeFailure(error);
      if (code === DRAFT_CONFLICT) {
        if (mounted.current) setConflict(true);
        return null;
      }
      if (code && STALE_CODES.has(code)) void refreshDrafts(client);
      return code;
    }
    await refreshDrafts(client);
    return 'ok';
  };

  const reload = async () => {
    setReloading(true);
    const result = await draft.refetch();
    if (!mounted.current) return;
    setReloading(false);
    // Falhou: a faixa e os formulários ficam, para tentar de novo.
    if (result.isError) return;
    void refreshDrafts(client);
    setConflict(false);
    setFormsKey((key) => key + 1);
  };

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/painel/conteudo');
  };

  if (draft.data === undefined) {
    if (draft.isError) {
      if (isDraftsDisabled(draft.error)) return <Redirect href={PANEL_ROOT} />;
      const code = draft.error instanceof ApiError ? draft.error.code : UNKNOWN_ERROR;
      return (
        <View style={listStyles.status} testID="content-unit-error">
          <Text style={listStyles.failure} accessibilityRole="alert">
            {panelErrorFor(code)}
          </Text>
          <View style={listStyles.actions}>
            {code === 'DRAFT_NOT_FOUND' ? null : (
              <Button label={RETRY_LABEL} small onPress={() => void draft.refetch()} testID="content-unit-retry" />
            )}
            <Button label={BACK_LABEL} variant="ghost" small onPress={back} testID="content-unit-back" />
          </View>
        </View>
      );
    }
    return (
      <View style={listStyles.status} testID="content-unit-loading">
        <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
      </View>
    );
  }

  return (
    <View style={listStyles.page} testID="content-unit">
      <View style={listStyles.toolbar}>
        <Button label={BACK_LABEL} variant="ghost" small onPress={back} testID="content-unit-back" />
      </View>
      {conflict ? (
        <StatusBanner
          tone="notice"
          text={CONFLICT_TEXT}
          action={{ label: RELOAD_LABEL, onPress: () => void reload(), busy: reloading }}
          testID="content-conflict"
        />
      ) : null}
      <UnitBody key={formsKey} unitKey={unitKey} draft={draft.data} write={write} />
    </View>
  );
}

function UnitBody({
  unitKey,
  draft,
  write,
}: {
  unitKey: string;
  draft: UnitDraft;
  write: (action: () => Promise<unknown>) => Promise<WriteResult>;
}) {
  // A revisão é a lida ao abrir o formulário: uma releitura por baixo não a troca (o 409 avisa).
  const [editingUnit, setEditingUnit] = useState<number | null>(null);
  const [creatingStage, setCreatingStage] = useState(false);
  const [editingStage, setEditingStage] = useState<{ stageKey: string; revision: number } | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [target, setTarget] = useState<StageDraft | null>(null);
  const [origin, setOrigin] = useState<Focusable | null>(null);
  const [removing, setRemoving] = useState(false);
  const inFlight = useRef(false);
  const mounted = useMounted();

  const title = unitTitle(unitKey, draft.unit);
  const order = unitOrder(draft.unit);
  const keys = draft.stages.map((stage) => stage.stageKey);

  const move = async (index: number, direction: -1 | 1) => {
    if (inFlight.current) return;
    inFlight.current = true;
    const stageKey = keys[index]!;
    setMoving(`${stageKey}:${direction}`);
    setFailure(null);
    const result = await write(() => reorderStages(unitKey, draft.revision, moved(keys, index, direction)));
    inFlight.current = false;
    if (!mounted.current) return;
    setMoving(null);
    if (result !== 'ok') setFailure(result);
  };

  const askRemoval = (stage: StageDraft) => {
    setOrigin(panelFocus.current());
    setFailure(null);
    setTarget(stage);
  };

  const remove = async () => {
    if (!target || inFlight.current) return;
    inFlight.current = true;
    setRemoving(true);
    const result = await write(() => removeStage(unitKey, target.stageKey, target.revision));
    inFlight.current = false;
    if (!mounted.current) return;
    setRemoving(false);
    setTarget(null);
    if (result !== 'ok') setFailure(result);
  };

  return (
    <>
      <View style={local.header}>
        <Text style={local.heading} accessibilityRole="header" testID="content-unit-title">
          {unitHeading(order, title)}
        </Text>
        <Text style={listStyles.key}>{unitKey}</Text>
      </View>
      {editingUnit !== null ? (
        <UnitForm
          initialTitle={title}
          initialOrder={order}
          submitLabel={SAVE_LABEL}
          onSubmit={async (newTitle, newOrder) => {
            const result = await write(() => saveUnit(unitKey, editingUnit, newTitle, newOrder));
            if (result === 'ok' && mounted.current) setEditingUnit(null);
            return result;
          }}
          onCancel={() => setEditingUnit(null)}
          testID="content-edit-unit"
        />
      ) : (
        <View style={listStyles.toolbar}>
          <Button
            label={EDIT_UNIT_LABEL}
            variant="ghost"
            small
            onPress={() => setEditingUnit(draft.revision)}
            testID="content-edit-unit-open"
          />
        </View>
      )}
      <View style={local.columns}>
        <View style={local.tree} testID="content-tree">
          <Text style={local.section} accessibilityRole="header">
            {STAGES_TITLE}
          </Text>
          {failure ? (
            <Text style={listStyles.failure} accessibilityRole="alert" testID="content-tree-failure">
              {panelErrorFor(failure)}
            </Text>
          ) : null}
          {draft.stages.length === 0 ? (
            <Text style={listStyles.muted} testID="content-no-stages">
              {NO_STAGES}
            </Text>
          ) : null}
          <View role="list" aria-label={TREE_LABEL} style={local.list}>
            {draft.stages.map((stage, index) => {
              const name = stageTitle(stage);
              const completion = stageCompletion(stage);
              const first = index === 0;
              const last = index === draft.stages.length - 1;
              return (
                <View
                  key={stage.stageKey}
                  role="listitem"
                  style={local.stage}
                  testID={`content-stage-${stage.stageKey}`}
                >
                  <View style={local.stageHead}>
                    <View style={local.stageName}>
                      <Text style={listStyles.name}>{stageHeading(index + 1, name)}</Text>
                      <Text style={listStyles.key}>{stage.stageKey}</Text>
                    </View>
                    <View style={local.stageActions}>
                      <Button
                        label={EDIT_LABEL}
                        variant="ghost"
                        small
                        accessibilityLabel={`${EDIT_LABEL} ${name}`}
                        onPress={() => setEditingStage({ stageKey: stage.stageKey, revision: stage.revision })}
                        testID={`content-stage-edit-${stage.stageKey}`}
                      />
                      <Button
                        label={UP_LABEL}
                        variant="ghost"
                        small
                        disabled={first || moving !== null}
                        busy={moving === `${stage.stageKey}:-1`}
                        accessibilityLabel={`${UP_LABEL} ${name}`}
                        onPress={() => void move(index, -1)}
                        testID={`content-stage-up-${stage.stageKey}`}
                      />
                      <Button
                        label={DOWN_LABEL}
                        variant="ghost"
                        small
                        disabled={last || moving !== null}
                        busy={moving === `${stage.stageKey}:1`}
                        accessibilityLabel={`${DOWN_LABEL} ${name}`}
                        onPress={() => void move(index, 1)}
                        testID={`content-stage-down-${stage.stageKey}`}
                      />
                      <Button
                        label={REMOVE_LABEL}
                        variant="ghost"
                        small
                        accessibilityLabel={`${REMOVE_LABEL} ${name}`}
                        onPress={() => askRemoval(stage)}
                        testID={`content-stage-remove-${stage.stageKey}`}
                      />
                    </View>
                  </View>
                  {editingStage?.stageKey === stage.stageKey ? (
                    <StageForm
                      initialTitle={name}
                      initialCompletion={completion.text}
                      completionEditable={completion.editable}
                      submitLabel={SAVE_LABEL}
                      onSubmit={async (newTitle, newCompletion) => {
                        const result = await write(() =>
                          saveStage(unitKey, stage.stageKey, editingStage.revision, newTitle, newCompletion),
                        );
                        if (result === 'ok' && mounted.current) setEditingStage(null);
                        return result;
                      }}
                      onCancel={() => setEditingStage(null)}
                      testID={`content-stage-form-${stage.stageKey}`}
                    />
                  ) : null}
                  {stage.activities.length === 0 ? (
                    <Text style={listStyles.muted}>{NO_ACTIVITIES}</Text>
                  ) : (
                    <View style={local.activities}>
                      {stage.activities.map((activity) => {
                        const label = activityTitle(activity);
                        return (
                          <View
                            key={activity.activityKey}
                            style={local.activity}
                            testID={`content-activity-${activity.activityKey}`}
                          >
                            <Text style={local.type}>{activity.type}</Text>
                            <Text style={listStyles.text}>{label ? `${label} · ` : ''}</Text>
                            <Text style={listStyles.key}>{activity.activityKey}</Text>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
          {creatingStage ? (
            <StageForm
              submitLabel={CREATE_LABEL}
              onSubmit={async (newTitle, newCompletion) => {
                const result = await write(() =>
                  createStage(
                    unitKey,
                    newCompletion ? { title: newTitle, completion: newCompletion } : { title: newTitle },
                  ),
                );
                if (result === 'ok' && mounted.current) setCreatingStage(false);
                return result;
              }}
              onCancel={() => setCreatingStage(false)}
              testID="content-new-stage"
            />
          ) : (
            <View style={listStyles.toolbar}>
              <Button
                label={NEW_STAGE_LABEL}
                small
                onPress={() => setCreatingStage(true)}
                testID="content-new-stage-open"
              />
            </View>
          )}
        </View>
        <Problems problems={draft.problems} />
      </View>
      <ConfirmDialog
        open={target !== null}
        title={target ? removeTitle(stageTitle(target)) : ''}
        body={target ? removeBody(target.activities.length) : ''}
        confirmLabel={REMOVE_LABEL}
        cancelLabel={CANCEL_LABEL}
        busy={removing}
        onConfirm={() => void remove()}
        onCancel={() => setTarget(null)}
        returnFocus={origin}
        testID="content-remove-dialog"
      />
    </>
  );
}

/** As pendências do rascunho, na coluna da direita: o contador e a lista de mensagens da API. */
function Problems({ problems }: { problems: readonly DraftProblem[] }) {
  return (
    <View style={local.problems} testID="content-problems">
      <Text style={local.section} accessibilityRole="header">
        {PROBLEMS_TITLE}
      </Text>
      <Text style={problems.length ? local.count : listStyles.muted} testID="content-problems-count">
        {problems.length ? problemsCount(problems.length) : NO_PROBLEMS}
      </Text>
      {problems.map((problem, index) => (
        <View key={`${problem.file}${problem.pointer}${problem.rule}${index}`} style={local.problem}>
          <Text style={listStyles.text}>{problem.message}</Text>
          <Text style={listStyles.key}>{problem.key ?? problem.file}</Text>
        </View>
      ))}
    </View>
  );
}

/** A página `/painel/conteudo/<unitKey>`: o layout do Painel com a Unidade do rascunho. */
export function PanelContentUnit() {
  const { unitKey } = useLocalSearchParams<{ unitKey?: string }>();
  return (
    <PanelShell area="conteudo">
      {typeof unitKey === 'string' && unitKey ? (
        <ContentUnit key={unitKey} unitKey={unitKey} />
      ) : (
        <Redirect href="/painel/conteudo" />
      )}
    </PanelShell>
  );
}

const local = StyleSheet.create({
  header: { gap: spacing[1] },
  heading: { ...typography.title, color: color.ink },
  section: { ...typography.item, color: color.ink },
  columns: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing[6] },
  tree: { flexGrow: 2, flexBasis: 480, gap: spacing[3] },
  list: { gap: spacing[3] },
  stage: {
    gap: spacing[3],
    padding: spacing[4],
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
  },
  stageHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[3] },
  stageName: { flexGrow: 1, flexBasis: 200, gap: spacing[1] },
  stageActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  activities: { gap: spacing[1], paddingLeft: spacing[4], borderLeftWidth: size.border, borderLeftColor: color.line },
  activity: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing[2] },
  type: { ...typography.meta, color: color.blue },
  problems: {
    flexGrow: 1,
    flexBasis: 260,
    gap: spacing[3],
    padding: spacing[4],
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
  },
  count: { ...typography.bodyStrong, color: color.redDk },
  problem: { gap: spacing[1], paddingTop: spacing[2], borderTopWidth: size.border, borderTopColor: color.line },
});
