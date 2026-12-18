// O rascunho do editor de conteúdo no Painel (8.2, AD-4): as Unidades com
// rascunho, o rascunho de uma Unidade e as escritas de Unidade e Estágio. Toda
// escrita manda a `revision` lida; a API responde `409 DRAFT_CONFLICT` se outra
// pessoa gravou antes. As consultas ficam sob `['staff', 'content', 'drafts']`:
// saem do cache com a equipe (`forgetStaff`) e são relidas depois de cada escrita.
import { useQuery, type QueryClient } from '@tanstack/react-query';

import {
  ApiError,
  deleteAt,
  get,
  getAt,
  post,
  postAt,
  postEmptyAt,
  postMultipart,
  postNoContentAt,
  putAt,
  type GetData,
  type PostBody,
  type PostData,
} from '../api/client';
import { useMeta, type Meta } from '../api/meta';
import { isAtMost } from '../api/semver';
import { renderPlain, type ContentText } from '../renderer';

export const DRAFTS_PATH = '/api/v1/admin/content/drafts';
export const DRAFT_PATH = '/api/v1/admin/content/drafts/{unitKey}';
export const DRAFT_UNIT_PATH = '/api/v1/admin/content/drafts/{unitKey}/unit';
export const DRAFT_STAGES_PATH = '/api/v1/admin/content/drafts/{unitKey}/stages';
export const DRAFT_STAGE_PATH = '/api/v1/admin/content/drafts/{unitKey}/stages/{stageKey}';
export const DRAFT_STAGE_ORDER_PATH = '/api/v1/admin/content/drafts/{unitKey}/stage-order';
export const DRAFT_ACTIVITIES_PATH = '/api/v1/admin/content/drafts/{unitKey}/stages/{stageKey}/activities';
export const DRAFT_ACTIVITY_PATH = '/api/v1/admin/content/drafts/{unitKey}/stages/{stageKey}/activities/{activityKey}';
export const DRAFT_ACTIVITY_ORDER_PATH = '/api/v1/admin/content/drafts/{unitKey}/stages/{stageKey}/activity-order';
/** A gravação da Atividade inteira (8.1), usada pelo formulário da 8.4. */
export const DRAFT_ACTIVITY_SAVE_PATH = '/api/v1/admin/content/drafts/{unitKey}/activities/{activityKey}';
export const DRAFT_KEYS_PATH = '/api/v1/admin/content/drafts/{unitKey}/keys';
export const CONTENT_SCHEMA_PATH = '/api/v1/admin/content/schema';
/** As Expressões Úteis e os Badges da Unidade (8.7), gravados juntos com a revisão da Unidade. */
export const DRAFT_UNIT_CONTENT_PATH = '/api/v1/admin/content/drafts/{unitKey}/unit-content';
/** O envio de imagem do rascunho (8.6), em `multipart`. */
export const DRAFT_MEDIA_PATH = '/api/v1/admin/content/drafts/{unitKey}/media';

/** As versões da Unidade (8.9): gerar, listar, aprovar e publicar em homologação. */
export const DRAFT_VERSIONS_PATH = '/api/v1/admin/content/drafts/{unitKey}/versions';
export const DRAFT_VERSION_APPROVE_PATH = '/api/v1/admin/content/drafts/{unitKey}/versions/{versionId}/approve';
export const DRAFT_VERSION_PUBLISH_PATH = '/api/v1/admin/content/drafts/{unitKey}/versions/{versionId}/publish';

/** As Unidades com rascunho; o prefixo também cobre o rascunho de cada Unidade. */
export const DRAFTS_QUERY_KEY = ['staff', 'content', 'drafts'] as const;
/** O rascunho remontado de uma Unidade. */
export const draftQueryKey = (unitKey: string) => [...DRAFTS_QUERY_KEY, unitKey] as const;
/** As versões de uma Unidade (8.9), fora do prefixo dos rascunhos: só a página Versões as relê. */
export const draftVersionsQueryKey = (unitKey: string) => ['staff', 'content', 'versions', unitKey] as const;
/** O schema do editor (8.4): lido uma vez por sessão do Painel. Fora do prefixo dos rascunhos, que as escritas relêem. */
export const EDITOR_SCHEMA_QUERY_KEY = ['staff', 'content', 'schema'] as const;

