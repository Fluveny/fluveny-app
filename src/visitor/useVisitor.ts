import { useEffect, useState } from 'react';

import { captureError } from '../observability/sentry';
import { useScopedStore } from './scopedStore';
import { visitorStore } from './store';
import { totalXp, type ProgressEntry, type VisitorStore } from './types';

type Snapshot = Omit<VisitorState, 'xp' | 'store'>;

const EMPTY: Snapshot = { ready: false, deviceId: null, progress: [], variables: {} };

// Último estado lido de cada loja: uma montagem nova começa dele, e não do
// vazio (senão o `{name}` do conteúdo aparece cru antes de virar o nome).
const cache = new WeakMap<VisitorStore, Snapshot>();

/** Esquece o último estado lido (testes que apagam a loja). */
export function clearVisitorCache(store: VisitorStore = visitorStore) {
  cache.delete(store);
}

async function read(store: VisitorStore): Promise<Snapshot> {
  let snapshot: Snapshot;
  try {
    const [deviceId, progress, variables] = await Promise.all([store.deviceId(), store.progress(), store.variables()]);
    snapshot = { ready: true, deviceId, progress, variables };
  } catch (error) {
    captureError(error);
    snapshot = { ready: true, deviceId: null, progress: [], variables: {} };
  }
  cache.set(store, snapshot);
  return snapshot;
}

export type VisitorState = {
  /** `false` até a primeira leitura da loja. */
  ready: boolean;
  deviceId: string | null;
  progress: ProgressEntry[];
  /** Soma do `xp` do Progresso (o chip de XP do player). */
  xp: number;
  variables: Record<string, string>;
  store: VisitorStore;
};

/**
 * O Visitante deste aparelho: garante o `deviceId` (gerado uma vez) e
 * acompanha o Progresso e as variáveis. Dentro da prévia do Painel (4.4), a
 * loja em memória dela (`ScopedStoreContext`). Falha da loja vai ao Sentry, e a tela
 * segue com o estado vazio.
 */
export function useVisitor(given?: VisitorStore): VisitorState {
  // A loja da prévia do Painel (4.4), quando há uma em volta, vence a do aparelho.
  const scoped = useScopedStore();
  const store = given ?? scoped ?? visitorStore;
  const [state, setState] = useState<Snapshot>(() => cache.get(store) ?? EMPTY);

  useEffect(() => {
    let alive = true;
    const refresh = () =>
      read(store).then((next) => {
        if (alive) setState(next);
      });
    refresh();
    const unsubscribe = store.subscribe(refresh);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [store]);

  return { ...state, xp: totalXp(state.progress), store };
}
