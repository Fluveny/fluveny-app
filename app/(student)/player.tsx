import { useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '../../src/api/client';
import { mayHaveSession, useStudent, type StudentProfile } from '../../src/auth/student';
import { messageFor, STAGE_LOCKED } from '../../src/api/errors';
import { badgeLabel, invalidateBadges } from '../../src/badges/badges';
import {
  DASHBOARD_QUERY_KEY,
  dashboardQuery,
  invalidateDashboard,
  type Dashboard,
} from '../../src/dashboard/dashboard';
import { MediaImage } from '../../src/media/registry';
import { RemoteMediaProvider } from '../../src/media/remote';
import { useOnline } from '../../src/network/useOnline';
import { captureError } from '../../src/observability/sentry';
import { ActivityTransition } from '../../src/player/ActivityTransition';
import { useBadgeQueue } from '../../src/player/badgeQueue';
import { needsCompletion, useCompletion, type UngradedOutcome } from '../../src/player/completion';
import { useKeyboardShortcuts } from '../../src/player/keyboard';
import { KeyTargetsContext, useKeyTargetsRegistry } from '../../src/player/keyTargets';
import { PlayerSessionContext, type PlayerMode, type PlayerSession } from '../../src/player/playerSession';
import { PlayerFooter, PlayerFrame, PlayerTop } from '../../src/player/PlayerFrame';
import { playerTarget } from '../../src/player/playerRoute';
import { resolveActivity, type ActivityResult, type FooterAction, type SheetSpec } from '../../src/player/registry';
import { SIGN_UP_PATH } from '../../src/player/StageInvite';
import { StageSummary } from '../../src/player/StageSummary';
import { fromStudentSummary, summarizeStage, type StageSummary as Summary } from '../../src/player/stageStats';
import {
  fetchProgress,
  fetchStageSummary,
  fetchUnitSummary,
  invalidateProgress,
  PROGRESS_QUERY_KEY,
  progressEntries,
  recordedKeys,
  reportReadFailure,
  sendStudentEvent,
  useStudentProgress,
  type StudentProgress,
  type StudentUnitSummary,
} from '../../src/player/studentProgress';
import { useStudyClock } from '../../src/player/studyClock';
import { UnitDone } from '../../src/player/UnitDone';
import { SURVEY_PATH } from '../../src/survey/paths';
import { useSurveyStatus } from '../../src/survey/survey';
import { UNIT_KEY, useStage } from '../../src/player/useStage';
import { ExpressionsProvider, renderPlain, toRenderContext } from '../../src/renderer';
import { BADGE_TOAST_ART, BadgeToast, useDesktopLayout } from '../../src/ui';
import { color, layout, spacing, typography } from '../../src/ui/tokens';
import { sendVisitorEvent } from '../../src/visitor/events';
import type { ProgressEntry } from '../../src/visitor/types';
import { useVisitor } from '../../src/visitor/useVisitor';
import { HOME_PATH } from '../../src/navigation/home';

export const RETRY_LABEL = 'TRY AGAIN';
export const LOADING_LABEL = 'Loading the stage';

// Salvar falhou, só no modo Aluno (2.4, UX-DR111): a ação que disparou a conclusão.
export const SAVING_LABEL = 'SAVING…';
export const SAVE_RETRY_LABEL = 'TRY SAVING AGAIN';
export const SAVE_FAILED = "We couldn't save your answer. Nothing was lost.";

/** O Estágio travado (2.5): a ação que volta ao painel. [ASSUMPTION: copy] */
export const BACK_HOME_LABEL = 'BACK TO HOME';

/** O modo pelo Aluno da sessão: com perfil, o Aluno; `null`, o Visitante; sem resposta ainda, indefinido. */
function modeOf(student: StudentProfile | null | undefined): PlayerMode | null {
  if (student === undefined) return null;
  return student ? 'student' : 'visitor';
}

/** O Progresso com a entrada que acabou de ser gravada, se ele ainda não a tem (só a primeira conclusão vale). */
function withEntry(progress: ProgressEntry[], recorded: ProgressEntry | undefined): ProgressEntry[] {
  if (!recorded || progress.some((entry) => entry.activityKey === recorded.activityKey)) return progress;
  return [...progress, recorded];
}

/**
 * Se o painel diz que a Unidade está concluída (3.9): terminar o último Estágio
 * de novo não a conclui. Sem painel, `null` (não se sabe).
 */
function unitCompletedIn(dashboard: Dashboard | undefined, unitKey: string): boolean | null {
  if (!dashboard) return null;
  const units = Array.isArray(dashboard.units) ? dashboard.units : [];
  return units.some((unit) => unit?.unitKey === unitKey && unit.completed === true);
}

/** Sai do player para a raiz (a boas-vindas do Visitante ou a tela inicial do Aluno), sem confirmação. */
function useLeave() {
  const router = useRouter();
  return useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(HOME_PATH);
  }, [router]);
}