/** A geração da versão achou pendência: a lista vem em `problems` do erro (8.9). */
export const DRAFT_HAS_PROBLEMS = 'DRAFT_HAS_PROBLEMS';
/** Aprovar ou publicar sem a marca de Aprovador de conteúdo (8.9). */
export const CONTENT_APPROVER_REQUIRED = 'CONTENT_APPROVER_REQUIRED';
/** Publicar versão sem aprovação (8.9). */
export const VERSION_NOT_APPROVED = 'VERSION_NOT_APPROVED';

/** Com o editor desligado (produção), a API responde `404` com este `code`. */
export const DRAFTS_DISABLED = 'DRAFTS_DISABLED';
/** Outra pessoa gravou a mesma parte do rascunho antes. */
export const DRAFT_CONFLICT = 'DRAFT_CONFLICT';

export type DraftSummary = GetData<typeof DRAFTS_PATH>[number];
export type UnitDraft = GetData<typeof DRAFT_PATH>;
export type StageDraft = UnitDraft['stages'][number];
export type ActivityDraft = StageDraft['activities'][number];
export type DraftProblem = UnitDraft['problems'][number];
export type NewUnit = PostBody<typeof DRAFTS_PATH>;
export type NewStage = PostBody<typeof DRAFT_STAGES_PATH>;
export type EditorSchema = GetData<typeof CONTENT_SCHEMA_PATH>;
export type SavedActivity = Awaited<ReturnType<typeof saveActivity>>;
export type UploadedImage = PostData<typeof DRAFT_MEDIA_PATH>;
export type SavedUnitContent = Awaited<ReturnType<typeof saveUnitContent>>;
export type UnitVersionEntry = GetData<typeof DRAFT_VERSIONS_PATH>[number];
export type VersionApproval = NonNullable<UnitVersionEntry['approval']>;
export type GeneratedVersion = PostData<typeof DRAFT_VERSIONS_PATH>;

/** Quanto tempo a lista de rascunhos vale sem ser relida (30 min). */
export const DRAFTS_STALE_MS = 30 * 60 * 1000;

/** As Unidades com rascunho, pela `order`. `404 DRAFTS_DISABLED` esconde a área Conteúdo. */
export function useDrafts(enabled = true) {
  return useQuery({
    queryKey: DRAFTS_QUERY_KEY,
    queryFn: ({ signal }) => get(DRAFTS_PATH, { signal }),
    enabled,
    retry: false,
    // Lida uma vez por sessão do Painel: as escritas a invalidam, e trocar de área ou de foco não a relê.
    staleTime: DRAFTS_STALE_MS,
  });
}

/** O rascunho remontado da Unidade, com os Estágios, as Atividades e as pendências. */
export function useUnitDraft(unitKey: string) {
  return useQuery({
    queryKey: draftQueryKey(unitKey),
    queryFn: ({ signal }) => getAt(DRAFT_PATH, { unitKey }, { signal }),
    retry: false,
  });
}

/** Se o erro diz que o editor está desligado neste ambiente. */
export function isDraftsDisabled(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404 && error.code === DRAFTS_DISABLED;
}

/**
 * Se a área Conteúdo aparece: `false` só com o editor desligado (`404
 * DRAFTS_DISABLED`); com a lista lida ou outra falha (a página mostra o erro e
 * TENTAR DE NOVO), `true`; `undefined` enquanto a lista não chegou.
 */
export function contentAreaVisible(drafts: {
  data?: unknown;
  error: unknown;
  isError: boolean;
  isPending: boolean;
}): boolean | undefined {
  if (drafts.data !== undefined) return true;
  if (drafts.isError) return !isDraftsDisabled(drafts.error);
  return drafts.isPending ? undefined : true;
}

/** Relê a lista e os rascunhos: a escrita mudou a revisão, as pendências ou a contagem de Estágios. */
export function refreshDrafts(client: QueryClient) {
  return client.invalidateQueries({ queryKey: DRAFTS_QUERY_KEY });
}

/** Cria a Unidade vazia; rejeita com o `ApiError` (`409 UNIT_ORDER_TAKEN`, 400, rede). */
export function createUnit(unit: NewUnit): Promise<UnitDraft> {
  return post(DRAFTS_PATH, unit);
}

/** Troca o título e a posição da Unidade. */
export function saveUnit(unitKey: string, revision: number, title: string, order: number): Promise<UnitDraft> {
  return putAt(DRAFT_UNIT_PATH, { unitKey }, { revision, title, order });
}

