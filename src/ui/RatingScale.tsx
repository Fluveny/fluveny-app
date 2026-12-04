import { StyleSheet, Text, View } from 'react-native';

import { CARD_TONES } from './Card';
import { Pressable3D } from './Pressable3D';
import { color, edge, rounded, size, spacing, typography } from './tokens';

/** Os cinco pontos da escala, nessa ordem. */
export const RATING_POINTS = [1, 2, 3, 4, 5] as const;
export type RatingPoint = (typeof RATING_POINTS)[number];

/** O que o leitor de tela ouve de cada ponto: "Confidence: 4 of 5" (com a ponta, se houver: "…, agree"). */
export const ratingLabel = (name: string, point: RatingPoint, ends?: { low?: string; high?: string }) => {
  const end = point === 1 ? ends?.low : point === RATING_POINTS.length ? ends?.high : undefined;
  return `${name}: ${point} of ${RATING_POINTS.length}${end ? `, ${end.toLowerCase()}` : ''}`;
};

export type RatingScaleProps = {
  /** O nome curto da escala no rótulo de cada ponto ("Confidence"); a pergunta fica no texto de quem usa. */
  name: string;
  /** A pergunta, nome do grupo para o leitor de tela; opcional. */
  question?: string;
  /** O ponto escolhido; `null` sem escolha. */
  value: RatingPoint | null;
  onChange: (point: RatingPoint) => void;
  /** Os textos das pontas, abaixo do 1 e do 5 ("DISAGREE", "AGREE"); opcionais. */
  low?: string;
  high?: string;
  /** Sem toque (o envio em curso). */
  disabled?: boolean;
  /** Prefixo dos `testID`: `<testID>-1` … `<testID>-5`. */
  testID?: string;
};

/**
 * Escala de 1 a 5 (pesquisa de satisfação, 3.10, UX-DR106): cinco botões de
 * rádio lado a lado, com os cantos do chip (`rounded.chip`), escolha única e
 * os tons do cartão (`neutral`, `selected`). Cada ponto é um `radio` com o
 * rótulo e o estado `checked`; a área de toque é de 48 dp. As pontas
 * (`low`, `high`) aparecem abaixo e entram no rótulo do 1 e do 5.
 */
export function RatingScale({
  name,
  question,
  value,
  onChange,
  low,
  high,
  disabled = false,
  testID = 'rating',
}: RatingScaleProps) {
  return (
    <View style={styles.scale} accessibilityRole="radiogroup" accessibilityLabel={question} testID={testID}>
      <View style={styles.row}>
        {RATING_POINTS.map((point) => {
          const checked = value === point;
          const look = CARD_TONES[checked ? 'selected' : 'neutral'];
          return (
            <View key={point} style={styles.cell}>
              <Pressable3D
                accessibilityRole="radio"
                accessibilityLabel={ratingLabel(name, point, { low, high })}
                accessibilityState={{ checked }}
                disabled={disabled}
                onPress={() => onChange(point)}
                edge={{ color: look.edge, height: edge.chip }}
                border={{ color: look.border, width: size.border }}
                minHeight={size.touchMin}
                style={[styles.point, { backgroundColor: look.background }]}
                testID={`${testID}-${point}`}
              >
                <Text style={[styles.number, checked ? styles.numberChecked : null]}>{point}</Text>
              </Pressable3D>
            </View>
          );
        })}
      </View>
      {low || high ? (
        // As pontas já estão no rótulo do 1 e do 5: aqui ficam fora do leitor.
        <View style={styles.ends} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Text style={styles.end}>{low ?? ''}</Text>
          <Text style={[styles.end, styles.endHigh]}>{high ?? ''}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  scale: { gap: spacing[2] },
  row: { flexDirection: 'row', gap: spacing[2] },
  cell: { flex: 1 },
  point: { borderRadius: rounded.chip, alignItems: 'center', justifyContent: 'center' },
  number: { ...typography.button, color: color.ink },
  numberChecked: { color: color.blueDk },
  ends: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing[3] },
  end: { ...typography.eyebrow, color: color.mutedStrong, flex: 1 },
  endHigh: { textAlign: 'right' },
});
