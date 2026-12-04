// Os Badges novos de uma sessão do player (3.16): os do Estágio (o Resumo e a
// `UnitDone`), os que esperam o CONTINUAR da Atividade que os deu e a fila dos
// avisos "New badge!". Cada `badgeKey` entra uma vez por sessão.
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { invalidateBadges, type NewBadge } from '../badges/badges';
import { invalidateDashboard } from '../dashboard/dashboard';

export function useBadgeQueue() {
  const client = useQueryClient();
  const [stageBadges, setStageBadges] = useState<NewBadge[]>([]);
  const [toasts, setToasts] = useState<NewBadge[]>([]);
  const seen = useRef(new Set<string>());
  const held = useRef<NewBadge[]>([]);

  /** Chegaram Badges (Tentativa ou conclusão): guardados até o CONTINUAR; os Badges e o painel são relidos. */
  const receive = useCallback(
    (badges: NewBadge[]) => {
      const fresh = badges.filter((badge) => !seen.current.has(badge.badgeKey));
      if (fresh.length === 0) return;
      for (const badge of fresh) seen.current.add(badge.badgeKey);
      held.current = [...held.current, ...fresh];
      setStageBadges((list) => [...list, ...fresh]);
      invalidateBadges(client);
      invalidateDashboard(client);
    },
    [client],
  );

  /**
   * O CONTINUAR da Atividade que terminou: com outra Atividade depois (`toast`),
   * os Badges dela entram na fila do aviso; na última, ficam só para o Resumo.
   */
  const release = useCallback((toast: boolean) => {
    const done = held.current;
    held.current = [];
    if (toast && done.length > 0) setToasts((queue) => [...queue, ...done]);
  }, []);

  /** O aviso na tela terminou: o próximo da fila. */
  const hide = useCallback(() => setToasts((queue) => queue.slice(1)), []);

  return { stageBadges, toast: toasts[0] ?? null, receive, release, hide };
}
