// Alteração não salva no Painel (8.4, contexto do Épico 8): a página com um
// formulário aberto avisa o layout do Painel (`useUnsavedChanges`), e quem
// navega pelo Painel (a navegação lateral, SAIR, a árvore da Unidade) pede
// licença (`useLeaveGuard().request`). Com alteração, o layout pergunta pelo
// `ConfirmDialog` antes de seguir; no web, fechar ou recarregar a aba pede a
// confirmação do navegador (`beforeunload`), e voltar ou avançar do navegador
// (`popstate`) passa pelo mesmo `ConfirmDialog` (`historyGuard`).
import { createContext, useContext, useEffect } from 'react';
import { Platform } from 'react-native';

export type LeaveGuard = {
  /** Segue (`go`) na hora sem alteração não salva; com ela, só depois da confirmação. */
  request(go: () => void): void;
  /** A página diz se tem alteração não salva. */
  setDirty(dirty: boolean): void;
};

/** Fora do layout do Painel (testes de tela solta): sem aviso. */
export const LeaveGuardContext = createContext<LeaveGuard>({ request: (go) => go(), setDirty: () => {} });

export function useLeaveGuard(): LeaveGuard {
  return useContext(LeaveGuardContext);
}

/** O que o `beforeunload` faz, num objeto para o teste observar (o jest não tem DOM). */
export const unloadGuard = {
  listen(handler: (event: { preventDefault(): void; returnValue?: unknown }) => void): () => void {
    const target = typeof window === 'undefined' ? undefined : (window as Partial<Window>);
    if (!target?.addEventListener || !target.removeEventListener) return () => {};
    const listener = handler as unknown as EventListener;
    target.addEventListener('beforeunload', listener);
    return () => target.removeEventListener?.('beforeunload', listener);
  },
};

type HistoryLike = {
  state: unknown;
  pushState(state: unknown, unused: string, url?: string): void;
  go(delta: number): void;
};
type WindowLike = {
  history?: HistoryLike;
  location?: { href: string };
  addEventListener?(type: string, listener: EventListener, capture?: boolean): void;
  removeEventListener?(type: string, listener: EventListener, capture?: boolean): void;
};

/** A marca da entrada repetida que segura o voltar do navegador. */
const HOLD = 'fluvenyLeaveGuard';

/**
 * Voltar e avançar do navegador com alteração não salva (web), num objeto para o teste observar:
 * enquanto ligado, a página ganha uma entrada repetida no histórico (mesma URL). O voltar tira só
 * essa entrada; o ouvinte, na captura (antes do expo-router), barra o evento, repõe a entrada e
 * chama `onLeave(leave)`. `leave` desliga o ouvinte e volta as duas entradas, agora pelo expo-router.
 * O avançar não tem para onde ir: a entrada repetida corta o histórico à frente.
 */
export const historyGuard = {
  hold(onLeave: (leave: () => void) => void): () => void {
    const target = typeof window === 'undefined' ? undefined : (window as unknown as WindowLike);
    const history = target?.history;
    if (!target?.addEventListener || !target.removeEventListener || !history?.pushState) return () => {};
    const hold = () => {
      const state = history.state;
      if (state && typeof state === 'object' && HOLD in state) return;
      history.pushState(
        { ...(state && typeof state === 'object' ? state : {}), [HOLD]: true },
        '',
        target.location?.href,
      );
    };
    let active = true;
    const listener: EventListener = (event) => {
      if (!active) return;
      event.stopImmediatePropagation();
      hold();
      onLeave(() => {
        release();
        history.go(-2);
      });
    };
    const release = () => {
      active = false;
      target.removeEventListener?.('popstate', listener, true);
    };
    hold();
    target.addEventListener('popstate', listener, true);
    return release;
  },
};

/** Liga o aviso enquanto `dirty`: o do Painel (navegação) e, no web, o do navegador (fechar a aba). */
export function useUnsavedChanges(dirty: boolean) {
  const guard = useLeaveGuard();
  useEffect(() => {
    guard.setDirty(dirty);
    return () => guard.setDirty(false);
  }, [guard, dirty]);
  useEffect(() => {
    if (!dirty || Platform.OS !== 'web') return;
    return unloadGuard.listen((event) => {
      event.preventDefault();
      // Navegadores antigos só perguntam com o `returnValue` preenchido.
      event.returnValue = '';
    });
  }, [dirty]);
  useEffect(() => {
    if (!dirty || Platform.OS !== 'web') return;
    return historyGuard.hold((leave) => guard.request(leave));
  }, [dirty, guard]);
}
