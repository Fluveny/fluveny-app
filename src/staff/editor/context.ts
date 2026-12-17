// O que os campos do formulário de Atividade (8.4) recebem: as props comuns de
// cada componente do registro (`widgets.ts`) e o ambiente do formulário
// (schema, catálogo de mídia, itens dos Swipes, Estágios da Unidade, chaves
// novas, registro dos campos para o foco). Desde a 8.7, o mesmo formulário
// monta as Expressões Úteis e os Badges da Unidade.
import { createContext, useContext } from 'react';

import type { Focusable } from '../ConfirmDialog';
import type { MediaEntry } from '../contentDrafts';
import type { Enclosing, SchemaFiles, SchemaNode } from './schema';

/** A troca do valor do campo, sempre sobre o valor mais novo (as chaves novas chegam depois de um `await`). */
export type FieldUpdate = (update: (previous: unknown) => unknown) => void;

/** As props de todo componente do registro. */
export type FieldProps = {
  node: SchemaNode;
  /** O valor atual do campo (`undefined`: ausente no JSON). */
  value: unknown;
  onChange: FieldUpdate;
  /** O JSON Pointer do valor na Atividade (`/items/0/justification`). */
  pointer: string;
  /** O rótulo pt-BR da anotação (ou o do item da lista: "Itens 1"). */
  label: string;
  required: boolean;
  /** Os objetos em volta do campo, do mais externo ao mais interno (o `..` do `visibleWhen` e do `refersTo`). */
  enclosing: readonly Enclosing[];
  /**
   * Troca outra propriedade do objeto em volta (o `alt` irmão que o envio de imagem preenche, 8.6);
   * ausente fora de um objeto.
   */
  setSibling?: (name: string, update: (previous: unknown) => unknown) => void;
};

/** Um cartão de Swipe do rascunho: a Variável (`itemKey`) e o `label` em texto simples. */
export type SwipeItem = { key: string; label: string };

/** Um Estágio da Unidade no rascunho (`stageRef`, 8.7): a chave e o título em texto simples. */
export type StageOption = { key: string; title: string };

export type EditorEnv = {
  files: SchemaFiles;
  /** A gramática dos placeholders (`x-fluveny-placeholder`). */
  placeholder: RegExp | null;
  /** O catálogo de mídia inteiro do rascunho (`catalog`, 8.6): `bundled` e `remote`, pela chave. */
  mediaCatalog: Readonly<Record<string, MediaEntry>>;
  /**
   * Envia uma imagem ao catálogo do rascunho (8.6) com a revisão da Unidade e devolve o `mediaKey`
   * novo; rejeita com o erro da API (`409 DRAFT_CONFLICT`, 422, 503, rede).
   */
  uploadImage: (file: Blob, fileName: string, alt: string, prefix: string) => Promise<string>;
  /** Relê o rascunho (depois do `409` do envio, para a revisão nova da Unidade); rejeita na falha. */
  reloadDraft: () => Promise<void>;
  /** Os itens dos Swipes da Unidade no rascunho (`swipeItemRef`, 8.5): o `itemKey` e o texto do cartão. */
  swipeItems: readonly SwipeItem[];
  /** Os Estágios da Unidade no rascunho, na ordem (`stageRef`, 8.7). */
  stages: readonly StageOption[];
  /** Guarda o nó focável do campo pelo ponteiro (`null` tira), para a pendência levar o foco a ele. */
  register: (pointer: string, node: Focusable | null) => void;
  /** Chaves novas para itens novos (`POST .../keys`), fora das que o formulário ainda não gravou. */
  requestKeys: (prefix: string, count: number) => Promise<string[]>;
  /** Gravando: os campos ficam como estão, mas as ações de lista travam. */
  busy: boolean;
  /** A Atividade está em conflito (a faixa RECARREGAR): o envio de imagem fica travado. */
  locked: boolean;
  /** O campo diz se o texto dele não vale (o inteiro inválido): com algum, SALVAR não envia. */
  reportInvalid: (pointer: string, invalid: boolean) => void;
  /** Chaves não salvas demais para o `avoid` (200): ADICIONAR de item com chave fica desabilitado. */
  keysFull: boolean;
  /** Leva o foco ao primeiro campo registrado no ponteiro ou dentro dele (o item novo da lista). */
  focusWithin: (pointer: string) => void;
};

export const EditorContext = createContext<EditorEnv | null>(null);

export function useEditor(): EditorEnv {
  const env = useContext(EditorContext);
  if (!env) throw new Error('campo do editor fora do SchemaForm');
  return env;
}

/** O `testID` do campo pelo ponteiro (`/items/0/justification` → `editor-items-0-justification`). */
export const fieldTestId = (pointer: string) => `editor${pointer.replace(/\//g, '-') || '-root'}`;