/**
 * Player do Estágio 1, do Visitante e do Aluno. Fechar (✕ ou voltar do Android) volta à
 * boas-vindas sem confirmação, e a Atividade em curso não é gravada. Com a
 * folha de feedback aberta, o voltar também sai do player e não fecha a folha
 * [ASSUMPTION: EXPERIENCE.md, o feedback pede uma decisão explícita].
 *
 * Atividade vista ou pulada (`viewed`/`skipped`) passa pela rota `completions`
 * antes de avançar (1.12): o recibo é guardado, depois o Progresso com xp 0.
 * Sem rede ou com erro, a tela fica com `messageFor(code)` e a ação volta.
 *
 * Expressões Úteis (1.14): o `ExpressionsProvider` em volta da moldura torna
 * tocáveis os trechos `[[rótulo|chave]]` das Atividades. A folha de dicionário
 * fecha com o voltar do Android (o `Modal` o recebe antes do player) e com Esc
 * no web; o voltar do navegador ainda sai do player (UX-DR130, adiado).
 *
 * Fim do Estágio (1.20): o CONTINUAR da última Atividade abre o Resumo do
 * Estágio com o convite ao cadastro, no lugar da boas-vindas; o ✕ e o voltar
 * dele saem para a boas-vindas. Cada Atividade concluída guarda no Progresso o
 * Resultado da primeira Tentativa e o tempo de estudo. Eventos (AD-14): cada
 * Atividade que aparece manda `ACTIVITY_STARTED`, sem esperar e sem mostrar
 * falha; a sessão sai no toque que abre o player (`openPlayer`).
 *
 * Progresso do Aluno (2.4): quem joga é fixado na abertura (`modeOf`): com o
 * Aluno da sessão no cache, ou buscado (`useStudent`), é o Aluno, e a
 * Tentativa, o reveal, a conclusão e o `ACTIVITY_STARTED` vão às rotas
 * `/students/me/*` (o contexto `PlayerSessionContext` leva o modo aos Tipos).
 * O Aluno não grava Progresso nem recibos no aparelho: o chip de XP e o resumo
 * leem `GET /students/me/progress`, relido a cada gravação confirmada. A
 * conclusão que falha mostra "TENTAR SALVAR DE NOVO" com a linha vermelha, e a
 * volta da rede a repete uma vez. Nos dois modos, o tempo de estudo é o do
 * relógio do player (`useStudyClock`, corte de 5 min).
 *
 * Painel e retomada (2.5): o Aluno abre o player em `unidade`, `estagio` e
 * `atividade` (chaves do conteúdo, lidas uma vez na abertura; valor inválido é
 * ignorado). Sem `estagio`, o primeiro Estágio; sem `atividade`, ou com uma que
 * não está no Estágio, a Atividade 1. A Atividade na tela fica na URL
 * (`setParams`, sem histórico), para o `volta` de Entrar depois de um 401. O
 * Visitante ignora os parâmetros. Uma gravação recusada com `STAGE_LOCKED`
 * troca a tela pelo aviso com VOLTAR AO INÍCIO e relê o painel.
 *
 * Conclusão da Unidade (3.9): o Aluno que termina o último Estágio da Unidade
 * pela primeira vez (a Unidade não estava `completed` no painel em cache na
 * abertura; refazer e a Atividade opcional abrem com ela concluída) vê a `UnitDone` no lugar do
 * Resumo do Estágio, com o resumo de `GET /students/me/units/{unitKey}/summary`.
 * Se a rota falhar (409 `UNIT_NOT_COMPLETED`, como numa versão sem catálogo,
 * rede ou 5xx), segue o Resumo do Estágio. CONTINUAR volta ao painel.
 *
 * Badges (3.16): os `newBadges` da Tentativa, da conclusão e da Resposta Livre
 * (nos dois modos) ficam guardados até o CONTINUAR da Atividade que os deu. Se
 * ela não é a última do Estágio, sobe o aviso "New badge!" (um por vez, na
 * ordem recebida); se é, o Resumo do Estágio os lista (e a `UnitDone`, em "You
 * also earned"). Os Badges do Estágio são os desta sessão do player, sem
 * repetir `badgeKey`. Badge novo invalida os Badges e o painel.
 *
 * Computador (7.2): com o `useDesktopLayout`, a moldura ganha o layout do mock
 * (topo de largura total, a cena à esquerda e o painel de 460) e a Expressão
 * Útil abre num diálogo central. Redimensionar não remonta a Atividade.
 *
 * Teclado (7.3): no web, em qualquer largura, Enter aciona a ação principal
 * habilitada, 1–4/A–D escolhem a alternativa, Espaço liga e desliga o microfone
 * e Esc equivale ao ✕ (com a folha de feedback aberta, nada), pelos mesmos
 * handlers do toque (`src/player/keyboard.ts`). No Android, nada muda.
 */
