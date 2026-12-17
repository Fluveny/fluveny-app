import { StyleSheet } from 'react-native';

import { color, rounded, size, spacing, typography } from '../../../ui/tokens';

/** Os estilos comuns dos campos do formulário de Atividade (8.4). */
export const fieldStyles = StyleSheet.create({
  field: { gap: spacing[2] },
  label: { ...typography.bodyStrong, color: color.ink },
  help: { ...typography.caption, color: color.mutedStrong },
  error: { ...typography.caption, color: color.redDk },
  muted: { ...typography.body, color: color.mutedStrong },
  key: { ...typography.caption, color: color.mutedStrong },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  group: {
    gap: spacing[4],
    padding: spacing[4],
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.md,
    backgroundColor: color.surface,
  },
  item: {
    gap: spacing[3],
    paddingLeft: spacing[4],
    borderLeftWidth: size.border,
    borderLeftColor: color.line,
  },
  pronouns: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  pronoun: { flexGrow: 1, flexBasis: 180 },
});
