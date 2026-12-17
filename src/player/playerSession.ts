// Quem joga o player (2.4): o Visitante (rotas `/visitor/*`, `deviceId`,
// recibos e Progresso no aparelho) ou o Aluno com sessão (rotas
// `/students/me/*`, Progresso e XP no servidor). O modo é fixado quando o
// player abre e não muda até ele fechar: uma sessão que vence no meio nunca
// faz a próxima chamada sair pela rota do Visitante (o 401 leva a Entrar).
//
// O player põe o modo, o relógio de estudo e o aviso de gravação confirmada
// num contexto, que o `useEvaluation` lê dentro dos Tipos. Fora do player (os
// testes de uma Atividade solta), vale o Visitante, com o relógio próprio do
// `useEvaluation`.
//
// A prévia do Painel (4.4) joga no modo `preview`: a Tentativa e o reveal vão
// à rota da prévia da equipe com as escolhas de exemplo (`previewChoices`), e
// nada é gravado (sem recibo, Progresso, XP, evento nem Badge).
import { createContext, useContext } from 'react';

import { ApiError } from '../api/client';
import { STAGE_LOCKED } from '../api/errors';
import type { NewBadge } from '../badges/badges';

import type { StudyClock } from './studyClock';
import type { Answer, AttemptResult } from './useEvaluation';

export type PlayerMode = 'visitor' | 'student' | 'preview';

/** As escolhas de exemplo da prévia (4.4): as Variáveis e o Conjunto de pronomes do corpo da Tentativa. */
export type PreviewChoices = { vars: Record<string, string>; pronounSet: 'HE' | 'SHE' | 'THEY' };

export type PlayerSession = {
  mode: PlayerMode;
  /** O relógio de estudo da Atividade na tela; `null` fora do player. */
  clock: StudyClock | null;
  /** O servidor confirmou uma gravação do Aluno (Tentativa ou conclusão): o XP é relido. */
  onSaved: () => void;
  /** A API recusou a gravação do Aluno com `409 STAGE_LOCKED` (2.5): o player troca a tela pelo aviso. */
  onStageLocked: () => void;
  /**
   * O refazer (2.7): a resposta com este `attemptId` leva `replay: true`? Só na
   * primeira resposta de uma abertura de Atividade que já tinha registro do
   * Aluno (e nos reenvios dela, com o mesmo id). A primeira chamada da abertura
   * fixa o id; as outras respostas (Tentar de novo) e o Visitante dão `false`.
   */
  claimReplay: (activityKey: string, attemptId: string) => boolean;
  /**
   * A Tentativa ou a conclusão trouxe Badges novos (`newBadges`, 3.16), nos dois
   * modos: o player os guarda para o aviso depois do CONTINUAR e para o Resumo.
   */
  onBadges: (badges: NewBadge[]) => void;
  /** Só no modo `preview` (4.4): as escolhas de agora, lidas a cada envio. */
  previewChoices?: () => PreviewChoices;
  /**
   * Só no modo `preview`: a correção por outra rota (a do rascunho, 8.8), com a resposta e as
   * escolhas da Tentativa. Sem ela, a rota da prévia da Versão (4.4).
   */
  previewAttempt?: (answer: Answer, choices: PreviewChoices) => Promise<AttemptResult>;
  /**
   * Só no modo `preview`: a recusa que a prévia trata fora da Atividade (o rascunho mudou ou a
   * Atividade tem pendência, 8.8). `true` quando tratou: a Atividade volta ao estado de antes, sem
   * a mensagem de erro.
   */
  onPreviewRejected?: (error: unknown) => boolean;
};

const noop = () => {};

/** Fora do player: o Visitante, sem relógio do player. */
export const VISITOR_SESSION: PlayerSession = {
  mode: 'visitor',
  clock: null,
  onSaved: noop,
  onStageLocked: noop,
  claimReplay: () => false,
  onBadges: noop,
};

export const PlayerSessionContext = createContext<PlayerSession>(VISITOR_SESSION);

/** A recusa da sequência (2.5): só o Aluno a recebe, e ela não se repete nem vai ao Sentry. */
export function isStageLocked(error: unknown): boolean {
  return error instanceof ApiError && error.code === STAGE_LOCKED;
}

/** O modo, o relógio e o aviso de gravação do player em volta. */
export const usePlayerSession = () => useContext(PlayerSessionContext);