export default function Player() {
  const router = useRouter();
  const leave = useLeave();
  const client = useQueryClient();
  // Quem joga, fixado na abertura: a sessão que vence no meio não troca o modo (o 401 leva a Entrar).
  // Sem sessão possível (o Android sem token), o Visitante, sem perguntar à API.
  const [askStudent] = useState(mayHaveSession);
  const studentQuery = useStudent(askStudent);
  const [fixedMode, setFixedMode] = useState<PlayerMode | null>(
    () => modeOf(studentQuery.data) ?? (askStudent ? null : 'visitor'),
  );
  const mode = fixedMode ?? (studentQuery.isSuccess ? modeOf(studentQuery.data) : null);
  if (fixedMode === null && mode !== null) setFixedMode(mode);
  const online = useOnline();
  // O layout de computador (7.2): o topo de largura total, a cena e o painel; a prévia do Painel nunca liga.
  const desktop = useDesktopLayout();
  const visitor = useVisitor();
  // Onde o Aluno abre o player, lido uma vez na abertura: o `setParams` abaixo não o muda.
  const params = useLocalSearchParams();
  const [target] = useState(() => playerTarget(params));
  const asStudent = mode === 'student';
  const unitKey = (asStudent && target.unidade) || UNIT_KEY;
  // A Unidade do Aluno já concluída antes de abrir: sem a tela de conclusão no fim. Vem do painel em
  // cache; sem ele (recarregar o web, o `volta` depois de Entrar), do painel buscado uma vez na abertura,
  // e a busca que falha conta como concluída (fica o Resumo do Estágio). `null` enquanto não se sabe.
  // A chave é a do `unitKey` do Aluno (o único modo que conclui Unidade).
  const [unitDoneAtOpen, setUnitDoneAtOpen] = useState<boolean | null>(() =>
    unitCompletedIn(client.getQueryData<Dashboard>(DASHBOARD_QUERY_KEY), target.unidade || UNIT_KEY),
  );
  useEffect(() => {
    if (!asStudent || unitDoneAtOpen !== null) return;
    let alive = true;
    client
      .fetchQuery(dashboardQuery())
      .then((dashboard) => {
        if (alive) setUnitDoneAtOpen(unitCompletedIn(dashboard, unitKey) ?? true);
      })
      .catch(() => {
        if (alive) setUnitDoneAtOpen(true);
      });
    return () => {
      alive = false;
    };
  }, [asStudent, unitDoneAtOpen, client, unitKey]);
  const { stage, usefulExpressions, stageNumber, isLastStage, error, missingStage, loading, fetching, retry } =
    useStage(
      unitKey,
      asStudent ? target.estagio : undefined,
      // Só depois de decidir quem joga: senão, o Estágio 1 viria antes do `estagio` do Aluno.
      mode !== null,
    );
  // `null` até o primeiro avanço: a Atividade de abertura (o `atividade` do Aluno, ou a 1).
  const [index, setIndex] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);
  const [footer, setFooter] = useState<FooterAction | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [unitSummary, setUnitSummary] = useState<StudentUnitSummary | null>(null);
  // Os Badges novos desta sessão do player (3.16): os do Estágio (o Resumo) e a fila dos avisos.
  const { stageBadges, toast, receive: onBadges, release: releaseBadges, hide: hideToast } = useBadgeQueue();
  const { store } = visitor;
  // As imagens remotas (8.6): as URLs do Estágio, do resumo da Unidade e dos Badges novos da sessão.
  const remoteMedia = [stage?.media, unitSummary?.media, ...stageBadges.map((badge) => badge.media)];

  // A rede de agora, para o ACTIVITY_STARTED (sem rede, o evento é descartado); antes do efeito que a lê.
  // A sessão (VISITOR_SESSION_STARTED) sai no toque que abre o player (`openPlayer`), não aqui.
  const onlineNow = useRef(online);
  useEffect(() => {
    onlineNow.current = online;
  }, [online]);

  // O voltar do Android é o ✕.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => subscription.remove();
  }, [leave]);

  const activities = useMemo(() => (Array.isArray(stage?.activities) ? stage.activities : []), [stage]);
  const total = activities.length;
  const startIndex = useMemo(() => {
    if (!asStudent || !target.atividade) return 0;
    return Math.max(
      0,
      activities.findIndex((entry) => entry.activityKey === target.atividade),
    );
  }, [asStudent, target.atividade, activities]);
  // Uma resposta com menos Atividades não deixa o índice fora da lista.
  const position = Math.min(index ?? startIndex, Math.max(0, total - 1));
  const activity = activities[position];

  // Título do Estágio em texto puro (a junção dos segmentos), com as Variáveis do Aluno.
  // Antes da primeira leitura do Visitante, vazio: assim o `{name}` não aparece cru.
  const { variables, ready } = visitor;
  const stageTitle = useMemo(() => {
    if (!stage || !ready) return '';
    const { vars, pronoun } = toRenderContext(variables);
    try {
      return renderPlain(stage.title, vars, pronoun);
    } catch (failure) {
      captureError(failure);
      return '';
    }
  }, [stage, variables, ready]);

  // O relógio de estudo da Atividade na tela (os dois modos).
  const clock = useStudyClock(activity?.activityKey);
  // O XP do Aluno vem do servidor, relido a cada gravação confirmada.
  const progress = useStudentProgress(mode === 'student');
  // A leitura que falha vai ao Sentry (menos sem rede e o 401); o chip fica escondido até a próxima.
  const progressError = progress.error;
  useEffect(() => {
    if (progressError) reportReadFailure(progressError);
  }, [progressError]);
  // A gravação confirmada muda o XP do chip e os números do painel.
  const onSaved = useCallback(() => {
    invalidateProgress(client);
    invalidateDashboard(client);
  }, [client]);
  // A sequência recusou a gravação: a tela troca pelo aviso, e o painel é relido (o Estágio está travado).
  const onStageLocked = useCallback(() => {
    setLocked(true);
    invalidateDashboard(client);
  }, [client]);
  // O refazer (2.7): a abertura da Atividade na tela, se ela já tinha registro do Aluno (`replay`,
  // `null` enquanto o Progresso não foi lido) e o `attemptId` da primeira resposta dela.
  const opening = useRef<{ key: string; replay: boolean | null; attemptId: string | null } | null>(null);
  const replayOf = useCallback(
    (activityKey: string): boolean | null => {
      const known = client.getQueryData<StudentProgress>(PROGRESS_QUERY_KEY);
      return known ? recordedKeys(known, unitKey).has(activityKey) : null;
    },
    [client, unitKey],
  );
  const claimReplay = useCallback(
    (activityKey: string, attemptId: string) => {
      if (mode !== 'student') return false;
      let open = opening.current;
      if (!open || open.key !== activityKey) {
        open = { key: activityKey, replay: replayOf(activityKey), attemptId: null };
        opening.current = open;
      }
      // Sem Progresso nem cache: vai sem `replay` (a API trata como primeira).
      if (open.replay === null) open.replay = replayOf(activityKey) ?? false;
      if (!open.replay) return false;
      if (open.attemptId === null) open.attemptId = attemptId;
      return open.attemptId === attemptId;
    },
    [mode, replayOf],
  );
  const session = useMemo<PlayerSession>(
    () => ({ mode: mode ?? 'visitor', clock, onSaved, onStageLocked, claimReplay, onBadges }),
    [mode, clock, onSaved, onStageLocked, claimReplay, onBadges],
  );

  const {
    complete,
    clearError: clearCompletionError,
    completing,
    error: completionError,
    retryable: saveRetryable,
  } = useCompletion(store, activity?.activityKey, stage?.versionId, {
    mode,
    clock,
    onSaved,
    onStageLocked,
    claimReplay,
    onBadges,
  });

  // Uma abertura por Atividade que aparece na tela (também ao refazer: cada abertura do player é outra).
  // Só depois de decidir quem joga: o Aluno pela rota dele, sem `deviceId`.
  const versionId = stage?.versionId;
  const shownKey = summary || unitSummary || !activity || missingStage ? undefined : activity.activityKey;
  const lastStarted = useRef<string | null>(null);
  useEffect(() => {
    if (!mode || !shownKey || !versionId || lastStarted.current === shownKey) return;
    lastStarted.current = shownKey;
    // Abriu outra Atividade: a marca do refazer sai do Progresso de agora e fica fixa até sair dela.
    if (mode === 'student') opening.current = { key: shownKey, replay: replayOf(shownKey), attemptId: null };
    const event = { type: 'ACTIVITY_STARTED', versionId, activityKey: shownKey } as const;
    if (mode === 'student') sendStudentEvent(event, onlineNow.current);
    else sendVisitorEvent(store, event, onlineNow.current);
  }, [mode, store, shownKey, versionId, replayOf]);

  // O Aluno: a Atividade na tela fica na URL, sem entrada no histórico, para voltar a ela depois de um 401
  // (UX-DR118). O Visitante não muda a URL.
  const shownStageKey = stage?.stageKey;
  const { setParams } = router;
  useEffect(() => {
    if (!asStudent || !shownKey || !shownStageKey) return;
    const next = { unidade: unitKey, estagio: shownStageKey, atividade: shownKey };
    const now = playerTarget(params);
    if (now.unidade === next.unidade && now.estagio === next.estagio && now.atividade === next.atividade) return;
    setParams(next);
  }, [asStudent, shownKey, shownStageKey, unitKey, params, setParams]);

  /**
   * Fecha o Estágio. O Aluno (2.7): os números vêm do resumo do servidor
   * (`GET /students/me/units/{unitKey}/stages/{stageKey}/summary`), lido depois
   * da última gravação; ao refazer, são os da primeira conclusão. Se a rota
   * falhar (409, 404, rede, 5xx), o erro vai ao Sentry (menos sem rede e o 401,
   * como as outras leituras do Aluno) e o resumo sai do Progresso relido, como antes. O Visitante:
   * do Progresso do aparelho. Se a leitura do Progresso falhar, usa o em
   * memória (ou o do cache) com a entrada que acabou de ser concluída.
   */
  const finishStage = useCallback(
    async (recorded?: ProgressEntry) => {
      const keys = activities.map((entry) => entry.activityKey);
      if (mode === 'student') {
        // A primeira conclusão da Unidade (3.9): o resumo dela, no lugar do Resumo do Estágio.
        // O último Estágio pode ter concluído a Unidade: os Badges e o painel são relidos, qualquer que seja a tela.
        if (isLastStage) {
          invalidateBadges(client);
          invalidateDashboard(client);
        }
        if (isLastStage && unitDoneAtOpen === false) {
          try {
            const done = await fetchUnitSummary(unitKey);
            setUnitSummary(done);
            return;
          } catch (failure) {
            // A Unidade ainda não concluiu (versão sem catálogo, por exemplo): não é falha.
            if (!(failure instanceof ApiError && failure.status === 409)) reportReadFailure(failure);
          }
        }
        const stageKey = stage?.stageKey;
        if (stageKey) {
          try {
            setSummary(fromStudentSummary(await fetchStageSummary(unitKey, stageKey)));
            return;
          } catch (failure) {
            // Sem rede e o 401 seguem a regra das leituras do Aluno (fora do Sentry).
            reportReadFailure(failure);
          }
        }
        let entries: ProgressEntry[];
        try {
          entries = progressEntries(await fetchProgress(client), unitKey);
        } catch {
          // A falha vai ao Sentry pelo efeito da consulta do Progresso (a mesma).
          const cached = client.getQueryData<StudentProgress>(PROGRESS_QUERY_KEY);
          entries = withEntry(progressEntries(cached, unitKey), recorded);
        }
        setSummary(summarizeStage(entries, keys));
        return;
      }
      let progress = visitor.progress;
      try {
        progress = await store.progress();
      } catch (failure) {
        captureError(failure);
        progress = withEntry(progress, recorded);
      }
      setSummary(summarizeStage(progress, keys));
    },
    [mode, client, store, visitor.progress, activities, unitKey, stage?.stageKey, isLastStage, unitDoneAtOpen],
  );
  const advance = useCallback(
    async (result?: ActivityResult) => {
      let recorded: ProgressEntry | undefined;
      if (result && activity) {
        // O tempo de estudo vai até o toque, sem a espera da conclusão.
        const studyTimeMs = clock.elapsed();
        let xp = result.xp;
        if (needsCompletion(result.outcome)) {
          // A tela fica na falha (com a mensagem) e quando o player já saiu.
          if (!result.recorded && (await complete(result.outcome)).status !== 'done') return;
          xp = 0;
        }
        recorded = {
          activityKey: activity.activityKey,
          outcome: result.outcome,
          xp,
          ...(result.outcome === 'completed' && result.resultPct !== undefined ? { resultPct: result.resultPct } : {}),
          studyTimeMs,
        };
        // O Progresso do Aluno fica no servidor: no aparelho, só o do Visitante.
        if (mode !== 'student') {
          try {
            await store.recordProgress(recorded);
          } catch (failure) {
            captureError(failure);
          }
        }
      }
      setFooter(null);
      setSheet(null);
      // Os Badges da Atividade que terminou: o aviso, se ainda há Atividade; senão, só o Resumo.
      releaseBadges(position + 1 < total);
      if (position + 1 < total) setIndex(position + 1);
      else await finishStage(recorded);
    },
    [activity, position, total, store, complete, clock, mode, finishStage, releaseBadges],
  );
  // A Atividade pode esperar o fim (a Fala trava o microfone enquanto o pular está no ar).
  const onAdvance = useCallback((result?: ActivityResult) => advance(result), [advance]);
  // Concluir sem avançar (a Resposta Livre, 1.18): a falha fica no rodapé, como no avançar.
  const onComplete = useCallback(
    async (outcome: UngradedOutcome) => {
      const { status, result } = await complete(outcome);
      return status === 'done' && result ? result : null;
    },
    [complete],
  );

  // A conclusão em curso ou com falha aparece por cima da ação que a Atividade definiu.
  // O Aluno (2.4): "SALVANDO…", depois, na falha de rede, 5xx ou 429, "TENTAR SALVAR DE NOVO" com a
  // linha vermelha, também sem rede. A recusa do servidor (outro 4xx) mostra `messageFor(code)`.
  const student = mode === 'student';
  const shownFooter = useMemo<FooterAction | null>(() => {
    if (!footer || (!completing && !completionError)) return footer;
    if (student && (completing || saveRetryable)) {
      const { message: _message, ...action } = footer;
      return {
        ...action,
        label: completing ? SAVING_LABEL : SAVE_RETRY_LABEL,
        busy: footer.busy || completing,
        ...(completionError ? { message: SAVE_FAILED, messageOffline: true } : {}),
      };
    }
    return {
      ...footer,
      busy: footer.busy || completing,
      ...(completionError ? { message: messageFor(completionError) } : {}),
    };
  }, [footer, completing, completionError, student, saveRetryable]);
  const shownSheet = useMemo<SheetSpec | null>(() => {
    if (!sheet || (!completing && !completionError)) return sheet;
    return {
      ...sheet,
      ...(completionError ? { error: messageFor(completionError) } : {}),
      actions: completing ? sheet.actions.map((action) => ({ ...action, busy: true })) : sheet.actions,
    };
  }, [sheet, completing, completionError]);

  // A camada de teclado do web (7.3): só com a Atividade na tela e o player em foco na pilha (o
  // cadastro aberto por cima não o aciona). Enter é a ação principal habilitada: a primeira da
  // folha de feedback ou a do rodapé (nunca a secundária, nem sem rede, desabilitada ou `busy`); Esc é o
  // ✕, menos com a folha aberta. Escolher e o microfone são da Atividade (`KeyTargetsContext`).
  const web = Platform.OS === 'web';
  const focused = useIsFocused();
  const { targets: keyTargets, handlers: keyHandlers } = useKeyTargetsRegistry();
  const playing = !locked && !unitSummary && !summary && !loading && mode !== null && !missingStage && !!activity;
  let primaryAction: (() => void) | null = null;
  if (shownSheet) {
    const first = shownSheet.actions[0];
    if (first && !first.busy && !(first.network && !online)) primaryAction = first.onPress;
  } else if (shownFooter && online && shownFooter.variant !== 'ghost' && !shownFooter.disabled && !shownFooter.busy) {
    primaryAction = shownFooter.onPress;
  }
  useKeyboardShortcuts(
    {
      primary: primaryAction,
      choose: (index) => keyHandlers.current.choose?.(index) ?? false,
      mic: () => {
        const mic = keyHandlers.current.mic;
        mic?.();
        return Boolean(mic);
      },
      close: leave,
      feedback: shownSheet !== null,
    },
    web && focused && playing,
  );

  // Quando a rede volta depois de uma falha que pode ser repetida (sem rede, 5xx ou 429), o player
  // repete sozinho a ação do rodapé, uma vez a cada volta, como um toque em TENTAR SALVAR DE NOVO.
  // Na volta, o Progresso que ainda não foi lido (o chip escondido) é buscado de novo.
  const failedAction = useRef<(() => void) | null>(null);
  useEffect(() => {
    failedAction.current = shownFooter?.onPress ?? null;
  }, [shownFooter]);
  const wasOnline = useRef(online);
  const refetchProgress = progress.refetch;
  const progressFailed = progress.isError;
  useEffect(() => {
    const back = online && !wasOnline.current;
    wasOnline.current = online;
    if (!back || !student) return;
    if (progressFailed) void refetchProgress();
    if (completionError && saveRetryable && !completing) failedAction.current?.();
  }, [online, student, completionError, saveRetryable, completing, progressFailed, refetchProgress]);

  // O Estágio travado (2.5): nada se repete nem se grava; VOLTAR AO INÍCIO não depende da rede.
  if (locked) {
    return (
      <PlayerMessage
        onClose={leave}
        online={online}
        desktop={desktop}
        footerOnline
        footer={{ label: BACK_HOME_LABEL, onPress: () => router.dismissTo(HOME_PATH) }}
      >
        <Text style={styles.message} accessibilityRole="alert" accessibilityLiveRegion="polite">
          {messageFor(STAGE_LOCKED)}
        </Text>
      </PlayerMessage>
    );
  }

  if (unitSummary) {
    const cached = client.getQueryData<Dashboard>(DASHBOARD_QUERY_KEY);
    const order = cached?.units?.find((unit) => unit?.unitKey === unitSummary.unitKey)?.order;
    return (
      <RemoteMediaProvider media={remoteMedia}>
        <UnitDoneWithSurvey
          summary={unitSummary}
          name={cached?.name ?? studentQuery.data?.name ?? null}
          unitOrder={order}
          onContinue={() => router.dismissTo(HOME_PATH)}
          onSurvey={() => router.replace(SURVEY_PATH)}
          alsoEarned={stageBadges}
        />
      </RemoteMediaProvider>
    );
  }

  if (summary && stage) {
    return (
      <RemoteMediaProvider media={remoteMedia}>
        <StageSummary
          stageNumber={stageNumber}
          stageTitle={stageTitle}
          completion={stage.completion}
          summary={summary}
          online={online}
          onClose={leave}
          onSignUp={() => router.navigate(SIGN_UP_PATH)}
          onContinue={student ? () => router.dismissTo(HOME_PATH) : undefined}
          badges={stageBadges}
        />
      </RemoteMediaProvider>
    );
  }

  // Quem joga não foi decidido e a busca do Aluno falhou: nada é enviado, e TENTAR DE NOVO busca de novo.
  if (mode === null && studentQuery.isError) {
    const failure = studentQuery.error;
    return (
      <PlayerMessage
        onClose={leave}
        online={online}
        desktop={desktop}
        footer={{
          label: RETRY_LABEL,
          onPress: () => void studentQuery.refetch(),
          busy: studentQuery.isFetching,
        }}
      >
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {messageFor(failure instanceof ApiError ? failure.code : undefined)}
        </Text>
      </PlayerMessage>
    );
  }

  if (loading || mode === null) {
    return (
      <PlayerMessage onClose={leave} online={online} desktop={desktop}>
        <ActivityIndicator size="large" color={color.blue} accessibilityLabel={LOADING_LABEL} />
      </PlayerMessage>
    );
  }

  // Com o Estágio já na tela, um erro posterior não troca a Atividade em curso.
  if (!stage || !activity || missingStage) {
    const code = error instanceof ApiError ? error.code : missingStage || stage ? 'NOT_FOUND' : undefined;
    return (
      <PlayerMessage
        onClose={leave}
        online={online}
        desktop={desktop}
        footer={{ label: RETRY_LABEL, onPress: retry, busy: fetching }}
      >
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {messageFor(code)}
        </Text>
      </PlayerMessage>
    );
  }

  const current = activity;
  const Activity = resolveActivity(current.type);
  // Os trechos de Expressão Útil abrem a folha de dicionário; com a de feedback aberta, não (UX-DR129).
  // O chip do Aluno é o XP do servidor, escondido até a primeira leitura.
  const serverXp = progress.data?.xpTotal;
  const xp = student ? (typeof serverXp === 'number' ? serverXp : undefined) : visitor.xp;
  return (
    <PlayerSessionContext.Provider value={session}>
      <RemoteMediaProvider media={remoteMedia}>
        <ExpressionsProvider expressions={usefulExpressions} disabled={shownSheet !== null} dialog={desktop}>
          <KeyTargetsContext.Provider value={web ? keyTargets : null}>
            <PlayerFrame
              desktop={desktop}
              keyboard={web}
              stageNumber={stageNumber}
              stageTitle={stageTitle}
              position={position + 1}
              total={total}
              xp={xp}
              online={online}
              footer={shownFooter}
              sheet={shownSheet}
              onClose={leave}
              contentKey={current.activityKey}
              bleed={Activity.bleed === true}
              onInteraction={clock.touch}
              overlay={
                toast ? (
                  <BadgeToast
                    key={toast.badgeKey}
                    name={toast.name}
                    criteria={toast.criteria}
                    art={<MediaImage mediaKey={toast.mediaKey} alt={badgeLabel(toast)} size={BADGE_TOAST_ART} />}
                    onHide={hideToast}
                  />
                ) : null
              }
            >
              <ActivityTransition id={current.activityKey}>
                {/* O componente vem do registro: um Tipo sem componente cai em "Atividade em preparação". */}
                {createElement(Activity, {
                  key: current.activityKey,
                  activity: current,
                  versionId: stage.versionId,
                  setFooter,
                  setSheet,
                  advance: onAdvance,
                  complete: onComplete,
                  clearCompletionError,
                })}
              </ActivityTransition>
            </PlayerFrame>
          </KeyTargetsContext.Provider>
        </ExpressionsProvider>
      </RemoteMediaProvider>
    </PlayerSessionContext.Provider>
  );
}

