import { Text, View } from 'react-native';

import type { Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { fieldId } from '../schema';
import { fieldStyles } from './styles';

/** Sem chave ainda (item sem `generatedKey`, conteúdo malformado). */
export const NO_KEY = '—';

/** `generatedKey`: a chave do item, que vem de `POST .../keys` ao ADICIONAR. Só leitura. */
export function GeneratedKeyField({ value, pointer, label }: FieldProps) {
  const env = useEditor();
  return (
    <View
      ref={(node) => env.register(pointer, node as Focusable | null)}
      tabIndex={-1}
      nativeID={fieldId(pointer)}
      testID={fieldTestId(pointer)}
    >
      <Text style={fieldStyles.key}>{`${label}: ${typeof value === 'string' && value ? value : NO_KEY}`}</Text>
    </View>
  );
}
