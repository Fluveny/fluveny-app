import { createElement } from 'react';
import { Text, View } from 'react-native';

import { fieldTestId, useEditor, type FieldProps } from './context';
import { isVisible, widgetOf } from './schema';
import { fieldStyles } from './fields/styles';
import { widgetComponent } from './widgets';

/**
 * Um campo do formulário pelo schema: some quando o `visibleWhen` não vale; senão, o componente do
 * `widget` (explícito ou deduzido) com o rótulo da anotação. `widget` que o Painel não conhece cai
 * na dedução (`widgetOf`, 8.5); só um schema sem tipo que se deduza mostra o valor só para leitura.
 */
export function Field(props: Omit<FieldProps, 'label'> & { label?: string }) {
  const env = useEditor();
  if (!isVisible(env.files, props.node, props.enclosing)) return null;
  const label = props.label ?? props.node.annotation.label ?? props.pointer.split('/').pop() ?? '';
  const Component = widgetComponent(widgetOf(props.node));
  if (!Component) {
    return (
      <View style={fieldStyles.field} testID={fieldTestId(props.pointer)}>
        <Text style={fieldStyles.label}>{label}</Text>
        <Text style={fieldStyles.key}>{JSON.stringify(props.value ?? null)}</Text>
      </View>
    );
  }
  return createElement(Component, { ...props, label });
}