/** Cria um Estágio vazio no fim da Unidade. */
export function createStage(unitKey: string, stage: NewStage) {
  return postAt(DRAFT_STAGES_PATH, { unitKey }, stage);
}

/** Troca o título e a frase de conclusão do Estágio; vazia tira a frase, ausente (`undefined`) a mantém. */
export function saveStage(
  unitKey: string,
  stageKey: string,
  revision: number,
  title: string,
  completion: string | undefined,
) {
  return putAt(
    DRAFT_STAGE_PATH,
    { unitKey, stageKey },
    completion === undefined ? { revision, title } : { revision, title, completion },
  );
}

/** Grava a nova ordem dos Estágios (a mesma lista de chaves, em outra ordem). */
export function reorderStages(unitKey: string, revision: number, stages: readonly string[]): Promise<UnitDraft> {
  return putAt(DRAFT_STAGE_ORDER_PATH, { unitKey }, { revision, stages: [...stages] });
}

/** Remove o Estágio e as Atividades dele, se a `revision` do Estágio é a gravada. */
export function removeStage(unitKey: string, stageKey: string, revision: number) {
  return deleteAt(DRAFT_STAGE_PATH, { unitKey, stageKey }, { revision });
}

/** Cria uma Atividade vazia do Tipo no fim do Estágio; rejeita com `422 UNSUPPORTED_ACTIVITY_TYPE`, 404, rede. */
export function createActivity(unitKey: string, stageKey: string, type: string) {
  return postAt(DRAFT_ACTIVITIES_PATH, { unitKey, stageKey }, { type });
}

/** Grava a nova ordem das Atividades do Estágio, com a revisão do Estágio. */
export function reorderActivities(unitKey: string, stageKey: string, revision: number, activities: readonly string[]) {
  return putAt(DRAFT_ACTIVITY_ORDER_PATH, { unitKey, stageKey }, { revision, activities: [...activities] });
}

/** Remove a Atividade do Estágio, se a `revision` da Atividade é a gravada. */
export function removeActivity(unitKey: string, stageKey: string, activityKey: string, revision: number) {
  return deleteAt(DRAFT_ACTIVITY_PATH, { unitKey, stageKey, activityKey }, { revision });
}

/** O schema do conteúdo com as anotações do editor, os Tipos com formulário e o registro de `widget` (cache de sessão). */
export function useEditorSchema() {
  return useQuery({
    queryKey: EDITOR_SCHEMA_QUERY_KEY,
    queryFn: ({ signal }) => get(CONTENT_SCHEMA_PATH, { signal }),
    retry: false,
    staleTime: Infinity,
  });
}

/**
 * Grava a Atividade inteira, se a `revision` é a gravada; a resposta traz a Atividade com a revisão
 * nova e as pendências do rascunho inteiro. Rejeita com `409 DRAFT_CONFLICT`, 422, 404, rede.
 */
export function saveActivity(unitKey: string, activityKey: string, revision: number, activity: unknown) {
  return putAt(DRAFT_ACTIVITY_SAVE_PATH, { unitKey, activityKey }, { revision, activity });
}

/**
 * Grava as Expressões Úteis e os Badges da Unidade (8.7), as duas listas inteiras (`[]` esvazia), se a
 * `revision` da Unidade é a gravada; a resposta traz a Unidade com a revisão nova e as pendências do
 * rascunho inteiro. Rejeita com `409 DRAFT_CONFLICT`, 400, 404, rede.
 */
export function saveUnitContent(
  unitKey: string,
  revision: number,
  usefulExpressions: readonly unknown[],
  badges: readonly unknown[],
) {
  return putAt(
    DRAFT_UNIT_CONTENT_PATH,
    { unitKey },
    { revision, usefulExpressions: [...usefulExpressions], badges: [...badges] },
  );
}

/** Põe a Unidade gravada (revisão, autor, `unit.json`) e as pendências novas no rascunho em cache, sem reler. */
export function storeSavedUnitContent(client: QueryClient, unitKey: string, saved: SavedUnitContent) {
  client.setQueryData<UnitDraft>(draftQueryKey(unitKey), (draft) =>
    draft
      ? {
          ...draft,
          unit: saved.unit.unit,
          revision: saved.unit.revision,
          updatedBy: saved.unit.updatedBy,
          updatedAt: saved.unit.updatedAt,
          problems: saved.problems,
        }
      : draft,
  );
}

// Versões do rascunho (8.9).

