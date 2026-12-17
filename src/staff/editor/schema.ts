// O JSON Schema do conteúdo lido pelo formulário de Atividade do Painel (8.4,
// AD-6): os arquivos de `GET /admin/content/schema`, o `$ref` entre eles, as
// anotações `x-fluveny-editor` (rótulo, ordem, ajuda, `widget`, `refersTo`,
// `enumLabels`, `visibleWhen`, `itemWidget`) e as contas que o formulário faz
// sobre o valor da Atividade (pointer, condição de visibilidade, chaves). Sem
// React: as funções puras ficam aqui e são testadas sozinhas. Desde a 8.5, o
// `visibleWhen` de presença (`present`), o grupo exclusivo da raiz (`exclusive`)
// e a tolerância a anotação desconhecida (`tolerance.ts`). Desde a 8.7, as partes
// da Unidade com formulário (`unitEditor`), a regra do Badge (`ruleByType`, um
// `oneOf` discriminado por `type`) e o filtro `mediaKinds` do campo de mídia.
import knownWidgets from '../../api/editor-widgets.json';
import { warnUnknownAnnotation } from './tolerance';

export type JsonObject = Record<string, unknown>;

/** A anotação `x-fluveny-editor` de uma propriedade (README da API, seção `x-fluveny-editor`). */
export type EditorAnnotation = {
  label?: string;
  order?: number;
  help?: string;
  widget?: string;
  itemWidget?: string;
  refersTo?: string;
  enumLabels?: Readonly<Record<string, string>>;
  /** `in`: o campo de condição tem um dos valores; `present`: a chave dele está no objeto (8.5). */
  visibleWhen?: { field: string; in?: readonly string[]; present?: boolean };
  /** Só na raiz (`exclusiveGroup`, 8.5): os grupos de listas das quais só uma vale por vez. */
  exclusive?: readonly (readonly string[])[];
  /** `ruleByType` (8.7): o rótulo pt-BR de cada valor de `type` dos ramos do `oneOf`. */
  typeLabels?: Readonly<Record<string, string>>;
  /** `media` (8.7): os `kind` do catálogo que o seletor oferece (a arte do Badge: `["image"]`). */
  mediaKinds?: readonly string[];
};

/** Os `widget` do registro da API no sha do contrato (`editor-widgets.json`). */
const KNOWN_WIDGETS: ReadonlySet<string> = new Set(knownWidgets as string[]);

/** Os arquivos do schema, pelo caminho relativo a `content/schema` (`activities/choice.schema.json`…). */
export type SchemaFiles = Readonly<Record<string, unknown>>;

/** Um schema com o `$ref` resolvido: a propriedade por cima do alvo, e a anotação das duas. */
export type SchemaNode = {
  /** O schema do alvo com os campos da propriedade por cima (sem `$ref`). */
  schema: JsonObject;
  /** O arquivo do alvo: os `$ref` de dentro dele partem daqui. */
  file: string;
  /** O alvo é o texto do conteúdo (`x-fluveny-text`, o `text.schema.json`). */
  text: boolean;
  annotation: EditorAnnotation;
};

/** Uma propriedade de objeto, já resolvida. */
export type SchemaProperty = { name: string; node: SchemaNode; required: boolean };

export const TEXT_SCHEMA_FILE = 'text.schema.json';
const EDITOR = 'x-fluveny-editor';

export function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** O arquivo do schema do Tipo (`activities/<type>.schema.json`). */
export const activitySchemaFile = (type: string) => `activities/${type}.schema.json`;

function dirname(file: string): string {
  const slash = file.lastIndexOf('/');
  return slash < 0 ? '' : file.slice(0, slash + 1);
}

