import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { captureError } from '../../observability/sentry';
import {
  ExpressionsInert,
  RenderedText,
  renderLabel,
  useRenderVars,
  type ContentText,
  type RenderContext,
} from '../../renderer';
import { MediaImage } from '../../media/registry';
import {
  ChoiceCard,
  CHOICE_LETTERS,
  ModeTag,
  TRUE_FALSE,
  TrueFalseRow,
  type ChoiceState,
  type ModeTagLabel,
  type TrueFalseKey,
} from '../../ui';
import { color, spacing, typography } from '../../ui/tokens';
import { useKeyTarget } from '../keyTargets';
import type { ActivityProps, ActivityView } from '../registry';
import { useEvaluation, type Answer, type AttemptResult } from '../useEvaluation';

type ChoiceView = Extract<ActivityView, { type: 'choice' }>;
type ChoiceItem = ChoiceView['items'][number];
type ChoiceVariant = NonNullable<ChoiceView['variant']>;

/**
 * A tag de modo de cada variante (história 3.1). O V/F mostra GAME TIME, porque
 * a lista do DESIGN.md não tem TRUE OR FALSE. Sem `variant` (ou com um que este
 * App não conhece), é o Vocab Mode da 1.11.
 */
export const CHOICE_MODE_TAGS: Record<ChoiceVariant, ModeTagLabel> = {
  vocab: 'VOCAB MODE',
  qa: 'Q&A',
  truefalse: 'GAME TIME',
  guesswho: 'GUESS WHO',
};

function variantOf(view: ChoiceView): ChoiceVariant {
  const variant = view.variant;
  return variant !== undefined && Object.prototype.hasOwnProperty.call(CHOICE_MODE_TAGS, variant) ? variant : 'vocab';
}

/** Rótulo da alternativa para o leitor de tela, sem `**`; conteúdo malformado vai ao Sentry. */
function plain(text: ContentText | undefined, { vars, pronoun }: RenderContext): string {
  if (text === undefined || text === null) return '';
  try {
    return renderLabel(text, vars, pronoun);
  } catch (error) {
    captureError(error);
    return '';
  }
}

/** Os itens da resposta esperada da Escolha (o `expected` de outro Tipo não tem). */
function expectedItems(expected: Answer | undefined): { itemKey: string; optionKey: string }[] {
  return expected?.type === 'choice' && 'items' in expected && Array.isArray(expected.items)
    ? (expected.items as { itemKey: string; optionKey: string }[])
    : [];
}

/** Se o nó do Item (no web, o elemento do DOM) contém o elemento com o foco. */
function containsNode(node: unknown, active: unknown): boolean {
  const host = node as { contains?: (other: unknown) => boolean } | undefined;
  return typeof host?.contains === 'function' && host.contains(active);
}

/** Põe um prefixo em todas as variantes do texto ("1. Good morning"). */
function prefixed(prefix: string, text: ContentText): ContentText {
  if (typeof text === 'string') return `${prefix}${text}`;
  return Object.fromEntries(Object.entries(text).map(([key, value]) => [key, `${prefix}${value}`])) as ContentText;
}

/**
 * Escolha (UX-DR80 a 82): cada item tem a pergunta e as alternativas A–D, com
 * escolha única por item. No V/F, cada afirmação tem a linha TRUE/FALSE; no
 * Guess Who, cada alternativa tem a imagem do registro local, anunciada pelo
 * `alt`. VERIFICAR fica desabilitado até todo item ter resposta; a correção vem
 * do servidor pelo `useEvaluation`, um Item por pergunta ou afirmação.
 */