/** As versões da Unidade, da mais recente para a mais antiga, com autor, aprovação e a publicada. */
export function useDraftVersions(unitKey: string) {
  return useQuery({
    queryKey: draftVersionsQueryKey(unitKey),
    queryFn: ({ signal }) => getAt(DRAFT_VERSIONS_PATH, { unitKey }, { signal }),
    retry: false,
  });
}

/**
 * Gera a versão do rascunho lido (a revisão da Unidade e o `draftToken`). `created: false` é o mesmo
 * conteúdo de uma versão que já existe. Rejeita com `409 DRAFT_CONFLICT` (o rascunho mudou), `422
 * DRAFT_HAS_PROBLEMS` (a lista em `ApiError.problems`), 404, rede.
 */
export function generateVersion(unitKey: string, draft: Pick<UnitDraft, 'revision' | 'draftToken'>) {
  return postAt(DRAFT_VERSIONS_PATH, { unitKey }, { draftRevision: draft.revision, draftToken: draft.draftToken });
}

/** Aprova a versão; já aprovada, a aprovação existente. Rejeita com `403 CONTENT_APPROVER_REQUIRED`, 404, rede. */
export function approveVersion(unitKey: string, versionId: string): Promise<VersionApproval> {
  return postEmptyAt(DRAFT_VERSION_APPROVE_PATH, { unitKey, versionId });
}

/**
 * Publica a versão aprovada em homologação. Rejeita com `403 CONTENT_APPROVER_REQUIRED`, `409
 * VERSION_NOT_APPROVED`, `422 UNSUPPORTED_ACTIVITY_TYPE`/`INVALID_CONTENT`/`UNIT_KEY_MISMATCH`, 404, rede.
 */
export function publishVersion(unitKey: string, versionId: string): Promise<void> {
  return postNoContentAt(DRAFT_VERSION_PUBLISH_PATH, { unitKey, versionId });
}

/** Uma pendência da lista `problems` do erro (`422 DRAFT_HAS_PROBLEMS`); a malformada fica de fora. */
export function problemsOf(error: unknown): DraftProblem[] {
  if (!(error instanceof ApiError) || !error.problems) return [];
  return error.problems.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const problem = entry as Record<string, unknown>;
    if (typeof problem.message !== 'string') return [];
    return [
      {
        file: typeof problem.file === 'string' ? problem.file : '',
        pointer: typeof problem.pointer === 'string' ? problem.pointer : '',
        rule: typeof problem.rule === 'string' ? problem.rule : '',
        message: problem.message,
        ...(typeof problem.key === 'string' ? { key: problem.key } : {}),
      },
    ];
  });
}

/** `count` chaves novas `<prefix>-<sufixo>` para itens novos, fora de `avoid` (as chaves ainda não gravadas). */
export async function newKeys(unitKey: string, prefix: string, count: number, avoid: readonly string[]) {
  const body = avoid.length > 0 ? { prefix, count, avoid: [...avoid] } : { prefix, count };
  return (await postAt(DRAFT_KEYS_PATH, { unitKey }, body)).keys;
}

/**
 * Põe a Atividade gravada e as pendências novas no rascunho em cache, sem reler: a resposta da
 * gravação já é o estado do servidor.
 */
export function storeSavedActivity(client: QueryClient, unitKey: string, saved: SavedActivity) {
  client.setQueryData<UnitDraft>(draftQueryKey(unitKey), (draft) =>
    draft
      ? {
          ...draft,
          problems: saved.problems,
          stages: draft.stages.map((stage) => ({
            ...stage,
            activities: stage.activities.map((activity) =>
              activity.activityKey === saved.activity.activityKey ? saved.activity : activity,
            ),
          })),
        }
      : draft,
  );
}

// Imagens do rascunho (8.6). O catálogo (`catalog`) é o JSON do `media.json`, sem tipo no contrato:
// lido entrada a entrada.

/** Uma entrada do catálogo de mídia: `bundled` (a arte vem no App) ou `remote` (enviada, com `url`). */
export type MediaEntry = { kind: string; source: string; url?: string; alt?: string };

/** O catálogo de mídia (`{mediaKey: {kind, source, url?, alt?}}`); outra forma, ou entrada malformada, fica de fora. */
export function mediaCatalogOf(catalog: unknown): Record<string, MediaEntry> {
  const entries: Record<string, MediaEntry> = {};
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) return entries;
  for (const [key, value] of Object.entries(catalog as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const entry = value as Record<string, unknown>;
    entries[key] = {
      kind: typeof entry.kind === 'string' ? entry.kind : '',
      source: typeof entry.source === 'string' ? entry.source : '',
      ...(typeof entry.url === 'string' ? { url: entry.url } : {}),
      ...(typeof entry.alt === 'string' ? { alt: entry.alt } : {}),
    };
  }
  return entries;
}

