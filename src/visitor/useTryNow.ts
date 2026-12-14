// O TRY IT NOW (EXPERIMENTAR AGORA), uma regra só para a boas-vindas (`/app`) e
// a página pública do web (`/`, 6.1).
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { checkVisitorStageComplete } from '../player/stageComplete';
import { openPlayer } from './events';

/** O convite ao cadastro, no lugar do Estágio 2 (1.20). */
export const INVITE_PATH = '/convite';

/**
 * Para onde o EXPERIMENTAR AGORA leva: com o Estágio 1 completo no aparelho, ao
 * convite (o "Estágio 2" do Visitante, 1.20); senão, ao player. Sem rede, direto
 * ao player (que mostra o aviso). Se a API falhar, ao player, que mostra o erro
 * e o TENTAR DE NOVO; se a loja falhar, também, e a falha vai ao Sentry. A
 * conferência tem um prazo único (`REQUEST_TIMEOUT_MS`); estourado, ao player.
 * Se a tela sair no meio, não faz nada. Não lê a sessão.
 *
 * `how`: `navigate` empilha (boas-vindas); `replace` troca a tela atual (a página
 * pública), para que fechar o player ou o convite caia na casa do App, não nela.
 * `before`: o que a tela precisa antes de sair (a página pública espera o `/meta`,
 * que ela não busca ao abrir), junto com a conferência; não falha. Com `before`,
 * também o caminho sem rede espera por ele (botão ocupado) antes de abrir o
 * player: sem rede, a busca falha na hora.
 */
export function useTryNow(
  online: boolean,
  { how = 'navigate', before }: { how?: 'navigate' | 'replace'; before?: () => Promise<void> } = {},
) {
  const router = useRouter();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const tryNow = useCallback(async () => {
    if (running.current) return;
    if (!online && !before) {
      openPlayer(router, how);
      return;
    }
    running.current = true;
    setBusy(true);
    const [done] = await Promise.all([online ? checkVisitorStageComplete(client) : false, before?.()]);
    running.current = false;
    if (!mounted.current) return;
    setBusy(false);
    if (done) router[how](INVITE_PATH);
    else openPlayer(router, how);
  }, [client, router, online, how, before]);
  return { tryNow, busy };
}
