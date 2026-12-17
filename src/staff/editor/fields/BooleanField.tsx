import { Text, View } from 'react-native';

import { Checkbox } from '../../../ui';
import type { Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { fieldId } from '../schema';
import { fieldStyles } from './styles';

/** `boolean` (deduzido, sem nome no registro): caixa de seleção. Desmarcada, o campo sai do JSON. */
export function BooleanField({ node, value, onChange, pointer, label }: FieldProps) {
  const env = useEditor();
  return (
    <View
      ref={(node_) => env.register(pointer, node_ as Focusable | null)}
      tabIndex={-1}
      nativeID={fieldId(pointer)}
      style={fieldStyles.field}
    >
      <Checkbox
        label={label}
        checked={value === true}
        onChange={(checked) => onChange(() => (checked ? true : undefined))}
        testID={fieldTestId(pointer)}
      />
      {node.annotation.help ? <Text style={fieldStyles.help}>{node.annotation.help}</Text> : null}
    </View>
  );
}
