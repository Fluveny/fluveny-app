import { Text, View } from 'react-native';

import type { Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { Field } from '../Field';
import {
  childPointer,
  fieldId,
  isObject,
  propertiesOf,
  withProperty,
  type Enclosing,
  type SchemaNode,
} from '../schema';
import { fieldStyles } from './styles';

/** Os campos de um objeto, na ordem da anotação; cada um troca só a própria propriedade. */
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
  return (
    <>
      {propertiesOf(env.files, node).map((property) => (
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
        />
      ))}
    </>
  );
}

/** `object`: o grupo de campos de um objeto (o `extraHelp` da Resposta Livre, cada item de uma lista). */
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
