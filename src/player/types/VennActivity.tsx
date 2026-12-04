import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { captureError } from '../../observability/sentry';
import { RenderedText, renderLabel, useRenderVars, type ContentText } from '../../renderer';
import { Card, ModeTag, WordChip, type WordChipState } from '../../ui';
import { color, rounded, size, spacing, typography } from '../../ui/tokens';
import type { ActivityProps, ActivityView } from '../registry';
import { useEvaluation, type Answer } from '../useEvaluation';

type VennView = Extract<ActivityView, { type: 'venn' }>;
type VennItem = VennView['items'][number];
type VennAnswer = Extract<Answer, { type: 'venn' }>;
export type VennArea = VennAnswer['placements'][number]['area'];

export const VENN_MODE_TAG = 'VENN DIAGRAM';
/** O aviso fixo sobre o banco, que é o "fora" (`[ASSUMPTION]`: copy da spec da 3.11). */
export const VENN_OUT_NOTICE = 'Leave an item out if neither of you likes it.';
/** O título do bloco das frases de comparação (`[ASSUMPTION]`: copy da spec da 3.11). */
export const VENN_COMPARISON_TITLE = 'Your comparison';

/** As três áreas, da esquerda para a direita (UX-DR92: "I like", "Both", "Alex likes"). */
export const VENN_AREAS: { area: VennArea; name: string }[] = [
  { area: 'student', name: 'I like' },
  { area: 'both', name: 'Both' },
  { area: 'alex', name: 'Alex likes' },
];

/** As cores de cada área: turquesa, ouro (a "sobreposição") e azul. */
const AREA_LOOK: Record<VennArea, { background: string; border: string; label: string }> = {
  student: { background: color.tealLt, border: color.teal, label: color.tealDk },
  both: { background: color.goldLt, border: color.gold, label: color.goldText },
  alex: { background: color.blueLt, border: color.blue, label: color.blueDk },
};

const AREA_NAME = Object.fromEntries(VENN_AREAS.map(({ area, name }) => [area, name])) as Record<VennArea, string>;

/** O que a área diz ao leitor de tela: "I like, 2 items" ou "Both, no items". */
export function areaLabel(area: VennArea, count: number): string {
  const items = count === 0 ? 'no items' : count === 1 ? '1 item' : `${count} items`;
  return `${AREA_NAME[area]}, ${items}`;
}

/** As áreas certas do `expected` (os itens fora ficam sem área); o `expected` de outro Tipo não tem. */
function expectedAreas(expected: Answer | undefined): Map<string, VennArea> {
  const areas = new Map<string, VennArea>();
  if (!expected || expected.type !== 'venn' || !('placements' in expected) || !Array.isArray(expected.placements)) {
    return areas;
  }
  for (const placement of expected.placements) {
    if (typeof placement?.itemKey === 'string' && placement.area in AREA_NAME) {
      areas.set(placement.itemKey, placement.area);
    }
  }
  return areas;
}

/** A frase de comparação do item pela área certa; fora das áreas, a de "nenhum dos dois". */
function comparisonOf(item: VennItem, area: VennArea | undefined): ContentText | undefined {
  return item.sentences?.[area ?? 'neither'];
}

/**
 * Diagrama de Venn (FR-20, UX-DR92): três áreas em fileira, "I like"
 * (turquesa), "Both" (ouro) e "Alex likes" (azul), e o banco embaixo, que é o
 * "fora" (nenhum dos dois gosta). Toque e toque, sem arrastar: tocar um item do
 * banco o seleciona (de novo, desfaz); tocar numa área põe o selecionado lá;
 * tocar num item posto o devolve ao banco. CHECK fica sempre liberado (todos
 * fora é uma resposta); a Answer são os itens postos e a área de cada um.
 * Depois do CHECK, os itens travam e ficam certos ou errados por Item; TRY
 * AGAIN volta tudo ao banco. Com o `expected` (Acerto ou "Ver resposta"), o
 * bloco "Your comparison" mostra a frase de cada item pela área certa. Sem
 * gabarito no App: a área certa sai dos gostos do Aluno, no servidor.
 */
