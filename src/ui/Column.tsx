import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useDesktopLayout } from './layout';
import { color, layout, rounded, size } from './tokens';

/**
 * Coluna única do App (UX-DR12): retrato, centralizada com largura máxima de
 * 440 dp em telas largas (tablet e web). "A partir de 360 dp" é a menor largura
 * suportada, não um piso: abaixo disso a coluna ocupa a tela inteira, sem corte.
 * Com `wide` (as rotas do Painel da equipe, 4.2, a página pública, 6.1, e a casca
 * do Aluno no computador, 7.1), a coluna ocupa a largura toda e a tela monta o
 * próprio layout. No layout de computador (`useDesktopLayout`) e sem `wide`, a
 * coluna vira um cartão central de 440 sobre o `canvas` (7.1). A árvore é sempre
 * a mesma: trocar de modo só muda o estilo, e a pilha não remonta.
 */
export function Column({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const desktop = useDesktopLayout();
  return (
    <View style={styles.page} testID="column-page">
      <View style={[styles.column, wide ? styles.wide : desktop ? styles.card : null]} testID="column">
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: color.canvas,
  },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: layout.columnMax,
  },
  wide: { maxWidth: '100%' },
  card: {
    marginVertical: layout.desktopMarginTop,
    borderRadius: rounded.xl,
    borderWidth: size.border,
    borderColor: color.line,
    overflow: 'hidden',
    backgroundColor: color.surface,
  },
});
