import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { CARD_TONES } from './Card';
import { Pressable3D } from './Pressable3D';
import { color, layout, rounded, size, spacing, typography } from './tokens';

export type SectionIndexProps = {
  /** O nome da navegação para o leitor de tela, também visível como eyebrow ("Sections"). */
  label: string;
  /** Os títulos das seções, na ordem do texto. */
  items: readonly string[];
  /** O índice da seção atual (marcada com `card-selected` e `aria-current`). */
  current: number;
  /** Toque (ou Enter/Espaço) num item: a tela rola até a seção. */
  onSelect: (index: number) => void;
  /** Estilo da caixa: a tela põe o `sticky` do web aqui. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Índice das seções de um texto longo no computador (7.6; DESIGN.md, "Política e
 * termos"): uma navegação de 260 px com um item de 48 por seção; a atual em
 * `card-selected` e com `aria-current="location"`; as outras sem fundo, com a borda
 * e a sombra transparentes (a mesma altura).
 * Os itens são alcançáveis pelo teclado (`Pressable3D`, com o anel de foco).
 */
export function SectionIndex({ label, items, current, onSelect, style, testID = 'section-index' }: SectionIndexProps) {
  return (
    <View style={[styles.nav, style]} accessibilityRole="navigation" accessibilityLabel={label} testID={testID}>
      {/* O nome já vai no rótulo da navegação: o eyebrow fica fora do leitor. */}
      <Text
        style={styles.label}
        accessible={false}
        importantForAccessibility="no"
        accessibilityElementsHidden
        aria-hidden
      >
        {label}
      </Text>
      {items.map((title, index) => {
        const selected = index === current;
        return (
          <Pressable3D
            key={index}
            accessibilityRole="link"
            accessibilityLabel={title}
            ariaCurrent={selected ? 'location' : undefined}
            onPress={() => onSelect(index)}
            // A mesma borda e a mesma sombra reservadas nos dois estados (transparentes fora
            // do atual): trocar a seção atual não mexe na altura dos itens.
            edge={{ color: selected ? SELECTED.edge : CLEAR, height: ITEM_EDGE }}
            border={{ color: selected ? SELECTED.border : CLEAR, width: size.border }}
            minHeight={size.touchMin}
            style={[styles.item, selected ? styles.itemCurrent : null]}
            testID={`${testID}-${index}`}
          >
            <Text style={[styles.itemText, selected ? styles.itemTextCurrent : null]}>{title}</Text>
          </Pressable3D>
        );
      })}
    </View>
  );
}

const SELECTED = CARD_TONES.selected;
/** A sombra do item atual: a mesma da navegação lateral (7.1). */
const ITEM_EDGE = 3;
/** A borda e a sombra reservadas do item que não é o atual. */
const CLEAR = 'transparent';

const styles = StyleSheet.create({
  nav: { width: layout.legalIndex, flexShrink: 0, gap: 6 },
  label: {
    ...typography.eyebrow,
    color: color.mutedStrong,
    textTransform: 'uppercase',
    marginBottom: spacing[1],
    paddingHorizontal: spacing[4],
  },
  item: {
    justifyContent: 'center',
    paddingHorizontal: spacing[4] - size.border,
    paddingVertical: spacing[2] - size.border,
    borderRadius: rounded.chip,
  },
  itemCurrent: { backgroundColor: SELECTED.background },
  itemText: { ...typography.bodyStrong, color: color.mutedStrong },
  itemTextCurrent: { color: color.blue },
});
