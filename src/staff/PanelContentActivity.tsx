import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { Button, StatusBanner } from '../ui';
import { focusRingProps } from '../ui/focusRing';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import {
  activityTitle,
  activityTypeLabel,
  DRAFT_CONFLICT,
  draftQueryKey,
  isDraftsDisabled,
  mediaCatalogOf,
  plainText,
  refreshDrafts,
  saveActivity,
  stageTitle,
  storeSavedActivity,
  storeUploadedImage,
  uploadImage,
  useEditorSchema,
  useUnitDraft,
  type ActivityDraft,
  type EditorSchema,
  type StageDraft,
  type UnitDraft,
} from './contentDrafts';
import { ActivityForm, EditorBoundary, focusField, type FieldRegistry } from './editor/ActivityForm';
import type { SwipeItem } from './editor/context';
import {
  activityNode,
  activityProblems,
  cleanForSave,
  isObject,
  jsonEqual,
  pointerLabel,
  type ActivityProblem,
  type SchemaFiles,
} from './editor/schema';
import { panelErrorFor } from './errors';
import { useLeaveGuard, useUnsavedChanges } from './leaveGuard';
import {
  activityDraftPath,
  SAVE_LABEL,
  styles as listStyles,
  unitDraftPath,
  useMounted,
  writeFailure,
} from './PanelContentDrafts';
import { NO_PROBLEMS, PROBLEMS_TITLE, problemsCount, RELOAD_LABEL, stageHeading } from './PanelContentUnit';
import { LOADING_LABEL, PanelShell, RETRY_LABEL } from './PanelShell';
import { PANEL_ROOT } from './paths';

// Copy da página da Atividade (8.4). Os erros, em `src/staff/errors.ts`.
// [ASSUMPTION: copy] Os textos novos desta tela; a revisão de UX das telas do editor está pendente.
export const BACK_TO_UNIT_LABEL = 'VOLTAR À UNIDADE';
export const ACTIVITY_CONFLICT_TEXT = 'Outra pessoa mudou esta Atividade enquanto você editava.';
export const SAVED_TEXT = 'Atividade salva.';
export const UNSAVED_TEXT = 'Alterações não salvas.';
export const READ_ONLY_NOTICE = 'Este Tipo ganha formulário na próxima entrega.';
export const SCHEMA_FAILED = 'Não foi possível carregar o formulário.';
export const ACTIVITY_TREE_LABEL = 'Atividades da Unidade';
export const ACTIVITY_PROBLEMS_LABEL = 'Pendências desta Atividade';

/** O cabeçalho da página: "Escolha · Greetings". */
export const activityHeading = (activity: ActivityDraft) =>
  [activityTypeLabel(activity.type), activityTitle(activity)].filter(Boolean).join(' · ');
/** O rótulo da Atividade na árvore lateral. */
export const treeLine = (activity: ActivityDraft) =>
  [activityTypeLabel(activity.type), activityTitle(activity) || activity.activityKey].join(' · ');
/** O texto de uma pendência no leitor de tela: a mensagem e o campo (rótulo pt-BR) para onde ela leva. */
export const problemLinkLabel = (problem: ActivityProblem, field: string | null) =>
  `${problem.message} Ir para ${field ? `o campo ${field}` : 'o topo do formulário'}.`;
export const SAVE_INVALID = 'Corrija os campos marcados.';
export const RELOAD_FAILED = 'Não foi possível recarregar a Atividade.';

/** O marcador de "SALVAR com campo inválido" no estado da falha (não é código da API). */
const SAVE_INVALID_CODE = 'editor:invalid';

/** O rótulo pt-BR do campo da pendência; `null` sem campo ou com o schema que não resolve. */
function fieldLabelAt(files: SchemaFiles, type: string, pointer: string): string | null {
  try {
    return pointerLabel(files, activityNode(files, type), pointer);
  } catch {
    return null;
  }
}

/** Onde a Atividade está no rascunho: o Estágio, a posição no Estágio e a parte gravada. */
export type LocatedActivity = { stage: StageDraft; stagePosition: number; index: number; activity: ActivityDraft };

export function locateActivity(draft: UnitDraft, activityKey: string): LocatedActivity | null {
  for (let stagePosition = 0; stagePosition < draft.stages.length; stagePosition += 1) {
    const stage = draft.stages[stagePosition]!;
    const index = stage.activities.findIndex((activity) => activity.activityKey === activityKey);
    if (index >= 0) return { stage, stagePosition, index, activity: stage.activities[index]! };
  }
  return null;
}

