import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Alex } from './art/Alex';
import { useDesktopLayout } from './layout';
import { color, layout, rounded, size, spacing } from './tokens';

export type EndCardProps = {
  children: ReactNode;
  /** Alex `cheer` decorativo no topo do cartão, para a tela que não tem um (só no computador). */
  alex?: boolean;
  /** O fundo do cartão, o mesmo da tela (o azul da conclusão da Unidade). Padrão: `surface`. */
  background?: string;
  testID?: string;
};

/**
 * As telas de fim no computador (7.2: Resumo do Estágio, conclusão da Unidade,
 * convite ao cadastro e pesquisa): um cartão central de até 560 sobre o
 * `canvas`, com margens de 32, cantos `xl` e borda em `line`; com `alex`, Alex
 * `cheer` (decorativo, fora do leitor) no topo. Abaixo de 960 px e no Android,
 * só os filhos. A árvore é a mesma nos dois layouts: redimensionar só troca o
 * estilo, e a tela não remonta.
 */
export function EndCard({ children, alex = false, background = color.surface, testID = 'end-card' }: EndCardProps) {
  const desktop = useDesktopLayout();
  return (
    <View style={desktop ? styles.page : styles.grow} testID={`${testID}-page`}>
      <View style={desktop ? [styles.card, { backgroundColor: background }] : styles.grow} testID={testID}>
        {desktop && alex ? (
          <View
            style={styles.alex}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            aria-hidden
            testID={`${testID}-alex`}
          >
            <Alex pose="cheer" size={layout.endCardAlex} />
          </View>
        ) : null}
        <View style={styles.grow}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  page: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: color.canvas,
    padding: layout.desktopMarginTop,
  },
  card: {
    flex: 1,
    width: '100%',
    maxWidth: layout.endCardMax,
    borderRadius: rounded.xl,
    borderWidth: size.border,
    borderColor: color.line,
    overflow: 'hidden',
  },
  alex: { alignItems: 'center', paddingTop: spacing[6] },
});
