import { Fragment, useState } from 'react';
import { Text, View } from 'react-native';

import { ConfirmDialog, panelFocus, type Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { Field } from '../Field';
import {
  childPointer,
  exclusiveGroups,
  fieldId,
  groupSignature,
  isObject,
  presentShape,
  propertiesOf,
  withProperty,
  withShape,
  type Enclosing,
  type SchemaNode,
} from '../schema';
import { ChipChoice } from './ChipChoice';
import { fieldStyles } from './styles';

// Copy da escolha da forma (8.5, `exclusive` da raiz). [ASSUMPTION: copy]
export const SHAPE_LABEL = 'Forma';
export const SHAPE_HELP = 'Só uma forma vale por vez. Escolha a forma para ver os campos dela.';
export const SHAPE_SWITCH_TITLE = 'Trocar a forma?';
/** `to`: o nome da forma nova; `from`: o rótulo da lista atual. [ASSUMPTION: copy] */
export const shapeSwitchBody = (to: string, from: string) =>
  `Trocar para ${to} apaga ${from} e os campos que só valem nessa forma (como a assinatura) desta Atividade.`;
export const SHAPE_SWITCH_CONFIRM = 'TROCAR';
export const SHAPE_SWITCH_CANCEL = 'CANCELAR';
/** O nome de cada forma da Leitura; outra lista, o rótulo da anotação. */
export const SHAPE_NAMES: Readonly<Record<string, string>> = {
  paragraphs: 'Texto corrido',
  posters: 'Cartazes',
  entries: 'Verbetes',
};

/** O ponteiro (e o `testID`) da escolha da forma do grupo `index` no objeto. */
export const shapePointer = (pointer: string, index: number) => `${pointer}/@shape${index === 0 ? '' : index}`;

/** Vazio: ausente, `''`, lista vazia ou objeto vazio (trocar de forma não perde nada). */
function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  return isObject(value) && Object.keys(value).length === 0;
}

/** A forma de cada grupo no valor, pela assinatura do grupo. */
function presentShapes(groups: readonly string[][], value: unknown): Record<string, string | undefined> {
  return Object.fromEntries(groups.map((group) => [groupSignature(group), presentShape(group, value)]));
}

/**
 * Os campos de um objeto, na ordem da anotação; cada um troca só a própria propriedade. Com grupos
 * exclusivos (`exclusive`, a forma da Leitura), a escolha da forma vem no lugar do primeiro campo do
 * grupo, e só a lista da forma aparece; trocar de forma que apagaria conteúdo pede confirmação e tira
 * do JSON as outras listas e os campos que só valem com elas.
 */
