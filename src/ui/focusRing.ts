// Foco visível por teclado no web (4.2, UX-DR145): `Button`, `TextLink` (pelo
// `Pressable3D`) e os itens da navegação do Painel ganham um anel azul de 4 px
// quando o foco chega pelo teclado (`:focus-visible`). O toque e o clique não
// mostram o anel, e o Android não muda: a regra é CSS, injetada uma vez no
// `<head>` só no web, e casa com o atributo `data-focus-ring` que as peças põem.
import { Platform } from 'react-native';

import { color, size } from './tokens';

/** O atributo (`dataSet` do react-native-web vira `data-focus-ring`) que liga o anel numa peça. */
export const FOCUS_RING_ATTRIBUTE = 'data-focus-ring';

/** O id do `<style>` injetado. */
export const FOCUS_RING_STYLE_ID = 'fluveny-focus-ring';

/** A regra do anel: 4 px no azul da marca, só com o foco por teclado. */
export const FOCUS_RING_CSS =
  `[${FOCUS_RING_ATTRIBUTE}]:focus{outline:none}` +
  `[${FOCUS_RING_ATTRIBUTE}]:focus-visible{outline:${size.focusRing}px solid ${color.blue};outline-offset:2px}`;

let injected = false;

/** Põe a regra no `<head>`, uma vez, só no web e com um `document` de verdade. */
export function ensureFocusRingStyle() {
  if (injected || Platform.OS !== 'web' || typeof document === 'undefined') return;
  const doc = document as Partial<Document>;
  if (typeof doc.createElement !== 'function' || !doc.head) return;
  injected = true;
  if (doc.getElementById?.(FOCUS_RING_STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = FOCUS_RING_STYLE_ID;
  style.textContent = FOCUS_RING_CSS;
  doc.head.appendChild(style);
}

/**
 * As props que ligam o anel numa peça tocável (`Pressable` ou `View` focável):
 * no web, o `dataSet`; no Android, nada. Também garante a regra no `<head>`.
 */
export function focusRingProps(): Record<string, unknown> {
  if (Platform.OS !== 'web') return {};
  ensureFocusRingStyle();
  return { dataSet: { focusRing: 'on' } };
}

/** Testes: deixa a próxima chamada injetar de novo. */
export function resetFocusRingStyle() {
  injected = false;
}
