import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { Button, StatusBanner } from '../ui';
import { color, spacing } from '../ui/tokens';
import {
  DRAFT_CONFLICT,
  draftQueryKey,
  isDraftsDisabled,
  mediaCatalogOf,
  refreshDrafts,
  saveUnitContent,
  stageOptionsOf,
  storeSavedUnitContent,
  storeUploadedImage,
  unitTitle,
  uploadImage,
  useEditorSchema,
  useUnitDraft,
  type EditorSchema,
  type UnitDraft,
} from './contentDrafts';
import { EditorBoundary, focusField, SchemaForm, type FieldRegistry } from './editor/ActivityForm';
import {
  cleanForSave,
  isObject,
  jsonEqual,
  pointerLabel,
  pointerSegments,
  UNIT_EDITOR_PARTS,
  unitContentProblems,
  unitEditorRoot,
  type SchemaFiles,
  type SchemaNode,
} from './editor/schema';
import { editorLayout, Problems, type FormProblem } from './EditorProblems';
import { panelErrorFor } from './errors';
import { useLeaveGuard, useUnsavedChanges } from './leaveGuard';
import { swipeItemsOf } from './PanelContentActivity';
import {
  activityDraftPath,
  SAVE_LABEL,
  styles as listStyles,
  unitDraftPath,
  useMounted,
  writeFailure,
} from './PanelContentDrafts';
import { RELOAD_LABEL } from './PanelContentUnit';
import { LOADING_LABEL, PanelShell, RETRY_LABEL } from './PanelShell';
import { PANEL_ROOT } from './paths';

// Copy da página das Expressões Úteis e dos Badges (8.7). [ASSUMPTION: copy] A revisão de UX das
// telas do editor está pendente.
export const UNIT_CONTENT_TITLE = 'Expressões e Badges';
export const UNIT_CONTENT_FORM_TITLE = 'Expressões Úteis e Badges da Unidade';
export const BACK_TO_UNIT_LABEL = 'VOLTAR À UNIDADE';
export const UNIT_CONTENT_CONFLICT_TEXT = 'Outra pessoa mudou esta Unidade enquanto você editava.';
export const UNIT_CONTENT_SAVED = 'Expressões e Badges salvos.';
export const UNIT_CONTENT_UNSAVED = 'Alterações não salvas.';
export const UNIT_CONTENT_SCHEMA_FAILED = 'Não foi possível carregar o formulário.';
export const UNIT_CONTENT_SAVE_INVALID = 'Corrija os campos marcados.';
export const UNIT_CONTENT_RELOAD_FAILED = 'Não foi possível recarregar a Unidade.';
export const UNIT_CONTENT_PROBLEMS_LABEL = 'Pendências das Expressões e dos Badges';
/** A API sem as partes da Unidade com formulário (`unitEditor` vazio). */
export const UNIT_CONTENT_UNAVAILABLE = 'O formulário das Expressões e dos Badges ainda não está disponível.';
export const EXPRESSION_USES_TITLE = 'Expressões em uso nas Atividades';
export const EXPRESSION_USES_LABEL = 'Atividades com Expressão Útil que não existe';
/** O rótulo do link de uma Atividade que usa Expressão inexistente, no leitor de tela. */
export const expressionUseLinkLabel = (message: string, activityKey: string) =>
  `${message} Abrir a Atividade ${activityKey}.`;

/** Uma Atividade do rascunho com `[[texto|expressionKey]]` de chave que não está nas Expressões Úteis. */
export type ExpressionUseProblem = FormProblem & { activityKey: string };

/**
 * As pendências `INVALID_MARKUP` das Atividades que apontam uma Expressão Útil inexistente (o
 * `MarkupChecker` da API: "O expressionKey … não existe em usefulExpressions da Unidade."), cada uma
 * com a Atividade dona. Mostra o efeito de remover uma Expressão que ainda está em uso.
 */
export function expressionUseProblems(draft: UnitDraft, unitKey: string): ExpressionUseProblem[] {
  const found: ExpressionUseProblem[] = [];
  for (const problem of draft.problems) {
    if (problem.rule !== 'INVALID_MARKUP' || !problem.message.includes('não existe em usefulExpressions')) continue;
    const stage = draft.stages.find((entry) => problem.file.endsWith(`units/${unitKey}/stages/${entry.stageKey}.json`));
    const [first, index] = pointerSegments(problem.pointer);
    const activity =
      stage && first === 'activities' && index !== undefined ? stage.activities[Number(index)] : undefined;
    if (!activity) continue;
    found.push({
      pointer: problem.pointer,
      message: problem.message,
      rule: problem.rule,
      activityKey: activity.activityKey,
    });
  }
  return found;
}

