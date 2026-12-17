import { Text, View } from 'react-native';

import { Checkbox } from '../../../ui';
import type { Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { fieldId } from '../schema';
import { ChipChoice } from './ChipChoice';
import { fieldStyles } from './styles';

// Copy do booleano obrigatório (8.5). [ASSUMPTION: copy]
export const BOOLEAN_YES = 'Sim';
export const BOOLEAN_NO = 'Não';
/** O valor gravado que não é `true` nem `false`. */
export const booleanInvalid = (value: unknown) =>
  `O valor gravado (${JSON.stringify(value) ?? String(value)}) não é Sim nem Não. Escolha um.`;

/**
 * `boolean` (deduzido, sem nome no registro). Opcional: caixa de seleção; desmarcada, o campo sai do
 * JSON (o `profile` das Lacunas). Obrigatório: Sim ou Não, gravando `true` ou `false` (o `alexLikes`
 * do Venn, que precisa do `false` no JSON); o valor gravado que não é booleano aparece como erro.
 */
export function BooleanField({ node, value, onChange, pointer, label, required }: FieldProps) {
  const env = useEditor();
  if (required) {
    return (
      <ChipChoice
        pointer={pointer}
        label={label}
        help={node.annotation.help}
        options={[
          { value: 'true', label: BOOLEAN_YES },
          { value: 'false', label: BOOLEAN_NO },
        ]}
        selected={typeof value === 'boolean' ? String(value) : undefined}
        onSelect={(next) => onChange(() => (next === undefined ? undefined : next === 'true'))}
        error={value === undefined || typeof value === 'boolean' ? undefined : booleanInvalid(value)}
        required
      />
    );
  }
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