/**
 * A `UnitDone` com a entrada da pesquisa (3.10): o botão some só com a
 * pesquisa respondida; enquanto lê, ou se a leitura falha, ele fica (o POST
 * decide). A consulta só existe aqui, no modo Aluno: o Visitante nunca a faz.
 */
function UnitDoneWithSurvey({
  onSurvey,
  ...props
}: Omit<Parameters<typeof UnitDone>[0], 'onSurvey'> & { onSurvey: () => void }) {
  const survey = useSurveyStatus();
  return <UnitDone {...props} onSurvey={survey.data?.answered === true ? undefined : onSurvey} />;
}

/**
 * Carregando ou erro: o ✕ fica, o conteúdo no centro e, no erro, TENTAR DE NOVO no rodapé. No
 * computador (7.2), o topo de largura total e o rodapé na largura do painel.
 */
function PlayerMessage({
  children,
  onClose,
  online,
  desktop,
  footer = null,
  footerOnline = false,
}: {
  children: React.ReactNode;
  onClose: () => void;
  online: boolean;
  desktop: boolean;
  footer?: FooterAction | null;
  /** A ação do rodapé não chama o servidor: fica de pé sem rede. */
  footerOnline?: boolean;
}) {
  return (
    <SafeAreaView
      style={[styles.screen, desktop ? styles.screenDesktop : null]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <PlayerTop onClose={onClose} online={online} desktop={desktop} />
      <View style={styles.center}>{children}</View>
      <View style={desktop ? styles.footerDesktop : null} testID="player-message-footer">
        <PlayerFooter footer={footer} online={online || footerOnline} desktop={desktop} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  screenDesktop: { backgroundColor: color.canvas },
  footerDesktop: { width: '100%', maxWidth: layout.playerPanel, alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.screenX },
  message: { ...typography.bodyStrong, color: color.ink, textAlign: 'center' },
});