export function VennActivity({ activity, versionId, setFooter, setSheet, advance }: ActivityProps) {
  const context = useRenderVars();
  const view = activity as VennView;
  const items = useMemo<VennItem[]>(() => (Array.isArray(view.items) ? view.items : []), [view.items]);
  /** A área de cada item posto; quem não está aqui está no banco. */
  const [placed, setPlaced] = useState<Record<string, VennArea>>({});
  /** O item do banco selecionado, à espera de uma área. */
  const [selected, setSelected] = useState<string | null>(null);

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

  const answer = useMemo<Answer>(
    () => ({
      type: 'venn',
      placements: items.flatMap((item) => {
        const area = placed[item.itemKey];
        return area ? [{ itemKey: item.itemKey, area }] : [];
      }),
    }),
    [items, placed],
  );

  const onRetry = useCallback(() => {
    setPlaced({});
    setSelected(null);
  }, []);

  const expectedLines = useCallback(
    (expected: Answer): ContentText[] => {
      const areas = expectedAreas(expected);
      return items.flatMap((item) => {
        const sentence = comparisonOf(item, areas.get(item.itemKey));
        return sentence === undefined ? [] : [sentence];
      });
    },
    [items],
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
  const markOf = (itemKey: string): WordChipState | null => {
    if (!graded || !result) return null;
    const item = (Array.isArray(result.items) ? result.items : []).find((entry) => entry.itemKey === itemKey);
    return item ? (item.correct ? 'right' : 'wrong') : null;
  };
  const showComparison = (phase === 'correct' || phase === 'revealed') && result?.expected?.type === 'venn';
  const areas = showComparison ? expectedAreas(result?.expected) : null;

  const select = (itemKey: string) => setSelected((previous) => (previous === itemKey ? null : itemKey));
  const putIn = (area: VennArea) => {
    if (locked || !selected) return;
    const itemKey = selected;
    setPlaced((previous) => ({ ...previous, [itemKey]: area }));
    setSelected(null);
  };
  const takeOut = (itemKey: string) =>
    setPlaced((previous) => {
      const next = { ...previous };
      delete next[itemKey];
      return next;
    });

  const bank = items.filter((item) => !placed[item.itemKey]);

  return (
    <View style={styles.body} testID="venn-activity">
      <ModeTag label={VENN_MODE_TAG} />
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
      <View style={styles.areas}>
        {VENN_AREAS.map(({ area, name }) => {
          const look = AREA_LOOK[area];
          const inside = items.filter((item) => placed[item.itemKey] === area);
          const canPut = !locked && selected !== null;
          return (
            // A caixa toda aceita o toque; para o leitor de tela, quem fala é o cabeçalho.
            <Pressable
              key={area}
              accessible={false}
              onPress={canPut ? () => putIn(area) : undefined}
              disabled={!canPut}
              style={[styles.area, { backgroundColor: look.background, borderColor: look.border }]}
              testID={`venn-area-${area}`}
            >
              <Pressable
                onPress={canPut ? () => putIn(area) : undefined}
                disabled={!canPut}
                accessibilityRole="button"
                accessibilityLabel={areaLabel(area, inside.length)}
                accessibilityHint={canPut ? 'Puts the selected item here.' : undefined}
                accessibilityState={{ disabled: !canPut }}
                style={styles.areaTarget}
                testID={`venn-target-${area}`}
              >
                <Text style={[styles.areaName, { color: look.label }]}>{name}</Text>
              </Pressable>
              <View style={styles.areaItems}>
                {inside.map((item) => {
                  const word = labelOf(item.label);
                  const mark = markOf(item.itemKey);
                  return (
                    <WordChip
                      key={item.itemKey}
                      label={word}
                      state={mark ?? 'idle'}
                      disabled={locked}
                      accessibilityLabel={mark ? `${word}, in ${name}` : `${word}, in ${name}, tap to remove`}
                      onPress={() => takeOut(item.itemKey)}
                      testID={`venn-placed-${item.itemKey}`}
                    />
                  );
                })}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.notice} testID="venn-notice">
        {VENN_OUT_NOTICE}
      </Text>
      <View style={styles.bank} testID="venn-bank">
        {bank.map((item) => {
          const word = labelOf(item.label);
          const mark = markOf(item.itemKey);
          const isSelected = selected === item.itemKey;
          return (
            <WordChip
              key={item.itemKey}
              label={word}
              state={mark ?? (isSelected ? 'placed' : 'idle')}
              disabled={locked}
              accessibilityLabel={mark ? `${word}, left out` : isSelected ? word : `${word}, tap to choose`}
              onPress={() => select(item.itemKey)}
              testID={`venn-item-${item.itemKey}`}
            />
          );
        })}
      </View>
      {areas ? (
        <Card tone="reward" testID="venn-comparison">
          <View style={styles.comparison}>
            <Text style={styles.comparisonTitle} accessibilityRole="header">
              {VENN_COMPARISON_TITLE}
            </Text>
            {items.map((item) => {
              const sentence = comparisonOf(item, areas.get(item.itemKey));
              if (sentence === undefined) return null;
              return (
                <RenderedText
                  key={item.itemKey}
                  style={styles.sentence}
                  text={sentence}
                  vars={context.vars}
                  pronoun={context.pronoun}
                  testID={`venn-sentence-${item.itemKey}`}
                />
              );
            })}
          </View>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[4] },
  title: { ...typography.title, color: color.ink },
  prompt: { ...typography.body, color: color.mutedStrong },
  areas: { flexDirection: 'row', gap: spacing[2] },
  area: {
    flex: 1,
    minWidth: 0,
    gap: spacing[2],
    padding: spacing[2],
    borderRadius: rounded.lg,
    borderWidth: size.border,
    minHeight: size.touchMin * 3,
  },
  areaTarget: { minHeight: size.touchMin, alignItems: 'center', justifyContent: 'center' },
  areaName: { ...typography.item, textAlign: 'center' },
  areaItems: { gap: spacing[2], alignItems: 'center' },
  notice: { ...typography.body, color: color.mutedStrong },
  bank: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  comparison: { gap: spacing[2] },
  comparisonTitle: { ...typography.item, color: color.ink },
  sentence: { ...typography.body, fontSize: typography.item.fontSize, color: color.ink },
});
