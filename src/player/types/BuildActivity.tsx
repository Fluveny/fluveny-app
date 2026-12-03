import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { captureError } from '../../observability/sentry';
import { chooseVariant, RenderedText, renderLabel, useRenderVars, type ContentText } from '../../renderer';
import { ModeTag, WordChip, type WordChipState } from '../../ui';
import { color, rounded, size, spacing, typography } from '../../ui/tokens';
import type { ActivityProps, ActivityView } from '../registry';
import { stableShuffle } from '../shuffle';
import { useEvaluation, type Answer } from '../useEvaluation';

type BuildView = Extract<ActivityView, { type: 'build' }>;
type Block = BuildView['blocks'][number];

export const BUILD_MODE_TAG = 'BUILD A SENTENCE';
/** A caixa da frase vazia (`[ASSUMPTION]`: não está no EXPERIENCE.md). */
export const EMPTY_SENTENCE = 'Tap the words to build the sentence.';

const SPELLED = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'] as const;

/**
 * O aviso dos blocos que sobram (UX-DR85): "Heads up: one word is left over.",
 * "Heads up: two words are left over."… De um a dez por extenso; acima, o número.
 */
export function leftOverNotice(leftOver: number): string | null {
  if (!Number.isInteger(leftOver) || leftOver <= 0) return null;
  if (leftOver === 1) return 'Heads up: one word is left over.';
  return `Heads up: ${SPELLED[leftOver] ?? leftOver} words are left over.`;
}

/** Os blocos da resposta esperada (o `expected` de outro Tipo não tem). */
function expectedBlocks(expected: Answer | undefined): string[] {
  if (!expected || expected.type !== 'build' || !('blocks' in expected) || !Array.isArray(expected.blocks)) return [];
  return expected.blocks.filter((key): key is string => typeof key === 'string');
}

/**
 * Build a Sentence (FR-20, UX-DR85, UX-DR128): tocar um bloco do banco o põe no
 * fim da frase (no banco ele fica fantasma, `used`); tocar um bloco da frase o
 * devolve. Só toque, sem arrastar. O banco sai embaralhado pela `activityKey`.
 * CHECK fica liberado com ao menos um bloco; a Answer são os `blockKey` na
 * ordem da frase. Depois do CHECK, os blocos da frase ficam certos ou errados
 * e travam; TRY AGAIN limpa a frase. Um Item, sem gabarito no App.
 */
export function BuildActivity({ activity, versionId, setFooter, setSheet, advance }: ActivityProps) {
  const context = useRenderVars();
  const view = activity as BuildView;
  const blocks = useMemo<Block[]>(
    () => stableShuffle(Array.isArray(view.blocks) ? view.blocks : [], activity.activityKey),
    [view.blocks, activity.activityKey],
  );
  /** Os `blockKey` da frase, na ordem do toque. */
  const [placed, setPlaced] = useState<string[]>([]);

  const labelOf = useCallback(
    (text: ContentText | undefined) => {
      if (text === undefined || text === null) return '';
      try {
        return renderLabel(text, context.vars, context.pronoun);
      } catch (error) {
        captureError(error);
        return '';
      }
    },
    [context],
  );
  const blockOf = useCallback((blockKey: string) => blocks.find((block) => block.blockKey === blockKey), [blocks]);

  const answer = useMemo<Answer | null>(() => (placed.length > 0 ? { type: 'build', blocks: placed } : null), [placed]);

  const onRetry = useCallback(() => setPlaced([]), []);

  const expectedLines = useCallback(
    (expected: Answer): ContentText[] => {
      const texts = expectedBlocks(expected).flatMap((blockKey) => {
        const text = blockOf(blockKey)?.text;
        if (text === undefined) return [];
        try {
          return [chooseVariant(text, context.pronoun)];
        } catch (error) {
          captureError(error);
          return [];
        }
      });
      return texts.length > 0 ? [texts.join(' ')] : [];
    },
    [blockOf, context.pronoun],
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

  const graded = phase !== 'answering' && phase !== 'checking';
  const mark: WordChipState | null =
    graded && result ? (result.items.every((item) => item.correct) ? 'right' : 'wrong') : null;
  const used = new Set(placed);
  const notice = leftOverNotice(view.leftOver);

  return (
    <View style={styles.body} testID="build-activity">
      <ModeTag label={BUILD_MODE_TAG} />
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
      <View style={styles.sentence} testID="build-sentence">
        {placed.length === 0 ? (
          <Text style={styles.empty}>{EMPTY_SENTENCE}</Text>
        ) : (
          placed.map((blockKey, i) => {
            const word = labelOf(blockOf(blockKey)?.text);
            return (
              <WordChip
                key={blockKey}
                label={word}
                state={mark ?? 'placed'}
                disabled={locked}
                accessibilityLabel={mark ? `Word ${i + 1}: ${word}` : `Word ${i + 1}: ${word}, tap to remove`}
                onPress={() => setPlaced((previous) => previous.filter((key) => key !== blockKey))}
                testID={`build-placed-${blockKey}`}
              />
            );
          })
        )}
      </View>
      {notice ? (
        <Text style={styles.notice} testID="build-left-over">
          {notice}
        </Text>
      ) : null}
      <View style={styles.bank} testID="build-bank">
        {blocks.map((block) => {
          const isUsed = used.has(block.blockKey);
          const word = labelOf(block.text);
          return (
            <WordChip
              key={block.blockKey}
              label={word}
              state={isUsed ? 'used' : 'idle'}
              disabled={locked || isUsed}
              accessibilityLabel={isUsed ? word : `${word}, add to the sentence`}
              onPress={() =>
                setPlaced((previous) => (previous.includes(block.blockKey) ? previous : [...previous, block.blockKey]))
              }
              testID={`build-block-${block.blockKey}`}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[4] },
  title: { ...typography.title, color: color.ink },
  prompt: { ...typography.body, color: color.mutedStrong },
  sentence: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing[2],
    minHeight: size.wordChipHeight + spacing[4] * 2,
    padding: spacing[4],
    borderRadius: rounded.lg,
    borderWidth: size.border,
    borderColor: color.line,
    backgroundColor: color.surface,
  },
  empty: { ...typography.body, color: color.mutedStrong },
  notice: { ...typography.body, color: color.mutedStrong },
  bank: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
});
