// A Prévia do Painel (4.4, FR-30, UX-DR153): as Unidades e Versões que a equipe
// pode ver, a Versão completa (com o gabarito, AD-6) e as respostas aceitas de
// cada Item para o painel lateral. Desde a 8.8, também a prévia do rascunho
// atual de uma Unidade, com as pendências por Atividade. Tudo no cache em
// `['staff', 'preview', …]`: sai do cache com a equipe (`forgetStaff`).
import { useQuery } from '@tanstack/react-query';

import { get, getAt, postAt, type GetData } from '../api/client';
import type { components } from '../api/schema';
import type { PreviewChoices } from '../player/playerSession';
import type { Answer, AttemptResult } from '../player/useEvaluation';
import { personalizedApplies } from '../player/personalized';
import type { ActivityView } from '../player/registry';
import { chooseSpeechTarget } from '../player/speechTarget';
import type { ContentText, RenderVars } from '../renderer';
import { LIKES_PREFIX } from '../renderer/useRenderVars';
import type { Pronoun } from '../visitor/types';

export const PREVIEW_UNITS_PATH = '/api/v1/admin/preview/units';
export const PREVIEW_VERSION_PATH = '/api/v1/admin/preview/versions/{versionId}';

export type PreviewUnit = GetData<typeof PREVIEW_UNITS_PATH>[number];
export type PreviewVersionSummary = PreviewUnit['versions'][number];
export type PreviewVersion = GetData<typeof PREVIEW_VERSION_PATH>;
export type PreviewStage = PreviewVersion['stages'][number];
/** Uma Atividade completa, com os campos secretos (AD-6). */
export type PreviewActivity = components['schemas']['Activity'];

/** A prévia do rascunho (8.8): a forma da Versão, com as revisões e as pendências. */
export const PREVIEW_DRAFT_PATH = '/api/v1/admin/preview/drafts/{unitKey}';
export const PREVIEW_DRAFT_ATTEMPT_PATH = '/api/v1/admin/preview/drafts/{unitKey}/attempts';
export type PreviewDraft = GetData<typeof PREVIEW_DRAFT_PATH>;
export type PreviewDraftProblem = components['schemas']['PreviewDraftProblem'];

export const draftPreviewQueryKey = (unitKey: string) => ['staff', 'preview', 'draft', unitKey] as const;

/**
 * O rascunho atual da Unidade na forma da prévia (8.8). Lido de novo a cada abertura (`gcTime` 0) e
 * nunca por baixo enquanto a prévia está aberta: uma releitura no meio trocaria a Atividade na tela.
 * O RECARREGAR da faixa de conflito relê pela mão.
 */
