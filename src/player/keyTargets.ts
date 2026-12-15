// Os alvos dos atalhos dentro da Atividade (7.3). A camada de teclado mora no
// player, mas escolher a alternativa e ligar o microfone são da Atividade: ela
// registra aqui o mesmo handler do toque, só enquanto o aluno responde. Fora
// do player no web (o Android, a prévia do Painel, os testes de Atividade
// solta), o contexto é `null` e nada é registrado.
import { createContext, useContext, useLayoutEffect, useMemo, useRef } from 'react';

export type KeyTargetHandlers = {
  /** Escolhe a alternativa `index` (0 a 3) e devolve se escolheu. */
  choose: ((index: number) => boolean) | null;
  /** Liga ou desliga o microfone (o mesmo `onMic` do toque). */
  mic: (() => void) | null;
};

export type KeyTargetKind = keyof KeyTargetHandlers;

export type KeyTargets = {
  /** Registra o handler; devolve a função que o tira (só se ainda for o mesmo). */
  register: <K extends KeyTargetKind>(kind: K, handler: NonNullable<KeyTargetHandlers[K]>) => () => void;
};

export const KeyTargetsContext = createContext<KeyTargets | null>(null);

/** `null` fora da camada de teclado do player (o Android, a prévia do Painel). */
export const useKeyTargets = () => useContext(KeyTargetsContext);

/**
 * A Atividade registra o handler enquanto ele não é `null`. No commit (layout),
 * não depois da pintura: uma tecla logo depois da outra já vê o estado novo.
 */
export function useKeyTarget<K extends KeyTargetKind>(kind: K, handler: KeyTargetHandlers[K]) {
  const targets = useKeyTargets();
  useLayoutEffect(() => {
    if (!targets || !handler) return;
    return targets.register(kind, handler as NonNullable<KeyTargetHandlers[K]>);
  }, [targets, kind, handler]);
}

/** O registro do player: o contexto e os handlers de agora, lidos no `keydown`. */
export function useKeyTargetsRegistry() {
  const handlers = useRef<KeyTargetHandlers>({ choose: null, mic: null });
  const targets = useMemo<KeyTargets>(
    () => ({
      register: (kind, handler) => {
        const current = handlers.current as Record<KeyTargetKind, unknown>;
        current[kind] = handler;
        return () => {
          if (current[kind] === handler) current[kind] = null;
        };
      },
    }),
    [],
  );
  return { targets, handlers };
}
