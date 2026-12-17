import { useEffect, useState } from 'react';

import { TextField } from '../../../ui';
import type { Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { fieldId, type SchemaNode } from '../schema';

/** [ASSUMPTION: copy] */
export const INTEGER_INVALID = 'Digite um número inteiro.';
export const integerBelow = (minimum: number) => `Use um número a partir de ${minimum}.`;
export const integerAbove = (maximum: number) => `Use um número até ${maximum}.`;

const INTEGER = /^-?\d{1,9}$/;

/** O erro do texto digitado (`null` quando vale): não é inteiro, ou fica fora de `minimum`/`maximum`. */
export function integerError(node: SchemaNode, text: string): string | null {
  const entry = text.trim();
  if (entry === '') return null;
  if (!INTEGER.test(entry)) return INTEGER_INVALID;
  const number = Number(entry);
  const { minimum, maximum } = node.schema;
  if (typeof minimum === 'number' && number < minimum) return integerBelow(minimum);
  if (typeof maximum === 'number' && number > maximum) return integerAbove(maximum);
  return null;
}

/**
 * `integer`: número inteiro. Vazio, o campo sai do JSON. Texto que não vale fica no campo com o
 * erro e é avisado ao formulário (`reportInvalid`): a página fica com alteração e SALVAR não envia.
 */
export function IntegerField({ node, value, onChange, pointer, label }: FieldProps) {
  const env = useEditor();
  const [text, setText] = useState(typeof value === 'number' ? String(value) : '');
  // O último valor que este campo viu: se o valor muda por fora (recarga), o texto acompanha.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(typeof value === 'number' ? String(value) : '');
  }
  const error = integerError(node, text);
  const { reportInvalid } = env;
  useEffect(() => {
    reportInvalid(pointer, error !== null);
  }, [reportInvalid, pointer, error]);
  useEffect(() => () => reportInvalid(pointer, false), [reportInvalid, pointer]);
  return (
    <TextField
      label={label}
      value={text}
      onChangeText={(next) => {
        setText(next);
        if (integerError(node, next) !== null) return;
        const entry = next.trim();
        const parsed = entry === '' ? undefined : Number(entry);
        setSeen(parsed);
        onChange(() => parsed);
      }}
      inputMode="numeric"
      autoComplete="off"
      hint={node.annotation.help}
      error={error ?? undefined}
      inputRef={(input) => env.register(pointer, input as Focusable | null)}
      nativeID={fieldId(pointer)}
      testID={fieldTestId(pointer)}
    />
  );
}