export function ChoiceActivity({ activity, versionId, setFooter, setSheet, advance }: ActivityProps) {
  const context = useRenderVars();
  const view = activity as ChoiceView;
  const variant = variantOf(view);
  const items = useMemo<ChoiceItem[]>(() => (Array.isArray(view.items) ? view.items : []), [view.items]);
  /** `itemKey` → `optionKey` escolhida. */
  const [chosen, setChosen] = useState<Record<string, string>>({});
  /** Itens certos mantidos e travados depois de TENTAR DE NOVO. */
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());

  const answer = useMemo<Answer | null>(() => {
    if (items.length === 0 || !items.every((item) => chosen[item.itemKey])) return null;
    return {
      type: 'choice',
      items: items.map((item) => ({ itemKey: item.itemKey, optionKey: chosen[item.itemKey]! })),
    };
  }, [items, chosen]);

  const onRetry = useCallback((result: AttemptResult) => {
    const right = new Set(result.items.filter((item) => item.correct).map((item) => item.itemKey));
    setKept(right);
    setChosen((previous) => Object.fromEntries(Object.entries(previous).filter(([itemKey]) => right.has(itemKey))));
  }, []);

  const expectedLines = useCallback(
    (expected: Answer): ContentText[] =>
      items.flatMap((item, i) => {
        const optionKey = expectedItems(expected).find((entry) => entry.itemKey === item.itemKey)?.optionKey;
        const option = item.options.find((entry) => entry.optionKey === optionKey);
        const lead = items.length > 1 ? `${i + 1}. ` : '';
        if (variant === 'truefalse') {
          const label = TRUE_FALSE.find((entry) => entry.optionKey === optionKey)?.label;
          return label ? [`${lead}${label}`] : [];
        }
        // Sem texto (Guess Who), a linha diz o `alt` da imagem.
        const text = option?.text ?? option?.alt;
        if (!option || !text) return [];
        const letter = CHOICE_LETTERS[item.options.indexOf(option)] ?? '';
        return [prefixed(`${lead}${letter ? `${letter}, ` : ''}`, text)];
      }),
    [items, variant],
  );

  const { phase, locked, result } = useEvaluation({
    activity,
    versionId,
    setFooter,
    setSheet,
    advance,
    answer,
    onRetry,
    expectedLines,
  });

  // Teclado (7.3): 1–4 e A–D escolhem como o toque, no Item com o foco dentro; sem foco num Item,
  // no primeiro ainda sem resposta; com um só Item destravado, nele (a tecla troca a resposta, como
  // o toque). Item travado e número além das opções: nada. O V/F (sem letras) fica fora dos
  // números [ASSUMPTION].
  const itemNodes = useRef(new Map<string, unknown>());
  const chooseByKey = useCallback(
    (index: number): boolean => {
      if (variant === 'truefalse') return false;
      const active = typeof document === 'undefined' ? null : document.activeElement;
      const focused = active
        ? items.find((item) => containsNode(itemNodes.current.get(item.itemKey), active))
        : undefined;
      const open = items.filter((entry) => !kept.has(entry.itemKey));
      const item = focused ?? open.find((entry) => !chosen[entry.itemKey]) ?? (open.length === 1 ? open[0] : undefined);
      if (!item || kept.has(item.itemKey)) return false;
      const option = (Array.isArray(item.options) ? item.options : [])[index];
      if (!option) return false;
      setChosen((previous) => ({ ...previous, [item.itemKey]: option.optionKey }));
      return true;
    },
    [variant, items, chosen, kept],
  );
  useKeyTarget('choose', phase === 'answering' && !locked ? chooseByKey : null);

  const stateOf = (item: ChoiceItem, optionKey: string): ChoiceState => {
    const picked = chosen[item.itemKey] === optionKey;
    const graded = result?.items.find((entry) => entry.itemKey === item.itemKey);
    if (phase === 'revealed') {
      const right = expectedItems(result?.expected).find((entry) => entry.itemKey === item.itemKey)?.optionKey;
      if (optionKey === right) return 'right';
      return picked && graded && !graded.correct ? 'wrong' : 'neutral';
    }
    if (graded && phase !== 'answering' && phase !== 'checking') {
      // Erro sem gabarito: só a escolhida recebe certo ou errado.
      return picked ? (graded.correct ? 'right' : 'wrong') : 'neutral';
    }
    if (picked) return kept.has(item.itemKey) ? 'right' : 'selected';
    return 'neutral';
  };

  return (
    <View style={styles.body} testID="choice-activity">
      <ModeTag label={CHOICE_MODE_TAGS[variant]} />
      <RenderedText
        style={styles.title}
        accessibilityRole="header"
        text={view.title}
        vars={context.vars}
        pronoun={context.pronoun}
      />
      {view.prompt ? (
        <RenderedText style={styles.prompt} text={view.prompt} vars={context.vars} pronoun={context.pronoun} />
      ) : null}
      {items.map((item) => {
        const options = Array.isArray(item.options) ? item.options : [];
        const choose = (optionKey: string) => setChosen((previous) => ({ ...previous, [item.itemKey]: optionKey }));
        const itemLocked = locked || kept.has(item.itemKey);
        return (
          <View
            key={item.itemKey}
            ref={(node) => {
              if (node) itemNodes.current.set(item.itemKey, node);
              else itemNodes.current.delete(item.itemKey);
            }}
            style={styles.item}
            testID={`choice-item-${item.itemKey}`}
          >
            <RenderedText style={styles.question} text={item.question} vars={context.vars} pronoun={context.pronoun} />
            {variant === 'truefalse' ? (
              <TrueFalseRow
                statement={plain(item.question, context)}
                states={
                  Object.fromEntries(
                    TRUE_FALSE.map(({ optionKey }) => [optionKey, stateOf(item, optionKey)]),
                  ) as Record<TrueFalseKey, ChoiceState>
                }
                locked={itemLocked}
                onChoose={choose}
                testID={`choice-${item.itemKey}`}
              />
            ) : (
              <View style={styles.options}>
                {options.map((option, index) => {
                  const text = plain(option.text, context);
                  const alt = option.mediaKey ? plain(option.alt, context) : '';
                  return (
                    <ChoiceCard
                      key={option.optionKey}
                      index={index}
                      label={[alt, text].filter(Boolean).join(', ')}
                      image={
                        option.mediaKey ? (
                          <MediaImage
                            mediaKey={option.mediaKey}
                            alt={alt}
                            testID={`choice-${item.itemKey}-${CHOICE_LETTERS[index] ?? index}-image`}
                          />
                        ) : undefined
                      }
                      text={
                        option.text ? (
                          // O toque no trecho de Expressão Útil escolhe a alternativa, não abre a folha.
                          <ExpressionsInert>
                            <RenderedText text={option.text} vars={context.vars} pronoun={context.pronoun} />
                          </ExpressionsInert>
                        ) : undefined
                      }
                      state={stateOf(item, option.optionKey)}
                      locked={itemLocked}
                      onPress={() => choose(option.optionKey)}
                      testID={`choice-${item.itemKey}-${CHOICE_LETTERS[index] ?? index}`}
                    />
                  );
                })}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[4] },
  title: { ...typography.title, color: color.ink },
  prompt: { ...typography.body, color: color.mutedStrong },
  item: { gap: spacing[3] },
  question: { ...typography.item, color: color.ink },
  options: { gap: spacing[3] },
});