export function ObjectFields({
  node,
  value,
  onChange,
  pointer,
  enclosing,
}: {
  node: SchemaNode;
  value: unknown;
  onChange: FieldProps['onChange'];
  pointer: string;
  enclosing: readonly Enclosing[];
}) {
  const env = useEditor();
  const inside = [...enclosing, { node, value }];
  const properties = propertiesOf(env.files, node);
  const groups = exclusiveGroups(env.files, node);
  // A forma escolhida, pela assinatura do grupo: a do conteúdo, ou a tocada antes de ter conteúdo
  // (ainda fora do JSON). Fica quando a lista esvazia, para a forma não sumir com o último item, e
  // segue o conteúdo quando a forma dele muda por fora (recarregar, descartar).
  const present = presentShapes(groups, value);
  const presentKey = JSON.stringify(present);
  const [chosen, setChosen] = useState<Readonly<Record<string, string | undefined>>>(present);
  const [seen, setSeen] = useState(presentKey);
  if (seen !== presentKey) {
    setSeen(presentKey);
    setChosen((previous) => {
      const next = { ...previous };
      for (const [signature, shape] of Object.entries(present)) if (shape !== undefined) next[signature] = shape;
      return next;
    });
  }
  const [switching, setSwitching] = useState<{ group: number; to: string; focus: Focusable | null } | null>(null);
  const labelOf = (name: string) => properties.find((entry) => entry.name === name)?.node.annotation.label ?? name;
  const shapeName = (name: string) => SHAPE_NAMES[name] ?? labelOf(name);
  const chosenOf = (index: number) => chosen[groupSignature(groups[index]!)];
  const shapeOf = (index: number) => presentShape(groups[index]!, value) ?? chosenOf(index);
  const groupOf = (name: string) => groups.findIndex((group) => group.includes(name));
  const shown = (name: string, index: number) => {
    if (index < 0) return true;
    // Conteúdo malformado com duas formas: as duas aparecem (nada some calado).
    if (isObject(value) && value[name] !== undefined) return true;
    return presentShape(groups[index]!, value) === undefined && chosenOf(index) === name;
  };
  const firstOf = (index: number) => properties.find((entry) => groups[index]!.includes(entry.name))?.name;
  const choose = (index: number, to: string) => {
    setChosen((previous) => ({ ...previous, [groupSignature(groups[index]!)]: to }));
    onChange((previous) => withShape(env.files, node, previous, groups[index]!, to));
  };

  const pick = (index: number, next: string | undefined) => {
    if (next === undefined || next === shapeOf(index)) return;
    // Pergunta só quando a troca apagaria conteúdo (lista com itens, assinatura escrita…).
    const after = withShape(env.files, node, value, groups[index]!, next);
    const loses = isObject(value) && Object.keys(value).some((name) => !(name in after) && !isEmptyValue(value[name]));
    if (!loses) choose(index, next);
    else setSwitching({ group: index, to: next, focus: panelFocus.current() });
  };

  return (
    <>
      {properties.map((property) => {
        const index = groupOf(property.name);
        const field = shown(property.name, index) ? (
          <Field
            key={property.name}
            node={property.node}
            value={isObject(value) ? value[property.name] : undefined}
            required={property.required}
            pointer={childPointer(pointer, property.name)}
            enclosing={inside}
            onChange={(update) =>
              onChange((previous) =>
                withProperty(previous, property.name, update(isObject(previous) ? previous[property.name] : undefined)),
              )
            }
            setSibling={(name, update) =>
              onChange((previous) =>
                withProperty(previous, name, update(isObject(previous) ? previous[name] : undefined)),
              )
            }
          />
        ) : null;
        if (index < 0 || firstOf(index) !== property.name) return field;
        const group = groups[index]!;
        return (
          <Fragment key={property.name}>
            <ChipChoice
              pointer={shapePointer(pointer, index)}
              label={SHAPE_LABEL}
              help={SHAPE_HELP}
              options={group.map((name) => ({ value: name, label: shapeName(name) }))}
              selected={shapeOf(index)}
              onSelect={(next) => pick(index, next)}
              // A pendência numa lista escondida (`/paragraphs` sem forma escolhida) leva à escolha.
              alsoRegister={group.filter((name) => !shown(name, index)).map((name) => childPointer(pointer, name))}
              required
            />
            {field}
          </Fragment>
        );
      })}
      {groups.length > 0 ? (
        <ConfirmDialog
          open={switching !== null}
          title={SHAPE_SWITCH_TITLE}
          body={
            switching
              ? shapeSwitchBody(
                  shapeName(switching.to),
                  labelOf(presentShape(groups[switching.group]!, value) ?? switching.to),
                )
              : ''
          }
          confirmLabel={SHAPE_SWITCH_CONFIRM}
          cancelLabel={SHAPE_SWITCH_CANCEL}
          onConfirm={() => {
            if (!switching) return;
            setSwitching(null);
            choose(switching.group, switching.to);
          }}
          onCancel={() => setSwitching(null)}
          returnFocus={switching?.focus ?? null}
          testID={`${fieldTestId(shapePointer(pointer, switching?.group ?? 0))}-dialog`}
        />
      ) : null}
    </>
  );
}

/**
 * `object`: o grupo de campos de um objeto (o `extraHelp` da Resposta Livre, cada item de uma lista).
 * É também o `exclusiveGroup` do registro (8.5): os grupos exclusivos ficam no `ObjectFields`.
 */
export function ObjectField({ node, value, onChange, pointer, label, enclosing }: FieldProps) {
  const env = useEditor();
  return (
    <View
      ref={(view) => env.register(pointer, view as Focusable | null)}
      tabIndex={-1}
      nativeID={fieldId(pointer)}
      role="group"
      aria-label={label}
      style={fieldStyles.group}
      testID={fieldTestId(pointer)}
    >
      <Text style={fieldStyles.label} accessibilityRole="header">
        {label}
      </Text>
      {node.annotation.help ? <Text style={fieldStyles.help}>{node.annotation.help}</Text> : null}
      <ObjectFields
        node={node}
        value={value}
        pointer={pointer}
        enclosing={enclosing}
        // O objeto que ficou sem nenhum campo sai do JSON (numa lista, fica `{}`: a posição conta).
        onChange={(update) =>
          onChange((previous) => {
            const next = update(previous);
            return isObject(next) && Object.keys(next).length === 0 ? undefined : next;
          })
        }
      />
    </View>
  );
}