/**
 * Os cartões dos Swipes da Unidade no rascunho (`swipeItemRef`, 8.5): o `itemKey` e o `label` em
 * texto simples, na ordem dos Estágios e das Atividades, sem repetir a chave (o mesmo `itemKey` em
 * dois Swipes é o mesmo item).
 */
export function swipeItemsOf(draft: UnitDraft): SwipeItem[] {
  const found = new Map<string, string>();
  for (const stage of draft.stages) {
    for (const activity of stage.activities) {
      if (activity.type !== 'swipe' || !isObject(activity.activity)) continue;
      const items = activity.activity.items;
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const key = isObject(item) ? item.itemKey : undefined;
        if (typeof key === 'string' && key && !found.has(key)) found.set(key, plainText(item.label, key));
      }
    }
  }
  return [...found].map(([key, label]) => ({ key, label }));
}

/**
 * A página de uma Atividade do rascunho (8.4): à esquerda, a árvore da Unidade (cada Atividade é um
 * link); no centro, o formulário guiado pelo schema e SALVAR; à direita, as pendências desta
 * Atividade, cada uma levando ao campo. Tipo fora de `editorTypes` abre só para leitura.
 */
export function ContentActivity({ unitKey, activityKey }: { unitKey: string; activityKey: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const guard = useLeaveGuard();
  const draft = useUnitDraft(unitKey);
  const schema = useEditorSchema();
  const mounted = useMounted();
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadFailure, setReloadFailure] = useState<string | null>(null);
  // Trocar a chave remonta o formulário com a Atividade relida (RECARREGAR descarta a alteração).
  const [generation, setGeneration] = useState(0);

  // Sempre a página da Unidade (o voltar do histórico podia levar a outra tela).
  const back = () => guard.request(() => router.replace(unitDraftPath(unitKey)));

  const reload = async () => {
    setReloading(true);
    setReloadFailure(null);
    const result = await draft.refetch();
    if (!mounted.current) return;
    setReloading(false);
    if (result.isError) {
      setReloadFailure(result.error instanceof ApiError ? result.error.code : UNKNOWN_ERROR);
      return;
    }
    void refreshDrafts(client);
    setConflict(false);
    setGeneration((value) => value + 1);
  };

  if (draft.data === undefined) {
    if (draft.isError) {
      if (isDraftsDisabled(draft.error)) return <Redirect href={PANEL_ROOT} />;
      const code = draft.error instanceof ApiError ? draft.error.code : UNKNOWN_ERROR;
      return (
        <Failure
          code={code}
          onRetry={code === 'DRAFT_NOT_FOUND' ? undefined : () => void draft.refetch()}
          onBack={back}
        />
      );
    }
    return <Loading />;
  }
  const located = locateActivity(draft.data, activityKey);
  if (!located) return <Failure code="ACTIVITY_NOT_FOUND" onBack={back} />;
  if (schema.data === undefined) {
    if (schema.isError) {
      return (
        <View style={listStyles.status} testID="content-activity-schema-error">
          <Text style={listStyles.failure} accessibilityRole="alert">
            {SCHEMA_FAILED} {panelErrorFor(schema.error instanceof ApiError ? schema.error.code : UNKNOWN_ERROR)}
          </Text>
          <View style={listStyles.actions}>
            <Button label={RETRY_LABEL} small onPress={() => void schema.refetch()} testID="content-activity-retry" />
            <Button label={BACK_TO_UNIT_LABEL} variant="ghost" small onPress={back} testID="content-activity-back" />
          </View>
        </View>
      );
    }
    return <Loading />;
  }

  return (
    <View style={listStyles.page} testID="content-activity">
      {conflict ? (
        <StatusBanner
          tone="notice"
          text={ACTIVITY_CONFLICT_TEXT}
          action={{ label: RELOAD_LABEL, onPress: () => void reload(), busy: reloading }}
          testID="content-activity-conflict"
        />
      ) : null}
      {conflict && reloadFailure ? (
        <Text style={listStyles.failure} accessibilityRole="alert" testID="content-activity-reload-failure">
          {`${RELOAD_FAILED} ${panelErrorFor(reloadFailure)}`}
        </Text>
      ) : null}
      <ActivityEditor
        key={`${activityKey}:${generation}`}
        unitKey={unitKey}
        draft={draft.data}
        located={located}
        schema={schema.data}
        onBack={back}
        onConflict={() => setConflict(true)}
        locked={conflict}
      />
    </View>
  );
}

