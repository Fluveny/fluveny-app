import { plainText } from '../../contentDrafts';
import { useEditor, type FieldProps } from '../context';
import { keyRefOptions } from '../schema';
import { ChipChoice } from './ChipChoice';

/** Sem item na lista apontada. [ASSUMPTION: copy] */
export const KEY_REF_EMPTY = 'Acrescente itens à lista primeiro.';
/** A chave escolhida que saiu da lista. [ASSUMPTION: copy] */
export const missingKeyLabel = (key: string) => `${key} (não existe mais)`;

/**
 * `keyRef`: escolhe uma chave da lista apontada por `refersTo` (`options` no item da Escolha,
 * `../responses` no Associar), mostrando o texto de cada item.
 */
export function KeyRefField({ node, value, onChange, pointer, label, required, enclosing }: FieldProps) {
  const env = useEditor();
  const options = keyRefOptions(env.files, node, enclosing).map(({ key, text }) => {
    const shown = plainText(text, key);
    return { value: key, label: shown, accessibilityLabel: shown === key ? key : `${shown} (${key})` };
  });
  if (typeof value === 'string' && value && !options.some((option) => option.value === value)) {
    options.push({ value, label: missingKeyLabel(value), accessibilityLabel: missingKeyLabel(value) });
  }
  return (
    <ChipChoice
      pointer={pointer}
      label={label}
      help={node.annotation.help}
      options={options}
      selected={typeof value === 'string' ? value : undefined}
      onSelect={(next) => onChange(() => next)}
      required={required}
      empty={KEY_REF_EMPTY}
    />
  );
}
