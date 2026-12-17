import { TextField } from '../../../ui';
import type { Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { fieldId } from '../schema';

/** Texto simples (`string` deduzido; `textarea` fora do texto do conteúdo): `speaker`, `whenLikes`, `listener`. */
export function PlainStringField({
  node,
  value,
  onChange,
  pointer,
  label,
  multiline = false,
}: FieldProps & { multiline?: boolean }) {
  const env = useEditor();
  const maxLength = typeof node.schema.maxLength === 'number' ? node.schema.maxLength : undefined;
  return (
    <TextField
      label={label}
      value={typeof value === 'string' ? value : ''}
      onChangeText={(next) => onChange(() => next)}
      multiline={multiline}
      maxLength={maxLength}
      autoComplete="off"
      hint={node.annotation.help}
      inputRef={(input) => env.register(pointer, input as Focusable | null)}
      nativeID={fieldId(pointer)}
      testID={fieldTestId(pointer)}
    />
  );
}

/** `string` deduzido: uma linha. */
export function StringField(props: FieldProps) {
  return <PlainStringField {...props} />;
}
