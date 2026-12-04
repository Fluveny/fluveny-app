import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { color, layout } from './tokens';

/**
 * Coluna única do App (UX-DR12): retrato, centralizada com largura máxima de
 * 440 dp em telas largas (tablet e web). "A partir de 360 dp" é a menor largura
 * suportada, não um piso: abaixo disso a coluna ocupa a tela inteira, sem corte.
 * Com `wide` (as rotas do Painel da equipe, 4.2), a coluna ocupa a largura toda
 * e o Painel monta o próprio layout; a árvore é a mesma, para a pilha não remontar.
 */
export function Column({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <View style={styles.page} testID="column-page">
      <View style={[styles.column, wide ? styles.wide : null]} testID="column">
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
});
