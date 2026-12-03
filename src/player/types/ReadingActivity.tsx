import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';

import { MediaImage } from '../../media/registry';
import { captureError } from '../../observability/sentry';
import { RenderedText, renderLabel, useRenderVars, type ContentText, type RenderContext } from '../../renderer';
import { Card, DICTIONARY_EYEBROW, ExpressionCard, ModeTag } from '../../ui';
import { color, fontFamily, rounded, size, spacing, typography } from '../../ui/tokens';
import type { ActivityProps, ActivityView } from '../registry';

type ReadingView = Extract<ActivityView, { type: 'reading' }>;
type Poster = NonNullable<ReadingView['posters']>[number];
type Entry = NonNullable<ReadingView['entries']>[number];

export const NEXT_CARD_LABEL = 'NEXT CARD';
export const CONTINUE_LABEL = 'CONTINUE';

/** "Card 2 of 3". */
export const cardLine = (position: number, total: number) => `Card ${position} of ${total}`;

/** Segmento do indicador, como o da `CardsActivity` [ASSUMPTION: 8 dp]. */
const SEGMENT_HEIGHT = 8;
/** Lado da arte do cartaz [ASSUMPTION: 128 dp]. */
const POSTER_IMAGE = 128;
/** A faixa de cor sob a arte alterna, como no protótipo [ASSUMPTION]. */
const POSTER_BANDS = [color.blue, color.red, color.teal] as const;

const list = <T,>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

/** Texto puro, para o rótulo da imagem; conteúdo malformado vai ao Sentry. */
function plain(text: ContentText | undefined, { vars, pronoun }: RenderContext): string {
  if (text === undefined || text === null) return '';
  try {
    return renderLabel(text, vars, pronoun);
  } catch (error) {
    captureError(error);
    return '';
  }
}

/**
 * Leitura (FR-22, UX-DR6, UX-DR53, UX-DR88, UX-DR89, UX-DR140, 3.3): um Tipo
 * expositivo com três formas, das quais o conteúdo traz exatamente uma. Tag
 * READING TIME e o título; CONTINUE conclui com `viewed`, sem XP.
 * - `paragraphs`: o texto corrido sobre `paper`, em `reading`, com as Variáveis
 *   em ouro e as Expressões Úteis tocáveis (o `ExpressionsProvider` do player),
 *   e a assinatura "— Alex" em vermelho, à direita.
 * - `posters`: um cartaz por vez (arte, nome, texto, atribuição), com os pontos
 *   "Card n of m" (os já vistos são tocáveis para voltar); NEXT CARD avança e,
 *   no último, CONTINUE.
 * - `entries`: os verbetes como `ExpressionCard` com o eyebrow DICTIONARY.
 */
export function ReadingActivity({ activity, setFooter, advance }: ActivityProps) {
  const context = useRenderVars();
  const view = activity as ReadingView;
  const posters = useMemo<Poster[]>(() => list(view.posters), [view.posters]);
  const total = posters.length;
  const [index, setIndex] = useState(0);
  /** Quantos cartazes já apareceram (o primeiro, de cara). */
  const [seen, setSeen] = useState(1);
  const last = index >= total - 1;

  const onPress = useCallback(() => {
    if (last) {
      void advance({ outcome: 'viewed', xp: 0 });
      return;
    }
    setIndex(index + 1);
    setSeen((value) => Math.max(value, index + 2));
  }, [last, index, advance]);

  // A troca de cartaz é anunciada; a entrada, não.
  const shownIndex = useRef(index);
  useEffect(() => {
    if (shownIndex.current === index) return;
    shownIndex.current = index;
    AccessibilityInfo.announceForAccessibility(cardLine(index + 1, total));
  }, [index, total]);

  useEffect(() => {
    setFooter({ label: last ? CONTINUE_LABEL : NEXT_CARD_LABEL, onPress });
  }, [setFooter, last, onPress]);

  return (
    <View style={styles.body} testID="reading-activity">
      <ModeTag label="READING TIME" />
      <RenderedText
        style={styles.title}
        accessibilityRole="header"
        text={view.title}
        vars={context.vars}
        pronoun={context.pronoun}
      />
      {view.paragraphs ? (
        <Paragraphs paragraphs={list(view.paragraphs)} signature={view.signature} context={context} />
      ) : null}
      {total > 0 ? <Posters posters={posters} index={index} seen={seen} onSelect={setIndex} context={context} /> : null}
      {view.entries ? <Entries entries={list(view.entries)} context={context} /> : null}
    </View>
  );
}