/** `../text.schema.json` a partir de `activities/choice.schema.json` → `text.schema.json`. */
function joinPath(base: string, relative: string): string {
  const parts: string[] = [];
  for (const part of (dirname(base) + relative).split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}

/** Os segmentos de um JSON Pointer (`/a/b~1c` → `['a', 'b/c']`). */
export function pointerSegments(pointer: string): string[] {
  if (!pointer) return [];
  return pointer
    .replace(/^\//, '')
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
}

/** O JSON Pointer dos segmentos. */
export function pointerOf(segments: readonly (string | number)[]): string {
  return segments.map((part) => `/${String(part).replace(/~/g, '~0').replace(/\//g, '~1')}`).join('');
}

/** O ponteiro filho. */
export const childPointer = (pointer: string, part: string | number) => pointer + pointerOf([part]);

/** O `id` do campo do formulário (o `nativeID`, que vira `id` no DOM) pelo JSON Pointer do valor. */
export const fieldId = (pointer: string) => `editor-field${pointer}`;

/** O schema que o `$ref` aponta, a partir do arquivo `base`. */
export function lookup(files: SchemaFiles, base: string, ref: string): { file: string; schema: JsonObject } {
  const hash = ref.indexOf('#');
  const filePart = hash < 0 ? ref : ref.slice(0, hash);
  const fragment = hash < 0 ? '' : ref.slice(hash + 1);
  const file = filePart ? joinPath(base, filePart) : base;
  let schema: unknown = files[file];
  for (const segment of pointerSegments(fragment)) schema = isObject(schema) ? schema[segment] : undefined;
  if (!isObject(schema)) throw new Error(`$ref ${ref} (de ${base}) não encontrado no schema`);
  return { file, schema };
}

/** Resolve o `$ref` (em cadeia) e junta a anotação: a da propriedade vence a do alvo. */
export function resolveNode(files: SchemaFiles, file: string, raw: unknown): SchemaNode {
  let schema: JsonObject = isObject(raw) ? raw : {};
  let at = file;
  const layers: JsonObject[] = [];
  for (let depth = 0; typeof schema.$ref === 'string'; depth += 1) {
    if (depth > 20) throw new Error(`$ref em ciclo a partir de ${file}`);
    layers.push(schema);
    const target = lookup(files, at, schema.$ref);
    at = target.file;
    schema = target.schema;
  }
  let merged: JsonObject = { ...schema };
  let annotation: EditorAnnotation = isObject(schema[EDITOR]) ? { ...(schema[EDITOR] as EditorAnnotation) } : {};
  for (const layer of layers.reverse()) {
    const { $ref: _ref, ...rest } = layer;
    merged = { ...merged, ...rest };
    if (isObject(layer[EDITOR])) annotation = { ...annotation, ...(layer[EDITOR] as EditorAnnotation) };
  }
  delete merged.$ref;
  return { schema: merged, file: at, text: merged['x-fluveny-text'] === true, annotation };
}

/** O arquivo do schema da Unidade (as Expressões Úteis e os Badges, 8.7). */
export const UNIT_SCHEMA_FILE = 'unit.schema.json';

/** As partes da Unidade que a página das Expressões e dos Badges edita e grava (8.7). */
export const UNIT_EDITOR_PARTS = ['usefulExpressions', 'badges'] as const;

/**
 * A raiz do formulário da Unidade (8.7): um objeto só com as partes de `unitEditor` (`usefulExpressions`
 * e `badges`) do `unit.schema.json`, cada uma uma lista de primeiro nível, na ordem da anotação. Lança
 * sem o arquivo, com uma parte que o schema não tem ou que não resolve (com o item da lista): o
 * formulário fica indisponível, nunca com a parte de fora em silêncio.
 */
export function unitEditorNode(files: SchemaFiles, parts: readonly string[]): SchemaNode {
  const unit = files[UNIT_SCHEMA_FILE];
  if (!isObject(unit)) throw new Error('schema da Unidade ausente');
  const all = isObject(unit.properties) ? unit.properties : {};
  const properties: JsonObject = {};
  for (const part of parts) {
    if (!(part in all)) throw new Error(`a parte ${part} não está no schema da Unidade`);
    const node = resolveNode(files, UNIT_SCHEMA_FILE, all[part]);
    if (node.schema.items !== undefined) itemNodeOf(files, node);
    properties[part] = all[part];
  }
  return {
    schema: { type: 'object', properties, required: Object.keys(properties) },
    file: UNIT_SCHEMA_FILE,
    text: false,
    annotation: {},
  };
}

/**
 * A raiz do formulário da Unidade só quando `unitEditor` é exatamente `usefulExpressions` e `badges` e as
 * duas resolvem no `unit.schema.json`; senão `null`, e a página fica sem formulário e sem SALVAR (a
 * gravação manda as duas listas: uma que o formulário não carregou seria apagada).
 */
export function unitEditorRoot(files: SchemaFiles, parts: unknown): SchemaNode | null {
  if (!Array.isArray(parts) || parts.length !== UNIT_EDITOR_PARTS.length) return null;
  if (!UNIT_EDITOR_PARTS.every((part) => parts.includes(part))) return null;
  try {
    return unitEditorNode(files, parts as string[]);
  } catch {
    return null;
  }
}

/** O nó da raiz do schema do Tipo. */
export function activityNode(files: SchemaFiles, type: string): SchemaNode {
  const file = activitySchemaFile(type);
  if (!isObject(files[file])) throw new Error(`schema do Tipo ${type} ausente`);
  return resolveNode(files, file, files[file]);
}

/** As propriedades do objeto, pela `order` da anotação (sem ela, no fim, na ordem do schema). */
export function propertiesOf(files: SchemaFiles, node: SchemaNode): SchemaProperty[] {
  const properties = isObject(node.schema.properties) ? node.schema.properties : {};
  const required = Array.isArray(node.schema.required) ? (node.schema.required as unknown[]) : [];
  return Object.entries(properties)
    .map(([name, raw], index) => ({
      name,
      node: resolveNode(files, node.file, raw),
      required: required.includes(name),
      index,
    }))
    .sort((a, b) => (a.node.annotation.order ?? 1e6 + a.index) - (b.node.annotation.order ?? 1e6 + b.index))
    .map(({ name, node: child, required: isRequired }) => ({ name, node: child, required: isRequired }));
}

/** O nó de cada item da lista; o `itemWidget` da lista vira o `widget` do item. */
export function itemNodeOf(files: SchemaFiles, list: SchemaNode): SchemaNode {
  const item = resolveNode(files, list.file, list.schema.items);
  const itemWidget = list.annotation.itemWidget;
  return itemWidget ? { ...item, annotation: { ...item.annotation, widget: itemWidget } } : item;
}

/** O `widget` do campo: o da anotação, ou o deduzido do schema. `boolean` e `string` são deduções sem nome no registro. */
export function widgetOf(node: SchemaNode): string {
  const explicit = node.annotation.widget;
  // A raiz do texto declara `contentText`; o `textarea` da propriedade vence (o texto em várias linhas).
  // Um `widget` que o Painel não conhece (a API à frente) cai na dedução, com um aviso no Sentry.
  if (typeof explicit === 'string' && explicit) {
    if (KNOWN_WIDGETS.has(explicit)) return explicit;
    warnUnknownAnnotation('widget', explicit);
  } else if (explicit !== undefined) {
    warnUnknownAnnotation('widget', JSON.stringify(explicit) ?? typeof explicit);
  }
  if (node.text) return 'contentText';
  const schema = node.schema;
  if ('const' in schema) return 'hidden';
  if (Array.isArray(schema.enum)) return 'enum';
  switch (schema.type) {
    case 'integer':
      return 'integer';
    case 'boolean':
      return 'boolean';
    case 'array':
      return 'list';
    case 'object':
      return 'object';
    case 'string':
      return 'string';
    default:
      return 'unknown';
  }
}

/** O `widget` é um objeto de campos: `object`, ou o `exclusiveGroup` (o objeto com a escolha da forma). */
export const isObjectWidget = (widget: string) => widget === 'object' || widget === 'exclusiveGroup';

/** Um ramo do `oneOf` da regra (`ruleByType`, 8.7): o objeto e os valores de `type` dele. */
export type RuleBranch = { node: SchemaNode; types: string[] };

/**
 * Os ramos do `oneOf` de um `ruleByType`, cada um com os valores do `type` dele (`const` ou `enum`), na
 * ordem do schema. Ramo sem `type` discriminante, ou que não resolve, fica de fora; valor de `type`
 * já visto num ramo anterior também.
 */
export function ruleBranches(files: SchemaFiles, node: SchemaNode): RuleBranch[] {
  const options = Array.isArray(node.schema.oneOf) ? node.schema.oneOf : [];
  const seen = new Set<string>();
  const branches: RuleBranch[] = [];
  for (const option of options) {
    let branch: SchemaNode;
    let type: JsonObject;
    try {
      branch = resolveNode(files, node.file, option);
      const properties = isObject(branch.schema.properties) ? branch.schema.properties : {};
      type = resolveNode(files, branch.file, properties.type).schema;
    } catch {
      continue;
    }
    const values = 'const' in type ? [type.const] : Array.isArray(type.enum) ? type.enum : [];
    const types = values.filter((value): value is string => typeof value === 'string' && !seen.has(value));
    if (types.length === 0) continue;
    for (const value of types) seen.add(value);
    branches.push({ node: branch, types });
  }
  return branches;
}

/** O ramo do valor da regra, pelo `type` dele; `null` sem ramo (valor ausente, sem `type` ou desconhecido). */
export function branchOf(branches: readonly RuleBranch[], value: unknown): RuleBranch | null {
  const type = isObject(value) ? value.type : undefined;
  return typeof type === 'string' ? (branches.find((branch) => branch.types.includes(type)) ?? null) : null;
}

/** Um objeto que envolve o campo, do mais externo ao mais interno: o nó e o valor atual. */
export type Enclosing = { node: SchemaNode; value: unknown };

/** `../responses` → sobe 1 objeto, nome `responses`. */
function relativeName(path: string): { ups: number; name: string } {
  let ups = 0;
  let rest = path;
  while (rest.startsWith('../')) {
    ups += 1;
    rest = rest.slice(3);
  }
  return { ups, name: rest };
}

/** O objeto apontado (`..` sobe um objeto; a lista entre eles não conta) e a propriedade. */
function relativeTarget(
  files: SchemaFiles,
  enclosing: readonly Enclosing[],
  path: string,
): { property: SchemaProperty; value: unknown } | null {
  const { ups, name } = relativeName(path);
  const owner = enclosing[enclosing.length - 1 - ups];
  if (!owner) return null;
  const property = propertiesOf(files, owner.node).find((entry) => entry.name === name);
  if (!property) return null;
  return { property, value: isObject(owner.value) ? owner.value[name] : undefined };
}

/**
 * Se o campo aparece (`visibleWhen`): com `in`, o campo de condição tem um dos valores; ausente, vale
 * o primeiro valor do `enum` dele (o `variant` ausente da Escolha é `vocab`). Com `present`, a chave
 * do campo de condição está no objeto (qualquer valor, inclusive lista vazia). Condição de outra
 * forma (a API à frente) conta como visível, com um aviso no Sentry.
 */
export function isVisible(files: SchemaFiles, node: SchemaNode, enclosing: readonly Enclosing[]): boolean {
  const condition: unknown = node.annotation.visibleWhen;
  if (condition === undefined) return true;
  const shape = isObject(condition) ? Object.keys(condition).sort().join(',') : typeof condition;
  if (!isObject(condition) || typeof condition.field !== 'string') {
    warnUnknownAnnotation('visibleWhen', shape);
    return true;
  }
  const { in: values, present } = condition;
  if (Array.isArray(values) && present === undefined) {
    const target = relativeTarget(files, enclosing, condition.field);
    if (!target) return true;
    const options = target.property.node.schema.enum;
    const value = target.value ?? (Array.isArray(options) ? options[0] : undefined);
    return values.map(String).includes(String(value));
  }
  if (present === true && values === undefined) {
    const target = relativeTarget(files, enclosing, condition.field);
    return !target || target.value !== undefined;
  }
  warnUnknownAnnotation('visibleWhen', shape);
  return true;
}

/**
 * Os grupos exclusivos do objeto (`exclusive` da raiz), só com listas que ele tem. A parte malformada
 * (não lista, nome que não é propriedade, propriedade já de um grupo anterior, grupo com menos de
 * duas) é ignorada, com um aviso no Sentry.
 */
export function exclusiveGroups(files: SchemaFiles, node: SchemaNode): string[][] {
  const groups: unknown = node.annotation.exclusive;
  if (groups === undefined) return [];
  const malformed = () => warnUnknownAnnotation('exclusive', JSON.stringify(groups) ?? typeof groups);
  if (!Array.isArray(groups)) {
    malformed();
    return [];
  }
  const names = new Set(propertiesOf(files, node).map((entry) => entry.name));
  const claimed = new Set<string>();
  const valid: string[][] = [];
  for (const group of groups) {
    if (!Array.isArray(group)) {
      malformed();
      continue;
    }
    const kept = group.filter(
      (name): name is string => typeof name === 'string' && names.has(name) && !claimed.has(name),
    );
    if (kept.length !== group.length || kept.length < 2) malformed();
    if (kept.length < 2) continue;
    for (const name of kept) claimed.add(name);
    valid.push(kept);
  }
  return valid;
}

/** A assinatura de um grupo exclusivo (a chave estável do estado da forma escolhida). */
export const groupSignature = (group: readonly string[]) => group.join('|');

/** A forma do grupo que o valor tem: a primeira propriedade do grupo presente no objeto. */
export function presentShape(group: readonly string[], value: unknown): string | undefined {
  return isObject(value) ? group.find((name) => value[name] !== undefined) : undefined;
}

/**
 * O valor com a forma `shape` do grupo: as outras propriedades do grupo saem do JSON, junto com os
 * campos que só aparecem com elas (`visibleWhen` de presença, a `signature` da Leitura).
 */
export function withShape(
  files: SchemaFiles,
  node: SchemaNode,
  value: unknown,
  group: readonly string[],
  shape: string,
): JsonObject {
  const removed = new Set(group.filter((name) => name !== shape));
  const next: JsonObject = isObject(value) ? { ...value } : {};
  for (const name of removed) delete next[name];
  // Os campos cuja condição (`present` ou `in`) olha uma lista tirada e deixou de valer saem junto.
  for (const property of propertiesOf(files, node)) {
    const condition: unknown = property.node.annotation.visibleWhen;
    if (!isObject(condition) || typeof condition.field !== 'string' || !removed.has(condition.field)) continue;
    if (!isVisible(files, property.node, [{ node, value: next }])) delete next[property.name];
  }
  return next;
}

/** A propriedade `generatedKey` de um item de lista (a chave dele), ou `null`. */
export function keyPropertyOf(files: SchemaFiles, item: SchemaNode): string | null {
  if (!isObjectWidget(widgetOf(item))) return null;
  return propertiesOf(files, item).find((entry) => widgetOf(entry.node) === 'generatedKey')?.name ?? null;
}

/** As opções do `keyRef`: a chave e o texto (a primeira propriedade de texto) de cada item da lista apontada. */
export function keyRefOptions(
  files: SchemaFiles,
  node: SchemaNode,
  enclosing: readonly Enclosing[],
): { key: string; text: unknown }[] {
  const refersTo = node.annotation.refersTo;
  if (!refersTo) return [];
  const target = relativeTarget(files, enclosing, refersTo);
  if (!target || !Array.isArray(target.value)) return [];
  const item = itemNodeOf(files, target.property.node);
  const keyProperty = keyPropertyOf(files, item);
  if (!keyProperty) return [];
  const textProperty = propertiesOf(files, item).find((entry) => {
    const widget = widgetOf(entry.node);
    return widget === 'contentText' || widget === 'textarea' || widget === 'string';
  })?.name;
  return target.value
    .filter(isObject)
    .filter((entry) => typeof entry[keyProperty] === 'string' && entry[keyProperty])
    .map((entry) => ({ key: entry[keyProperty] as string, text: textProperty ? entry[textProperty] : undefined }));
}

/**
 * Os valores da mesma propriedade nos outros itens da lista do campo (`/items/0/swipeItemKey` → o
 * `swipeItemKey` de `/items/1`, `/items/2`…), lidos do valor da Atividade (o objeto mais externo).
 * Fora de um item de lista, nenhum.
 */
export function siblingValues(enclosing: readonly Enclosing[], pointer: string): unknown[] {
  const segments = pointerSegments(pointer);
  if (segments.length < 3 || !enclosing[0]) return [];
  const name = segments[segments.length - 1]!;
  const index = segments[segments.length - 2]!;
  if (!/^\d+$/.test(index)) return [];
  let list: unknown = enclosing[0].value;
  for (const segment of segments.slice(0, -2)) {
    list = Array.isArray(list) ? list[Number(segment)] : isObject(list) ? list[segment] : undefined;
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((entry, position) => position !== Number(index) && isObject(entry))
    .map((entry) => (entry as JsonObject)[name]);
}

/** O prefixo da chave nova pelo nome da propriedade (`optionKey` → `option`, `sentenceKey` → `sentence`). */
export function keyPrefix(property: string): string {
  const base = property
    .replace(/Key$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  return (base || 'item').slice(0, 24);
}

/** As chaves geradas (`generatedKey`) que o valor tem, em qualquer profundidade. */
export function collectKeys(files: SchemaFiles, node: SchemaNode, value: unknown, into: Set<string> = new Set()) {
  const widget = widgetOf(node);
  if (widget === 'generatedKey') {
    if (typeof value === 'string' && value) into.add(value);
  } else if (widget === 'list' && Array.isArray(value)) {
    const item = itemNodeOf(files, node);
    for (const entry of value) collectKeys(files, item, entry, into);
  } else if (widget === 'ruleByType' && isObject(value)) {
    const branch = branchOf(ruleBranches(files, node), value);
    if (branch) collectKeys(files, branch.node, value, into);
  } else if ((isObjectWidget(widget) || node.schema.type === 'object') && isObject(value)) {
    for (const property of propertiesOf(files, node)) collectKeys(files, property.node, value[property.name], into);
  }
  return into;
}

/**
 * O valor para gravar: sem os campos escondidos pelo `visibleWhen` (o valor escondido sai do JSON),
 * em qualquer profundidade. Propriedades fora do schema ficam como estão.
 */
export function cleanForSave(
  files: SchemaFiles,
  node: SchemaNode,
  value: unknown,
  enclosing: readonly Enclosing[] = [],
): unknown {
  const widget = widgetOf(node);
  // As formas de pronome todas vazias (FORMAS DE PRONOME num campo vazio): o campo sai do JSON.
  if (
    node.text &&
    isObject(value) &&
    ['he', 'she', 'they'].every((form) => value[form] === undefined || value[form] === '')
  ) {
    return undefined;
  }
  if (widget === 'list' && Array.isArray(value)) {
    const item = itemNodeOf(files, node);
    // O texto esvaziado guarda a posição (`''`); outro item vazio (o inteiro apagado) sai da lista.
    const blank = item.text || ['string', 'textarea'].includes(widgetOf(item)) ? '' : undefined;
    return value
      .map((entry) => cleanForSave(files, item, entry, enclosing) ?? blank)
      .filter((entry) => entry !== undefined);
  }
  // A regra do Badge (8.7): limpa pelo ramo do `type` escolhido; sem ramo, fica como está.
  if (widget === 'ruleByType' && isObject(value)) {
    const branch = branchOf(ruleBranches(files, node), value);
    return branch ? cleanForSave(files, branch.node, value, enclosing) : value;
  }
  if ((isObjectWidget(widget) || node.schema.type === 'object') && isObject(value) && !node.text) {
    const inside = [...enclosing, { node, value }];
    const next: JsonObject = { ...value };
    for (const property of propertiesOf(files, node)) {
      if (!(property.name in next)) continue;
      const cleaned = isVisible(files, property.node, inside)
        ? cleanForSave(files, property.node, next[property.name], inside)
        : undefined;
      if (cleaned === undefined) delete next[property.name];
      else next[property.name] = cleaned;
    }
    return next;
  }
  return value;
}

/** O valor com a propriedade trocada; `undefined` ou `''` tira a propriedade (o campo vazio sai do JSON, sem `""`). */
export function withProperty(target: unknown, name: string, next: unknown): JsonObject {
  const copy: JsonObject = isObject(target) ? { ...target } : {};
  if (next === undefined || next === '') delete copy[name];
  else copy[name] = next;
  return copy;
}

/** Igualdade de JSON (a ordem das chaves não conta). */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => jsonEqual(x, b[i]));
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => key in b && jsonEqual(a[key], b[key]));
  }
  return false;
}

