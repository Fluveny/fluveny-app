import { TextField } from '../../../ui';
import type { Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { fieldId, siblingValues } from '../schema';

// Copy do nome de Variável (8.5). [ASSUMPTION: copy]
export const VARIABLE_NAME_NOTE =
  'Este nome vira uma Variável do Aluno: mudar depois de publicado quebra as frases que a usam, e os whenLikes e swipeItemKey do rascunho que o citam viram "item não encontrado".';
export const VARIABLE_NAME_INVALID =
  'Fora do formato da Variável: comece por letra minúscula, só letras e números, sem espaço nem hífen (ex. coffee, orangeJuice).';
export const VARIABLE_NAME_DUPLICATE = 'Outro cartão deste Swipe já usa este nome.';
export const VARIABLE_NAME_NOT_TEXT = 'O valor gravado não é texto. Digite o nome da Variável.';
export const variableNameTooLong = (max: number) => `Use até ${max} caracteres.`;

/** O `pattern` do schema, ou `null` (sem ele, ou que não compila). */
function patternOf(source: unknown): RegExp | null {
  if (typeof source !== 'string') return null;
  try {
    return new RegExp(source);
  } catch {
    return null;
  }
}

/** O erro do nome digitado (`null` quando vale ou vazio): fora do `pattern` do schema. */
export function variableNameError(pattern: unknown, text: string): string | null {
  const regex = patternOf(pattern);
  return text !== '' && regex && !regex.test(text) ? VARIABLE_NAME_INVALID : null;
}

/**
 * `variableName`: o nome de Variável digitado pelo Criador (o `itemKey` do Swipe), não gerado. O
 * `pattern`, o tamanho e a repetição na mesma lista são conferidos no campo: o erro aparece ali, mas
 * não impede SALVAR (o rascunho aceita pendências). O valor gravado que não é texto ou passa do
 * tamanho aparece cru, com o erro. A ajuda avisa que o nome vira Variável do Aluno.
 */
export function VariableNameField({ node, value, onChange, pointer, label, enclosing }: FieldProps) {
  const env = useEditor();
  const text = value === undefined ? '' : typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  const maxLength = typeof node.schema.maxLength === 'number' ? node.schema.maxLength : undefined;
  let error: string | null = null;
  if (value !== undefined && typeof value !== 'string') error = VARIABLE_NAME_NOT_TEXT;
  else if (maxLength !== undefined && text.length > maxLength) error = variableNameTooLong(maxLength);
  else if (text && siblingValues(enclosing, pointer).includes(text)) error = VARIABLE_NAME_DUPLICATE;
  error ??= variableNameError(node.schema.pattern, text);
  return (
    <TextField
      label={label}
      value={text}
      onChangeText={(next) => onChange(() => next)}
      autoComplete="off"
      autoCapitalize="none"
      autoCorrect={false}
      hint={[node.annotation.help, VARIABLE_NAME_NOTE].filter(Boolean).join(' ')}
      error={error ?? undefined}
      inputRef={(input) => env.register(pointer, input as Focusable | null)}
      nativeID={fieldId(pointer)}
      testID={fieldTestId(pointer)}
    />
  );
}
