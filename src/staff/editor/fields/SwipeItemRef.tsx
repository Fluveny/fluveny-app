import { useEditor, type FieldProps } from '../context';
import { siblingValues } from '../schema';
import { ChipChoice } from './ChipChoice';

// Copy do item do Swipe (8.5). [ASSUMPTION: copy]
export const SWIPE_ITEMS_EMPTY = 'Nenhum Swipe com cartões nesta Unidade ainda. Crie o Swipe primeiro.';
/** O valor gravado que nenhum Swipe do rascunho tem. */
export const swipeItemMissing = (key: string) => `${key} (item não encontrado)`;
/** O cartão que outro item da mesma lista já escolheu (continua escolhível). */
export const swipeItemUsed = (text: string) => `${text} (já usado)`;

/**
 * `swipeItemRef`: escolhe um cartão dos Swipes da Unidade (o `itemKey`, mostrando o `label`), lidos
 * do rascunho já em cache. O valor gravado fora da lista (ou que nem é texto) continua escolhido,
 * marcado "item não encontrado" (a pendência `UNKNOWN_SWIPE_ITEM` vem do servidor). O cartão que
 * outro item da mesma lista já escolheu aparece "já usado". Sem Swipe no rascunho, o aviso fica à
 * vista mesmo com um valor gravado.
 */
export function SwipeItemRefField({ node, value, onChange, pointer, label, required, enclosing }: FieldProps) {
  const env = useEditor();
  const used = new Set(siblingValues(enclosing, pointer).filter((entry) => typeof entry === 'string'));
  const options = env.swipeItems.map(({ key, label: text }) => {
    const shown = used.has(key) ? swipeItemUsed(text) : text;
    return { value: key, label: shown, accessibilityLabel: text === key ? shown : `${shown} (${key})` };
  });
  let selected = typeof value === 'string' && value ? value : undefined;
  if (value !== undefined && value !== '' && !options.some((option) => option.value === selected)) {
    selected = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
    options.push({
      value: selected,
      label: swipeItemMissing(selected),
      accessibilityLabel: swipeItemMissing(selected),
    });
  }
  return (
    <ChipChoice
      pointer={pointer}
      label={label}
      help={node.annotation.help}
      options={options}
      selected={selected}
      onSelect={(next) => onChange(() => next)}
      required={required}
      note={env.swipeItems.length === 0 ? SWIPE_ITEMS_EMPTY : undefined}
    />
  );
}
