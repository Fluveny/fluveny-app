// O rascunho do editor de conteúdo no Painel (8.2, AD-4): as Unidades com
// rascunho, o rascunho de uma Unidade e as escritas de Unidade e Estágio. Toda
// escrita manda a `revision` lida; a API responde `409 DRAFT_CONFLICT` se outra
// pessoa gravou antes. As consultas ficam sob `['staff', 'content', 'drafts']`:
// saem do cache com a equipe (`forgetStaff`) e são relidas depois de cada escrita.
import { useQuery, type QueryClient } from '@tanstack/react-query';

import { ApiError, deleteAt, get, getAt, post, postAt, putAt, type GetData, type PostBody } from '../api/client';
import { renderPlain, type ContentText } from '../renderer';

export const DRAFTS_PATH = '/api/v1/admin/content/drafts';
export const DRAFT_PATH = '/api/v1/admin/content/drafts/{unitKey}';
export const DRAFT_UNIT_PATH = '/api/v1/admin/content/drafts/{unitKey}/unit';
export const DRAFT_STAGES_PATH = '/api/v1/admin/content/drafts/{unitKey}/stages';
export const DRAFT_STAGE_PATH = '/api/v1/admin/content/drafts/{unitKey}/stages/{stageKey}';
export const DRAFT_STAGE_ORDER_PATH = '/api/v1/admin/content/drafts/{unitKey}/stage-order';

/** As Unidades com rascunho; o prefixo também cobre o rascunho de cada Unidade. */
export const DRAFTS_QUERY_KEY = ['staff', 'content', 'drafts'] as const;
/** O rascunho remontado de uma Unidade. */
export const draftQueryKey = (unitKey: string) => [...DRAFTS_QUERY_KEY, unitKey] as const;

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
