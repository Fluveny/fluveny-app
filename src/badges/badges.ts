// Os Badges do Aluno (3.9, FR-12, AD-9): a leitura `GET /students/me/badges`
// (os Badges ganhos, com nome, `mediaKey` e critério copiados do catálogo na
// concessão, e, desde a 3.15, o `catalog` com o estado de cada um) e o rótulo
// do leitor de tela. O App não concede nem avalia Badge: só mostra o que a API
// gravou ou, na resposta da Tentativa e da conclusão, os `newBadges` (3.16).
import { useQuery, type QueryClient } from '@tanstack/react-query';

import { get, type GetData, type PostData } from '../api/client';

export const BADGES_PATH = '/api/v1/students/me/badges';

/** Os Badges no cache do TanStack Query; o sair (`client.clear()`) os apaga com o resto. */
export const BADGES_QUERY_KEY = ['student', 'badges'] as const;

export type StudentBadge = GetData<typeof BADGES_PATH>['badges'][number];
/** Uma entrada do catálogo com o estado (3.15): ganho (`earned`, `earnedAt`) ou por ganhar. */
export type BadgeCatalogEntry = GetData<typeof BADGES_PATH>['catalog'][number];
/** Um Badge novo da resposta da Tentativa ou da conclusão (3.15 no Aluno, 3.16 no Visitante). */
export type NewBadge = NonNullable<PostData<'/api/v1/students/me/attempts'>['newBadges']>[number];

/** Os `newBadges` de uma resposta, só os bem formados; ausente ou fora do contrato, nenhum. */
export function newBadgesOf(result: { newBadges?: unknown } | null | undefined): NewBadge[] {
  const list = result?.newBadges;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (badge): badge is NewBadge =>
      !!badge && typeof badge === 'object' && typeof (badge as NewBadge).badgeKey === 'string',
  );
}

/** "Campus Explorer badge. Finish every stage of Unit 1.": nome e critério, para o leitor de tela. */
export const badgeLabel = (badge: Pick<StudentBadge, 'name' | 'criteria'>) =>
  `${badge.name} badge. ${badge.criteria}`.trim();

/**
 * O rótulo do Badge ainda não ganho na tela Badges (3.16, UX-DR161): "Locked: Who Are You?. Finish stage 2.".
 * [ASSUMPTION: copy; o nome entra depois do "Locked:"]
 */
export const lockedBadgeLabel = (badge: Pick<BadgeCatalogEntry, 'name' | 'criteria'>) =>
  `Locked: ${badge.name}. ${badge.criteria}`.trim();

/**
 * O Badge ganho mais recente (o maior `earnedAt`), para o cartão LATEST BADGE da
 * tela inicial no computador (7.1); sem nenhum, `undefined`. Data ausente ou
 * inválida perde para qualquer data válida.
 */
export function latestBadge(badges: readonly StudentBadge[] | null | undefined): StudentBadge | undefined {
  if (!Array.isArray(badges)) return undefined;
  const time = (badge: StudentBadge) => {
    const value = Date.parse(badge.earnedAt);
    return Number.isNaN(value) ? -Infinity : value;
  };
  let latest: StudentBadge | undefined;
  for (const badge of badges) {
    if (!badge || typeof badge.badgeKey !== 'string') continue;
    // No empate, o último da lista (a API manda na ordem da concessão).
    if (!latest || time(badge) >= time(latest)) latest = badge;
  }
  return latest;
}

/**
 * Os Badges do Aluno da sessão (a Conta, a tela Badges e, com `enabled`, o
 * LATEST BADGE da tela inicial no computador, 7.1). Sem `retry`: a falha só esconde a lista.
 */
export function useBadges(enabled = true) {
  return useQuery({
    enabled,
    queryKey: BADGES_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }) => get(BADGES_PATH, { signal }),
    retry: false,
    networkMode: 'always' as const,
    refetchOnWindowFocus: false,
  });
}

/** A Unidade concluiu ou chegou Badge novo (3.16): os Badges são relidos na próxima vez. */
export function invalidateBadges(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: BADGES_QUERY_KEY });
}
