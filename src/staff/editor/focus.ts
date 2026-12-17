import type { Focusable } from '../ConfirmDialog';

/** O foco do editor, num objeto para o teste observar: no web, foca o campo e o rola até o meio da tela. */
export const editorFocus = {
  focus(node: Focusable, _pointer: string) {
    node.focus?.();
    (node as { scrollIntoView?: (options?: unknown) => void }).scrollIntoView?.({ block: 'center' });
  },
};
