import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { contentKey } from '../player/playerRoute';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { RemoteMediaProvider } from '../media/remote';
import { useOnline } from '../network/useOnline';
import type { CompletionResult, UngradedOutcome } from '../player/completion';
import { PlayerSessionContext, type PlayerSession, type PreviewChoices } from '../player/playerSession';
import { PlayerFrame } from '../player/PlayerFrame';
import { resolveActivity, type FooterAction, type SheetSpec } from '../player/registry';
import type { Answer, AttemptResult } from '../player/useEvaluation';
import {
  ExpressionsProvider,
  RenderedText,
  renderPlain,
  toRenderContext,
  type ContentText,
  type RenderContext,
  type UsefulExpression,
} from '../renderer';
import { Button, Card, StatusBanner, TextField } from '../ui';
import { focusRingProps } from '../ui/focusRing';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import { createMemoryStore, ScopedStoreContext } from '../visitor/scopedStore';
import type { Pronoun, VisitorStore } from '../visitor/types';
import { useVisitor } from '../visitor/useVisitor';
import { isDraftsDisabled, useEditorSchema } from './contentDrafts';
import { fieldLabelAt, type SchemaFiles } from './editor/schema';
import { areaOf } from './areas';
import { panelErrorFor } from './errors';
import { activityDraftPath, unitDraftPath } from './PanelContentDrafts';
import { LOADING_LABEL, PanelShell, RETRY_LABEL } from './PanelShell';
import { PANEL_ROOT } from './paths';
import {
  answerItems,
  asPlayerActivity,
  draftActivityProblems,
  draftActivityRevision,
  entryTitleText,
  isPlayable,
  MISSING_REVISION_PROBLEM,
  postDraftAttempt,
  problemPointerInActivity,
  useDraftPreview,
  DEFAULT_COUNTRY,
  DEFAULT_NAME,
  DEFAULT_PRONOUN,
  previewChoicesOf,
  previewMediaOf,
  shortHash,
  usePreviewUnits,
  usePreviewVersion,
  versionLabel,
  type PreviewActivity,
  type PreviewData,
  type PreviewDraft,
  type PreviewDraftProblem,
  type PreviewEntry,
  type PreviewUnit,
} from './preview';

// Copy da Prévia (4.4, UX-DR153; revisão de UX de 04/12, UX-DR159). O player dentro dela fica em
// inglês: é o que o Aluno vê. Os erros, em `src/staff/errors.ts`.
export const PREVIEW_BAND = 'PRÉVIA · nada é salvo';
export const UNIT_LABEL = 'Unidade';
export const VERSION_LABEL = 'Versão';
export const HASH_LABEL = 'Hash da Versão';
export const COPY_LABEL = 'COPIAR';
export const LIST_LABEL = 'Estágios e Atividades';
export const PRONOUN_LABEL = 'Conjunto de pronomes';
export const NAME_FIELD = 'Nome';
export const COUNTRY_FIELD = 'País';
export const ANSWERS_TITLE = 'Respostas aceitas';
export const NO_ANSWERS = 'Esta Atividade não tem resposta a corrigir.';
export const JUSTIFICATION_LABEL = 'Justificativa:';
// [ASSUMPTION: copy] Sem frase fixa na revisão de UX.
export const COPIED = 'Hash copiado.';
export const COPY_FAILED = 'Não foi possível copiar. Selecione o hash e copie.';
export const NO_VERSIONS = 'Nenhuma Versão para mostrar neste ambiente.';
/** A Unidade ou a Versão do link (`?unidade=&versao=`, 8.9) fora da lista. [ASSUMPTION: copy] */
export const versionNotFound = (requested: string) =>
  `A versão ${requested} não foi encontrada; mostrando a versão padrão.`;
export const UNIT_END = 'Fim da Unidade. Nada foi salvo.';
export const RESTART_LABEL = 'RECOMEÇAR';
// Prévia do rascunho (8.8). [ASSUMPTION: copy] Todos os textos daqui até `problemField`: a faixa
// é a da spec, e os outros são propostos, sem a revisão de UX das telas do editor.
export const DRAFT_BAND = 'PRÉVIA · rascunho · nada é salvo';
export const PENDING_TEXT = 'Esta Atividade tem pendências e não abre na prévia.';
export const PENDING_LIST_LABEL = 'Pendências desta Atividade';
export const PENDING_MARK = '(com pendências)';
export const EDIT_ACTIVITY_LABEL = 'EDITAR ATIVIDADE';
export const NEXT_ACTIVITY_LABEL = 'PRÓXIMA ATIVIDADE';
export const UNIT_PROBLEMS_TEXT = 'A Unidade tem pendências';
export const OPEN_UNIT_LABEL = 'ABRIR A UNIDADE';
export const DRAFT_CHANGED_TEXT = 'O rascunho mudou desde que a prévia abriu. As respostas esperam o RECARREGAR.';
/** A Atividade recusada com 422, antes da releitura trazer as pendências. */
export const PENDING_RELOAD_HINT = 'Recarregue para ver as pendências.';
export const DRAFT_RELOAD_LABEL = 'RECARREGAR';
export const DRAFT_RELOAD_FAILED = 'Não foi possível recarregar a prévia.';
export const BACK_TO_UNIT_LABEL = 'VOLTAR À UNIDADE';
/** O Estágio no aviso de pendência: "Estágio 2 · Campus tour" (sem título, só "Estágio 2"). */
export const pendingStageLabel = (number: number, title: string) =>
  title ? `Estágio ${number} · ${title}` : `Estágio ${number}`;
/** O campo da pendência, abaixo da mensagem. */
export const problemField = (label: string) => `Campo: ${label}`;
/** O cabeçalho da prévia do rascunho: "Prévia do rascunho · Unidade 1 · First day". */
export const draftHeading = (order: number, title: string) => `Prévia do rascunho · Unidade ${order} · ${title}`;

