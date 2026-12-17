import type { FieldProps } from '../context';
import { ChipChoice } from './ChipChoice';

/** `enum`: os valores do `enum`, com o rótulo pt-BR do `enumLabels` (o valor gravado é o do schema). */
export function EnumField({ node, value, onChange, pointer, label, required }: FieldProps) {
  const values = Array.isArray(node.schema.enum) ? node.schema.enum.map(String) : [];
  // Enum aberto (`x-fluveny-open-enum`) ou conteúdo antigo: o valor gravado fora da lista continua escolhível.
  if (typeof value === 'string' && value && !values.includes(value)) values.push(value);
  const labels = node.annotation.enumLabels ?? {};
  return (
    <ChipChoice
      pointer={pointer}
      label={label}
      help={node.annotation.help}
      options={values.map((entry) => ({ value: entry, label: labels[entry] ?? entry }))}
      selected={typeof value === 'string' ? value : undefined}
      onSelect={(next) => onChange(() => next)}
      required={required}
    />
  );
}
