import { StyleSheet, Text } from 'react-native';

import { color, fontFamily, size } from './tokens';

/** Raio, borda de baixo e recuo da tecla (DESIGN.md, "Dica de teclado"; mock aprovado, 7.3). */
const KBD_RADIUS = 8;
const KBD_BOTTOM = 4;
const KBD_PADDING_X = 10;

/**
 * Uma tecla na dica de teclado (7.3; DESIGN.md, "Dica de teclado"): fundo
 * `surface`, borda de 2 em `lineDk` com 4 embaixo, raio 8 e texto no peso 800.
 * É um `Text` para ir dentro da frase da dica (no web, um trecho em linha).
 * Só aparece no layout de computador: no Android, o `Text` aninhado não
 * desenha a borda, e lá não há dica.
 */
export function Kbd({ children, testID }: { children: string; testID?: string }) {
  return (
    <Text style={styles.kbd} testID={testID ?? `kbd-${children.toLowerCase()}`}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  kbd: {
    fontFamily: fontFamily[800],
    fontWeight: '800',
    fontSize: 12,
    color: color.ink,
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderBottomWidth: KBD_BOTTOM,
    borderColor: color.lineDk,
    borderRadius: KBD_RADIUS,
    paddingHorizontal: KBD_PADDING_X,
  },
});
