import { createElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { spacing } from '../../../ui/tokens';
import { fieldStyles } from './styles';
import type { FilePickerProps } from './FilePicker';

/**
 * O campo de arquivo do envio de imagem (8.6), só no web (o Painel só existe no web): um
 * `<input type="file">` do navegador, com o rótulo do campo.
 */
export function FilePicker({ label, accept, onPick, disabled, testID }: FilePickerProps) {
  return (
    <View style={styles.wrap} testID={testID}>
      <Text style={fieldStyles.label} aria-hidden>
        {label}
      </Text>
      {createElement('input', {
        type: 'file',
        accept,
        disabled,
        'aria-label': label,
        onChange: (event: { target: { files?: ArrayLike<File> | null } }) => onPick(event.target.files?.[0] ?? null),
      })}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: spacing[2] } });