function Loading() {
  return (
    <View style={listStyles.status} testID="content-activity-loading">
      <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
    </View>
  );
}

function Failure({ code, onRetry, onBack }: { code: string; onRetry?: () => void; onBack: () => void }) {
  return (
    <View style={listStyles.status} testID="content-activity-error">
      <Text style={listStyles.failure} accessibilityRole="alert">
        {panelErrorFor(code)}
      </Text>
      <View style={listStyles.actions}>
        {onRetry ? <Button label={RETRY_LABEL} small onPress={onRetry} testID="content-activity-retry" /> : null}
        <Button label={BACK_TO_UNIT_LABEL} variant="ghost" small onPress={onBack} testID="content-activity-back" />
      </View>
    </View>
  );
}

function ActivityEditor({
  unitKey,
  draft,
  located,
  schema,
  onBack,
  onConflict,
  locked,
}: {
  unitKey: string;
  draft: UnitDraft;
  located: LocatedActivity;
  schema: EditorSchema;
  onBack: () => void;
  onConflict: () => void;
  /** A faixa de conflito da Atividade está de pé: o envio de imagem trava. */
  locked: boolean;
}) {
  const client = useQueryClient();
  const mounted = useMounted();
  const { activity, stage } = located;
  const files = schema.files as SchemaFiles;
  // O schema que não resolve (arquivo ou `$ref` ausente) derruba o formulário: fica o JSON só leitura.
  const [broken, setBroken] = useState(false);
  const editable = schema.editorTypes.includes(activity.type) && !broken;
  // Os campos com texto que não vale (o inteiro inválido): com algum, SALVAR não envia.
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(() => new Set());
  const onInvalid = useCallback((pointer: string, bad: boolean) => {
    setInvalid((current) => {
      if (current.has(pointer) === bad) return current;
      const next = new Set(current);
      if (bad) next.add(pointer);
      else next.delete(pointer);
      return next;
    });
  }, []);
  // A revisão e a Atividade lidas ao abrir; a gravação as troca pelas da resposta.
  const [revision, setRevision] = useState(activity.revision);
  const [saved, setSaved] = useState<unknown>(activity.activity);
  const [value, setValue] = useState<unknown>(activity.activity);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const inFlight = useRef(false);
  const [fields] = useState<FieldRegistry>(() => new Map());
  // O catálogo inteiro (8.6): as imagens enviadas que nenhuma Atividade usa ainda também aparecem.
  const mediaCatalog = useMemo(() => mediaCatalogOf(draft.catalog), [draft.catalog]);
  // O envio de imagem usa a revisão da Unidade mais nova: a do cache, ou a do último envio que deu
  // certo, se for maior (o cache pode ter saído ou ainda não ter a resposta).
  const lastUploadRevision = useRef(0);
  const upload = useCallback(
    async (file: Blob, fileName: string, alt: string, prefix: string) => {
      const cached = client.getQueryData<UnitDraft>(draftQueryKey(unitKey))?.revision ?? draft.revision;
      const revision = Math.max(cached, lastUploadRevision.current);
      const result = await uploadImage(unitKey, revision, file, fileName, alt, prefix);
      lastUploadRevision.current = Math.max(lastUploadRevision.current, result.unitRevision);
      storeUploadedImage(client, unitKey, result);
      void refreshDrafts(client);
      return result.mediaKey;
    },
    [client, unitKey, draft.revision],
  );
  // Relê a Unidade e rejeita na falha (o formulário do envio mostra o erro); a revisão relida vale.
  const reloadDraft = useCallback(async () => {
    await client.refetchQueries({ queryKey: draftQueryKey(unitKey) }, { throwOnError: true });
    lastUploadRevision.current = 0;
    void refreshDrafts(client);
  }, [client, unitKey]);
  const swipeItems = useMemo(() => swipeItemsOf(draft), [draft]);
  const dirty = editable && (!jsonEqual(value, saved) || invalid.size > 0);
  useUnsavedChanges(dirty);

  const problems = activityProblems(draft.problems, {
    stageKey: stage.stageKey,
    index: located.index,
    activityKey: activity.activityKey,
  });

  const save = async () => {
    if (inFlight.current) return;
    setJustSaved(false);
    if (invalid.size > 0) {
      setFailure(SAVE_INVALID_CODE);
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setFailure(null);
    try {
      const sent = cleanForSave(files, activityNode(files, activity.type), value);
      const result = await saveActivity(unitKey, activity.activityKey, revision, sent);
      storeSavedActivity(client, unitKey, result);
      // A lista das Unidades e a auditoria (quem e quando) vêm de novo, como nas escritas da 8.2 e 8.3.
      void refreshDrafts(client);
      if (!mounted.current) return;
      setRevision(result.activity.revision);
      setSaved(result.activity.activity);
      // O que foi digitado durante a gravação fica; senão, o formulário mostra o gravado.
      setValue((current: unknown) => (jsonEqual(current, value) ? result.activity.activity : current));
      setJustSaved(true);
    } catch (error) {
      const code = writeFailure(error);
      if (!mounted.current) return;
      if (code === DRAFT_CONFLICT) onConflict();
      else if (code) {
        // A Atividade ou a Unidade sumiu: relê a Unidade (a página mostra o que sobrou).
        if (code === 'ACTIVITY_NOT_FOUND' || code === 'DRAFT_NOT_FOUND') void refreshDrafts(client);
        setFailure(code);
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  return (
    <>
      <View style={local.header}>
        <Text style={local.heading} accessibilityRole="header" testID="content-activity-title">
          {activityHeading(activity)}
        </Text>
        <Text style={listStyles.key}>
          {`${stageHeading(located.stagePosition + 1, stageTitle(stage))} · ${activity.activityKey}`}
        </Text>
      </View>
      <View style={local.toolbar}>
        <Button label={BACK_TO_UNIT_LABEL} variant="ghost" small onPress={onBack} testID="content-activity-back" />
        {editable ? (
          <Button label={SAVE_LABEL} small busy={saving} onPress={() => void save()} testID="content-activity-save" />
        ) : null}
        {dirty ? (
          <Text style={listStyles.muted} testID="content-activity-dirty">
            {UNSAVED_TEXT}
          </Text>
        ) : justSaved ? (
          <Text style={listStyles.muted} accessibilityRole="alert" testID="content-activity-saved">
            {SAVED_TEXT}
          </Text>
        ) : null}
      </View>
      {failure ? (
        <Text style={listStyles.failure} accessibilityRole="alert" testID="content-activity-failure">
          {failure === SAVE_INVALID_CODE ? SAVE_INVALID : panelErrorFor(failure)}
        </Text>
      ) : null}
      <View style={local.columns}>
        <ActivityTree unitKey={unitKey} draft={draft} current={activity.activityKey} />
        <View style={local.form}>
          {editable ? (
            <EditorBoundary fallback={null} onError={() => setBroken(true)}>
              <ActivityForm
                files={files}
                type={activity.type}
                value={value}
                onChange={(update) => {
                  setJustSaved(false);
                  setValue((current: unknown) => update(current));
                }}
                savedValue={saved}
                unitKey={unitKey}
                mediaCatalog={mediaCatalog}
                uploadImage={upload}
                reloadDraft={reloadDraft}
                swipeItems={swipeItems}
                busy={saving}
                locked={locked}
                fields={fields}
                onInvalid={onInvalid}
              />
            </EditorBoundary>
          ) : (
            <View style={local.readOnly} testID="content-activity-read-only">
              {broken ? (
                <Text style={listStyles.failure} accessibilityRole="alert" testID="content-activity-schema-broken">
                  {SCHEMA_FAILED}
                </Text>
              ) : (
                <StatusBanner tone="notice" text={READ_ONLY_NOTICE} testID="content-activity-read-only-notice" />
              )}
              <Text style={local.json} selectable testID="content-activity-json">
                {JSON.stringify(activity.activity, null, 2)}
              </Text>
            </View>
          )}
        </View>
        <Problems
          problems={problems}
          onOpen={editable ? (pointer) => focusField(fields, pointer) : undefined}
          labelOf={(pointer) => fieldLabelAt(files, activity.type, pointer)}
        />
      </View>
    </>
  );
}

/** A árvore da Unidade, à esquerda: cada Atividade é um link (com alteração não salva, pergunta antes). */
function ActivityTree({ unitKey, draft, current }: { unitKey: string; draft: UnitDraft; current: string }) {
  const router = useRouter();
  const guard = useLeaveGuard();
  return (
    <View style={local.tree} role="navigation" aria-label={ACTIVITY_TREE_LABEL} testID="content-activity-tree">
      {draft.stages.map((stage, position) => (
        <View key={stage.stageKey} style={local.treeStage}>
          <Text style={listStyles.name}>{stageHeading(position + 1, stageTitle(stage))}</Text>
          {stage.activities.map((activity) => {
            const here = activity.activityKey === current;
            const currentProps: Record<string, unknown> = here ? { 'aria-current': 'page' } : {};
            return (
              <Pressable
                key={activity.activityKey}
                {...focusRingProps()}
                {...currentProps}
                accessibilityRole="link"
                accessibilityLabel={treeLine(activity)}
                accessibilityState={{ selected: here }}
                onPress={() => {
                  if (!here) guard.request(() => router.replace(activityDraftPath(unitKey, activity.activityKey)));
                }}
                style={[local.treeItem, here ? local.treeItemCurrent : null]}
                testID={`content-activity-link-${activity.activityKey}`}
              >
                <Text style={[local.treeText, here ? local.treeTextCurrent : null]}>{treeLine(activity)}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** As pendências da Atividade, à direita: cada uma leva o foco ao campo do `pointer`. */
function Problems({
  problems,
  onOpen,
  labelOf,
}: {
  problems: readonly ActivityProblem[];
  onOpen?: (pointer: string) => void;
  labelOf: (pointer: string) => string | null;
}) {
  return (
    <View style={local.problems} testID="content-activity-problems">
      <Text style={local.section} accessibilityRole="header">
        {PROBLEMS_TITLE}
      </Text>
      <Text style={problems.length ? local.count : listStyles.muted} testID="content-activity-problems-count">
        {problems.length ? problemsCount(problems.length) : NO_PROBLEMS}
      </Text>
      <View role="list" aria-label={ACTIVITY_PROBLEMS_LABEL} style={local.problemList}>
        {problems.map((problem, index) => (
          <View key={`${problem.pointer}${problem.rule}${index}`} role="listitem" style={local.problem}>
            {onOpen ? (
              <Pressable
                {...focusRingProps()}
                accessibilityRole="link"
                accessibilityLabel={problemLinkLabel(problem, labelOf(problem.pointer))}
                onPress={() => onOpen(problem.pointer)}
                style={local.problemLink}
                testID={`content-activity-problem-${index}`}
              >
                <Text style={local.problemText}>{problem.message}</Text>
                {problem.pointer ? <Text style={listStyles.key}>{problem.pointer}</Text> : null}
              </Pressable>
            ) : (
              <>
                <Text style={listStyles.text}>{problem.message}</Text>
                {problem.pointer ? <Text style={listStyles.key}>{problem.pointer}</Text> : null}
              </>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

/** A página `/painel/conteudo/<unitKey>/<activityKey>`: o layout do Painel com o formulário da Atividade. */
export function PanelContentActivity() {
  const { unitKey, activityKey } = useLocalSearchParams<{ unitKey?: string; activityKey?: string }>();
  const valid = typeof unitKey === 'string' && unitKey && typeof activityKey === 'string' && activityKey;
  return (
    <PanelShell area="conteudo" wide>
      {valid ? (
        <ContentActivity key={`${unitKey}/${activityKey}`} unitKey={unitKey} activityKey={activityKey} />
      ) : (
        <Redirect href="/painel/conteudo" />
      )}
    </PanelShell>
  );
}

const local = StyleSheet.create({
  header: { gap: spacing[1] },
  heading: { ...typography.title, color: color.ink },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[3] },
  section: { ...typography.item, color: color.ink },
  columns: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing[6] },
  tree: { flexGrow: 1, flexBasis: 220, maxWidth: 300, gap: spacing[3] },
  treeStage: { gap: spacing[1] },
  treeItem: {
    minHeight: size.touchMin,
    justifyContent: 'center',
    paddingHorizontal: spacing[3],
    borderRadius: rounded.sm,
  },
  treeItemCurrent: { backgroundColor: color.blueLt },
  treeText: { ...typography.body, color: color.ink },
  treeTextCurrent: { ...typography.bodyStrong, color: color.blue },
  form: {
    flexGrow: 3,
    flexBasis: 480,
    padding: spacing[6],
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
  },
  readOnly: { gap: spacing[4] },
  json: { ...typography.caption, color: color.ink },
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
  problemList: { gap: spacing[2] },
  problem: { paddingTop: spacing[2], borderTopWidth: size.border, borderTopColor: color.line },
  problemLink: { gap: spacing[1], minHeight: size.touchMin, justifyContent: 'center', borderRadius: rounded.sm },
  problemText: { ...typography.body, color: color.blue, textDecorationLine: 'underline' },
});
