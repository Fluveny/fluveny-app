import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { ApiError } from '../../../api/client';
import { UNKNOWN_ERROR } from '../../../api/errors';
import { captureError } from '../../../observability/sentry';
import { Button } from '../../../ui';
import type { Focusable } from '../../ConfirmDialog';
import { panelErrorFor } from '../../errors';
import { fieldTestId, useEditor, type EditorEnv, type FieldProps } from '../context';
import { editorFocus } from '../focus';
import { Field } from '../Field';
import {
  childPointer,
  fieldId,
  isObject,
  isObjectWidget,
  itemNodeOf,
  keyPrefix,
  keyPropertyOf,
  propertiesOf,
  widgetOf,
  type SchemaNode,
} from '../schema';
import { fieldStyles } from './styles';

// Copy da lista (8.4). [ASSUMPTION: copy]
export const ADD_LABEL = 'ADICIONAR';
export const ITEM_UP_LABEL = 'SUBIR';
export const ITEM_DOWN_LABEL = 'DESCER';
export const ITEM_REMOVE_LABEL = 'REMOVER';
export const NO_ITEMS = 'Nenhum item ainda.';
export const KEYS_FULL = 'Salve antes de acrescentar mais itens.';
/** O rótulo de cada item: "Itens 1". */
export const itemLabel = (label: string, index: number) => `${label} ${index + 1}`;
/** O limite da lista, ao lado do rótulo. */
export function limitsText(min: number, max: number | null): string | null {
  if (max !== null && min > 0) return min === max ? `Exatamente ${min}.` : `De ${min} a ${max}.`;
  if (max !== null) return `Até ${max}.`;
  if (min > 1) return `Pelo menos ${min}.`;
  return null;
}

/**
 * O item novo: num objeto, as chaves `generatedKey` dele, pedidas numa chamada só por prefixo
 * (`count`); num texto, `''`. As outras propriedades ficam ausentes (o formulário as mostra vazias).
 */
export async function newItem(files: EditorEnv['files'], item: SchemaNode, requestKeys: EditorEnv['requestKeys']) {
  const widget = widgetOf(item);
  if (!isObjectWidget(widget)) return widget === 'integer' ? 0 : '';
  const byPrefix = new Map<string, string[]>();
  for (const property of propertiesOf(files, item)) {
    if (widgetOf(property.node) !== 'generatedKey') continue;
    const prefix = keyPrefix(property.name);
    byPrefix.set(prefix, [...(byPrefix.get(prefix) ?? []), property.name]);
  }
  const value: Record<string, unknown> = {};
  for (const [prefix, names] of byPrefix) {
    const keys = await requestKeys(prefix, names.length);
    // Menos chaves que as pedidas: o item não entra (sem chave, ele não se grava).
    if (keys.length < names.length || keys.some((key) => typeof key !== 'string' || !key)) {
      throw new Error('a rota keys devolveu menos chaves que as pedidas');
    }
    names.forEach((name, index) => {
      value[name] = keys[index];
    });
  }
  return value;
}

/** O item que o campo esvaziou: o objeto fica `{}`; o texto, `''` (a posição conta: a lacuna 2 é a 2ª); o resto, ausente até gravar. */
function replaced(list: unknown, index: number, next: unknown, item: SchemaNode): unknown[] {
  const copy = Array.isArray(list) ? [...list] : [];
  if (next !== undefined) copy[index] = next;
  else if (isObject(copy[index]) || isObjectWidget(widgetOf(item))) copy[index] = {};
  else copy[index] = item.text || ['string', 'textarea'].includes(widgetOf(item)) ? '' : undefined;
  return copy;
}

/** A chave de React do item: a chave gerada dele, quando tem (mover não remonta os campos). */
function itemKeys(entries: readonly unknown[], keyProperty: string | null): string[] {
  const seen = new Set<string>();
  return entries.map((entry, index) => {
    const key = keyProperty && isObject(entry) ? entry[keyProperty] : undefined;
    const id = typeof key === 'string' && key && !seen.has(key) ? key : `#${index}`;
    seen.add(id);
    return id;
  });
}

/**
 * `list`: os itens, cada um com SUBIR, DESCER e REMOVER, e ADICIONAR no fim. Respeita `minItems`
 * (REMOVER desabilitado) e `maxItems` (ADICIONAR desabilitado). A lista vazia sai do JSON.
 */
