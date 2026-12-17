import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, TextField } from '../../../ui';
import { ConfirmDialog, panelFocus, type Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { badPlaceholders, childPointer, fieldId, isObject } from '../schema';
import { fieldStyles } from './styles';

// Copy do texto do conteúdo (8.4). [ASSUMPTION: copy]
export const PRONOUNS_LABEL = 'FORMAS DE PRONOME';
export const SINGLE_FORM_LABEL = 'UMA FORMA SÓ';
export const SINGLE_FORM_TITLE = 'Juntar as formas de pronome?';
export const SINGLE_FORM_BODY = 'As três formas são iguais: o texto volta a ser um só, para todos os pronomes.';
export const SINGLE_FORM_CONFIRM = 'JUNTAR';
export const SINGLE_FORM_CANCEL = 'CANCELAR';
export const SINGLE_FORM_HINT = 'Para juntar, deixe as três formas iguais.';
export const PRONOUN_FORMS = ['he', 'she', 'they'] as const;
export const PRONOUN_EMPTY = 'Preencha esta forma (ou apague as três para tirar o campo).';
/** O erro do placeholder fora da gramática (`{foo}`). */
export const placeholderError = (bad: readonly string[]) =>
  bad.length === 1
    ? `Placeholder fora da gramática: ${bad[0]}. Use {name}, {country}, {avatar.…} ou {likes.…}.`
    : `Placeholders fora da gramática: ${bad.join(', ')}. Use {name}, {country}, {avatar.…} ou {likes.…}.`;

type Pronouns = Record<(typeof PRONOUN_FORMS)[number], string>;

/**
 * A troca de uma forma sobre o valor gravado como está: o resto do objeto (forma malformada,
 * chave a mais) fica até ser editado. As três vazias tiram o campo do JSON.
 */
export function withPronounForm(previous: unknown, form: (typeof PRONOUN_FORMS)[number], next: string): unknown {
  const value: Record<string, unknown> = isObject(previous) ? { ...previous } : {};
  value[form] = next;
  const empty = PRONOUN_FORMS.every((entry) => value[entry] === undefined || value[entry] === '');
  return empty ? undefined : value;
}

function formsOf(value: unknown): Pronouns | null {
  if (!isObject(value)) return null;
  const form = (key: string) => (typeof value[key] === 'string' ? (value[key] as string) : '');
  return { he: form('he'), she: form('she'), they: form('they') };
}

/**
 * `contentText`: o texto do conteúdo, uma string ou as formas `{he, she, they}` lado a lado (AD-8).
 * FORMAS DE PRONOME copia o texto para as três; UMA FORMA SÓ volta à string quando as três são
 * iguais, com confirmação. Placeholder fora da gramática aparece como erro no próprio campo.
 */
export function ContentTextField(props: FieldProps & { multiline?: boolean }) {
  const { node, value, onChange, pointer, label, multiline = false } = props;
  const env = useEditor();
  const [confirming, setConfirming] = useState<Focusable | null | false>(false);
  const forms = formsOf(value);
  const testID = fieldTestId(pointer);
  const errorOf = (text: string) => {
    const bad = badPlaceholders(text, env.placeholder);
    return bad.length > 0 ? placeholderError(bad) : undefined;
  };

  if (!forms) {
    const text = typeof value === 'string' ? value : '';
    return (
      <View style={fieldStyles.field}>
        <TextField
          label={label}
          value={text}
          onChangeText={(next) => onChange(() => next)}
          multiline={multiline}
          autoComplete="off"
          hint={node.annotation.help}
          error={errorOf(text)}
          inputRef={(input) => env.register(pointer, input as Focusable | null)}
          nativeID={fieldId(pointer)}
          testID={testID}
        />
        <View style={fieldStyles.actions}>
          <Button
            label={PRONOUNS_LABEL}
            variant="ghost"
            small
            accessibilityLabel={`${PRONOUNS_LABEL}: ${label}`}
            onPress={() =>
              onChange((previous) => {
                const base = typeof previous === 'string' ? previous : '';
                return { he: base, she: base, they: base };
              })
            }
            testID={`${testID}-pronouns`}
          />
        </View>
      </View>
    );
  }

  const same = forms.he === forms.she && forms.she === forms.they;
  return (
    <View style={fieldStyles.field}>
      <Text style={fieldStyles.label}>{label}</Text>
      {node.annotation.help ? <Text style={fieldStyles.help}>{node.annotation.help}</Text> : null}
      <View style={fieldStyles.pronouns}>
        {PRONOUN_FORMS.map((form, index) => {
          const formPointer = childPointer(pointer, form);
          return (
            <View key={form} style={fieldStyles.pronoun}>
              <TextField
                label={`${label} (${form})`}
                value={forms[form]}
                onChangeText={(next) => onChange((previous) => withPronounForm(previous, form, next))}
                multiline={multiline}
                autoComplete="off"
                error={errorOf(forms[form]) ?? (forms[form] === '' ? PRONOUN_EMPTY : undefined)}
                inputRef={(input) => {
                  env.register(formPointer, input as Focusable | null);
                  if (index === 0) env.register(pointer, input as Focusable | null);
                }}
                nativeID={fieldId(formPointer)}
                testID={`${testID}-${form}`}
              />
            </View>
          );
        })}
      </View>
      <View style={fieldStyles.actions}>
        <Button
          label={SINGLE_FORM_LABEL}
          variant="ghost"
          small
          disabled={!same}
          accessibilityLabel={`${SINGLE_FORM_LABEL}: ${label}`}
          accessibilityHint={same ? undefined : SINGLE_FORM_HINT}
          onPress={() => setConfirming(panelFocus.current())}
          testID={`${testID}-single`}
        />
      </View>
      {same ? null : <Text style={fieldStyles.help}>{SINGLE_FORM_HINT}</Text>}
      <ConfirmDialog
        open={confirming !== false}
        title={SINGLE_FORM_TITLE}
        body={SINGLE_FORM_BODY}
        confirmLabel={SINGLE_FORM_CONFIRM}
        cancelLabel={SINGLE_FORM_CANCEL}
        onConfirm={() => {
          setConfirming(false);
          onChange((previous) => {
            const now = formsOf(previous);
            return now && now.he === now.she && now.she === now.they ? now.he : previous;
          });
        }}
        onCancel={() => setConfirming(false)}
        returnFocus={confirming || null}
        testID={`${testID}-single-dialog`}
      />
    </View>
  );
}

/** `contentText` em uma linha. */
export function ContentTextLine(props: FieldProps) {
  return <ContentTextField {...props} />;
}
