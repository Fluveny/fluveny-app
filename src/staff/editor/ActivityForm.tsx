import { Component, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { captureError } from '../../observability/sentry';
import { color, spacing, typography } from '../../ui/tokens';
import type { Focusable } from '../ConfirmDialog';
import { newKeys, type MediaEntry } from '../contentDrafts';
import { EditorContext, type EditorEnv, type FieldUpdate, type StageOption, type SwipeItem } from './context';
import { ObjectFields } from './fields/ObjectField';
import { editorFocus } from './focus';
import {
  activityNode,
  collectKeys,
  fieldId,
  placeholderPattern,
  pointerOf,
  pointerSegments,
  type SchemaFiles,
  type SchemaNode,
} from './schema';

/** O título do formulário, que também recebe o foco da pendência sem campo. [ASSUMPTION: copy] */
export const FORM_TITLE = 'Campos da Atividade';

/** O máximo de `avoid` que a rota `keys` aceita. */
const AVOID_MAX = 200;

/** Os campos registrados do formulário, pelo JSON Pointer do valor (`''` é o topo do formulário). */
export type FieldRegistry = Map<string, Focusable>;

export { editorFocus };

/**
 * Guarda o formulário de um schema que não resolve (arquivo ou `$ref` ausente): no lugar do erro
 * de render, o `fallback` (a página mostra o JSON só para leitura e a falha do schema).
 */
export class EditorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode; onError?: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    captureError(error);
    this.props.onError?.();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Leva o foco ao campo do ponteiro da pendência; sem esse campo, ao mais próximo acima dele e, no
 * fim, ao topo do formulário. Devolve o ponteiro que recebeu o foco (`null` sem nenhum).
 */
export function focusField(fields: FieldRegistry, pointer: string): string | null {
  const segments = pointerSegments(pointer);
  for (let length = segments.length; length >= 0; length -= 1) {
    const at = pointerOf(segments.slice(0, length));
    const node = fields.get(at);
    if (node) {
      editorFocus.focus(node, at);
      return at;
    }
  }
  return null;
}

/** As props comuns do formulário pelo schema (Atividade, 8.4; partes da Unidade, 8.7). */
export type SchemaFormProps = {
  files: SchemaFiles;
  value: unknown;
  onChange: FieldUpdate;
  /** O valor gravado: as chaves dele já estão no servidor e não vão no `avoid`. */
  savedValue: unknown;
  unitKey: string;
  /** O catálogo de mídia inteiro do rascunho (8.6). */
  mediaCatalog: Readonly<Record<string, MediaEntry>>;
  uploadImage: EditorEnv['uploadImage'];
  reloadDraft: EditorEnv['reloadDraft'];
  /** Os cartões dos Swipes da Unidade no rascunho (`swipeItemRef`). */
  swipeItems: readonly SwipeItem[];
  /** Os Estágios da Unidade no rascunho (`stageRef`, 8.7). */
  stages?: readonly StageOption[];
  busy: boolean;
  /** O valor em conflito: o envio de imagem trava. */
  locked?: boolean;
  fields: FieldRegistry;
  /** Os ponteiros dos campos com texto que não vale (o inteiro inválido). */
  onInvalid: (pointer: string, invalid: boolean) => void;
};

const NO_STAGES: readonly StageOption[] = [];

/**
 * O formulário genérico de Atividade (8.4): percorre o schema do Tipo e desenha cada campo pelo
 * `widget` (explícito ou deduzido), na ordem e com o rótulo e a ajuda da anotação. O valor é a
 * Atividade inteira; cada campo troca só a própria parte.
 */
export function ActivityForm({ type, files, ...props }: SchemaFormProps & { type: string }) {
  const root = useMemo(() => activityNode(files, type), [files, type]);
  return <SchemaForm {...props} files={files} root={root} title={FORM_TITLE} />;
}

/**
 * O formulário pelo schema a partir de um nó raiz de objeto: o da Atividade (8.4) ou o das partes da
 * Unidade (8.7, `unitEditorNode`), em que cada parte é uma lista de primeiro nível.
 */
export function SchemaForm({
  root,
  title,
  files,
  value,
  onChange,
  savedValue,
  unitKey,
  mediaCatalog,
  uploadImage,
  reloadDraft,
  swipeItems,
  stages = NO_STAGES,
  busy,
  locked = false,
  fields,
  onInvalid,
}: SchemaFormProps & {
  root: SchemaNode;
  /** O título do formulário, que também recebe o foco da pendência sem campo. */
  title: string;
}) {
  // O valor mais novo, para o `avoid` das chaves pedidas depois de um `await`.
  const latest = useRef({ value, savedValue });
  useEffect(() => {
    latest.current = { value, savedValue };
  });
  // As chaves entregues que ainda não estão no formulário: duas ADICIONAR seguidas não recebem a
  // mesma. Saem daqui quando entram no valor (ou no gravado), e a conta não cresce sem fim.
  const issued = useRef(new Set<string>());
  // Mais chaves não salvas que o `avoid` aceita: ADICIONAR de item com chave fica desabilitado.
  const keysFull = useMemo(() => {
    const saved = collectKeys(files, root, savedValue);
    return [...collectKeys(files, root, value)].filter((key) => !saved.has(key)).length >= AVOID_MAX;
  }, [files, root, value, savedValue]);
  const focusWithin = useCallback(
    (pointer: string) => {
      for (const [at, node] of fields) {
        if (at === pointer || at.startsWith(`${pointer}/`)) {
          editorFocus.focus(node, at);
          return;
        }
      }
    },
    [fields],
  );

  const env = useMemo<EditorEnv>(
    () => ({
      files,
      placeholder: placeholderPattern(files),
      mediaCatalog,
      uploadImage,
      reloadDraft,
      swipeItems,
      stages,
      busy,
      locked,
      keysFull,
      focusWithin,
      reportInvalid: onInvalid,
      register(pointer, node) {
        if (node) fields.set(pointer, node);
        else fields.delete(pointer);
      },
      async requestKeys(prefix, count) {
        const saved = collectKeys(files, root, latest.current.savedValue);
        const inForm = collectKeys(files, root, latest.current.value);
        for (const key of issued.current) if (saved.has(key) || inForm.has(key)) issued.current.delete(key);
        const avoid = [...new Set([...inForm, ...issued.current])].filter((key) => !saved.has(key));
        if (avoid.length > AVOID_MAX) throw new Error('chaves não salvas demais para o avoid');
        const keys = await newKeys(unitKey, prefix, count, avoid);
        for (const key of keys) issued.current.add(key);
        return keys;
      },
    }),
    [
      files,
      mediaCatalog,
      uploadImage,
      reloadDraft,
      swipeItems,
      stages,
      busy,
      locked,
      fields,
      root,
      unitKey,
      keysFull,
      focusWithin,
      onInvalid,
    ],
  );

  return (
    <EditorContext.Provider value={env}>
      <View style={styles.form} testID="editor-form">
        <View ref={(node) => env.register('', node as Focusable | null)} tabIndex={-1} nativeID={fieldId('')}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
        </View>
        <ObjectFields node={root} value={value} onChange={onChange} pointer="" enclosing={[]} />
      </View>
    </EditorContext.Provider>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing[4] },
  title: { ...typography.item, color: color.ink },
});
