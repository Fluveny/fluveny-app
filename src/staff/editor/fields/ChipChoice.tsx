import { Text, View } from 'react-native';

import { WordChip } from '../../../ui';
import type { Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor } from '../context';
import { fieldId } from '../schema';
import { fieldStyles } from './styles';

export type ChipOption = { value: string; label: string; accessibilityLabel?: string };

/**
 * Uma escolha entre opções por chips do kit (teclado e leitor de tela: cada chip é um botão com o
 * estado selecionado), no molde da escolha do Tipo (8.3). Tocar na escolhida a desfaz (o campo sai
 * do JSON), menos no campo obrigatório. O grupo (`group`, com o rótulo do campo) recebe o foco da
 * pendência; os chips são botões com `selected`, não `radio`, porque o `WordChip` do kit é um botão.
 */
export function ChipChoice({
  pointer,
  label,
  help,
  options,
  selected,
  onSelect,
  empty,
  note,
  error,
  alsoRegister,
  required = false,
}: {
  pointer: string;
  label: string;
  help?: string;
  options: readonly ChipOption[];
  selected: string | undefined;
  onSelect: (value: string | undefined) => void;
  /** O texto quando não há opção. */
  empty?: string;
  /** Um aviso sempre à vista, com ou sem opção (o rascunho sem Swipe). */
  note?: string;
  /** O erro do valor gravado (não é uma das opções que o campo sabe gravar). */
  error?: string;
  /** Outros ponteiros que levam o foco a esta escolha (as listas escondidas da forma). */
  alsoRegister?: readonly string[];
  /** Campo obrigatório: tocar na escolhida não a desfaz. */
  required?: boolean;
}) {
  const env = useEditor();
  const testID = fieldTestId(pointer);
  return (
    <View style={fieldStyles.field}>
      <Text style={fieldStyles.label}>{label}</Text>
      {help ? <Text style={fieldStyles.help}>{help}</Text> : null}
      {note ? (
        <Text style={fieldStyles.muted} testID={`${testID}-note`}>
          {note}
        </Text>
      ) : null}
      <View
        ref={(node) => {
          env.register(pointer, node as Focusable | null);
          for (const extra of alsoRegister ?? []) env.register(extra, node as Focusable | null);
        }}
        tabIndex={-1}
        nativeID={fieldId(pointer)}
        role="group"
        aria-label={label}
        style={fieldStyles.chips}
        testID={testID}
      >
        {options.length === 0 && empty ? <Text style={fieldStyles.muted}>{empty}</Text> : null}
        {options.map((option) => (
          <WordChip
            key={option.value}
            label={option.label}
            accessibilityLabel={option.accessibilityLabel}
            state={selected === option.value ? 'placed' : 'idle'}
            onPress={() => {
              if (selected !== option.value) onSelect(option.value);
              else if (!required) onSelect(undefined);
            }}
            testID={`${testID}-${option.value}`}
          />
        ))}
      </View>
      {error ? (
        <Text style={fieldStyles.error} accessibilityRole="alert" testID={`${testID}-error`}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
