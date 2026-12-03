// Os Badges do Aluno (3.9, FR-12, AD-9): a leitura `GET /students/me/badges`
// (os Badges ganhos, com nome, `mediaKey` e critério copiados do catálogo na
// concessão) e o rótulo do leitor de tela. O App não concede Badge: só mostra
// o que a API gravou.
import { useQuery, type QueryClient } from '@tanstack/react-query';

import { get, type GetData } from '../api/client';

export const BADGES_PATH = '/api/v1/students/me/badges';

/** Os Badges no cache do TanStack Query; o sair (`client.clear()`) os apaga com o resto. */
export const BADGES_QUERY_KEY = ['student', 'badges'] as const;

export type StudentBadge = GetData<typeof BADGES_PATH>['badges'][number];

/** "Campus Explorer badge. Finish every stage of Unit 1.": nome e critério, para o leitor de tela. */
export const badgeLabel = (badge: Pick<StudentBadge, 'name' | 'criteria'>) =>
  `${badge.name} badge. ${badge.criteria}`.trim();

/** Os Badges do Aluno da sessão (a Conta). Sem `retry`: a falha só esconde a lista. */
export function useBadges() {
  return useQuery({
    queryKey: BADGES_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }) => get(BADGES_PATH, { signal }),
    retry: false,
    networkMode: 'always' as const,
    refetchOnWindowFocus: false,
  });
}

/** A Unidade concluiu (ou pode ter concluído): os Badges são relidos na próxima vez. */
export function invalidateBadges(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: BADGES_QUERY_KEY });
}
