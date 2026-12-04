import { useEffect, useRef, type ComponentRef } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';

import { Button } from '../ui';
import { color, layout, rounded, size, spacing, typography } from '../ui/tokens';

/** Um elemento que recebe foco: o nó do DOM no web. */
export type Focusable = { focus?: (options?: FocusOptions) => void };

/**
 * O foco do diálogo do Painel, num objeto para o teste observar: no web, quem
 * tinha o foco ao abrir (o botão de origem) e o `focus()` dos nós. Fora do
 * web (sem `document`), nada.
 */
export const panelFocus = {
  current(): Focusable | null {
    if (typeof document === 'undefined') return null;
    return ((document as Partial<Document>).activeElement as Focusable | null | undefined) ?? null;
  },
  focus(node: Focusable | null | undefined) {
    node?.focus?.({ preventScroll: true });
  },
};

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  /** CANCELAR e Esc. */
  onCancel: () => void;
  busy?: boolean;
  /** Para onde o foco volta ao fechar: o botão de origem (`panelFocus.current()` no toque). */
  returnFocus?: Focusable | null;
  testID?: string;
};

/**
 * O diálogo de confirmação do Painel (4.3, UX-DR156): um cartão no centro,
 * sobre o scrim, com o título, o texto e as ações (a perigosa primeiro). Ao
 * abrir, o foco vai para o diálogo (o leitor ouve o título e, pelo
 * `aria-describedby`, o texto); Esc (o `onRequestClose` do `Modal` no web)
 * cancela; ao fechar, o foco volta ao botão de origem. No web, o `Modal` também prende o Tab dentro do diálogo.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy = false,
  returnFocus,
  testID = 'confirm-dialog',
}: ConfirmDialogProps) {
  const dialog = useRef<ComponentRef<typeof View>>(null);
  const origin = useRef<Focusable | null>(null);
  useEffect(() => {
    origin.current = returnFocus ?? null;
  }, [returnFocus]);

  useEffect(() => {
    if (!open) return;
    panelFocus.focus(dialog.current as unknown as Focusable | null);
    return () => {
      // Depois do `Modal` sair: com ele aberto, a trava do Tab puxaria o foco de volta.
      const target = origin.current;
      setTimeout(() => panelFocus.focus(target), 0);
    };
  }, [open]);

  // O corpo descreve o diálogo: no web, `aria-describedby` aponta para o `id` (o `nativeID`) do texto.
  const bodyId = `${testID}-body`;
  const describedBy: Record<string, unknown> = { 'aria-describedby': bodyId };

  return (
    <Modal transparent visible={open} animationType="none" onRequestClose={busy ? () => {} : onCancel}>
      <View style={styles.scrim} testID={`${testID}-scrim`}>
        <View
          ref={dialog}
          role="alertdialog"
          aria-modal
          aria-label={title}
          {...describedBy}
          accessibilityHint={body}
          accessible
          focusable
          accessibilityViewIsModal
          style={styles.dialog}
          testID={testID}
        >
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.body} nativeID={bodyId} testID={bodyId}>
            {body}
          </Text>
          <View style={styles.actions}>
            <Button label={confirmLabel} variant="danger" small busy={busy} onPress={onConfirm} />
            <Button label={cancelLabel} variant="ghost" small disabled={busy} onPress={onCancel} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: layout.panelMargin,
    backgroundColor: color.scrim,
  },
  dialog: {
    width: '100%',
    maxWidth: layout.columnMax,
    backgroundColor: color.surface,
    borderRadius: rounded.lg,
    borderWidth: size.border,
    borderColor: color.line,
    padding: spacing[6],
    gap: spacing[4],
  },
  title: { ...typography.title, color: color.ink },
  body: { ...typography.body, color: color.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
});