/** Os tipos de arquivo que o envio aceita (a API confere pelo conteúdo; aqui, pelo tipo do navegador). */
export const IMAGE_TYPES: readonly string[] = ['image/png', 'image/jpeg'];
/** O maior arquivo que o envio aceita: 1 MiB. */
export const IMAGE_MAX_BYTES = 1024 * 1024;
/** O maior texto alternativo, em code points, como a API. */
export const IMAGE_ALT_MAX = 200;
/** O prefixo opcional do `mediaKey`: kebab-case, até 24 caracteres (`DraftKeys.KEY_PREFIX`). */
export const IMAGE_PREFIX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const IMAGE_PREFIX_MAX = 24;

/**
 * A conferência do arquivo no navegador, antes de chamar a API: o `code` do catálogo de erros
 * (`MEDIA_TYPE_UNSUPPORTED`, `MEDIA_TOO_LARGE`) ou `null`. As dimensões só a API confere.
 */
export function imageFileProblem(file: { type: string; size: number }): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return 'MEDIA_TYPE_UNSUPPORTED';
  if (file.size > IMAGE_MAX_BYTES) return 'MEDIA_TOO_LARGE';
  return null;
}

/** O texto alternativo vale: de 1 a 200 caracteres (code points), sem contar os espaços das pontas. */
export function imageAltOk(alt: string): boolean {
  const length = [...alt.trim()].length;
  return length >= 1 && length <= IMAGE_ALT_MAX;
}

/** O prefixo vale: vazio (a API usa `image`) ou kebab-case até 24. */
export function imagePrefixOk(prefix: string): boolean {
  const trimmed = prefix.trim();
  return !trimmed || (trimmed.length <= IMAGE_PREFIX_MAX && IMAGE_PREFIX.test(trimmed));
}

/**
 * Envia a imagem com a revisão da Unidade lida; a resposta traz o `mediaKey` novo, o catálogo
 * inteiro, a revisão nova da Unidade e as pendências. Rejeita com `409 DRAFT_CONFLICT`, 422
 * (`MEDIA_TYPE_UNSUPPORTED`, `MEDIA_TOO_LARGE`, `MEDIA_DIMENSIONS`), 503 (`MEDIA_STORAGE_DISABLED`,
 * `MEDIA_STORAGE_UNAVAILABLE`), 400, rede.
 */
export function uploadImage(
  unitKey: string,
  revision: number,
  file: Blob,
  fileName: string,
  alt: string,
  prefix: string,
): Promise<UploadedImage> {
  const form = new FormData();
  form.append('file', file, fileName);
  form.append('alt', alt.trim());
  if (prefix.trim()) form.append('prefix', prefix.trim());
  form.append('revision', String(revision));
  return postMultipart(DRAFT_MEDIA_PATH, { unitKey }, form);
}

/** Põe o catálogo, a revisão da Unidade e as pendências do envio no rascunho em cache, sem reler. */
export function storeUploadedImage(client: QueryClient, unitKey: string, uploaded: UploadedImage) {
  client.setQueryData<UnitDraft>(draftQueryKey(unitKey), (draft) =>
    draft
      ? { ...draft, catalog: uploaded.catalog, revision: uploaded.unitRevision, problems: uploaded.problems }
      : draft,
  );
}

/**
 * O nome pt-BR de cada Tipo no Painel (8.3). Os nomes que já são do produto
 * (Grammar Time, Build a Sentence, Swipe, Avatar) ficam como estão; Tipo fora
 * do mapa aparece pelo próprio `type`.
 */
export const ACTIVITY_TYPE_LABELS: Readonly<Record<string, string>> = {
  choice: 'Escolha',
  gaps: 'Lacunas',
  match: 'Associação',
  speech: 'Fala',
  free: 'Resposta Livre',
  grammar: 'Grammar Time',
  dialogue: 'Diálogo',
  expression: 'Expressão Útil',
  avatar: 'Avatar',
  swipe: 'Swipe',
  build: 'Build a Sentence',
  reading: 'Leitura',
  venn: 'Diagrama de Venn',
  cards: 'Cartões',
};