/** A gramática de placeholder do texto (`x-fluveny-placeholder` do `text.schema.json`), ou `null`. */
export function placeholderPattern(files: SchemaFiles): RegExp | null {
  const text = files[TEXT_SCHEMA_FILE];
  const source = isObject(text) ? text['x-fluveny-placeholder'] : undefined;
  if (typeof source !== 'string') return null;
  try {
    return new RegExp(source);
  } catch {
    return null;
  }
}

/** Os `{...}` do texto fora da gramática (`{foo}`), sem repetir. */
export function badPlaceholders(text: string, pattern: RegExp | null): string[] {
  if (!pattern) return [];
  const bad: string[] = [];
  for (const match of text.matchAll(/\{([^{}]*)\}/g)) {
    if (!pattern.test(match[1]!) && !bad.includes(match[0])) bad.push(match[0]);
  }
  return bad;
}

/** Uma pendência do rascunho com o ponteiro relativo à Atividade (`/items/0/justification`). */
export type ActivityProblem = { pointer: string; message: string; rule: string };

/**
 * As pendências de uma Atividade, entre as do rascunho inteiro. A API valida o pacote: a Atividade
 * fica no arquivo do Estágio, no ponteiro `/activities/<posição>`; vale também o arquivo próprio
 * da Atividade (`.../activities/<activityKey>.json`), com o ponteiro já relativo.
 */
