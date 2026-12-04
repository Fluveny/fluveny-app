// A loja das escolhas no lugar da do Visitante (4.4): a prévia do Painel põe
// uma loja só em memória em volta do player, e o `useVisitor` e o
// `useRenderVars` a usam no lugar da do aparelho. Assim o nome, o país, o
// pronome e as escolhas do Diálogo, do Avatar e do Swipe ficam só na página,
// longe da loja do Visitante e da conta do Aluno.
import { createContext, useContext } from 'react';

import { createEmitter, type ProgressEntry, type ReceiptEntry, type VisitorStore } from './types';

/** A loja que vence a do aparelho; `null` fora da prévia. */
export const ScopedStoreContext = createContext<VisitorStore | null>(null);

/** A loja da prévia em volta, ou `null`. */
export const useScopedStore = () => useContext(ScopedStoreContext);

/** Um `deviceId` fixo e falso: a prévia nunca o manda à API. */
const MEMORY_DEVICE = '00000000-0000-4000-8000-000000000000';

/**
 * Uma loja só em memória, com as Variáveis iniciais. O Progresso e os recibos
 * ficam vazios (a prévia não grava), e o aviso visto vale só nesta loja.
 */
export function createMemoryStore(initial: Readonly<Record<string, string>> = {}): VisitorStore {
  const variables = new Map<string, string>(Object.entries(initial));
  const seen = new Set<string>();
  const emitter = createEmitter();
  return {
    deviceId: async () => MEMORY_DEVICE,
    getVariable: async (key) => variables.get(key) ?? null,
    setVariable: async (key, value) => {
      if (variables.get(key) === value) return;
      variables.set(key, value);
      emitter.emit();
    },
    variables: async () => Object.fromEntries(variables),
    progress: async (): Promise<ProgressEntry[]> => [],
    recordProgress: async () => {},
    recordReceipt: async () => {},
    receipts: async (): Promise<ReceiptEntry[]> => [],
    seen: async (key) => seen.has(key),
    markSeen: async (key) => {
      seen.add(key);
    },
    clear: async () => {
      variables.clear();
      seen.clear();
      emitter.emit();
    },
    subscribe: emitter.subscribe,
  };
}