/** A Versão sem nenhuma Atividade (a Unidade "em breve", 3.8). [ASSUMPTION: copy] */
export const NO_STAGES = 'Esta Unidade ainda não tem Estágios. Para o Aluno, ela aparece como "em breve".';

const PRONOUNS: readonly Pronoun[] = ['he', 'she', 'they'];

/** Onde o player está: o Estágio e a Atividade, pela posição na Versão. */
type Position = { stage: number; activity: number };

/** Antes da primeira Atividade: o `nextPosition` dela é a primeira que existe. */
const BEFORE_START: Position = { stage: -1, activity: 0 };

/** A posição seguinte na Versão (pula Estágio vazio); `null` no fim da Unidade. */
export function nextPosition(version: PreviewData, from: Position): Position | null {
  const stage = version.stages[from.stage];
  if (stage && from.activity + 1 < stage.activities.length) return { stage: from.stage, activity: from.activity + 1 };
  for (let next = from.stage + 1; next < version.stages.length; next += 1) {
    if ((version.stages[next]?.activities.length ?? 0) > 0) return { stage: next, activity: 0 };
  }
  return null;
}

/** A Versão que o seletor abre na Unidade: a publicada, senão a mais recente. */
function defaultVersion(unit: PreviewUnit | undefined): string | null {
  if (!unit) return null;
  return (unit.versions.find((version) => version.published) ?? unit.versions[0])?.versionId ?? null;
}

/** O `code` da falha da consulta, para o catálogo do Painel. */
const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : UNKNOWN_ERROR);

/** A Prévia do Painel (4.4), dentro do layout logado, com a largura das três colunas. */
export function PanelPreview() {
  return (
    <PanelShell area="previa" wide>
      <Preview />
    </PanelShell>
  );
}

/**
 * Prévia de uma Versão de Unidade (4.4, FR-30, UX-DR153): os seletores de
 * Unidade e Versão, o hash completo com COPIAR, a faixa "PRÉVIA · nada é
 * salvo" e as três colunas: a lista de Estágios e Atividades, o mesmo player
 * do Aluno no modo `preview` e o painel lateral com pronomes, nome, país e as
 * respostas aceitas da Atividade atual. As escolhas de exemplo e as do
 * Diálogo, do Avatar e do Swipe ficam numa loja em memória desta página
 * (`ScopedStoreContext`): nada vai à loja do Visitante nem ao cache do Aluno.
 */
export function Preview() {
  const units = usePreviewUnits();
  // Aberta pelo link PRÉVIA de uma versão (8.9): `?unidade=<unitKey>&versao=<versionId>` escolhe as
  // duas na abertura; fora da lista, valem a primeira Unidade e a Versão padrão.
  const params = useLocalSearchParams<{ unidade?: string; versao?: string }>();
  const [unitKey, setUnitKey] = useState<string | null>(() =>
    typeof params.unidade === 'string' && params.unidade ? params.unidade : null,
  );
  const [versionId, setVersionId] = useState<string | null>(() =>
    typeof params.versao === 'string' && params.versao ? params.versao : null,
  );
  const [store] = useState<VisitorStore>(() =>
    createMemoryStore({ name: DEFAULT_NAME, country: DEFAULT_COUNTRY, pronoun: DEFAULT_PRONOUN }),
  );
  // O pedido do link vale até a primeira troca no seletor: fora da lista, a faixa avisa a troca.
  const [fromLink, setFromLink] = useState(() => unitKey !== null || versionId !== null);

  const list = useMemo(() => units.data ?? [], [units.data]);
  const unit = list.find((entry) => entry.unitKey === unitKey) ?? list[0];
  const chosenVersion =
    versionId !== null && unit?.versions.some((entry) => entry.versionId === versionId)
      ? versionId
      : defaultVersion(unit);
  const unitMissing = unitKey !== null && unit?.unitKey !== unitKey;
  const missing =
    fromLink && (unitMissing || (versionId !== null && chosenVersion !== versionId))
      ? versionId !== null
        ? shortHash(versionId)
        : (unitKey ?? '')
      : null;

  if (units.isPending) {
    return <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} testID="preview-loading" />;
  }
  if (units.isError) {
    return (
      <View style={styles.status} testID="preview-error">
        <Text style={styles.failure} accessibilityRole="alert">
          {panelErrorFor(codeOf(units.error))}
        </Text>
        <Button label={RETRY_LABEL} small busy={units.isFetching} onPress={() => void units.refetch()} />
      </View>
    );
  }

  return (
    <ScopedStoreContext.Provider value={store}>
      <View style={styles.band} testID="preview-band">
        <Text style={styles.bandText}>{PREVIEW_BAND}</Text>
      </View>
      {missing !== null && list.length > 0 ? (
        <StatusBanner tone="notice" text={versionNotFound(missing)} testID="preview-not-found" />
      ) : null}
      {!unit || chosenVersion === null ? (
        <Text style={styles.body}>{NO_VERSIONS}</Text>
      ) : (
        <>
          <Selectors
            units={list}
            unit={unit}
            versionId={chosenVersion}
            onUnit={(key) => {
              setFromLink(false);
              setUnitKey(key);
              setVersionId(null);
            }}
            onVersion={(key) => {
              setFromLink(false);
              setVersionId(key);
            }}
          />
          <VersionPreview key={chosenVersion} versionId={chosenVersion} store={store} />
        </>
      )}
    </ScopedStoreContext.Provider>
  );
}