export function activityProblems(
  problems: readonly { file: string; pointer: string; message: string; rule: string }[],
  where: { stageKey: string; index: number; activityKey: string },
): ActivityProblem[] {
  const stageFile = `/stages/${where.stageKey}.json`;
  const ownFile = `/activities/${where.activityKey}.json`;
  const prefix = `/activities/${where.index}`;
  const found: ActivityProblem[] = [];
  for (const problem of problems) {
    let pointer: string | null = null;
    if (problem.file.endsWith(ownFile)) pointer = problem.pointer;
    else if (
      problem.file.endsWith(stageFile) &&
      (problem.pointer === prefix || problem.pointer.startsWith(`${prefix}/`))
    ) {
      pointer = problem.pointer.slice(prefix.length);
    }
    if (pointer !== null) found.push({ pointer, message: problem.message, rule: problem.rule });
  }
  return found;
}

/** O rótulo pt-BR do campo da pendência da Atividade; `null` sem campo ou com o schema que não resolve. */
export function fieldLabelAt(files: SchemaFiles, type: string, pointer: string): string | null {
  try {
    return pointerLabel(files, activityNode(files, type), pointer);
  } catch {
    return null;
  }
}

/**
 * O rótulo pt-BR do campo do ponteiro, como o formulário o mostra ("Itens 1 › Justificativa"),
 * para o leitor de tela; `null` quando o ponteiro não leva a campo (`''` ou fora do schema). Com o
 * `value` do formulário, a regra do Badge (`ruleByType`) desce pelo ramo do `type` atual; sem valor
 * (ou sem ramo), pelo primeiro ramo.
 */
