import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Card } from './Card';
import { color, fontFamily, rounded, size, spacing, typography } from './tokens';

export type ChoiceState = 'neutral' | 'selected' | 'wrong' | 'right';

/** Até quatro alternativas por Item (Escolha, Vocab Mode, Guess Who). */
export const CHOICE_LETTERS = ['A', 'B', 'C', 'D'] as const;

/** Letra da alternativa; fora de A–D é erro em desenvolvimento. */
export function choiceLetter(index: number): string | undefined {
  const letter = CHOICE_LETTERS[index];
  if (letter === undefined && __DEV__) {
    throw new Error(`ChoiceCard: índice ${index} fora de A–D (máximo de ${CHOICE_LETTERS.length} alternativas)`);
  }
  return letter;
}

/** Selo da letra: neutro em branco com borda; nos outros estados, a cor do tom (texto em `ink` no turquesa, AA). */
const BADGE: Record<ChoiceState, { background: string; border: string; label: string }> = {
  neutral: { background: color.surface, border: color.line, label: color.muted },
  selected: { background: color.blue, border: color.blue, label: color.surface },
  wrong: { background: color.red, border: color.red, label: color.surface },
  right: { background: color.teal, border: color.teal, label: color.ink },
};

export type ChoiceCardProps = {
  /** Posição da alternativa, de 0 (A) a 3 (D). */
  index: number;
  /** Texto da alternativa, em inglês, sem formatação: é o que o leitor de tela ouve. */
  label: string;
  /**
   * O texto desenhado, quando difere do rótulo: o `RenderedText` do conteúdo,
   * com negrito e Variável do Aluno. Sem ele, desenha o `label`.
   */
  text?: ReactNode;
  /**
   * A imagem da opção (Guess Who, história 3.1), acima do texto. O rótulo do
   * leitor de tela continua sendo o `label`, que leva o `alt` da imagem.
   */
  image?: ReactNode;
  state?: ChoiceState;
  /** Resposta travada (depois de Verificar): não dispara. */
  locked?: boolean;
  onPress: () => void;
  testID?: string;
};

/**
 * Cartão de alternativa A–D: o `Card` tocável com a letra num selo e, no Guess
 * Who, a imagem. O leitor de tela ouve a letra, o texto e o estado ("B, I'm
 * from Brazil., wrong"); com imagem, o `alt` dela vem no texto.
 */
/**
 * Marca da camada de teclado do player (7.3): com o foco no cartão (depois do
 * clique), Enter não o toca de novo e segue para a ação principal (CHECK).
 */
export const KEY_PASS = { keyPass: 'enter' };

export function ChoiceCard({
  index,
  label,
  text,
  image,
  state = 'neutral',
  locked = false,
  onPress,
  testID,
}: ChoiceCardProps) {
  const letter = choiceLetter(index);
  const badge = BADGE[state];
  return (
    <Card
      tone={state}
      accessibilityLabel={letter ? `${letter}, ${label}` : label}
      onPress={onPress}
      disabled={locked}
      dataSet={KEY_PASS}
      testID={testID ?? `choice-${letter ?? index}`}
    >
      <View style={styles.row}>
        {letter ? (
          <View style={[styles.badge, { backgroundColor: badge.background, borderColor: badge.border }]}>
            <Text style={[styles.letter, { color: badge.label }]}>{letter}</Text>
          </View>
        ) : null}
        {image ? (
          <View style={styles.media}>
            {image}
            {text ? <Text style={[styles.text, state === 'wrong' ? styles.textWrong : null]}>{text}</Text> : null}
          </View>
        ) : (
          <Text style={[styles.text, state === 'wrong' ? styles.textWrong : null]}>{text ?? label}</Text>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  badge: {
    minWidth: size.choiceLetter,
    minHeight: size.choiceLetter,
    borderRadius: rounded.sm,
    borderWidth: size.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  letter: { ...typography.meta, fontFamily: fontFamily[900], fontWeight: '900' },
  text: { ...typography.item, color: color.ink, flex: 1 },
  media: { flex: 1, gap: spacing[2], alignItems: 'flex-start' },
  textWrong: { color: color.redDk },
});