function Selectors({
  units,
  unit,
  versionId,
  onUnit,
  onVersion,
}: {
  units: PreviewUnit[];
  unit: PreviewUnit;
  versionId: string;
  onUnit: (unitKey: string) => void;
  onVersion: (versionId: string) => void;
}) {
  const { vars, pronoun } = useVisitorContext();
  // O aviso da cópia vale para a Versão copiada: trocar de Versão o esconde.
  const [copied, setCopied] = useState<{ versionId: string; ok: boolean } | null>(null);
  const copy = copied?.versionId === versionId ? (copied.ok ? 'copied' : 'failed') : null;

  const copyHash = async () => {
    try {
      const clipboard = (globalThis as { navigator?: { clipboard?: { writeText?: (text: string) => Promise<void> } } })
        .navigator?.clipboard;
      if (!clipboard?.writeText) throw new Error('sem a área de transferência');
      await clipboard.writeText(versionId);
      setCopied({ versionId, ok: true });
    } catch {
      setCopied({ versionId, ok: false });
    }
  };

  return (
    <View style={styles.selectors}>
      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={UNIT_LABEL}>
        <Text style={styles.label}>{UNIT_LABEL}</Text>
        <View style={styles.options}>
          {units.map((entry) => {
            const title = plain(entry.title, { vars, pronoun }) || entry.unitKey;
            return (
              <Card
                key={entry.unitKey}
                tone={entry.unitKey === unit.unitKey ? 'selected' : 'neutral'}
                onPress={() => onUnit(entry.unitKey)}
                accessibilityLabel={title}
                accessibilityRole="radio"
                testID={`preview-unit-${entry.unitKey}`}
              >
                <Text style={styles.option}>{title}</Text>
              </Card>
            );
          })}
        </View>
      </View>
      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={VERSION_LABEL}>
        <Text style={styles.label}>{VERSION_LABEL}</Text>
        <View style={styles.options}>
          {unit.versions.map((entry) => {
            const label = versionLabel(entry);
            return (
              <Card
                key={entry.versionId}
                tone={entry.versionId === versionId ? 'selected' : 'neutral'}
                onPress={() => onVersion(entry.versionId)}
                accessibilityLabel={label}
                accessibilityRole="radio"
                testID={`preview-version-${entry.versionId}`}
              >
                <Text style={styles.option}>{label}</Text>
              </Card>
            );
          })}
        </View>
      </View>
      <View style={styles.group}>
        <Text style={styles.label}>{HASH_LABEL}</Text>
        <View style={styles.hashRow}>
          <Text selectable style={styles.hash} testID="preview-hash">
            {versionId}
          </Text>
          <Button label={COPY_LABEL} small variant="ghost" onPress={() => void copyHash()} testID="preview-copy" />
        </View>
        {copy ? (
          <Text
            style={copy === 'copied' ? styles.meta : styles.failure}
            accessibilityLiveRegion="polite"
            testID="preview-copy-status"
          >
            {copy === 'copied' ? COPIED : COPY_FAILED}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** As Variáveis da loja da prévia para o renderizador (o pronome inclusive). */
function useVisitorContext(): RenderContext & { variables: Record<string, string> } {
  const { variables } = useVisitor();
  return useMemo(() => ({ ...toRenderContext(variables), variables }), [variables]);
}

/** Texto do conteúdo em texto puro; conteúdo malformado vira vazio. */
function plain(text: Parameters<typeof renderPlain>[0], { vars, pronoun }: RenderContext): string {
  try {
    return renderPlain(text, vars, pronoun);
  } catch {
    return '';
  }
}

/** O título da Atividade da prévia em texto puro (o JSON cru do rascunho pode não ter). */
function plainTitle(entry: PreviewEntry, context: RenderContext): string {
  const title = entryTitleText(entry);
  return title === undefined ? '' : plain(title, context);
}

function VersionPreview({ versionId, store }: { versionId: string; store: VisitorStore }) {
  const version = usePreviewVersion(versionId);
  if (version.isPending) {
    return <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} testID="preview-version-loading" />;
  }
  if (version.isError) {
    return (
      <View style={styles.status} testID="preview-version-error">
        <Text style={styles.failure} accessibilityRole="alert">
          {panelErrorFor(codeOf(version.error))}
        </Text>
      </View>
    );
  }
  return <PreviewColumns data={version.data} store={store} />;
}

/**
 * A prévia do rascunho (8.8) dentro das colunas: a correção pela rota do rascunho, as pendências de
 * cada Atividade e a recusa da Tentativa (o rascunho mudou, a Atividade tem pendência).
 */
type DraftContext = {
  unitKey: string;
  /** As pendências da Atividade; `null` quando ela abre no player. Lista vazia: recusada, esperando a releitura. */
  pendingOf: (entry: PreviewEntry) => PreviewDraftProblem[] | null;
  attempt: (activity: PreviewActivity, answer: Answer, choices: PreviewChoices) => Promise<AttemptResult>;
  /** A recusa que a prévia trata; `true` quando tratou. */
  onRejected: (activity: PreviewActivity, error: unknown) => boolean;
  /** A Atividade na tela mudou (o RECARREGAR e o endereço voltam a ela). */
  onPosition: (stageKey: string, activityKey: string) => void;
};

/** A chave da Atividade na lista: a `activityKey` ou, sem ela (o JSON cru do rascunho), a posição. */
const entryKey = (entry: PreviewEntry, index: number) => entry.activityKey ?? `#${index}`;

/**
 * As três colunas da prévia: a lista, o player (ou, no rascunho, o aviso de pendência) e o painel
 * lateral. `initial` é a Atividade em que abre (`null`: a primeira que existe).
 */
function PreviewColumns({
  data,
  store,
  initial = null,
  draft,
}: {
  data: PreviewData;
  store: VisitorStore;
  initial?: Position | null;
  draft?: DraftContext;
}) {
  // `null`: a primeira Atividade que existe na Versão (um Estágio vazio no começo fica para trás).
  const [chosen, setChosen] = useState<Position | null>(initial);
  const [ended, setEnded] = useState(false);
  // Os avisos de pendência já anunciados ao leitor de tela: voltar a uma Atividade não anuncia de novo.
  const [announced, setAnnounced] = useState<ReadonlySet<string>>(() => new Set());
  const markAnnounced = useCallback(
    (key: string) => setAnnounced((current) => (current.has(key) ? current : new Set(current).add(key))),
    [],
  );

  const jump = useCallback((next: Position) => {
    setEnded(false);
    setChosen(next);
  }, []);

  const position = chosen ?? nextPosition(data, BEFORE_START);
  const stage = position ? data.stages[position.stage] : undefined;
  const entry = position ? stage?.activities[position.activity] : undefined;
  const onPosition = draft?.onPosition;
  useEffect(() => {
    if (stage && entry?.activityKey && !ended) onPosition?.(stage.stageKey, entry.activityKey);
  }, [stage, entry, ended, onPosition]);

  if (!data.stages.some((item) => item.activities.length > 0)) {
    return (
      <View style={styles.empty} testID="preview-no-stages">
        <Text style={styles.body}>{NO_STAGES}</Text>
      </View>
    );
  }
  const pending = entry && draft ? draft.pendingOf(entry) : null;
  // No rascunho, a Atividade sem a forma de `Activity` também fica no aviso, sem lista.
  const activity = entry && !pending && isPlayable(entry) ? entry : undefined;
  const goNext = (from: Position) => {
    const next = nextPosition(data, from);
    if (next) jump(next);
    else setEnded(true);
  };
  const positionKey = position && stage && entry ? `${stage.stageKey}:${entryKey(entry, position.activity)}` : '';

  // As três colunas têm largura fixa (1048 px com os vãos). Numa janela estreita, a área rola na
  // horizontal aqui dentro, sem cortar o painel lateral nem rolar a página.
  return (
    <ScrollView horizontal style={styles.columnsScroll} testID="preview-scroll">
      <View style={styles.columns} testID="preview-columns">
        <ActivityList version={data} position={ended ? null : position} onJump={jump} pendingOf={draft?.pendingOf} />
        <View style={styles.player} testID="preview-player">
          {ended || !entry || !position ? (
            <View style={styles.status}>
              <Text style={styles.body} accessibilityLiveRegion="polite">
                {UNIT_END}
              </Text>
              <Button
                label={RESTART_LABEL}
                small
                onPress={() => {
                  setEnded(false);
                  setChosen(null);
                }}
              />
            </View>
          ) : activity ? (
            // Uma montagem por posição: pular pela lista leva a folha e o rodapé da Atividade anterior.
            <PreviewPlayer
              key={`${position.stage}:${position.activity}`}
              version={data}
              position={position}
              activity={activity}
              draft={draft}
              onNext={() => goNext(position)}
            />
          ) : draft ? (
            <PendingActivity
              key={`${position.stage}:${position.activity}`}
              unitKey={draft.unitKey}
              stageNumber={position.stage + 1}
              stageTitle={stage?.title}
              entry={entry}
              problems={pending ?? []}
              announce={!announced.has(positionKey)}
              onAnnounced={() => markAnnounced(positionKey)}
              onNext={() => goNext(position)}
            />
          ) : null}
        </View>
        <SidePanel activity={ended ? undefined : activity} store={store} />
      </View>
    </ScrollView>
  );
}

function ActivityList({
  version,
  position,
  onJump,
  pendingOf,
}: {
  version: PreviewData;
  position: Position | null;
  onJump: (position: Position) => void;
  pendingOf?: (entry: PreviewEntry) => PreviewDraftProblem[] | null;
}) {
  const context = useVisitorContext();
  // A lista tem a altura do player e rola sozinha: escolher uma Atividade no fim dela não tira o
  // player da tela.
  return (
    <ScrollView style={styles.listScroll} testID={LIST_SCROLL_ID}>
      <View style={styles.list} role="list" accessibilityLabel={LIST_LABEL} testID="preview-list">
        <Text style={styles.label}>{LIST_LABEL}</Text>
        {version.stages.map((stage, stageIndex) => (
          <View key={stage.stageKey} style={styles.stage}>
            <Text style={styles.stageTitle} accessibilityRole="header">
              {`${stageIndex + 1}. ${plain(stage.title, context)}`}
            </Text>
            {stage.activities.map((activity, activityIndex) => {
              const current = position?.stage === stageIndex && position.activity === activityIndex;
              const title = plainTitle(activity, context) || entryKey(activity, activityIndex);
              // No rascunho (8.8), a Atividade com pendência fica marcada na lista.
              const name = pendingOf?.(activity) ? `${title} ${PENDING_MARK}` : title;
              // O `aria-current` vai direto ao DOM no react-native-web; o Enter e o Espaço do botão também
              // são dele (o `Pressable` do react-native-web chama o `onPress`).
              const currentProps: Record<string, unknown> = current ? { 'aria-current': 'step' } : {};
              return (
                <View
                  key={entryKey(activity, activityIndex)}
                  ref={current ? revealCurrent : undefined}
                  role="listitem"
                  testID={`preview-item-${activity.activityKey}`}
                >
                  <Pressable
                    {...focusRingProps()}
                    {...currentProps}
                    accessibilityRole="button"
                    accessibilityLabel={`Estágio ${stageIndex + 1}, Atividade ${activityIndex + 1}: ${name}`}
                    onPress={() => onJump({ stage: stageIndex, activity: activityIndex })}
                    style={[styles.item, current ? styles.itemCurrent : null]}
                    testID={`preview-activity-${activity.activityKey}`}
                  >
                    <Text style={[styles.itemText, current ? styles.itemTextCurrent : null]}>
                      {`${activityIndex + 1}. ${name}`}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const noop = () => {};
const LIST_SCROLL_ID = 'preview-list-scroll';

/**
 * Traz o item atual para a área visível da lista quando o CONTINUAR do player avança. No web, o
 * `View` é o elemento do DOM. Mexe só na rolagem da lista: o `scrollIntoView` rolaria também a
 * página (trocar de Unidade levava a página até a primeira Atividade).
 */
function revealCurrent(node: object | null) {
  const element = node as unknown as HTMLElement | null;
  const list = element?.closest?.<HTMLElement>(`[data-testid="${LIST_SCROLL_ID}"]`);
  if (!element || !list) return;
  const item = element.getBoundingClientRect();
  const box = list.getBoundingClientRect();
  if (item.top < box.top) list.scrollTop -= box.top - item.top;
  else if (item.bottom > box.bottom) list.scrollTop += item.bottom - box.bottom;
}

/**
 * O mesmo player do Aluno (a moldura, o registro dos Tipos e o fluxo de
 * feedback) no modo `preview`: corrige pela rota da prévia com as escolhas de
 * agora e avança livremente; o fim do Estágio leva ao próximo, sem resumo.
 */
function PreviewPlayer({
  version,
  position,
  activity: full,
  draft,
  onNext,
}: {
  version: PreviewData;
  position: Position;
  activity: PreviewActivity;
  /** A prévia do rascunho (8.8): a correção pela rota dele e a recusa tratada fora da Atividade. */
  draft?: DraftContext;
  onNext: () => void;
}) {
  const online = useOnline();
  const context = useVisitorContext();
  // As escolhas de agora para o envio (lidas fora do render).
  const latest = useRef(context);
  useEffect(() => {
    latest.current = context;
  }, [context]);
  // O rascunho e a Atividade lidos no envio: a sessão do player fica a mesma enquanto eles mudam.
  const draftRef = useRef(draft);
  const fullRef = useRef(full);
  useEffect(() => {
    draftRef.current = draft;
    fullRef.current = full;
  }, [draft, full]);
  const [footer, setFooter] = useState<FooterAction | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);

  const stage = version.stages[position.stage]!;
  const activity = asPlayerActivity(full);
  const fromDraft = draft !== undefined;

  const session = useMemo<PlayerSession>(
    () => ({
      mode: 'preview',
      clock: null,
      onSaved: noop,
      onStageLocked: noop,
      claimReplay: () => false,
      onBadges: noop,
      previewChoices: () => previewChoicesOf(latest.current.variables, latest.current.pronoun),
      ...(fromDraft
        ? {
            previewAttempt: (answer: Answer, choices: PreviewChoices) => {
              const current = draftRef.current;
              if (!current) return Promise.reject(new Error('prévia do rascunho sem contexto'));
              return current.attempt(fullRef.current, answer, choices);
            },
            onPreviewRejected: (error: unknown) => draftRef.current?.onRejected(fullRef.current, error) === true,
          }
        : {}),
    }),
    [fromDraft],
  );

  const advance = useCallback(() => {
    setFooter(null);
    setSheet(null);
    onNext();
  }, [onNext]);

  // Concluir sem a API: a Resposta Livre mostra a resposta-modelo da própria Versão.
  const complete = useCallback(
    async (outcome: UngradedOutcome): Promise<CompletionResult> => ({
      outcome: outcome === 'skipped' ? 'SKIPPED' : 'VIEWED',
      xpAwarded: 0,
      ...(full.type === 'free' ? { modelAnswer: full.modelAnswer } : {}),
    }),
    [full],
  );

  const Activity = resolveActivity(activity.type);
  return (
    <PlayerSessionContext.Provider value={session}>
      {/* As imagens remotas (8.6), se a Versão trouxer `media` (o rascunho da 8.8); sem ele, o `alt`. */}
      <RemoteMediaProvider media={[previewMediaOf(version), previewMediaOf(stage)]}>
        <ExpressionsProvider
          expressions={version.usefulExpressions as unknown as UsefulExpression[]}
          disabled={sheet !== null}
        >
          <PlayerFrame
            stageNumber={position.stage + 1}
            stageTitle={plain(stage.title, context)}
            position={position.activity + 1}
            total={stage.activities.length}
            online={online}
            footer={footer}
            sheet={sheet}
            contentKey={`${stage.stageKey}:${activity.activityKey}`}
            bleed={Activity.bleed === true}
          >
            {createElement(Activity, {
              key: `${stage.stageKey}:${activity.activityKey}`,
              activity,
              versionId: version.versionId ?? '',
              setFooter,
              setSheet,
              advance,
              complete,
              clearCompletionError: noop,
            })}
          </PlayerFrame>
        </ExpressionsProvider>
      </RemoteMediaProvider>
    </PlayerSessionContext.Provider>
  );
}

/**
 * Nome ou País de exemplo. Em branco, a loja fica com o padrão (Taylor, Brazil): o player e o
 * envio nunca veem texto vazio, e o campo segue vazio enquanto se digita. Se outra peça muda a
 * Variável (o Diálogo pergunta o nome), o campo mostra o valor novo.
 */
function ChoiceField({
  label,
  field,
  fallback,
  stored,
  store,
  testID,
}: {
  label: string;
  field: 'name' | 'country';
  fallback: string;
  stored: string | undefined;
  store: VisitorStore;
  testID: string;
}) {
  const [draft, setDraft] = useState<{ text: string; stored: string } | null>(null);
  const shown = draft && draft.stored === stored ? draft.text : (stored ?? '');
  return (
    <TextField
      label={label}
      value={shown}
      maxLength={60}
      onChangeText={(text) => {
        const value = text.trim() ? text : fallback;
        setDraft({ text, stored: value });
        void store.setVariable(field, value);
      }}
      testID={testID}
    />
  );
}

function SidePanel({ activity, store }: { activity: PreviewActivity | undefined; store: VisitorStore }) {
  const context = useVisitorContext();
  const { vars, pronoun, variables } = context;
  const items = useMemo(() => (activity ? answerItems(activity, vars, pronoun) : []), [activity, vars, pronoun]);

  return (
    <View style={styles.side} testID="preview-side">
      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={PRONOUN_LABEL}>
        <Text style={styles.label}>{PRONOUN_LABEL}</Text>
        <View style={styles.options}>
          {PRONOUNS.map((option) => (
            <Card
              key={option}
              tone={pronoun === option ? 'selected' : 'neutral'}
              onPress={() => void store.setVariable('pronoun', option)}
              accessibilityLabel={option}
              accessibilityRole="radio"
              testID={`preview-pronoun-${option}`}
            >
              <Text style={styles.option}>{option}</Text>
            </Card>
          ))}
        </View>
      </View>
      <ChoiceField
        label={NAME_FIELD}
        field="name"
        fallback={DEFAULT_NAME}
        stored={variables.name}
        store={store}
        testID="preview-name"
      />
      <ChoiceField
        label={COUNTRY_FIELD}
        field="country"
        fallback={DEFAULT_COUNTRY}
        stored={variables.country}
        store={store}
        testID="preview-country"
      />
      <View style={styles.group} testID="preview-answers">
        <Text style={styles.label} accessibilityRole="header">
          {ANSWERS_TITLE}
        </Text>
        {activity && items.length === 0 ? <Text style={styles.body}>{NO_ANSWERS}</Text> : null}
        {items.map((item) => (
          <View key={item.itemKey} style={styles.answer} testID={`preview-answer-${item.itemKey}`}>
            {item.label !== undefined ? (
              <RenderedText text={item.label} vars={vars} pronoun={pronoun} style={styles.answerLabel} />
            ) : null}
            {item.accepted.map((text, index) => (
              <RenderedText key={index} text={text} vars={vars} pronoun={pronoun} style={styles.accepted} />
            ))}
            {item.justification !== undefined ? (
              <Text style={styles.meta}>
                {`${JUSTIFICATION_LABEL} `}
                <RenderedText text={item.justification} vars={vars} pronoun={pronoun} style={styles.meta} />
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * O aviso no lugar do player (8.8): a Atividade do rascunho com pendência não abre. A lista das
 * pendências (com o rótulo do campo, quando o schema do editor o resolve; sem o schema, só a
 * mensagem), EDITAR ATIVIDADE e o rodapé que avança para a próxima. O alerta só na primeira vez
 * que o aviso aparece para a Atividade.
 */
function PendingActivity({
  unitKey,
  stageNumber,
  stageTitle,
  entry,
  problems,
  announce,
  onAnnounced,
  onNext,
}: {
  unitKey: string;
  stageNumber: number;
  stageTitle: ContentText | undefined;
  entry: PreviewEntry;
  problems: PreviewDraftProblem[];
  announce: boolean;
  onAnnounced: () => void;
  onNext: () => void;
}) {
  const router = useRouter();
  const context = useVisitorContext();
  const schema = useEditorSchema();
  // Decidido na montagem: o anúncio marcado logo depois não tira o alerta desta montagem.
  const [alert] = useState(announce);
  useEffect(() => {
    if (alert) onAnnounced();
  }, [alert, onAnnounced]);
  const files = schema.data?.files as SchemaFiles | undefined;
  const type = typeof entry.type === 'string' ? entry.type : '';
  const title = plainTitle(entry, context) || entry.activityKey;
  const activityKey = entry.activityKey;
  return (
    <View style={styles.pending} testID="preview-pending">
      <View style={styles.pendingBody}>
        <Text style={styles.label}>{pendingStageLabel(stageNumber, plain(stageTitle ?? '', context))}</Text>
        {title ? (
          <Text style={styles.stageTitle} accessibilityRole="header">
            {title}
          </Text>
        ) : null}
        <Text style={styles.failure} accessibilityRole={alert ? 'alert' : undefined} testID="preview-pending-text">
          {PENDING_TEXT}
        </Text>
        {problems.length === 0 ? <Text style={styles.body}>{PENDING_RELOAD_HINT}</Text> : null}
        <View role="list" aria-label={PENDING_LIST_LABEL} style={styles.pendingList}>
          {problems.map((problem, index) => {
            const label = files ? fieldLabelAt(files, type, problemPointerInActivity(problem.pointer)) : null;
            return (
              <View
                key={`${problem.pointer}${problem.rule}${index}`}
                role="listitem"
                style={styles.answer}
                testID={`preview-pending-problem-${index}`}
              >
                <Text style={styles.body}>{problem.message}</Text>
                {label ? <Text style={styles.meta}>{problemField(label)}</Text> : null}
              </View>
            );
          })}
        </View>
        {activityKey ? (
          <Button
            label={EDIT_ACTIVITY_LABEL}
            variant="ghost"
            small
            onPress={() => router.push(activityDraftPath(unitKey, activityKey))}
            testID="preview-pending-edit"
          />
        ) : null}
      </View>
      <View style={styles.pendingFooter}>
        <Button label={NEXT_ACTIVITY_LABEL} onPress={onNext} testID="preview-pending-next" />
      </View>
    </View>
  );
}

/** Onde a prévia abre, pelas chaves. */
type At = { stageKey?: string; activityKey?: string };

/** Onde a Atividade está na prévia, pelas chaves; `null` fora dela. */
function locate(data: PreviewData, at: At | null): Position | null {
  if (!at?.activityKey) return null;
  for (let stage = 0; stage < data.stages.length; stage += 1) {
    const entry = data.stages[stage]!;
    if (at.stageKey && entry.stageKey !== at.stageKey) continue;
    const activity = entry.activities.findIndex((item) => item.activityKey === at.activityKey);
    if (activity >= 0) return { stage, activity };
  }
  return null;
}

/** O código da recusa da Tentativa que a prévia do rascunho trata fora da Atividade. */
const DRAFT_CONFLICT_CODE = 'DRAFT_CONFLICT';
const HAS_PROBLEMS_CODE = 'PREVIEW_ACTIVITY_HAS_PROBLEMS';

/** A Tentativa recusada no App, sem requisição: a prévia está velha e espera o RECARREGAR. */
class StaleDraftError extends Error {
  constructor() {
    super('prévia do rascunho velha');
  }
}

/** O que a prévia mostra: o rascunho lido, a geração das colunas e onde elas abrem. */
type Snapshot = { data: PreviewDraft; generation: number; openAt: At };

/**
 * A prévia do rascunho (8.8, FR-30): o rascunho atual da Unidade no mesmo player e no mesmo painel
 * lateral da 4.4, com a faixa "PRÉVIA · rascunho · nada é salvo". A Atividade com pendência vira o
 * aviso no lugar do player; as pendências da Unidade, uma faixa com o link para a página dela; o
 * rascunho que mudou depois de abrir (`409`), a faixa com RECARREGAR, que relê e volta à mesma
 * Atividade (até lá, as respostas não saem). Nada é gravado: as escolhas ficam na loja em memória
 * desta página, como na 4.4.
 */
export function DraftPreview({
  unitKey,
  at,
  onMoved,
}: {
  unitKey: string;
  at: At;
  /** A Atividade na tela mudou: a página a guarda no endereço. */
  onMoved?: (at: { stageKey: string; activityKey: string }) => void;
}) {
  const router = useRouter();
  const preview = useDraftPreview(unitKey);
  const [store] = useState<VisitorStore>(() =>
    createMemoryStore({ name: DEFAULT_NAME, country: DEFAULT_COUNTRY, pronoun: DEFAULT_PRONOUN }),
  );
  const [stale, setStale] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadFailure, setReloadFailure] = useState<string | null>(null);
  // A Atividade recusada com `422`: o aviso no lugar do player, até a releitura trazer as pendências.
  const [rejected, setRejected] = useState<ReadonlySet<string>>(() => new Set());
  // A Atividade na tela, atualizada pelas colunas.
  const [here, setHere] = useState<At>(at);
  // O rascunho mostrado só muda junto com a geração (a remontagem das colunas): a releitura nunca
  // aparece por baixo das colunas antigas.
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  if (snapshot === null && preview.data) setSnapshot({ data: preview.data, generation: 0, openAt: at });

  const reload = async (keepRejected = false) => {
    setReloading(true);
    setReloadFailure(null);
    // Desmontada no meio, os `set` abaixo não fazem nada.
    const result = await preview.refetch();
    setReloading(false);
    if (result.isError || !result.data) {
      setReloadFailure(codeOf(result.error));
      return;
    }
    const data = result.data;
    setStale(false);
    if (!keepRejected) setRejected(new Set());
    setSnapshot((current) => ({ data, generation: (current?.generation ?? 0) + 1, openAt: here }));
  };

  const data = snapshot?.data;
  const draft: DraftContext | null = data
    ? {
        unitKey,
        pendingOf: (entry) => {
          const problems = draftActivityProblems(entry);
          if (problems.length > 0) return problems;
          if (entry.activityKey && rejected.has(entry.activityKey)) return [];
          if (draftActivityRevision(entry) === null) return [MISSING_REVISION_PROBLEM];
          return null;
        },
        attempt: (activity, answer, choices) => {
          const activityRevision = draftActivityRevision(activity);
          if (stale || activityRevision === null) return Promise.reject(new StaleDraftError());
          return postDraftAttempt(
            unitKey,
            { draftRevision: data.draftRevision, activityRevision },
            activity.activityKey,
            answer,
            choices,
          );
        },
        onRejected: (activity, error) => {
          if (error instanceof StaleDraftError) return true;
          if (!(error instanceof ApiError)) return false;
          if (error.code === DRAFT_CONFLICT_CODE) {
            setStale(true);
            return true;
          }
          // Sem a chave, o aviso genérico do rodapé.
          if (error.code === HAS_PROBLEMS_CODE && activity.activityKey) {
            setRejected((current) => new Set(current).add(activity.activityKey));
            // O 422 não traz a lista: a releitura traz as pendências da Atividade.
            void reload(true);
            return true;
          }
          return false;
        },
        onPosition: (stageKey, activityKey) =>
          setHere((current) =>
            current.stageKey === stageKey && current.activityKey === activityKey ? current : { stageKey, activityKey },
          ),
      }
    : null;

  useEffect(() => {
    if (here.stageKey && here.activityKey) onMoved?.({ stageKey: here.stageKey, activityKey: here.activityKey });
  }, [here, onMoved]);

  if (!snapshot || !data || !draft) {
    if (preview.isError) {
      if (isDraftsDisabled(preview.error) || isForbidden(preview.error)) return <Redirect href={PANEL_ROOT} />;
      const code = codeOf(preview.error);
      return (
        <View style={styles.status} testID="preview-error">
          <Text style={styles.failure} accessibilityRole="alert">
            {panelErrorFor(code)}
          </Text>
          <View style={styles.hashRow}>
            {code === 'DRAFT_NOT_FOUND' ? null : (
              <Button
                label={RETRY_LABEL}
                small
                busy={reloading}
                onPress={() => void reload()}
                testID="preview-draft-retry"
              />
            )}
            <Button
              label={BACK_TO_UNIT_LABEL}
              variant="ghost"
              small
              onPress={() => router.push(unitDraftPath(unitKey))}
              testID="preview-draft-error-back"
            />
          </View>
        </View>
      );
    }
    return <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} testID="preview-loading" />;
  }

  const context = toRenderContext({ name: DEFAULT_NAME, country: DEFAULT_COUNTRY, pronoun: DEFAULT_PRONOUN });
  const unitTitle = plain(data.title, context) || unitKey;
  return (
    <ScopedStoreContext.Provider value={store}>
      <View style={styles.band} testID="preview-band">
        <Text style={styles.bandText}>{DRAFT_BAND}</Text>
      </View>
      <Text style={styles.heading} accessibilityRole="header" testID="preview-draft-title">
        {draftHeading(data.order, unitTitle)}
      </Text>
      <View style={styles.hashRow}>
        <Button
          label={BACK_TO_UNIT_LABEL}
          variant="ghost"
          small
          onPress={() => router.push(unitDraftPath(unitKey))}
          testID="preview-draft-back"
        />
      </View>
      {data.unitProblems.length > 0 ? (
        <StatusBanner
          tone="notice"
          text={UNIT_PROBLEMS_TEXT}
          action={{ label: OPEN_UNIT_LABEL, onPress: () => router.push(unitDraftPath(unitKey)) }}
          testID="preview-unit-problems"
        />
      ) : null}
      {stale ? (
        <StatusBanner
          tone="notice"
          text={DRAFT_CHANGED_TEXT}
          action={{ label: DRAFT_RELOAD_LABEL, onPress: () => void reload(), busy: reloading }}
          testID="preview-draft-conflict"
        />
      ) : null}
      {stale && reloadFailure ? (
        <Text style={styles.failure} accessibilityRole="alert" testID="preview-draft-reload-failure">
          {`${DRAFT_RELOAD_FAILED} ${panelErrorFor(reloadFailure)}`}
        </Text>
      ) : null}
      <PreviewColumns
        key={snapshot.generation}
        data={data}
        store={store}
        initial={locate(data, snapshot.openAt)}
        draft={draft}
      />
    </ScopedStoreContext.Provider>
  );
}

/** A recusa por papel (`403`): a área não é desta conta. */
const isForbidden = (error: unknown) => error instanceof ApiError && error.status === 403;

/**
 * A página `/painel/previa/rascunho/<unitKey>?estagio=&atividade=` (8.8), na área Conteúdo. A
 * Atividade na tela vai para o endereço (`setParams`), sem remontar a prévia: só um endereço que
 * muda por fora (outro `estagio`/`atividade`) abre a prévia de novo.
 */
export function PanelDraftPreview() {
  const router = useRouter();
  const params = useLocalSearchParams<{ unitKey?: string; estagio?: string; atividade?: string }>();
  const unitKey = contentKey(params.unitKey);
  const estagio = contentKey(params.estagio);
  const atividade = contentKey(params.atividade);
  const [opened, setOpened] = useState({ estagio, atividade });
  // Os endereços que a própria prévia escreveu (o `setParams` chega depois, e um atrás do outro) e o
  // último visto: só um endereço novo que não veio dela abre a prévia de novo.
  const seen = `${estagio ?? ''}/${atividade ?? ''}`;
  const [written, setWritten] = useState<ReadonlySet<string>>(() => new Set());
  const [lastSeen, setLastSeen] = useState(seen);
  if (seen !== lastSeen) {
    setLastSeen(seen);
    if (!written.has(seen)) setOpened({ estagio, atividade });
  }
  const onMoved = useCallback(
    ({ stageKey, activityKey }: { stageKey: string; activityKey: string }) => {
      setWritten((current) => new Set(current).add(`${stageKey}/${activityKey}`));
      router.setParams({ estagio: stageKey, atividade: activityKey });
    },
    [router],
  );
  return (
    <PanelShell area="conteudo" wide>
      {unitKey ? (
        <DraftPreview
          key={`${unitKey}:${opened.estagio ?? ''}:${opened.atividade ?? ''}`}
          unitKey={unitKey}
          at={{
            ...(opened.estagio ? { stageKey: opened.estagio } : {}),
            ...(opened.atividade ? { activityKey: opened.atividade } : {}),
          }}
          onMoved={onMoved}
        />
      ) : (
        <Redirect href={areaOf('conteudo').path} />
      )}
    </PanelShell>
  );
}

/** As larguras das três colunas (UX-DR153). */
const LIST_WIDTH = 240;
const PLAYER_WIDTH = 440;
const SIDE_WIDTH = 320;
/** A altura do player na página: a moldura dele ocupa a coluna toda. [ASSUMPTION] */
const PLAYER_HEIGHT = 760;

const styles = StyleSheet.create({
  band: {
    alignSelf: 'flex-start',
    backgroundColor: color.goldLt,
    borderRadius: rounded.sm,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  bandText: { ...typography.eyebrow, color: color.goldText },
  body: { ...typography.body, color: color.mutedStrong },
  meta: { ...typography.meta, color: color.mutedStrong },
  failure: { ...typography.bodyStrong, color: color.redDk },
  status: { alignItems: 'center', justifyContent: 'center', gap: spacing[4], padding: spacing[6], flex: 1 },
  selectors: { gap: spacing[4] },
  group: { gap: spacing[2] },
  label: { ...typography.eyebrow, color: color.mutedStrong, textTransform: 'uppercase' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  option: { ...typography.bodyStrong, color: color.ink },
  hashRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], flexWrap: 'wrap' },
  hash: { ...typography.meta, color: color.ink, flexShrink: 1 },
  columnsScroll: { flexGrow: 0 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[6] },
  empty: {
    padding: spacing[6],
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
    backgroundColor: color.surface,
  },
  listScroll: { width: LIST_WIDTH, height: PLAYER_HEIGHT, flexGrow: 0, flexShrink: 0 },
  list: { gap: spacing[3] },
  stage: { gap: spacing[1] },
  stageTitle: { ...typography.bodyStrong, color: color.ink },
  item: {
    minHeight: size.touchMin,
    justifyContent: 'center',
    paddingHorizontal: spacing[3],
    borderRadius: rounded.sm,
  },
  itemCurrent: { backgroundColor: color.blueLt },
  itemText: { ...typography.body, color: color.ink },
  itemTextCurrent: { ...typography.bodyStrong, color: color.blue },
  player: {
    width: PLAYER_WIDTH,
    height: PLAYER_HEIGHT,
    flexShrink: 0,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
    overflow: 'hidden',
    backgroundColor: color.surface,
  },
  side: { width: SIDE_WIDTH, flexShrink: 0, gap: spacing[4] },
  answer: {
    gap: spacing[1],
    padding: spacing[3],
    borderRadius: rounded.sm,
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
  },
  answerLabel: { ...typography.meta, color: color.mutedStrong },
  heading: { ...typography.title, color: color.ink },
  pending: { flex: 1, justifyContent: 'space-between' },
  pendingBody: { gap: spacing[3], padding: spacing[6] },
  pendingList: { gap: spacing[2] },
  pendingFooter: { padding: spacing[4], borderTopWidth: size.border, borderTopColor: color.line },
  accepted: { ...typography.bodyStrong, color: color.tealDk },
});
