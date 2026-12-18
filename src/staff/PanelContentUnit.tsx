import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { Button, StatusBanner, TextField, WordChip } from '../ui';
import { focusRingProps } from '../ui/focusRing';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import { ConfirmDialog, panelFocus, type Focusable } from './ConfirmDialog';
import {
  activityTitle,
  activityTypeLabel,
  createActivity,
  createStage,
  DRAFT_CONFLICT,
  isDraftsDisabled,
  moved,
  refreshDrafts,
  removeActivity,
  removeStage,
  reorderActivities,
  reorderStages,
  saveStage,
  saveUnit,
  stageCompletion,
  stageTitle,
  unitOrder,
  unitList,
  unitTitle,
  useCreatableTypes,
  useEditorSchema,
  useUnitDraft,
  type ActivityDraft,
  type DraftProblem,
  type StageDraft,
  type UnitDraft,
} from './contentDrafts';
import { pointerSegments, UNIT_EDITOR_PARTS, unitEditorRoot, type SchemaFiles } from './editor/schema';
import { panelErrorFor } from './errors';
import {
  activityDraftPath,
  CANCEL_LABEL,
  CREATE_LABEL,
  draftPreviewPath,
  SAVE_LABEL,
  styles as listStyles,
  TITLE_EMPTY,
  TITLE_MAX,
  unitContentPath,
  unitVersionsPath,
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
/** Abre a prévia do rascunho no início da Unidade (8.8). [ASSUMPTION: copy] */
export const PREVIEW_LABEL = 'PRÉVIA';
/** A página das Versões da Unidade (8.9). [ASSUMPTION: copy] */
export const VERSIONS_LABEL = 'VERSÕES';
/** Abre a página das Expressões Úteis e dos Badges (8.7). [ASSUMPTION: copy] */
export const EDIT_UNIT_CONTENT_LABEL = 'EDITAR EXPRESSÕES E BADGES';
/** O resumo das duas listas da Unidade, ao lado do botão. [ASSUMPTION: copy] */
export const unitContentSummary = (expressions: number, badges: number) =>
  `${expressions === 1 ? '1 Expressão Útil' : `${expressions} Expressões Úteis`} · ${badges === 1 ? '1 Badge' : `${badges} Badges`}`;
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
// Atividades (8.3).
export const NEW_ACTIVITY_LABEL = 'NOVA ATIVIDADE';
export const ACTIVITY_TYPE_FIELD = 'Tipo da Atividade';
export const ACTIVITY_TYPE_HINT = 'Escolha o Tipo. A Atividade nasce vazia, no fim do Estágio.';
export const TYPES_LOADING = 'Carregando os Tipos…';
export const TYPES_FAILED = 'Não foi possível carregar os Tipos de Atividade.';
export const NO_TYPES = 'Nenhum Tipo de Atividade pode ser criado neste ambiente.';
// Formulário (8.4): a linha da Atividade vira link. [ASSUMPTION: copy]
export const OPEN_ACTIVITY_LABEL = 'Abrir';
export const ACTIVITY_REMOVE_BODY = 'O Progresso e o XP que os alunos já ganharam com ela continuam.';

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

/** A linha da Atividade na árvore: "Escolha · choice-x1y2" (com o título, se houver, no meio). */
export const activityLine = (type: string, title: string, activityKey: string) =>
  [activityTypeLabel(type), title, activityKey].filter(Boolean).join(' · ');
/** O nome da Atividade nos rótulos de leitor de tela das ações. */
export const activityName = (activity: ActivityDraft) => `${activityTypeLabel(activity.type)} ${activity.activityKey}`;
/** A pergunta de remover a Atividade. */
export const removeActivityTitle = (type: string, activityKey: string) =>
  `Remover a Atividade ${activityTypeLabel(type)} (${activityKey})?`;

/** Erros que dizem que a página está velha: a resposta vira texto e o rascunho é relido. */
const STALE_CODES: ReadonlySet<string> = new Set([
  'STAGE_NOT_FOUND',
  'STAGE_ORDER_MISMATCH',
  'DRAFT_NOT_FOUND',
  'ACTIVITY_ORDER_MISMATCH',
  'ACTIVITY_NOT_FOUND',
]);

/** O que o diálogo de remover vai tirar: um Estágio ou uma Atividade de um Estágio. */
type RemovalTarget =
  { kind: 'stage'; stage: StageDraft } | { kind: 'activity'; stageKey: string; activity: ActivityDraft };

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
 * NOVA ATIVIDADE no Estágio (8.3): a escolha do Tipo por chips do kit (teclado
 * e leitor de tela: cada chip é um botão com o estado selecionado), com os
 * Tipos que a API aceita criar (`/meta`). CRIAR fica desabilitado sem Tipo.
 */
function ActivityForm({
  onSubmit,
  onCancel,
  testID,
}: {
  onSubmit: (type: string) => Promise<WriteResult>;
  onCancel: () => void;
  testID: string;
}) {
  const creatable = useCreatableTypes();
  const [type, setType] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useMounted();

  // Uma releitura do `/meta` tirou o Tipo escolhido (o 422 abaixo, ou outra): a escolha sai.
  if (type !== null && !creatable.isPending && !creatable.types.includes(type)) setType(null);

  const submit = async () => {
    if (inFlight.current || type === null) return;
    inFlight.current = true;
    setSending(true);
    setFailure(null);
    try {
      const result = await onSubmit(type);
      if (mounted.current && result !== 'ok') setFailure(result);
      // O Tipo deixou de ser aceito: relê a lista (o `/meta` não vence sozinho).
      if (mounted.current && result === 'UNSUPPORTED_ACTIVITY_TYPE') void creatable.refetch();
    } finally {
      inFlight.current = false;
      if (mounted.current) setSending(false);
    }
  };

  let choices: ReactNode;
  if (creatable.types.length > 0) {
    choices = (
      <View role="group" aria-label={ACTIVITY_TYPE_FIELD} style={local.typeChoices}>
        {creatable.types.map((entry) => (
          <WordChip
            key={entry}
            label={activityTypeLabel(entry)}
            state={type === entry ? 'placed' : 'idle'}
            disabled={sending}
            onPress={() => {
              setFailure(null);
              setType(type === entry ? null : entry);
            }}
            testID={`${testID}-type-${entry}`}
          />
        ))}
      </View>
    );
  } else if (creatable.isPending) {
    choices = <Text style={listStyles.muted}>{TYPES_LOADING}</Text>;
  } else if (creatable.isError) {
    choices = (
      <View style={listStyles.actions}>
        <Text style={listStyles.failure} accessibilityRole="alert">
          {TYPES_FAILED}
        </Text>
        <Button
          label={RETRY_LABEL}
          variant="ghost"
          small
          onPress={() => void creatable.refetch()}
          testID={`${testID}-retry`}
        />
      </View>
    );
  } else {
    choices = <Text style={listStyles.muted}>{NO_TYPES}</Text>;
  }

  return (
    <View style={listStyles.form} testID={testID}>
      <Text style={listStyles.name} accessibilityRole="header">
        {ACTIVITY_TYPE_FIELD}
      </Text>
      <Text style={listStyles.muted}>{ACTIVITY_TYPE_HINT}</Text>
      {choices}
      {failure ? (
        <Text style={listStyles.failure} accessibilityRole="alert" testID={`${testID}-failure`}>
          {panelErrorFor(failure)}
        </Text>
      ) : null}
      <View style={listStyles.actions}>
        <Button
          label={CREATE_LABEL}
          small
          busy={sending}
          disabled={type === null}
          onPress={() => void submit()}
          testID={`${testID}-submit`}
        />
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
 * a árvore Estágio › Atividade com NOVO ESTÁGIO, EDITAR, SUBIR, DESCER e
 * REMOVER nos Estágios e, desde a 8.3, NOVA ATIVIDADE no Estágio e SUBIR,
 * DESCER e REMOVER em cada Atividade (o Tipo e a chave); à direita, as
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
  write: rawWrite,
}: {
  unitKey: string;
  draft: UnitDraft;
  write: (action: () => Promise<unknown>) => Promise<WriteResult>;
}) {
  // A revisão é a lida ao abrir o formulário: uma releitura por baixo não a troca (o 409 avisa).
  const [editingUnit, setEditingUnit] = useState<number | null>(null);
  const [creatingStage, setCreatingStage] = useState(false);
  const [editingStage, setEditingStage] = useState<{ stageKey: string; revision: number } | null>(null);
  // O Estágio com o formulário de NOVA ATIVIDADE aberto (um por vez).
  const [creatingActivity, setCreatingActivity] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [target, setTarget] = useState<RemovalTarget | null>(null);
  const [origin, setOrigin] = useState<Focusable | null>(null);
  const [removing, setRemoving] = useState(false);
  // Escritas em curso nesta página: com alguma, SUBIR, DESCER, REMOVER e NOVA ATIVIDADE ficam desabilitados
  // (uma segunda ação mandaria a revisão velha e daria 409 contra a própria pessoa).
  const pending = useRef(0);
  const [busy, setBusy] = useState(false);
  // Para onde o foco vai depois de criar (a linha nova) ou remover (NOVA ATIVIDADE do Estágio) uma Atividade.
  const [focusTo, setFocusTo] = useState<{ row: string } | { newIn: string } | null>(null);
  const router = useRouter();
  // EDITAR EXPRESSÕES E BADGES só com o formulário disponível (8.7): `unitEditor` com as duas partes,
  // as duas no `unit.schema.json`. Sem ele, o botão some e as pendências delas ficam sem link.
  const editorSchema = useEditorSchema();
  const unitContentReady = useMemo(
    () =>
      editorSchema.data !== undefined &&
      unitEditorRoot(editorSchema.data.files as SchemaFiles, editorSchema.data.unitEditor) !== null,
    [editorSchema.data],
  );
  const rowRefs = useRef(new Map<string, Focusable | null>());
  const newActivityRefs = useRef(new Map<string, Focusable | null>());
  const mounted = useMounted();

  const write = async (action: () => Promise<unknown>): Promise<WriteResult> => {
    pending.current += 1;
    setBusy(true);
    try {
      return await rawWrite(action);
    } finally {
      pending.current -= 1;
      if (mounted.current && pending.current === 0) setBusy(false);
    }
  };

  useEffect(() => {
    if (focusTo === null) return;
    const node = 'row' in focusTo ? rowRefs.current.get(focusTo.row) : newActivityRefs.current.get(focusTo.newIn);
    if (!node) return;
    setFocusTo(null);
    // Depois do diálogo de remover devolver o foco (o botão de origem, que saiu da árvore).
    const timer = setTimeout(() => panelFocus.focus(node), 0);
    return () => clearTimeout(timer);
  }, [focusTo, draft]);

  const title = unitTitle(unitKey, draft.unit);
  const order = unitOrder(draft.unit);
  const keys = draft.stages.map((stage) => stage.stageKey);

  const move = async (index: number, direction: -1 | 1) => {
    if (pending.current > 0) return;
    const stageKey = keys[index]!;
    setMoving(`${stageKey}:${direction}`);
    setFailure(null);
    const result = await write(() => reorderStages(unitKey, draft.revision, moved(keys, index, direction)));
    if (!mounted.current) return;
    setMoving(null);
    if (result !== 'ok') setFailure(result);
  };

  /** SUBIR/DESCER da Atividade: a nova ordem com a revisão do Estágio lida. */
  const moveActivity = async (stage: StageDraft, index: number, direction: -1 | 1) => {
    if (pending.current > 0) return;
    const activityKeys = stage.activities.map((activity) => activity.activityKey);
    setMoving(`${stage.stageKey}/${activityKeys[index]!}:${direction}`);
    setFailure(null);
    const result = await write(() =>
      reorderActivities(unitKey, stage.stageKey, stage.revision, moved(activityKeys, index, direction)),
    );
    if (!mounted.current) return;
    setMoving(null);
    if (result !== 'ok') setFailure(result);
  };

  const askRemoval = (removal: RemovalTarget) => {
    setOrigin(panelFocus.current());
    setFailure(null);
    setTarget(removal);
  };

  const remove = async () => {
    if (!target || pending.current > 0) return;
    setRemoving(true);
    const result = await write(() =>
      target.kind === 'stage'
        ? removeStage(unitKey, target.stage.stageKey, target.stage.revision)
        : removeActivity(unitKey, target.stageKey, target.activity.activityKey, target.activity.revision),
    );
    if (!mounted.current) return;
    setRemoving(false);
    setTarget(null);
    if (result !== 'ok') setFailure(result);
    else if (target.kind === 'activity') setFocusTo({ newIn: target.stageKey });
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
          <Button
            label={PREVIEW_LABEL}
            variant="ghost"
            small
            // Com um formulário aberto na árvore ou uma escrita em curso, a prévia espera (o que se digita
            // ainda não está no rascunho).
            disabled={busy || creatingStage || editingStage !== null || creatingActivity !== null}
            onPress={() => router.push(draftPreviewPath(unitKey))}
            testID="content-unit-preview"
          />
          <Button
            label={VERSIONS_LABEL}
            variant="ghost"
            small
            // Como a PRÉVIA: com um formulário aberto na árvore, o que se digita ainda não está no rascunho.
            disabled={busy || creatingStage || editingStage !== null || creatingActivity !== null}
            onPress={() => router.push(unitVersionsPath(unitKey))}
            testID="content-unit-versions"
          />
          {unitContentReady ? (
            <Button
              label={EDIT_UNIT_CONTENT_LABEL}
              variant="ghost"
              small
              onPress={() => router.push(unitContentPath(unitKey))}
              testID="content-unit-content-open"
            />
          ) : null}
          <Text style={listStyles.muted} testID="content-unit-content-summary">
            {unitContentSummary(
              unitList(draft.unit, 'usefulExpressions').length,
              unitList(draft.unit, 'badges').length,
            )}
          </Text>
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
                        disabled={first || busy}
                        busy={moving === `${stage.stageKey}:-1`}
                        accessibilityLabel={`${UP_LABEL} ${name}`}
                        onPress={() => void move(index, -1)}
                        testID={`content-stage-up-${stage.stageKey}`}
                      />
                      <Button
                        label={DOWN_LABEL}
                        variant="ghost"
                        small
                        disabled={last || busy}
                        busy={moving === `${stage.stageKey}:1`}
                        accessibilityLabel={`${DOWN_LABEL} ${name}`}
                        onPress={() => void move(index, 1)}
                        testID={`content-stage-down-${stage.stageKey}`}
                      />
                      <Button
                        label={REMOVE_LABEL}
                        variant="ghost"
                        small
                        disabled={busy}
                        accessibilityLabel={`${REMOVE_LABEL} ${name}`}
                        onPress={() => askRemoval({ kind: 'stage', stage })}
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
                    <View role="list" aria-label={`Atividades de ${name}`} style={local.activities}>
                      {stage.activities.map((activity, activityIndex) => {
                        const activityLabel = activityName(activity);
                        const firstActivity = activityIndex === 0;
                        const lastActivity = activityIndex === stage.activities.length - 1;
                        const movingKey = `${stage.stageKey}/${activity.activityKey}`;
                        return (
                          <View
                            key={activity.activityKey}
                            ref={(node) => {
                              rowRefs.current.set(activity.activityKey, node as Focusable | null);
                            }}
                            role="listitem"
                            tabIndex={-1}
                            style={local.activity}
                            testID={`content-activity-${activity.activityKey}`}
                          >
                            {/* A linha abre a página da Atividade, com o formulário (8.4). */}
                            <Pressable
                              {...focusRingProps()}
                              accessibilityRole="link"
                              accessibilityLabel={`${OPEN_ACTIVITY_LABEL} ${activityLabel}`}
                              onPress={() => router.push(activityDraftPath(unitKey, activity.activityKey))}
                              style={local.activityLine}
                              testID={`content-open-activity-${activity.activityKey}`}
                            >
                              <Text style={[listStyles.text, local.activityLink]}>
                                {activityLine(activity.type, activityTitle(activity), activity.activityKey)}
                              </Text>
                            </Pressable>
                            <View style={local.stageActions}>
                              <Button
                                label={UP_LABEL}
                                variant="ghost"
                                small
                                disabled={firstActivity || busy}
                                busy={moving === `${movingKey}:-1`}
                                accessibilityLabel={`${UP_LABEL} ${activityLabel}`}
                                onPress={() => void moveActivity(stage, activityIndex, -1)}
                                testID={`content-activity-up-${activity.activityKey}`}
                              />
                              <Button
                                label={DOWN_LABEL}
                                variant="ghost"
                                small
                                disabled={lastActivity || busy}
                                busy={moving === `${movingKey}:1`}
                                accessibilityLabel={`${DOWN_LABEL} ${activityLabel}`}
                                onPress={() => void moveActivity(stage, activityIndex, 1)}
                                testID={`content-activity-down-${activity.activityKey}`}
                              />
                              <Button
                                label={REMOVE_LABEL}
                                variant="ghost"
                                small
                                disabled={busy}
                                accessibilityLabel={`${REMOVE_LABEL} ${activityLabel}`}
                                onPress={() => askRemoval({ kind: 'activity', stageKey: stage.stageKey, activity })}
                                testID={`content-activity-remove-${activity.activityKey}`}
                              />
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                  {creatingActivity === stage.stageKey ? (
                    <ActivityForm
                      onSubmit={async (type) => {
                        let created: string | null = null;
                        const result = await write(async () => {
                          created = (await createActivity(unitKey, stage.stageKey, type)).activity.activityKey;
                        });
                        if (!mounted.current) return result;
                        if (result === 'ok') {
                          setCreatingActivity(null);
                          if (created !== null) setFocusTo({ row: created });
                        } else if (result !== null && STALE_CODES.has(result)) {
                          // A página estava velha (o Estágio sumiu): a mensagem fica na árvore relida.
                          setCreatingActivity(null);
                          setFailure(result);
                          return null;
                        }
                        return result;
                      }}
                      onCancel={() => setCreatingActivity(null)}
                      testID={`content-new-activity-${stage.stageKey}`}
                    />
                  ) : (
                    <View style={listStyles.toolbar}>
                      <Button
                        ref={(node) => {
                          newActivityRefs.current.set(stage.stageKey, node as Focusable | null);
                        }}
                        label={NEW_ACTIVITY_LABEL}
                        variant="ghost"
                        small
                        disabled={busy}
                        accessibilityLabel={`${NEW_ACTIVITY_LABEL} em ${name}`}
                        onPress={() => {
                          setFailure(null);
                          setCreatingActivity(stage.stageKey);
                        }}
                        testID={`content-new-activity-open-${stage.stageKey}`}
                      />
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
        <Problems
          problems={draft.problems}
          unitKey={unitKey}
          onOpenUnitContent={unitContentReady ? () => router.push(unitContentPath(unitKey)) : undefined}
        />
      </View>
      <ConfirmDialog
        open={target !== null}
        title={
          target === null
            ? ''
            : target.kind === 'stage'
              ? removeTitle(stageTitle(target.stage))
              : removeActivityTitle(target.activity.type, target.activity.activityKey)
        }
        body={
          target === null
            ? ''
            : target.kind === 'stage'
              ? removeBody(target.stage.activities.length)
              : ACTIVITY_REMOVE_BODY
        }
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

/** A pendência é das Expressões Úteis ou dos Badges no `unit.json` da Unidade (8.7). */
export function isUnitContentProblem(problem: DraftProblem, unitKey: string): boolean {
  const file = `units/${unitKey}/unit.json`;
  if (problem.file !== file && !problem.file.endsWith(`/${file}`)) return false;
  const [first] = pointerSegments(problem.pointer);
  return first !== undefined && (UNIT_EDITOR_PARTS as readonly string[]).includes(first);
}

/** O rótulo do link de uma pendência das Expressões ou dos Badges, no leitor de tela. [ASSUMPTION: copy] */
export const unitContentProblemLabel = (message: string) => `${message} Abrir Expressões e Badges.`;

/**
 * As pendências do rascunho, na coluna da direita: o contador e a lista de mensagens da API. As das
 * Expressões Úteis e dos Badges (8.7) são links para a página delas.
 */
function Problems({
  problems,
  unitKey,
  onOpenUnitContent,
}: {
  problems: readonly DraftProblem[];
  unitKey: string;
  onOpenUnitContent?: () => void;
}) {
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
          {onOpenUnitContent && isUnitContentProblem(problem, unitKey) ? (
            <Pressable
              {...focusRingProps()}
              accessibilityRole="link"
              accessibilityLabel={unitContentProblemLabel(problem.message)}
              onPress={onOpenUnitContent}
              style={local.problemLink}
              testID={`content-problem-unit-content-${index}`}
            >
              <Text style={local.activityLink}>{problem.message}</Text>
              <Text style={listStyles.key}>{problem.key ?? problem.file}</Text>
            </Pressable>
          ) : (
            <>
              <Text style={listStyles.text}>{problem.message}</Text>
              <Text style={listStyles.key}>{problem.key ?? problem.file}</Text>
            </>
          )}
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
  activity: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[2] },
  activityLine: { flexGrow: 1, flexBasis: 200, minHeight: size.touchMin, justifyContent: 'center' },
  activityLink: { color: color.blue, textDecorationLine: 'underline' },
  typeChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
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
  problemLink: { gap: spacing[1], minHeight: size.touchMin, justifyContent: 'center', borderRadius: rounded.sm },
});
