import type { FieldProps } from '../context';
import { ContentTextField } from './ContentText';
import { PlainStringField } from './PlainString';

/**
 * `textarea`: texto longo em várias linhas. Num `$ref` ao texto do conteúdo, é o `contentText` em
 * várias linhas (as formas `{he, she, they}` continuam valendo).
 */
export function TextareaField(props: FieldProps) {
  return props.node.text ? <ContentTextField {...props} multiline /> : <PlainStringField {...props} multiline />;
}
