import { StyleSheet, Text, View } from 'react-native';

import { withState } from './a11y';
import { CARD_TONES } from './Card';
import { KEY_PASS, type ChoiceState } from './ChoiceCard';
import { Icon } from './icons';
import { Pressable3D } from './Pressable3D';
import { color, edge, rounded, size, spacing, typography } from './tokens';

/** Os dois botões do V/F, nessa ordem (as opções `true` e `false` do conteúdo). */
export const TRUE_FALSE = [
  { optionKey: 'true', label: 'TRUE' },
  { optionKey: 'false', label: 'FALSE' },
] as const;

export type TrueFalseKey = (typeof TRUE_FALSE)[number]['optionKey'];

export type TrueFalseRowProps = {
  /** A afirmação, em texto puro: o leitor de tela ouve "afirmação, TRUE". */
  statement: string;
  /** O estado de cada botão (neutral, selected, wrong, right). */
  states: Record<TrueFalseKey, ChoiceState>;
  /** Resposta travada (depois de Verificar): não dispara. */
  locked?: boolean;
  onChoose: (optionKey: TrueFalseKey) => void;
  /** Prefixo dos `testID` dos botões: `<testID>-true` e `<testID>-false`. */
  testID?: string;
};

/**
 * A linha TRUE/FALSE de uma afirmação do V/F (história 3.1, UX-DR81): dois
 * botões lado a lado, de 48 dp, com os tons do cartão (neutral, selected,
 * wrong, right) e ✓/✕ além da cor. Escolha única: tocar o outro troca a escolha.
 */
export function TrueFalseRow({
  statement,
  states,
  locked = false,
  onChoose,
  testID = 'true-false',
}: TrueFalseRowProps) {
  return (
    <View style={styles.row} testID={testID}>
      {TRUE_FALSE.map(({ optionKey, label }) => {
        const state = states[optionKey];
        const look = CARD_TONES[state];
        const marked = state === 'right' || state === 'wrong' ? state : undefined;
        return (
          <View key={optionKey} style={styles.cell}>
            <Pressable3D
              accessibilityRole="button"
              accessibilityLabel={withState(`${statement}, ${label}`, marked)}
              accessibilityState={{ selected: state === 'selected' }}
              disabled={locked}
              onPress={() => onChoose(optionKey)}
              edge={{ color: look.edge, height: edge.card }}
              border={{ color: look.border, width: size.border }}
              minHeight={size.touchMin}
              style={[styles.button, { backgroundColor: look.background }]}
              dataSet={KEY_PASS}
              testID={`${testID}-${optionKey}`}
            >
              <View style={styles.face}>
                <Text style={[styles.label, state === 'wrong' ? styles.labelWrong : null]}>{label}</Text>
                {marked ? (
                  <Icon
                    name={marked === 'right' ? 'check' : 'x'}
                    size={size.stateIconSmall}
                    color={marked === 'right' ? color.tealDk : color.red}
                  />
                ) : null}
              </View>
            </Pressable3D>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing[3] },
  cell: { flex: 1 },
  button: { borderRadius: rounded.md, alignItems: 'center', justifyContent: 'center' },
  face: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2] },
  label: { ...typography.button, color: color.ink },
  labelWrong: { color: color.redDk },
});