function Paragraphs({
  paragraphs,
  signature,
  context,
}: {
  paragraphs: ContentText[];
  signature: ContentText | undefined;
  context: RenderContext;
}) {
  return (
    <View style={styles.paper} testID="reading-paper">
      {paragraphs.map((paragraph, i) => (
        <RenderedText
          key={i}
          style={styles.paragraph}
          text={paragraph}
          vars={context.vars}
          pronoun={context.pronoun}
          testID={`reading-paragraph-${i + 1}`}
        />
      ))}
      {signature !== undefined && signature !== null ? (
        <Text style={styles.signature} testID="reading-signature">
          {'— '}
          <RenderedText text={signature} vars={context.vars} pronoun={context.pronoun} />
        </Text>
      ) : null}
    </View>
  );
}

function Posters({
  posters,
  index,
  seen,
  onSelect,
  context,
}: {
  posters: Poster[];
  index: number;
  seen: number;
  onSelect: (index: number) => void;
  context: RenderContext;
}) {
  const total = posters.length;
  const poster = posters[index];
  return (
    <>
      {poster ? (
        <Card testID={`reading-poster-${poster.posterKey}`}>
          <View style={styles.poster}>
            <View style={[styles.band, { backgroundColor: POSTER_BANDS[index % POSTER_BANDS.length] }]}>
              <MediaImage
                mediaKey={poster.mediaKey}
                alt={plain(poster.alt, context) || plain(poster.name, context)}
                size={POSTER_IMAGE}
                testID={`reading-poster-${poster.posterKey}-image`}
              />
            </View>
            {poster.attribution ? (
              <Text style={styles.attribution} testID="reading-attribution">
                {poster.attribution}
              </Text>
            ) : null}
            <Text style={styles.position} accessibilityLiveRegion="polite" testID="reading-position">
              {cardLine(index + 1, total)}
            </Text>
            <RenderedText
              style={styles.name}
              accessibilityRole="header"
              text={poster.name}
              vars={context.vars}
              pronoun={context.pronoun}
            />
            <RenderedText style={styles.paragraph} text={poster.text} vars={context.vars} pronoun={context.pronoun} />
          </View>
        </Card>
      ) : null}
      {total > 1 ? (
        <View style={styles.dots} testID="reading-dots">
          {posters.map((entry, k) => {
            const reachable = k < seen;
            const current = k === index;
            return (
              <Pressable
                key={entry.posterKey}
                onPress={reachable && !current ? () => onSelect(k) : undefined}
                disabled={!reachable}
                accessibilityRole="button"
                accessibilityLabel={cardLine(k + 1, total)}
                accessibilityState={{ selected: current, disabled: !reachable }}
                style={styles.dotHit}
                testID={`reading-dot-${k + 1}`}
              >
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: current ? color.blue : reachable ? color.blueMd : color.line },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </>
  );
}

function Entries({ entries, context }: { entries: Entry[]; context: RenderContext }) {
  return (
    <View style={styles.entries}>
      {entries.map((entry) => (
        <ExpressionCard
          key={entry.entryKey}
          expression={{
            expressionKey: entry.entryKey,
            term: entry.term,
            meaning: entry.meaning,
            examples: list(entry.examples),
          }}
          eyebrow={DICTIONARY_EYEBROW}
          vars={context.vars}
          pronoun={context.pronoun}
          testID={`reading-entry-${entry.entryKey}`}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[4] },
  title: { ...typography.title, color: color.ink },
  paper: {
    backgroundColor: color.paper,
    borderWidth: size.border,
    borderColor: color.paperLine,
    borderRadius: rounded.lg,
    padding: spacing[5],
    gap: spacing[3],
  },
  paragraph: { ...typography.reading, color: color.ink },
  signature: {
    ...typography.reading,
    fontFamily: fontFamily[900],
    fontWeight: '900',
    color: color.red,
    textAlign: 'right',
  },
  poster: { gap: spacing[2] },
  band: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: rounded.md,
    padding: spacing[4],
  },
  attribution: { ...typography.caption, color: color.mutedStrong },
  position: { ...typography.eyebrow, color: color.muted },
  name: { ...typography.title, color: color.ink },
  dots: { flexDirection: 'row', gap: spacing[2] },
  // O ponto tem 8 dp; a área de toque, 48 (UX-DR137).
  dotHit: { flex: 1, minHeight: size.touchMin, justifyContent: 'center' },
  dot: { height: SEGMENT_HEIGHT, borderRadius: rounded.full },
  entries: { gap: spacing[3] },
});
