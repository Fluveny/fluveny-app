import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  Pressable,
  type AccessibilityRole,
  type AccessibilityState,
  type Insets,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { focusRingProps } from './focusRing';
import { size, solid, sunk, type SolidStyle } from './tokens';

/**
 * Sombra sólida de um elemento com borda: em pé, a borda inferior é a borda do
 * elemento mais a sombra, na cor da sombra; afundado, sobra só a borda, e a
 * margem e o translateY do `sunk()` guardam o espaço (o layout não se move).
 */
export function edgeStyle(
  state: 'raised' | 'sunk',
  edge: { color: string; height: number },
  border?: { color: string; width: number },
): SolidStyle {
  const borderWidth = border?.width ?? 0;
  if (state === 'raised') return solid(edge.color, edge.height + borderWidth);
  const pressed = sunk(edge.height);
  return border ? { ...pressed, borderBottomWidth: borderWidth, borderBottomColor: border.color } : pressed;
}

/** `hitSlop` que leva uma face de `faceHeight` até a área de toque mínima de 48 dp. */
export function touchSlop(faceHeight: number): Insets | undefined {
  const missing = Math.max(0, size.touchMin - faceHeight);
  if (missing === 0) return undefined;
  const side = Math.ceil(missing / 2);
  return { top: side, bottom: side, left: side, right: side };
}

/** Os papéis ARIA que aceitam `aria-selected` (WAI-ARIA 1.2); em `button` e `radio` ele não vale. */
const SELECTABLE_ROLES: ReadonlySet<string> = new Set([
  'gridcell',
  'option',
  'row',
  'tab',
  'columnheader',
  'rowheader',
  'treeitem',
]);

/**
 * O estado também como props `aria-*`: o react-native-web 0.21 não leva o
 * `accessibilityState` ao DOM, e sem isso o leitor de tela do web não ouve
 * marcado, selecionado nem desabilitado. O nativo segue pelo `accessibilityState`.
 */
export function ariaStateProps(role: AccessibilityRole, state: AccessibilityState): Record<string, boolean | 'mixed'> {
  const props: Record<string, boolean | 'mixed'> = {};
  if (state.checked !== undefined) props['aria-checked'] = state.checked;
  if (state.disabled) props['aria-disabled'] = true;
  if (state.selected !== undefined && SELECTABLE_ROLES.has(role)) props['aria-selected'] = state.selected;
  return props;
}

/** O nó do `Pressable3D` (no web, o elemento do DOM). */
export type Pressable3DNode = ComponentRef<typeof Pressable>;

export type Pressable3DProps = {
  children: ReactNode;
  onPress?: () => void;
  /** Sem toque e sem afundar; a sombra fica (botão desabilitado) ou não (ver `flat`). */
  disabled?: boolean;
  /** Sem sombra e assentado no lugar da sombra (chip `used`). */
  flat?: boolean;
  edge: { color: string; height: number };
  border?: { color: string; width: number };
  /** Altura mínima da face (sem a sombra); o elemento cresce com a fonte. */
  minHeight: number;
  style?: StyleProp<ViewStyle>;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  /**
   * O item atual numa navegação (`aria-current` no web): `page` na navegação
   * lateral (7.1); `location` no índice da política e dos termos (7.6).
   */
  ariaCurrent?: 'page' | 'location';
  /**
   * Atributos `data-*` a mais no web (o `dataSet` do react-native-web), somados
   * ao do anel de foco: a marca `keyPass` da camada de teclado do player (7.3).
   */
  dataSet?: Record<string, string>;
  /** O nó tocável (no web, o elemento do DOM): para levar o foco a ele (Painel, 8.3). */
  ref?: Ref<Pressable3DNode>;
  testID?: string;
};

/**
 * Base tocável do kit (UX-DR15/16): afunda exatamente a altura da sombra no
 * toque, sem mudar de cor; desabilitado não afunda nem dispara. No web, o foco
 * por teclado mostra o anel azul de 4 px (4.2, `focusRing.ts`).
 */
export function Pressable3D({
  children,
  onPress,
  disabled = false,
  flat = false,
  edge,
  border,
  minHeight,
  style,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  ariaCurrent,
  dataSet,
  ref,
  testID,
}: Pressable3DProps) {
  const [pressed, setPressed] = useState(false);
  // Sem onPress, a peça não é um botão ativo: não dispara nem afunda.
  const inert = disabled || flat || !onPress;
  // Ficou inerte com o dedo em cima: esquece o toque, para não voltar afundada.
  if (inert && pressed) setPressed(false);
  const down = flat || (pressed && !inert);
  const state: AccessibilityState = { ...accessibilityState, disabled: inert };
  return (
    <Pressable
      ref={ref}
      {...withDataSet(focusRingProps(), dataSet)}
      {...ariaStateProps(accessibilityRole, state)}
      {...(ariaCurrent ? { 'aria-current': ariaCurrent } : null)}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={state}
      disabled={inert}
      hitSlop={touchSlop(minHeight)}
      onPress={inert ? undefined : onPress}
      onPressIn={inert ? undefined : () => setPressed(true)}
      onPressOut={() => setPressed(false)}
      testID={testID}
      style={[
        style,
        border ? { borderWidth: border.width, borderColor: border.color } : null,
        { minHeight: minHeight + (down ? 0 : edge.height) },
        edgeStyle(down ? 'sunk' : 'raised', edge, border),
      ]}
    >
      {children}
    </Pressable>
  );
}

/** Soma o `dataSet` da peça ao do anel de foco (só no web: no Android, `focusRingProps` é vazio). */
function withDataSet(ring: Record<string, unknown>, extra: Record<string, string> | undefined) {
  if (!extra || !ring.dataSet) return ring;
  return { ...ring, dataSet: { ...(ring.dataSet as Record<string, string>), ...extra } };
}
