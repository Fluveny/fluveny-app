// A pesquisa de satisfação do fim da Unidade (3.10, FR-34, AD-14): a leitura
// `GET /students/me/survey` (respondida ou não) e o envio `POST`. Uma resposta
// por Aluno: o `409 SURVEY_ALREADY_ANSWERED` quer dizer que a resposta já está
// gravada (por exemplo, o 201 se perdeu e o Aluno enviou de novo) e conta como
// sucesso. O comentário só sai no corpo do POST: nunca vai a cache, log ou Sentry.
import { useQuery, type QueryClient } from '@tanstack/react-query';

import { ApiError, get, post, type GetData, type PostBody } from '../api/client';

export const SURVEY_API_PATH = '/api/v1/students/me/survey';

/** O estado da pesquisa no cache do TanStack Query; o sair (`client.clear()`) o apaga com o resto. */
export const SURVEY_QUERY_KEY = ['survey'] as const;

export type SurveyStatus = GetData<typeof SURVEY_API_PATH>;
export type SurveyAnswer = PostBody<typeof SURVEY_API_PATH>;

/** A segunda resposta do mesmo Aluno: a primeira já está gravada. */
export const SURVEY_ALREADY_ANSWERED = 'SURVEY_ALREADY_ANSWERED';

/** O limite do comentário, o mesmo da API (`@Size(max = 1000)`). [ASSUMPTION] */
export const SURVEY_COMMENT_MAX = 1000;

/** As notas vão de 1 a 5. */
export const SURVEY_SCALE = [1, 2, 3, 4, 5] as const;
export type SurveyScore = (typeof SURVEY_SCALE)[number];

/**
 * O estado da pesquisa do Aluno da sessão. Sem `retry`: na falha, quem chama
 * decide (a `UnitDone` mostra o botão e o POST decide). `enabled` evita a
 * pergunta onde ela não cabe (o Visitante, o painel sem Unidade concluída).
 */
export function useSurveyStatus(enabled = true) {
  return useQuery({
    queryKey: SURVEY_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }) => get(SURVEY_API_PATH, { signal }),
    enabled,
    retry: false,
    networkMode: 'always' as const,
    refetchOnWindowFocus: false,
  });
}

/** O corpo do POST: as duas notas e o comentário sem os espaços das pontas; vazio fica de fora. */
export function surveyBody(confidence: SurveyScore, overall: SurveyScore, comment: string): SurveyAnswer {
  const trimmed = comment.trim();
  return trimmed ? { confidence, overall, comment: trimmed } : { confidence, overall };
}

/**
 * Envia a resposta. 201 e 409 contam como respondida: o cache vira
 * `answered: true` e a consulta é relida. Outro erro sobe (`ApiError`), e a
 * tela mostra `messageFor(code)` com SEND de novo.
 */
export async function answerSurvey(client: QueryClient, body: SurveyAnswer): Promise<SurveyStatus> {
  let status: SurveyStatus;
  try {
    status = await post(SURVEY_API_PATH, body);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409 || error.code !== SURVEY_ALREADY_ANSWERED) throw error;
    status = { answered: true };
  }
  client.setQueryData<SurveyStatus>(SURVEY_QUERY_KEY, status);
  void client.invalidateQueries({ queryKey: SURVEY_QUERY_KEY });
  return status;
}
