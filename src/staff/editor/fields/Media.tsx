import { useEditor, type FieldProps } from '../context';
import { ChipChoice } from './ChipChoice';
import { missingKeyLabel } from './KeyRef';

/** Catálogo vazio. [ASSUMPTION: copy] */
export const MEDIA_EMPTY = 'O catálogo de mídia desta Unidade está vazio. O envio de imagem chega na próxima entrega.';

/** `media`: por ora, uma chave do catálogo `media` do rascunho (o envio de imagem é a 8.6). */
export function MediaField({ node, value, onChange, pointer, label, required }: FieldProps) {
  const env = useEditor();
  const options = env.mediaKeys.map((key) => ({ value: key, label: key }));
  // A chave gravada que saiu do catálogo continua à vista (e escolhida), marcada.
  if (typeof value === 'string' && value && !env.mediaKeys.includes(value)) {
    options.push({ value, label: missingKeyLabel(value) });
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
      empty={MEDIA_EMPTY}
    />
  );
}