/** O nome do Tipo no Painel; fora do mapa, o próprio `type`. */
export function activityTypeLabel(type: string): string {
  return Object.prototype.hasOwnProperty.call(ACTIVITY_TYPE_LABELS, type) ? ACTIVITY_TYPE_LABELS[type]! : type;
}

/**
 * Os Tipos que a API aceita criar, a mesma regra da publicação: do `/meta`,
 * com `sinceAppVersion` preenchido e até o `minAppVersion` da mesma resposta,
 * e sem `:` (variante não é Tipo). Na ordem do `/meta`, sem repetidos.
 */
export function creatableTypes(meta: Meta | undefined): string[] {
  if (!meta || !Array.isArray(meta.activityTypes)) return [];
  const types: string[] = [];
  for (const support of meta.activityTypes) {
    const type = support?.type;
    if (typeof type !== 'string' || !type || type.includes(':') || types.includes(type)) continue;
    if (isAtMost(support.sinceAppVersion, meta.minAppVersion)) types.push(type);
  }
  return types;
}

/** Os Tipos que podem ser criados, do `/meta` (o mesmo cache da abertura do App). */
export function useCreatableTypes() {
  const meta = useMeta();
  return { types: creatableTypes(meta.data), isPending: meta.isPending, isError: meta.isError, refetch: meta.refetch };
}

/** A lista de chaves com o item `index` trocado de lugar com o vizinho (`-1` sobe, `1` desce). */
export function moved(keys: readonly string[], index: number, direction: -1 | 1): string[] {
  const target = index + direction;
  if (index < 0 || index >= keys.length || target < 0 || target >= keys.length) return [...keys];
  const next = [...keys];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

// O `unit` e o `stage` do rascunho são o JSON do conteúdo, sem tipo no contrato:
// lidos campo a campo, com a chave como reserva para conteúdo malformado.

function field(json: unknown, key: string): unknown {
  return json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>)[key] : undefined;
}

/** Um texto do conteúdo (`ContentText`) em texto puro; malformado ou vazio, a reserva. */
export function plainText(text: unknown, fallback: string): string {
  if (text === undefined || text === null) return fallback;
  try {
    return renderPlain(text as ContentText, {}, 'they').trim() || fallback;
  } catch {
    return fallback;
  }
}

/** O título da Unidade; sem ele, a chave. */
export function unitTitle(unitKey: string, unit: unknown): string {
  return plainText(field(unit, 'title'), unitKey);
}

/** A posição (`order`) da Unidade, ou `null`. */
export function unitOrder(unit: unknown): number | null {
  const order = field(unit, 'order');
  return typeof order === 'number' && Number.isInteger(order) ? order : null;
}

/** Quantos Estágios a Unidade tem (`unit.stages`). */
export function stageCount(unit: unknown): number {
  const stages = field(unit, 'stages');
  return Array.isArray(stages) ? stages.length : 0;
}

/** O título do Estágio; sem ele, a chave. */
export function stageTitle(stage: StageDraft): string {
  return plainText(field(stage.stage, 'title'), stage.stageKey);
}

/**
 * A frase de conclusão do Estágio como o campo a mostra. A API grava só texto
 * simples: uma frase com as três formas de pronome (`{he, she, they}`) aparece
 * pela forma `they`, só leitura (`editable: false`), até o formulário da 8.5.
 */
export function stageCompletion(stage: StageDraft): { text: string; editable: boolean } {
  const completion = field(stage.stage, 'completion');
  if (completion === undefined || completion === null) return { text: '', editable: true };
  if (typeof completion === 'string') return { text: completion, editable: true };
  return { text: plainText(completion, ''), editable: false };
}

/** O título da Atividade na árvore; sem ele, vazio. */
export function activityTitle(activity: ActivityDraft): string {
  return plainText(field(activity.activity, 'title'), '');
}

/** Uma lista do `unit.json` (`usefulExpressions`, `badges`); ausente ou de outra forma, vazia. */
export function unitList(unit: unknown, name: string): unknown[] {
  const list = field(unit, name);
  return Array.isArray(list) ? list : [];
}

/** Os Estágios da Unidade no rascunho, na ordem, com o título em texto simples (`stageRef`, 8.7). */
export function stageOptionsOf(draft: UnitDraft): { key: string; title: string }[] {
  return draft.stages.map((stage) => ({ key: stage.stageKey, title: stageTitle(stage) }));
}