/** O marcador de "SALVAR com campo inválido" no estado da falha (não é código da API). */
const SAVE_INVALID_CODE = 'editor:invalid';

/** As partes do `unit.json` que o formulário edita (`unitEditor`), no valor do formulário. */
export function unitContentValue(unit: unknown, parts: readonly string[]): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  if (!isObject(unit)) return value;
  for (const part of parts) if (unit[part] !== undefined) value[part] = unit[part];
  return value;
}

/** O valor com toda parte como lista (ausente, ou que não é lista, vale `[]`): o que a gravação manda. */
function asLists(value: unknown, parts: readonly string[]): Record<string, unknown[]> {
  return Object.fromEntries(
    parts.map((part) => {
      const list = isObject(value) ? value[part] : undefined;
      return [part, Array.isArray(list) ? list : []];
    }),
  );
}

/**
 * A página das Expressões Úteis e dos Badges da Unidade (8.7): as partes de `unitEditor` num formulário
 * só, montado pelo motor do editor de Atividade, cada parte uma lista de primeiro nível. Um SALVAR
 * manda as duas listas com a revisão da Unidade; `409` mostra a faixa de conflito com RECARREGAR.
 */
export function ContentUnitContent({ unitKey }: { unitKey: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const guard = useLeaveGuard();
  const draft = useUnitDraft(unitKey);
  const schema = useEditorSchema();
  const mounted = useMounted();
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadFailure, setReloadFailure] = useState<string | null>(null);
  // Trocar a chave remonta o formulário com a Unidade relida (RECARREGAR descarta a alteração).
  const [generation, setGeneration] = useState(0);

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

  if (draft.data === undefined || schema.data === undefined) {
    const failed = draft.data === undefined ? draft : schema.data === undefined ? schema : null;
    if (failed?.isError) {
      if (failed === draft && isDraftsDisabled(draft.error)) return <Redirect href={PANEL_ROOT} />;
      const code = failed.error instanceof ApiError ? failed.error.code : UNKNOWN_ERROR;
      return (
        <View style={listStyles.status} testID="content-unit-content-error">
          <Text style={listStyles.failure} accessibilityRole="alert">
            {failed === schema ? `${UNIT_CONTENT_SCHEMA_FAILED} ${panelErrorFor(code)}` : panelErrorFor(code)}
          </Text>
          <View style={listStyles.actions}>
            {code === 'DRAFT_NOT_FOUND' ? null : (
              <Button
                label={RETRY_LABEL}
                small
                onPress={() => void failed.refetch()}
                testID="content-unit-content-retry"
              />
            )}
            <Button
              label={BACK_TO_UNIT_LABEL}
              variant="ghost"
              small
              onPress={back}
              testID="content-unit-content-back"
            />
          </View>
        </View>
      );
    }
    return (
      <View style={listStyles.status} testID="content-unit-content-loading">
        <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
      </View>
    );
  }

  return (
    <View style={listStyles.page} testID="content-unit-content">
      {conflict ? (
        <StatusBanner
          tone="notice"
          text={UNIT_CONTENT_CONFLICT_TEXT}
          action={{ label: RELOAD_LABEL, onPress: () => void reload(), busy: reloading }}
          testID="content-unit-content-conflict"
        />
      ) : null}
      {conflict && reloadFailure ? (
        <Text style={listStyles.failure} accessibilityRole="alert" testID="content-unit-content-reload-failure">
          {`${UNIT_CONTENT_RELOAD_FAILED} ${panelErrorFor(reloadFailure)}`}
        </Text>
      ) : null}
      <UnitContentEditor
        key={generation}
        unitKey={unitKey}
        draft={draft.data}
        schema={schema.data}
        onBack={back}
        onConflict={() => setConflict(true)}
        locked={conflict}
      />
    </View>
  );
}

