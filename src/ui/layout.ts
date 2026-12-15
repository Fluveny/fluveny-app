// O ponto único do limite do layout de computador (7.1): as telas leem daqui,
// sem medir a janela por conta própria. Só no web, com a janela a partir de
// `layout.desktopMin` (960 px); abaixo, e sempre no Android, a coluna de 440.
import { Platform, useWindowDimensions } from 'react-native';

import { layout } from './tokens';

/** A largura já é de computador (sem olhar a plataforma). */
export function isDesktopWidth(width: number): boolean {
  return width >= layout.desktopMin;
}

/**
 * Liga o layout de computador: web e janela de 960 px ou mais. Acompanha o
 * redimensionamento (o `useWindowDimensions`), sem recarregar.
 */
export function useDesktopLayout(): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && isDesktopWidth(width);
}
