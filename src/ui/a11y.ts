import { Platform, type TextStyle } from 'react-native';

/** Palavras de estado que vão no rótulo do leitor de tela (Decisão 2 da história 1.8). */
export const STATE_LABEL = {
  right: 'right',
  wrong: 'wrong',
  used: 'used',
} as const;

/** Junta o rótulo e o estado: "coffee, right". */
export function withState(label: string, state?: keyof typeof STATE_LABEL): string {
  return state ? `${label}, ${STATE_LABEL[state]}` : label;
}

/**
 * Fora da vista, mas no leitor de tela (o padrão "sr-only"): 1×1 recortado, sem
 * espaço no layout. No web, também `clip`/`clipPath`, que o `overflow` sozinho não
 * garante. Ex.: o `h1` do passo dos pronomes no computador, cujo texto o balão de
 * Alex já mostra (7.4).
 */
export const visuallyHidden: TextStyle = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  borderWidth: 0,
  overflow: 'hidden',
  ...(Platform.OS === 'web'
    ? ({ clip: 'rect(0 0 0 0)', clipPath: 'inset(50%)', whiteSpace: 'nowrap' } as unknown as TextStyle)
    : null),
};
