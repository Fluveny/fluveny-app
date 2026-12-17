// O registro de componentes do formulário de Atividade (8.4): uma entrada por
// nome de `widget` do registro da API (`EditorForm.WIDGETS`, copiado pelo
// `api:sync` em `src/api/editor-widgets.json`). O teste do registro falha a
// CI se a API tiver um `widget` sem componente aqui (ou o contrário).
// `boolean` e `string` são deduções do schema sem nome no registro.
import type { ComponentType } from 'react';

import type { FieldProps } from './context';
import { BooleanField } from './fields/BooleanField';
import { ContentTextLine } from './fields/ContentText';
import { EmojiField } from './fields/Emoji';
import { EnumField } from './fields/Enum';
import { GeneratedKeyField } from './fields/GeneratedKey';
import { HiddenField } from './fields/Hidden';
import { IntegerField } from './fields/Integer';
import { KeyRefField } from './fields/KeyRef';
import { ListField } from './fields/ListField';
import { MediaField } from './fields/Media';
import { ObjectField } from './fields/ObjectField';
import { StringField } from './fields/PlainString';
import { RuleByTypeField } from './fields/RuleByType';
import { StageRefField } from './fields/StageRef';
import { SwipeItemRefField } from './fields/SwipeItemRef';
import { TextareaField } from './fields/Textarea';
import { VariableNameField } from './fields/VariableName';

export const EDITOR_WIDGETS: Readonly<Record<string, ComponentType<FieldProps>>> = {
  hidden: HiddenField,
  generatedKey: GeneratedKeyField,
  keyRef: KeyRefField,
  media: MediaField,
  contentText: ContentTextLine,
  textarea: TextareaField,
  integer: IntegerField,
  enum: EnumField,
  list: ListField,
  object: ObjectField,
  // 8.5: os Tipos ricos. O `exclusiveGroup` (a raiz da Leitura) é o objeto com a escolha da forma.
  variableName: VariableNameField,
  swipeItemRef: SwipeItemRefField,
  emoji: EmojiField,
  exclusiveGroup: ObjectField,
  // 8.7: a regra do Badge (o `oneOf` por `type`) e o Estágio da regra.
  ruleByType: RuleByTypeField,
  stageRef: StageRefField,
};

/** As deduções do schema que não têm nome no registro da API. */
export const DEDUCED_FIELDS: Readonly<Record<string, ComponentType<FieldProps>>> = {
  boolean: BooleanField,
  string: StringField,
};

/**
 * O componente do `widget`; `null` para um nome sem componente. O `widgetOf` já troca o `widget` que a
 * API trouxe e o Painel não conhece pela dedução (8.5); o `null` só sobra para uma dedução sem
 * componente (`unknown`), que o `Field` mostra só para leitura.
 */
export function widgetComponent(widget: string): ComponentType<FieldProps> | null {
  if (Object.prototype.hasOwnProperty.call(EDITOR_WIDGETS, widget)) return EDITOR_WIDGETS[widget]!;
  if (Object.prototype.hasOwnProperty.call(DEDUCED_FIELDS, widget)) return DEDUCED_FIELDS[widget]!;
  return null;
}