function UnitContentEditor({
  unitKey,
  draft,
  schema,
  onBack,
  onConflict,
  locked,
}: {
  unitKey: string;
  draft: UnitDraft;
  schema: EditorSchema;
  onBack: () => void;
  onConflict: () => void;
  locked: boolean;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const guard = useLeaveGuard();
  const mounted = useMounted();
  const files = schema.files as SchemaFiles;
  // Só com `unitEditor` igual às duas partes, as duas no `unit.schema.json`: a gravação manda as duas
  // listas, e uma que o formulário não carregou seria apagada. Senão, o aviso, sem SALVAR.
  const root = useMemo<SchemaNode | null>(() => unitEditorRoot(files, schema.unitEditor), [files, schema.unitEditor]);
  const parts: readonly string[] = UNIT_EDITOR_PARTS;
  // Um campo que quebra ao desenhar derruba o formulário (`EditorBoundary`): fica a mensagem.
  const [broken, setBroken] = useState(false);
  const available = root !== null;
  const editable = available && !broken;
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
  // A revisão da Unidade e as partes lidas ao abrir; a gravação as troca pelas da resposta.
  const [revision, setRevision] = useState(draft.revision);
  const [saved, setSaved] = useState<unknown>(() => unitContentValue(draft.unit, parts));
  const [value, setValue] = useState<unknown>(saved);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const inFlight = useRef(false);
  const [fields] = useState<FieldRegistry>(() => new Map());
  const mediaCatalog = useMemo(() => mediaCatalogOf(draft.catalog), [draft.catalog]);
  // O envio de imagem (a arte do Badge) sobe a revisão da Unidade. Se o envio partiu da revisão que o
  // formulário leu (ou da do envio anterior), a gravação seguinte usa a nova; se partiu de uma revisão
  // que outra pessoa gravou, não: a gravação dá o `409` e a faixa de conflito, sem passar por cima.
  const lastRevision = useRef(0);
  const currentRevision = () => Math.max(revision, lastRevision.current);
  const revisionRef = useRef(revision);
  useEffect(() => {
    revisionRef.current = revision;
  }, [revision]);
  const upload = useCallback(
    async (file: Blob, fileName: string, alt: string, prefix: string) => {
      const ours = Math.max(revisionRef.current, lastRevision.current);
      const cached = client.getQueryData<UnitDraft>(draftQueryKey(unitKey))?.revision ?? ours;
      const base = Math.max(cached, ours);
      const result = await uploadImage(unitKey, base, file, fileName, alt, prefix);
      if (base === ours) lastRevision.current = Math.max(lastRevision.current, result.unitRevision);
      storeUploadedImage(client, unitKey, result);
      void refreshDrafts(client);
      return result.mediaKey;
    },
    [client, unitKey],
  );
  const reloadDraft = useCallback(async () => {
    await client.refetchQueries({ queryKey: draftQueryKey(unitKey) }, { throwOnError: true });
    void refreshDrafts(client);
  }, [client, unitKey]);
  const swipeItems = useMemo(() => swipeItemsOf(draft), [draft]);
  const stages = useMemo(() => stageOptionsOf(draft), [draft]);
  // Com o formulário quebrado depois de uma alteração, a guarda continua: o valor ainda difere do salvo.
  const dirty = available && (!jsonEqual(asLists(value, parts), asLists(saved, parts)) || invalid.size > 0);
  useUnsavedChanges(dirty);

  const problems = available ? unitContentProblems(draft.problems, unitKey, parts) : [];
  const expressionUses = useMemo(() => expressionUseProblems(draft, unitKey), [draft, unitKey]);

  const save = async () => {
    if (inFlight.current || !root || locked) return;
    setJustSaved(false);
    if (invalid.size > 0) {
      setFailure(SAVE_INVALID_CODE);
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setFailure(null);
    try {
      const sent = asLists(cleanForSave(files, root, value), parts);
      const result = await saveUnitContent(unitKey, currentRevision(), sent.usefulExpressions ?? [], sent.badges ?? []);
      storeSavedUnitContent(client, unitKey, result);
      void refreshDrafts(client);
      if (!mounted.current) return;
      const next = unitContentValue(result.unit.unit, parts);
      setRevision(result.unit.revision);
      lastRevision.current = result.unit.revision;
      setSaved(next);
      setValue((current: unknown) => (jsonEqual(current, value) ? next : current));
      setJustSaved(true);
    } catch (error) {
      const code = writeFailure(error);
      if (!mounted.current) return;
      if (code === DRAFT_CONFLICT) onConflict();
      else if (code) {
        if (code === 'DRAFT_NOT_FOUND') void refreshDrafts(client);
        setFailure(code);
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  return (
    <>
      <View style={editorLayout.header}>
        <Text style={editorLayout.heading} accessibilityRole="header" testID="content-unit-content-title">
          {UNIT_CONTENT_TITLE}
        </Text>
        <Text style={listStyles.key}>{`${unitTitle(unitKey, draft.unit)} · ${unitKey}`}</Text>
      </View>
      <View style={editorLayout.toolbar}>
        <Button label={BACK_TO_UNIT_LABEL} variant="ghost" small onPress={onBack} testID="content-unit-content-back" />
        {editable ? (
          <Button
            label={SAVE_LABEL}
            small
            busy={saving}
            disabled={locked}
            onPress={() => void save()}
            testID="content-unit-content-save"
          />
        ) : null}
        {dirty ? (
          <Text style={listStyles.muted} testID="content-unit-content-dirty">
            {UNIT_CONTENT_UNSAVED}
          </Text>
        ) : justSaved ? (
          <Text style={listStyles.muted} accessibilityRole="alert" testID="content-unit-content-saved">
            {UNIT_CONTENT_SAVED}
          </Text>
        ) : null}
      </View>
      {failure ? (
        <Text style={listStyles.failure} accessibilityRole="alert" testID="content-unit-content-failure">
          {failure === SAVE_INVALID_CODE ? UNIT_CONTENT_SAVE_INVALID : panelErrorFor(failure)}
        </Text>
      ) : null}
      <View style={editorLayout.columns}>
        <View style={[editorLayout.form, local.form]}>
          {editable ? (
            <EditorBoundary fallback={null} onError={() => setBroken(true)}>
              <SchemaForm
                root={root}
                title={UNIT_CONTENT_FORM_TITLE}
                files={files}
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
                stages={stages}
                busy={saving}
                locked={locked}
                fields={fields}
                onInvalid={onInvalid}
              />
            </EditorBoundary>
          ) : (
            <Text style={listStyles.failure} accessibilityRole="alert" testID="content-unit-content-unavailable">
              {available ? UNIT_CONTENT_SCHEMA_FAILED : UNIT_CONTENT_UNAVAILABLE}
            </Text>
          )}
        </View>
        <View style={editorLayout.side}>
          <Problems
            problems={problems}
            onOpen={editable ? (problem) => focusField(fields, problem.pointer) : undefined}
            labelOf={(pointer) => (root ? safeLabel(files, root, pointer, value) : null)}
            prefix="content-unit-content"
            listLabel={UNIT_CONTENT_PROBLEMS_LABEL}
          />
          {expressionUses.length ? (
            <Problems
              problems={expressionUses}
              onOpen={(problem) => guard.request(() => router.push(activityDraftPath(unitKey, problem.activityKey)))}
              labelOf={() => null}
              linkLabel={(problem) => expressionUseLinkLabel(problem.message, problem.activityKey)}
              detail={(problem) => problem.activityKey}
              title={EXPRESSION_USES_TITLE}
              prefix="content-unit-content-uses"
              listLabel={EXPRESSION_USES_LABEL}
            />
          ) : null}
        </View>
      </View>
    </>
  );
}

/** O rótulo pt-BR do campo da pendência; `null` sem campo ou com o schema que não resolve. */
function safeLabel(files: SchemaFiles, root: SchemaNode, pointer: string, value: unknown): string | null {
  try {
    return pointerLabel(files, root, pointer, value);
  } catch {
    return null;
  }
}

/** A página `/painel/conteudo/<unitKey>/unidade`: o layout do Painel com as Expressões e os Badges. */
export function PanelContentUnitContent() {
  const { unitKey } = useLocalSearchParams<{ unitKey?: string }>();
  return (
    <PanelShell area="conteudo" wide>
      {typeof unitKey === 'string' && unitKey ? (
        <ContentUnitContent key={unitKey} unitKey={unitKey} />
      ) : (
        <Redirect href="/painel/conteudo" />
      )}
    </PanelShell>
  );
}

const local = StyleSheet.create({
  form: { gap: spacing[4] },
});