export function useDraftPreview(unitKey: string) {
  return useQuery({
    queryKey: draftPreviewQueryKey(unitKey),
    queryFn: ({ signal }) => getAt(PREVIEW_DRAFT_PATH, { unitKey }, { signal }),
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export type PreviewDraftActivity = components['schemas']['PreviewDraftActivity'];

/** Uma Atividade da prévia: completa (a Versão e o rascunho sem pendência) ou crua (o rascunho). */
export type PreviewEntry = PreviewActivity | PreviewDraftActivity;

/**
 * O que as colunas da prévia percorrem: a Versão gravada (4.4) ou o rascunho (8.8), que tem a mesma
 * forma sem `versionId` e com as Atividades cruas.
 */
export type PreviewData = {
  versionId: string | null;
  usefulExpressions: PreviewVersion['usefulExpressions'];
  media?: PreviewVersion['media'];
  stages: { stageKey: string; title: ContentText; completion?: ContentText; activities: PreviewEntry[] }[];
};

/** As pendências da Atividade da prévia do rascunho; vazia na Versão gravada e na Atividade sem pendência. */
export function draftActivityProblems(entry: PreviewEntry): PreviewDraftProblem[] {
  const problems: unknown = 'problems' in entry ? entry.problems : undefined;
  return Array.isArray(problems) ? (problems as PreviewDraftProblem[]) : [];
}

/** A revisão da Atividade no rascunho (`activities[].draftRevision`), que vai na Tentativa; `null` sem ela. */
export function draftActivityRevision(entry: PreviewEntry): number | null {
  const revision: unknown = 'draftRevision' in entry ? entry.draftRevision : undefined;
  return typeof revision === 'number' && Number.isInteger(revision) ? revision : null;
}

/** A pendência do App quando a Atividade do rascunho veio sem `draftRevision`. [ASSUMPTION: copy] */
export const MISSING_REVISION_PROBLEM: PreviewDraftProblem = {
  file: '',
  pointer: '',
  rule: 'CLIENT_MISSING_REVISION',
  message: 'Revisão ausente na resposta',
};

/**
 * Se a Atividade abre no player: tem chave e Tipo e nenhuma pendência. A do rascunho com pendência é
 * o JSON cru que der e não tem a forma de `Activity`.
 */
export function isPlayable(entry: PreviewEntry): entry is PreviewActivity {
  return (
    typeof entry.activityKey === 'string' &&
    entry.activityKey.length > 0 &&
    typeof entry.type === 'string' &&
    draftActivityProblems(entry).length === 0
  );
}

/** O título da Atividade em texto puro; o título que não é texto do conteúdo vira vazio. */
export function entryTitleText(entry: PreviewEntry): ContentText | undefined {
  const title: unknown = entry.title;
  return typeof title === 'string' || (title !== null && typeof title === 'object')
    ? (title as ContentText)
    : undefined;
}

/**
 * O ponteiro da pendência dentro da Atividade: sem o `/activities/<i>` do arquivo do Estágio (como o
 * formulário da Atividade, 8.4, os lê).
 */
export function problemPointerInActivity(pointer: string): string {
  return pointer.replace(/^\/activities\/\d+(?=\/|$)/, '');
}

/**
 * A Tentativa da prévia do rascunho (8.8): a mesma correção da Versão, com a revisão da Unidade e a
 * da Atividade lidas ao abrir. O rascunho mudou: `409 DRAFT_CONFLICT`; Atividade com pendência: `422
 * PREVIEW_ACTIVITY_HAS_PROBLEMS`.
 */
export function postDraftAttempt(
  unitKey: string,
  revisions: { draftRevision: number; activityRevision: number },
  activityKey: string,
  answer: Answer,
  choices: PreviewChoices,
): Promise<AttemptResult> {
  return postAt(
    PREVIEW_DRAFT_ATTEMPT_PATH,
    { unitKey },
    { activityKey, answer, vars: choices.vars, pronounSet: choices.pronounSet, ...revisions },
  );
}

/** As escolhas de exemplo de quando a prévia abre (UX-DR153). */
export const DEFAULT_NAME = 'Taylor';
export const DEFAULT_COUNTRY = 'Brazil';
export const DEFAULT_PRONOUN: Pronoun = 'they';

/** As Unidades com as Versões que a equipe vê (só a publicada em produção), mais recentes primeiro. */
export function usePreviewUnits() {
  return useQuery({
    queryKey: ['staff', 'preview', 'units'] as const,
    queryFn: ({ signal }) => get(PREVIEW_UNITS_PATH, { signal }),
    retry: false,
  });
}

/** A Versão completa; imutável, então sem nova busca. */
export function usePreviewVersion(versionId: string | null) {
  return useQuery({
    queryKey: ['staff', 'preview', 'version', versionId] as const,
    queryFn: ({ signal }) => getAt(PREVIEW_VERSION_PATH, { versionId: versionId ?? '' }, { signal }),
    enabled: versionId !== null,
    staleTime: Infinity,
    retry: false,
  });
}

/**
 * A Atividade completa como o player a recebe: a visão do aluno é um
 * subconjunto dela (os mesmos campos, sem os secretos), então os Tipos a
 * desenham igual.
 */
export function asPlayerActivity(activity: PreviewActivity): ActivityView {
  return activity as unknown as ActivityView;
}

/**
 * O `media` (`{mediaKey: {url}}`, 8.6) da Versão ou do Estágio da prévia, se a resposta trouxer
 * (desde a 8.8, a Versão e o rascunho trazem); sem ele, as imagens remotas caem no `alt`.
 */
export function previewMediaOf(view: unknown): unknown {
  return view && typeof view === 'object' ? (view as { media?: unknown }).media : undefined;
}

/** O hash abreviado do seletor: `sha256:` e os 12 primeiros dígitos. */
export function shortHash(versionId: string): string {
  const [prefix, hex] = versionId.includes(':') ? versionId.split(':', 2) : ['', versionId];
  const short = (hex ?? '').slice(0, 12);
  return prefix ? `${prefix}:${short}…` : `${short}…`;
}

const two = (n: number) => String(n).padStart(2, '0');

/** A data de criação no seletor, no fuso do navegador: `04/12/2026 13:05`. */
export function createdLabel(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return createdAt;
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()} ${two(date.getHours())}:${two(
    date.getMinutes(),
  )}`;
}

/** O rótulo da Versão no seletor: a data, "publicada" quando for, e o hash abreviado. */
export function versionLabel(version: PreviewVersionSummary): string {
  return [
    createdLabel(version.createdAt),
    ...(version.published ? ['publicada'] : []),
    shortHash(version.versionId),
  ].join(' · ');
}

const PRONOUN_SETS: Readonly<Record<Pronoun, PreviewChoices['pronounSet']>> = { he: 'HE', she: 'SHE', they: 'THEY' };

/** O formato de chave que a rota da prévia aceita nas Variáveis. */
const VAR_KEY = /^[A-Za-z][A-Za-z0-9.]{0,63}$/;
const VARS_MAX = 50;
const VALUE_MAX = 100;

/**
 * O corpo da Tentativa da prévia a partir das Variáveis da loja em memória: o
 * pronome vira o Conjunto de pronomes, e o resto vai como Variável (dentro dos
 * limites da rota). Nome e país vão também; a API os ignora na correção, porque
 * o App manda a resposta com os tokens, como o Aluno.
 */
export function previewChoicesOf(variables: Readonly<Record<string, string>>, pronoun: Pronoun): PreviewChoices {
  // Nome e país nunca vão em branco: voltam ao padrão da prévia.
  const vars: Record<string, string> = {
    name: variables.name?.trim() ? variables.name : DEFAULT_NAME,
    country: variables.country?.trim() ? variables.country : DEFAULT_COUNTRY,
  };
  for (const [key, value] of Object.entries(variables)) {
    if (key === 'pronoun' || key === 'name' || key === 'country') continue;
    if (!VAR_KEY.test(key) || typeof value !== 'string') continue;
    if (Object.keys(vars).length >= VARS_MAX) break;
    vars[key] = value.slice(0, VALUE_MAX);
  }
  return { vars, pronounSet: PRONOUN_SETS[pronoun] };
}

/** Uma linha do painel lateral: o Item, as respostas aceitas e a justificativa, ainda crus. */
export type AnswerItem = {
  itemKey: string;
  /** A pergunta, a fala ou a linha do Item; texto do conteúdo. */
  label?: ContentText;
  accepted: ContentText[];
  justification?: ContentText;
};

/** As áreas do Diagrama de Venn, em pt-BR (texto do Painel). */
export const VENN_AREA_LABELS = {
  both: 'Os dois gostam',
  student: 'Só o aluno gosta',
  alex: 'Só Alex gosta',
  none: 'Fica fora das áreas',
} as const;

const likes = (vars: RenderVars, item: string) => vars[`${LIKES_PREFIX}${item}`] === 'like';

type GapsItem = components['schemas']['GapsItem'];

function gapsItems(items: readonly GapsItem[], vars: RenderVars, pronoun: Pronoun): AnswerItem[] {
  return items.map((item, index) => {
    const personalized = (item.personalized ?? []).filter((entry) =>
      personalizedApplies(entry.accepted, entry.whenLikes, vars, pronoun),
    );
    return {
      itemKey: item.itemKey,
      label: `Lacuna ${index + 1}`,
      accepted: personalized.length > 0 ? personalized.map((entry) => entry.accepted) : [...item.accepted],
      ...(item.justification === undefined ? {} : { justification: item.justification }),
    };
  });
}

/**
 * Os Itens da Atividade com as respostas aceitas pela regra do `Grader` da API
 * para estas escolhas (o gosto do Swipe, as personalizadas da Fala e das
 * Lacunas). Tipo sem correção: lista vazia.
 */
export function answerItems(activity: PreviewActivity, vars: RenderVars, pronoun: Pronoun): AnswerItem[] {
  switch (activity.type) {
    case 'choice':
      return activity.items.map((item) => {
        const right =
          (item.personalized ?? []).find((entry) => likes(vars, entry.whenLikes))?.correctOptionKey ??
          item.correctOptionKey;
        const option = item.options.find((entry) => entry.optionKey === right);
        return {
          itemKey: item.itemKey,
          label: item.question,
          accepted: [option?.text ?? option?.alt ?? right],
          justification: item.justification,
        };
      });
    case 'match':
      return activity.items.map((item) => {
        const response = activity.responses.find((entry) => entry.responseKey === item.correctResponseKey);
        return {
          itemKey: item.itemKey,
          label: item.line,
          accepted: [response?.text ?? item.correctResponseKey],
          ...(item.justification === undefined ? {} : { justification: item.justification }),
        };
      });
    case 'gaps':
      return gapsItems(activity.items, vars, pronoun);
    case 'free':
      return gapsItems(activity.extraHelp.items, vars, pronoun);
    case 'speech':
      return [
        {
          itemKey: activity.activityKey,
          accepted: [chooseSpeechTarget(activity, vars, pronoun).text, ...(activity.alternatives ?? [])],
        },
      ];
    case 'build':
      return [
        {
          itemKey: activity.activityKey,
          accepted: [...activity.accepted],
          ...(activity.justification === undefined ? {} : { justification: activity.justification }),
        },
      ];
    case 'venn':
      return activity.items.map((item) => {
        const student = likes(vars, item.swipeItemKey);
        const area = student
          ? item.alexLikes
            ? VENN_AREA_LABELS.both
            : VENN_AREA_LABELS.student
          : item.alexLikes
            ? VENN_AREA_LABELS.alex
            : VENN_AREA_LABELS.none;
        return {
          itemKey: item.itemKey,
          label: item.label,
          accepted: [area],
          ...(item.justification === undefined ? {} : { justification: item.justification }),
        };
      });
    default:
      return [];
  }
}