export function pointerLabel(files: SchemaFiles, root: SchemaNode, pointer: string, value?: unknown): string | null {
  const parts: string[] = [];
  let node = root;
  let current: unknown = value;
  for (const segment of pointerSegments(pointer)) {
    const inside = Array.isArray(current) || isObject(current) ? (current as JsonObject)[segment] : undefined;
    if (widgetOf(node) === 'list' && /^\d+$/.test(segment)) {
      node = itemNodeOf(files, node);
      parts.push(`${parts.pop() ?? ''} ${Number(segment) + 1}`.trim());
    } else if (node.text && ['he', 'she', 'they'].includes(segment)) {
      parts.push(`${parts.pop() ?? ''} (${segment})`.trim());
    } else if (widgetOf(node) === 'ruleByType') {
      const branches = ruleBranches(files, node);
      const branch = branchOf(branches, current) ?? branches[0];
      const property = branch ? propertiesOf(files, branch.node).find((entry) => entry.name === segment) : undefined;
      if (!property) return null;
      node = property.node;
      parts.push(property.node.annotation.label ?? segment);
    } else {
      const property = propertiesOf(files, node).find((entry) => entry.name === segment);
      if (!property) return null;
      node = property.node;
      parts.push(property.node.annotation.label ?? segment);
    }
    current = inside;
  }
  return parts.length ? parts.join(' › ') : null;
}

/** Uma pendência da parte Unidade (8.7) com o ponteiro no `unit.json` (`/badges/0/rule/stageKey`). */
export type UnitProblem = ActivityProblem;

/**
 * As pendências das partes da Unidade com formulário (`unitEditor`), entre as do rascunho inteiro: as do
 * arquivo `units/<unitKey>/unit.json` cujo ponteiro é a parte ou está dentro dela.
 */
export function unitContentProblems(
  problems: readonly { file: string; pointer: string; message: string; rule: string }[],
  unitKey: string,
  parts: readonly string[],
): UnitProblem[] {
  const file = `units/${unitKey}/unit.json`;
  return problems
    .filter((problem) => problem.file === file || problem.file.endsWith(`/${file}`))
    .filter((problem) => {
      const [first] = pointerSegments(problem.pointer);
      return first !== undefined && parts.includes(first);
    })
    .map((problem) => ({ pointer: problem.pointer, message: problem.message, rule: problem.rule }));
}
