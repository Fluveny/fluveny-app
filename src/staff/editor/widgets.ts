// O registro de componentes do formulário de Atividade (8.4): uma entrada por
// nome de `widget` do registro da API (`EditorForm.WIDGETS`, copiado pelo
// `api:sync` em `src/api/editor-widgets.json`). O teste do registro falha a
// CI se a API tiver um `widget` sem componente aqui (ou o contrário).
// `boolean` e `string` são deduções do schema sem nome no registro.
import type { ComponentType } from 'react';

import type { FieldProps } from './context';
import { BooleanField } from './fields/BooleanField';
import { ContentTextLine } from './fields/ContentText';
import { EnumField } from './fields/Enum';
import { GeneratedKeyField } from './fields/GeneratedKey';
import { HiddenField } from './fields/Hidden';
import { IntegerField } from './fields/Integer';
import { KeyRefField } from './fields/KeyRef';
import { ListField } from './fields/ListField';
import { MediaField } from './fields/Media';
import { ObjectField } from './fields/ObjectField';
import { StringField } from './fields/PlainString';
import { TextareaField } from './fields/Textarea';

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
};

/** As deduções do schema que não têm nome no registro da API. */
export const DEDUCED_FIELDS: Readonly<Record<string, ComponentType<FieldProps>>> = {
  boolean: BooleanField,
  string: StringField,
};

/** O componente do `widget`; `null` para um nome sem componente (o campo aparece só para leitura). */
export function widgetComponent(widget: string): ComponentType<FieldProps> | null {
  if (Object.prototype.hasOwnProperty.call(EDITOR_WIDGETS, widget)) return EDITOR_WIDGETS[widget]!;
  if (Object.prototype.hasOwnProperty.call(DEDUCED_FIELDS, widget)) return DEDUCED_FIELDS[widget]!;
  return null;
}
