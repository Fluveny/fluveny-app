import { useEditor, type FieldProps } from '../context';
import { ChipChoice } from './ChipChoice';

// Copy do Estágio da regra do Badge (8.7). [ASSUMPTION: copy]
export const STAGE_REF_EMPTY = 'Nenhum Estágio nesta Unidade ainda. Crie o Estágio primeiro.';
/** O rótulo do valor gravado que não é Estágio da Unidade. */
export const STAGE_NOT_FOUND = 'Estágio não encontrado';
/** O erro do valor gravado fora da Unidade (a pendência `BADGE_STAGE_NOT_FOUND` vem do servidor). */
export const stageRefMissing = (key: string) => `O Estágio ${key} não existe nesta Unidade. Escolha outro.`;

/**
 * `stageRef` (8.7): escolhe um `stageKey` entre os Estágios da Unidade no rascunho, mostrando o título
 * (o leitor de tela ouve também a chave). O valor gravado que não é Estágio da Unidade aparece como
 * "Estágio não encontrado", escolhido, com erro no campo.
 */
export function StageRefField({ node, value, onChange, pointer, label, required }: FieldProps) {
  const env = useEditor();
  const options = env.stages.map(({ key, title }) => ({
    value: key,
    label: title,
    accessibilityLabel: title === key ? title : `${title} (${key})`,
  }));
  let selected = typeof value === 'string' && value ? value : undefined;
  let error: string | undefined;
  if (value !== undefined && value !== '' && !options.some((option) => option.value === selected)) {
    selected = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
    options.push({ value: selected, label: STAGE_NOT_FOUND, accessibilityLabel: `${STAGE_NOT_FOUND} (${selected})` });
    error = stageRefMissing(selected);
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
      empty={STAGE_REF_EMPTY}
      error={error}
    />
  );
}