export function ListField({ node, value, onChange, pointer, label, enclosing }: FieldProps) {
  const env = useEditor();
  const items = Array.isArray(value) ? value : [];
  const item = itemNodeOf(env.files, node);
  const min = typeof node.schema.minItems === 'number' ? node.schema.minItems : 0;
  const max = typeof node.schema.maxItems === 'number' ? node.schema.maxItems : null;
  const [adding, setAdding] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const inFlight = useRef(false);
  const addButton = useRef<Focusable | null>(null);
  // O foco depois de mudar a lista: o primeiro campo do item novo, ou ADICIONAR depois de REMOVER.
  // Ref, não estado: a lista muda pelo `onChange` do formulário, e o efeito roda depois desse render.
  const focusTo = useRef<{ item: number } | 'add' | null>(null);
  const testID = fieldTestId(pointer);
  const limits = limitsText(min, max);
  const keyProperty = keyPropertyOf(env.files, item);
  const keysFull = env.keysFull && keyProperty !== null;
  const keys = itemKeys(items, keyProperty);
  const { focusWithin } = env;

  useEffect(() => {
    const target = focusTo.current;
    if (target === null) return;
    focusTo.current = null;
    if (target === 'add') {
      if (addButton.current) editorFocus.focus(addButton.current, pointer);
    } else focusWithin(childPointer(pointer, target.item));
  });

  const add = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setAdding(true);
    setFailure(null);
    try {
      const entry = await newItem(env.files, item, env.requestKeys);
      focusTo.current = { item: items.length };
      onChange((previous) => [...(Array.isArray(previous) ? previous : []), entry]);
    } catch (error) {
      if (!(error instanceof ApiError)) captureError(error);
      setFailure(error instanceof ApiError ? error.code : UNKNOWN_ERROR);
    } finally {
      inFlight.current = false;
      setAdding(false);
    }
  };

  const move = (index: number, direction: -1 | 1) =>
    onChange((previous) => {
      const list = Array.isArray(previous) ? [...previous] : [];
      const target = index + direction;
      if (target < 0 || target >= list.length) return previous;
      [list[index], list[target]] = [list[target], list[index]];
      return list;
    });

  const remove = (index: number) => {
    focusTo.current = 'add';
    onChange((previous) => {
      // Dois toques seguidos: o segundo vê a lista já menor e respeita o `minItems`.
      if (!Array.isArray(previous) || previous.length <= min || index >= previous.length) return previous;
      const list = previous.filter((_, position) => position !== index);
      return list.length === 0 ? undefined : list;
    });
  };

  return (
    <View style={fieldStyles.field} nativeID={fieldId(pointer)}>
      <Text style={fieldStyles.label} accessibilityRole="header">
        {label}
      </Text>
      {node.annotation.help || limits ? (
        <Text style={fieldStyles.help}>{[node.annotation.help, limits].filter(Boolean).join(' ')}</Text>
      ) : null}
      <View role="list" aria-label={label} style={fieldStyles.field} testID={testID}>
        {items.length === 0 ? <Text style={fieldStyles.muted}>{NO_ITEMS}</Text> : null}
        {items.map((entry, index) => {
          const name = itemLabel(label, index);
          const itemPointer = childPointer(pointer, index);
          return (
            <View key={keys[index]} role="listitem" style={fieldStyles.item} testID={`${testID}-item-${index}`}>
              <Field
                node={item}
                value={entry}
                label={name}
                required
                pointer={itemPointer}
                enclosing={enclosing}
                onChange={(update) =>
                  onChange((previous) =>
                    replaced(previous, index, update(Array.isArray(previous) ? previous[index] : undefined), item),
                  )
                }
              />
              <View style={fieldStyles.actions}>
                <Button
                  label={ITEM_UP_LABEL}
                  variant="ghost"
                  small
                  disabled={index === 0 || env.busy}
                  accessibilityLabel={`${ITEM_UP_LABEL} ${name}`}
                  onPress={() => move(index, -1)}
                  testID={`${testID}-up-${index}`}
                />
                <Button
                  label={ITEM_DOWN_LABEL}
                  variant="ghost"
                  small
                  disabled={index === items.length - 1 || env.busy}
                  accessibilityLabel={`${ITEM_DOWN_LABEL} ${name}`}
                  onPress={() => move(index, 1)}
                  testID={`${testID}-down-${index}`}
                />
                <Button
                  label={ITEM_REMOVE_LABEL}
                  variant="ghost"
                  small
                  disabled={items.length <= min || env.busy}
                  accessibilityLabel={`${ITEM_REMOVE_LABEL} ${name}`}
                  onPress={() => remove(index)}
                  testID={`${testID}-remove-${index}`}
                />
              </View>
            </View>
          );
        })}
      </View>
      {keysFull ? (
        <Text style={fieldStyles.help} testID={`${testID}-keys-full`}>
          {KEYS_FULL}
        </Text>
      ) : null}
      {failure ? (
        <Text style={fieldStyles.error} accessibilityRole="alert" testID={`${testID}-failure`}>
          {panelErrorFor(failure)}
        </Text>
      ) : null}
      <View style={fieldStyles.actions}>
        <Button
          ref={(button) => {
            addButton.current = button as Focusable | null;
            env.register(pointer, button as Focusable | null);
          }}
          label={ADD_LABEL}
          variant="ghost"
          small
          busy={adding}
          disabled={(max !== null && items.length >= max) || env.busy || keysFull}
          accessibilityLabel={`${ADD_LABEL} em ${label}`}
          onPress={() => void add()}
          testID={`${testID}-add`}
        />
      </View>
    </View>
  );
}
