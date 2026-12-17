import { useState } from 'react';
import { View } from 'react-native';

import { ConfirmDialog, panelFocus, type Focusable } from '../../ConfirmDialog';
import { fieldTestId, useEditor, type FieldProps } from '../context';
import { branchOf, isObject, ruleBranches, type RuleBranch } from '../schema';
import { warnUnknownAnnotation } from '../tolerance';
import { ChipChoice } from './ChipChoice';
import { ObjectFields } from './ObjectField';
import { fieldStyles } from './styles';

// Copy da regra do Badge (8.7). [ASSUMPTION: copy]
/** O tipo gravado que nenhum ramo do schema tem (ou a regra que nem é objeto). */
export const ruleTypeUnknown = (type: string) =>
  `O tipo de regra ${type} não existe. Escolha um tipo da lista; os campos da regra antiga saem.`;
export const RULE_SWITCH_TITLE = 'Trocar o tipo da regra?';
/** `to`: o rótulo do tipo novo. */
export const ruleSwitchBody = (to: string) =>
  `Trocar para "${to}" apaga os campos preenchidos da regra atual deste Badge.`;
export const RULE_SWITCH_CONFIRM = 'TROCAR';
export const RULE_SWITCH_CANCEL = 'CANCELAR';

/** Vazio: ausente, `''`, lista vazia ou objeto vazio (trocar de tipo não perde nada). */
function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  return isObject(value) && Object.keys(value).length === 0;
}

/** O texto de um valor gravado que não é de nenhum ramo (`{type: 'FOO'}` → `FOO`). */
function shownType(value: unknown): string {
  if (isObject(value) && typeof value.type === 'string') return value.type;
  return JSON.stringify(value) ?? String(value);
}

/**
 * A regra depois de escolher `type`: no mesmo ramo, só troca o `type` (o `n` da contagem fica); noutro
 * ramo, `{type}` sozinho (os campos do ramo antigo saem). Devolve também se a troca apaga conteúdo.
 */
export function switchRule(
  branches: readonly RuleBranch[],
  value: unknown,
  type: string,
): { next: Record<string, unknown>; loses: boolean } {
  const from = branchOf(branches, value);
  const to = branches.find((branch) => branch.types.includes(type));
  if (from && to && from === to && isObject(value)) return { next: { ...value, type }, loses: false };
  const loses = isObject(value)
    ? Object.entries(value).some(([name, entry]) => name !== 'type' && !isEmptyValue(entry))
    : value !== undefined && value !== '';
  return { next: { type }, loses };
}

/**
 * `ruleByType` (8.7): a regra do Badge, um `oneOf` de objetos discriminados por `type`. A escolha do
 * tipo em chips com os `typeLabels` (sem rótulo para um valor, o próprio valor, com aviso no Sentry);
 * escolhido, os campos do ramo dele (o `type` é `hidden`). Trocar para outro ramo com campos
 * preenchidos pede confirmação e descarta os campos do ramo antigo. Tipo gravado que não é de nenhum
 * ramo: erro no campo e escolha vazia.
 */
export function RuleByTypeField({ node, value, onChange, pointer, label, required, enclosing }: FieldProps) {
  const env = useEditor();
  const branches = ruleBranches(env.files, node);
  const labels = isObject(node.annotation.typeLabels) ? node.annotation.typeLabels : {};
  const labelOf = (type: string) => {
    const text = labels[type];
    if (typeof text === 'string' && text) return text;
    warnUnknownAnnotation('typeLabels', type);
    return type;
  };
  const options = branches.flatMap((branch) => branch.types.map((type) => ({ value: type, label: labelOf(type) })));
  const branch = branchOf(branches, value);
  const selected = branch && isObject(value) ? (value.type as string) : undefined;
  const unknown = value !== undefined && !branch;
  const [switching, setSwitching] = useState<{ to: string; focus: Focusable | null } | null>(null);

  const apply = (type: string) => onChange((previous) => switchRule(branches, previous, type).next);
  const pick = (type: string | undefined) => {
    if (type === undefined) {
      // Só a regra opcional desfaz a escolha (a do Badge é obrigatória).
      if (!required) onChange(() => undefined);
      return;
    }
    if (type === selected) return;
    if (switchRule(branches, value, type).loses) setSwitching({ to: type, focus: panelFocus.current() });
    else apply(type);
  };

  return (
    <View style={fieldStyles.group} testID={`${fieldTestId(pointer)}-rule`}>
      <ChipChoice
        pointer={pointer}
        label={label}
        help={node.annotation.help}
        options={options}
        selected={selected}
        onSelect={pick}
        required={required}
        error={unknown ? ruleTypeUnknown(shownType(value)) : undefined}
      />
      {branch ? (
        <ObjectFields
          node={branch.node}
          value={value}
          pointer={pointer}
          enclosing={enclosing}
          onChange={(update) =>
            onChange((previous) => {
              const next = update(previous);
              return isObject(next) && Object.keys(next).length === 0 ? undefined : next;
            })
          }
        />
      ) : null}
      <ConfirmDialog
        open={switching !== null}
        title={RULE_SWITCH_TITLE}
        body={switching ? ruleSwitchBody(labelOf(switching.to)) : ''}
        confirmLabel={RULE_SWITCH_CONFIRM}
        cancelLabel={RULE_SWITCH_CANCEL}
        onConfirm={() => {
          if (!switching) return;
          setSwitching(null);
          apply(switching.to);
        }}
        onCancel={() => setSwitching(null)}
        returnFocus={switching?.focus ?? null}
        testID={`${fieldTestId(pointer)}-dialog`}
      />
    </View>
  );
}
