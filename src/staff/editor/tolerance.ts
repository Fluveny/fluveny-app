// Tolerância a anotação desconhecida (8.5): o Painel lê o schema em tempo de
// execução, e uma API à frente dele (`widget` novo, `visibleWhen` de outra
// forma, `exclusive` malformado) não pode derrubar o formulário. O Painel
// contorna e o Sentry recebe um aviso (nível `warning`), uma vez por sessão para
// cada anotação desconhecida.
import { captureWarning } from '../../observability/sentry';

export type AnnotationKind = 'widget' | 'visibleWhen' | 'exclusive';

/** O que o Painel fez com a anotação que não conhece, por tipo. */
const OUTCOME: Readonly<Record<AnnotationKind, (name: string) => string>> = {
  widget: (name) => `widget desconhecido (${name}); o campo usou a dedução pelo schema`,
  visibleWhen: (name) => `visibleWhen de forma desconhecida (${name}); o campo foi mostrado`,
  exclusive: (name) => `exclusive malformado (${name}); a parte inválida foi ignorada`,
};

const warned = new Set<string>();

/** Avisa o Sentry da anotação que o Painel não conhece, uma vez por sessão para cada uma. */
export function warnUnknownAnnotation(kind: AnnotationKind, name: string): void {
  const key = `${kind}:${name}`;
  if (warned.has(key)) return;
  warned.add(key);
  captureWarning(`x-fluveny-editor: ${OUTCOME[kind](name)}`);
}

/** Esquece os avisos dados (testes). */
export function forgetAnnotationWarnings(): void {
  warned.clear();
}
