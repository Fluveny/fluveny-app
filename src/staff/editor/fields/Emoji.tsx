import { TextField } from '../../../ui';
import type { Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { fieldId } from '../schema';

// Copy do ícone (8.5). [ASSUMPTION: copy]
export const EMOJI_EMPTY = 'O ícone está vazio. Digite um emoji ou apague o campo.';
export const EMOJI_NOT_TEXT = 'O valor gravado não é texto. Digite um emoji.';
export const emojiTooLong = (max: number) => `Use até ${max} caracteres.`;

/** O tamanho do texto em code points (um emoji de bandeira ou com tom de pele conta mais de 1). */
export const codePoints = (text: string) => [...text].length;

/**
 * `emoji`: texto curto de um emoji (o ícone do bloco dos Cartões). Não é texto do conteúdo: sem FORMAS
 * DE PRONOME nem conferência de placeholder. O `maxLength` do schema conta code points (o do
 * `TextInput` conta unidades UTF-16): digitar além dele não entra. Vazio, ou gravado fora da regra,
 * mostra o erro no campo.
 */
export function EmojiField({ node, value, onChange, pointer, label }: FieldProps) {
  const env = useEditor();
  const maxLength = typeof node.schema.maxLength === 'number' ? node.schema.maxLength : undefined;
  const text = value === undefined ? '' : typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  let error: string | undefined;
  if (value !== undefined && typeof value !== 'string') error = EMOJI_NOT_TEXT;
  else if (value === '') error = EMOJI_EMPTY;
  else if (maxLength !== undefined && codePoints(text) > maxLength) error = emojiTooLong(maxLength);
  return (
    <TextField
      label={label}
      value={text}
      onChangeText={(next) => {
        if (maxLength !== undefined && codePoints(next) > maxLength && codePoints(next) > codePoints(text)) return;
        onChange(() => next);
      }}
      autoComplete="off"
      autoCorrect={false}
      hint={node.annotation.help}
      error={error}
      inputRef={(input) => env.register(pointer, input as Focusable | null)}
      nativeID={fieldId(pointer)}
      testID={fieldTestId(pointer)}
    />
  );
}
