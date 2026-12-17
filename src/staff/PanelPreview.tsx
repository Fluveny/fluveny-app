import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { RemoteMediaProvider } from '../media/remote';
import { useOnline } from '../network/useOnline';
import type { CompletionResult, UngradedOutcome } from '../player/completion';
import { PlayerSessionContext, type PlayerSession } from '../player/playerSession';
import { PlayerFrame } from '../player/PlayerFrame';
import { resolveActivity, type FooterAction, type SheetSpec } from '../player/registry';
import {
  ExpressionsProvider,
  RenderedText,
  renderPlain,
  toRenderContext,
  type RenderContext,
  type UsefulExpression,
} from '../renderer';
import { Button, Card, TextField } from '../ui';
import { focusRingProps } from '../ui/focusRing';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import { createMemoryStore, ScopedStoreContext } from '../visitor/scopedStore';
import type { Pronoun, VisitorStore } from '../visitor/types';
import { useVisitor } from '../visitor/useVisitor';
import { panelErrorFor } from './errors';
import { LOADING_LABEL, PanelShell, RETRY_LABEL } from './PanelShell';
import {
  answerItems,
  asPlayerActivity,
  DEFAULT_COUNTRY,
  DEFAULT_NAME,
  DEFAULT_PRONOUN,
  previewChoicesOf,
  previewMediaOf,
  usePreviewUnits,
  usePreviewVersion,
  versionLabel,
  type PreviewUnit,
  type PreviewVersion,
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
export const UNIT_END = 'Fim da Unidade. Nada foi salvo.';
export const RESTART_LABEL = 'RECOMEÇAR';
/** A Versão sem nenhuma Atividade (a Unidade "em breve", 3.8). [ASSUMPTION: copy] */
export const NO_STAGES = 'Esta Unidade ainda não tem Estágios. Para o Aluno, ela aparece como "em breve".';

const PRONOUNS: readonly Pronoun[] = ['he', 'she', 'they'];

/** Onde o player está: o Estágio e a Atividade, pela posição na Versão. */
type Position = { stage: number; activity: number };

/** Antes da primeira Atividade: o `nextPosition` dela é a primeira que existe. */
const BEFORE_START: Position = { stage: -1, activity: 0 };

/** A posição seguinte na Versão (pula Estágio vazio); `null` no fim da Unidade. */
export function nextPosition(version: PreviewVersion, from: Position): Position | null {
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
  const [unitKey, setUnitKey] = useState<string | null>(null);
  const [versionId, setVersionId] = useState<string | null>(null);
  const [store] = useState<VisitorStore>(() =>
    createMemoryStore({ name: DEFAULT_NAME, country: DEFAULT_COUNTRY, pronoun: DEFAULT_PRONOUN }),
  );

  const list = useMemo(() => units.data ?? [], [units.data]);
  const unit = list.find((entry) => entry.unitKey === unitKey) ?? list[0];
  const chosenVersion =
    versionId !== null && unit?.versions.some((entry) => entry.versionId === versionId)
      ? versionId
      : defaultVersion(unit);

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
      {!unit || chosenVersion === null ? (
        <Text style={styles.body}>{NO_VERSIONS}</Text>
      ) : (
        <>
          <Selectors
            units={list}
            unit={unit}
            versionId={chosenVersion}
            onUnit={(key) => {
              setUnitKey(key);
              setVersionId(null);
            }}
            onVersion={setVersionId}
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

function VersionPreview({ versionId, store }: { versionId: string; store: VisitorStore }) {
  const version = usePreviewVersion(versionId);
  // `null`: a primeira Atividade que existe na Versão (um Estágio vazio no começo fica para trás).
  const [chosen, setChosen] = useState<Position | null>(null);
  const [ended, setEnded] = useState(false);

  const jump = useCallback((next: Position) => {
    setEnded(false);
    setChosen(next);
  }, []);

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
  const data = version.data;
  if (!data.stages.some((stage) => stage.activities.length > 0)) {
    return (
      <View style={styles.empty} testID="preview-no-stages">
        <Text style={styles.body}>{NO_STAGES}</Text>
      </View>
    );
  }
  const position = chosen ?? nextPosition(data, BEFORE_START);
  const stage = position ? data.stages[position.stage] : undefined;
  const activity = position ? stage?.activities[position.activity] : undefined;

  // As três colunas têm largura fixa (1048 px com os vãos). Numa janela estreita, a área rola na
  // horizontal aqui dentro, sem cortar o painel lateral nem rolar a página.
  return (
    <ScrollView horizontal style={styles.columnsScroll} testID="preview-scroll">
      <View style={styles.columns} testID="preview-columns">
        <ActivityList version={data} position={ended ? null : position} onJump={jump} />
        <View style={styles.player} testID="preview-player">
          {ended || !activity || !position ? (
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
          ) : (
            // Uma montagem por posição: pular pela lista leva a folha e o rodapé da Atividade anterior.
            <PreviewPlayer
              key={`${position.stage}:${position.activity}`}
              version={data}
              position={position}
              onNext={() => {
                const next = nextPosition(data, position);
                if (next) jump(next);
                else setEnded(true);
              }}
            />
          )}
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
}: {
  version: PreviewVersion;
  position: Position | null;
  onJump: (position: Position) => void;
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
              const title = plain(activity.title, context) || activity.activityKey;
              // O `aria-current` vai direto ao DOM no react-native-web; o Enter e o Espaço do botão também
              // são dele (o `Pressable` do react-native-web chama o `onPress`).
              const currentProps: Record<string, unknown> = current ? { 'aria-current': 'step' } : {};
              return (
                <View
                  key={activity.activityKey}
                  ref={current ? revealCurrent : undefined}
                  role="listitem"
                  testID={`preview-item-${activity.activityKey}`}
                >
                  <Pressable
                    {...focusRingProps()}
                    {...currentProps}
                    accessibilityRole="button"
                    accessibilityLabel={`Estágio ${stageIndex + 1}, Atividade ${activityIndex + 1}: ${title}`}
                    onPress={() => onJump({ stage: stageIndex, activity: activityIndex })}
                    style={[styles.item, current ? styles.itemCurrent : null]}
                    testID={`preview-activity-${activity.activityKey}`}
                  >
                    <Text style={[styles.itemText, current ? styles.itemTextCurrent : null]}>
                      {`${activityIndex + 1}. ${title}`}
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
  onNext,
}: {
  version: PreviewVersion;
  position: Position;
  onNext: () => void;
}) {
  const online = useOnline();
  const context = useVisitorContext();
  // As escolhas de agora para o envio (lidas fora do render).
  const latest = useRef(context);
  useEffect(() => {
    latest.current = context;
  }, [context]);
  const [footer, setFooter] = useState<FooterAction | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);

  const stage = version.stages[position.stage]!;
  const full = stage.activities[position.activity]!;
  const activity = asPlayerActivity(full);

  const session = useMemo<PlayerSession>(
    () => ({
      mode: 'preview',
      clock: null,
      onSaved: noop,
      onStageLocked: noop,
      claimReplay: () => false,
      onBadges: noop,
      previewChoices: () => previewChoicesOf(latest.current.variables, latest.current.pronoun),
    }),
    [],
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
              versionId: version.versionId,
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

function SidePanel({
  activity,
  store,
}: {
  activity: PreviewVersion['stages'][number]['activities'][number] | undefined;
  store: VisitorStore;
}) {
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
  accepted: { ...typography.bodyStrong, color: color.tealDk },
});
