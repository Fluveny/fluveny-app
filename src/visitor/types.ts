// Tipos e peças comuns da loja do Visitante (histórias 1.10 e 1.12). A loja
// nativa (store.ts, expo-sqlite) e a do web (store.web.ts, localStorage) têm a
// mesma API. Só o `deviceId` vai para a API, nas rotas do Visitante
// (`/visitor/attempts`, `/attempts/reveal` e `/visitor/completions`). Variáveis
// (nome, país, texto livre, escolhas do Avatar e do Swipe), Progresso e recibos
// ficam só no aparelho até o cadastro (Épico 2); o cadastro não migra o avatar
// (3.2) nem os gostos do Swipe (3.4).

/** Variante de pronome do conteúdo (`ContentText`). */
export type Pronoun = 'he' | 'she' | 'they';

/**
 * Chaves conhecidas das Variáveis do Aluno; o conteúdo pode criar outras. As
 * escolhas do Avatar (3.2) ficam em `avatar.skinTone`, `avatar.height`,
 * `avatar.hair` e `avatar.eyes`, com o `value` da opção escolhida; as do Swipe
 * (3.4), em `likes.<itemKey>`, com `like` ou `dislike`. As do Visitante, no
 * aparelho, nunca vão à API nem migram no cadastro (o Aluno grava as suas na
 * conta, pela API).
 */
export type VariableKey =
  | 'name'
  | 'country'
  | 'pronoun'
  | 'avatar.skinTone'
  | 'avatar.height'
  | 'avatar.hair'
  | 'avatar.eyes'
  | `likes.${string}`
  | (string & {});

/** Avisos que aparecem uma vez por aparelho (`seen`/`markSeen`). */
export type SeenKey = 'speech-privacy' | (string & {});

/**
 * Como a Atividade terminou. `completed`: verificada; `viewed`: vista, sem
 * correção; `skipped`: pulada ("Não posso falar agora"). `viewed` e `skipped`
 * passam pela rota `completions` antes de entrar no Progresso (1.12).
 */
export type Outcome = 'completed' | 'viewed' | 'skipped';

/**
 * Uma linha do Progresso: a primeira conclusão de uma Atividade. Desde a 1.20,
 * também o Resultado (`resultPct`, só das avaliadas) e o tempo de estudo
 * (`studyTimeMs`) dessa conclusão, para o resumo do Estágio. Entradas antigas,
 * sem os dois campos, continuam válidas.
 */
export type ProgressEntry = {
  activityKey: string;
  outcome: Outcome;
  xp: number;
  /** Resultado da primeira Tentativa, de 0 a 100 (só `completed`). */
  resultPct?: number;
  /** Tempo de estudo da primeira conclusão, em ms. */
  studyTimeMs?: number;
};

/** Um recibo da API, guardado sem decodificar (o App não lê nem mostra). */
export type ReceiptEntry = {
  activityKey: string;
  receipt: string;
};

export type VisitorStore = {
  /** UUID do aparelho: gerado na primeira chamada e o mesmo daí em diante. */
  deviceId(): Promise<string>;
  getVariable(key: VariableKey): Promise<string | null>;
  setVariable(key: VariableKey, value: string): Promise<void>;
  variables(): Promise<Record<string, string>>;
  progress(): Promise<ProgressEntry[]>;
  /**
   * Grava a conclusão de uma Atividade. Só a primeira vale: refazer não muda
   * o Resultado nem o XP registrados (FR-26, FR-27).
   */
  recordProgress(entry: ProgressEntry): Promise<void>;
  /**
   * Guarda o recibo opaco que a API mandou para a Atividade. Só o primeiro
   * vale: um recibo já guardado não é trocado (a migração da 2.6 o usa).
   */
  recordReceipt(activityKey: string, receipt: string): Promise<void>;
  /** Os recibos guardados, na ordem em que chegaram. */
  receipts(): Promise<ReceiptEntry[]>;
  /**
   * Se o aviso `key` já foi visto neste aparelho (o de privacidade do
   * microfone, 1.15). É um flag da loja, não uma Variável do Aluno.
   */
  seen(key: SeenKey): Promise<boolean>;
  /** Marca o aviso `key` como visto; fica para sempre no aparelho. */
  markSeen(key: SeenKey): Promise<void>;
  /**
   * Apaga tudo o que a loja guarda, menos o `deviceId`: Variáveis, Progresso,
   * recibos e avisos vistos (o sair da 2.3).
   */
  clear(): Promise<void>;
  /** Avisa quando variáveis ou Progresso mudam. Devolve a função que cancela. */
  subscribe(listener: () => void): () => void;
};

export const OUTCOMES: readonly Outcome[] = ['completed', 'viewed', 'skipped'];

export function isOutcome(value: unknown): value is Outcome {
  return typeof value === 'string' && (OUTCOMES as readonly string[]).includes(value);
}

/** XP total do Progresso. */
export function totalXp(progress: readonly ProgressEntry[]): number {
  return progress.reduce((sum, entry) => sum + entry.xp, 0);
}

/** XP inteiro e não negativo (o que vier torto vira 0). */
export function safeXp(xp: number): number {
  return Number.isFinite(xp) && xp > 0 ? Math.round(xp) : 0;
}

/** Resultado inteiro de 0 a 100; o que não for número vira `undefined`. */
export function safePct(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : undefined;
}

/** Tempo inteiro e não negativo, em ms; o que não for número vira `undefined`. */
export function safeMs(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : undefined;
}

/** A entrada do Progresso como a loja guarda: XP saneado e os campos opcionais só quando valem. */
export function progressEntry(
  activityKey: string,
  outcome: Outcome,
  xp: number,
  resultPct?: unknown,
  studyTimeMs?: unknown,
): ProgressEntry {
  const pct = safePct(resultPct);
  const ms = safeMs(studyTimeMs);
  return {
    activityKey,
    outcome,
    xp: safeXp(xp),
    ...(pct === undefined ? {} : { resultPct: pct }),
    ...(ms === undefined ? {} : { studyTimeMs: ms }),
  };
}

/** Lista de ouvintes das mudanças da loja. */
export function createEmitter() {
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit() {
      for (const listener of [...listeners]) listener();
    },
  };
}
