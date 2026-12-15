import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { messageFor } from '../../api/errors';
import { PRIVACY_LINK, PRIVACY_PATH, TERMS_LINK, TERMS_PATH } from '../../legal/paths';
import { captureError } from '../../observability/sentry';
import {
  chooseVariant,
  RenderedText,
  renderPlain,
  tokenizeVariables,
  useRenderVars,
  type ContentText,
  type RenderVars,
} from '../../renderer';
import { AVATAR_PREFIX, LIKES_PREFIX } from '../../renderer/useRenderVars';
import { Button, Card, Kbd, MicButton, NoticeSheet, SceneFrame, SpeechBubble, TextLink } from '../../ui';
import { color, fontFamily, spacing, typography } from '../../ui/tokens';
import { useVisitor } from '../../visitor/useVisitor';
import { useDesktopScene } from '../desktopScene';
import { useKeyTarget } from '../keyTargets';
import type { ActivityProps, ActivityView } from '../registry';
import { useEvaluation, type Answer } from '../useEvaluation';
import { privacyText } from '../speechPrivacy';
import { chooseSpeechTarget } from '../speechTarget';
import { useSpeechRecognition } from '../useSpeechRecognition';

export { PRIVACY_TEXT, privacyText } from '../speechPrivacy';

type SpeechView = Extract<ActivityView, { type: 'speech' }>;

/** O pular da Fala (EXPERIENCE.md, Voice and Tone: nunca "Pular"). */
export const SKIP_LABEL = "I CAN'T SPEAK RIGHT NOW";
/** O botão que aceita o aviso de privacidade. */
export const PRIVACY_OK_LABEL = 'GOT IT';
/** Botão (`ghost`) para as configurações do App, com a permissão negada (UX-DR113). */
export const ALLOW_MIC_LABEL = 'Allow microphone';
/** O flag do aviso de privacidade na loja do Visitante (não é Variável do Aluno). */
export const PRIVACY_SEEN_KEY = 'speech-privacy';
/** O título do painel de expressões de apoio (3.6) `[ASSUMPTION]`. */
export const EXPRESSIONS_TITLE = 'Expressions you can use';

/** A dica de teclado sob o microfone, no computador (7.3; mock aprovado): "or press [Space]" `[ASSUMPTION: copy]`. */
export const MIC_KEY_HINT = 'or press ';

/** O balão de quem ouve a Fala, quando não é Alex (3.6, EXPERIENCE.md). */
export function listeningLine(listener: string): string {
  return `The ${listener} is listening`;
}

/** A origem da frase personalizada (UX-DR125): "to the <listener>", ou "to Alex". */
export function originLine(listener?: string | null): string {
  return `Built from your choices. You'll read this to ${listener ? `the ${listener}` : 'Alex'}.`;
}

/** Só as Variáveis das escolhas (`avatar.*` e `likes.*`), sem o nome e o país. */
function choiceVars(vars: RenderVars): Record<string, string> {
  const chosen: Record<string, string> = {};
  for (const [key, value] of Object.entries(vars)) {
    if (key.startsWith(AVATAR_PREFIX) || key.startsWith(LIKES_PREFIX)) chosen[key] = value;
  }
  return chosen;
}

/**
 * `loading`: lendo o flag. `pending`: falta o aviso (abre quando o microfone
 * está pronto). `closed`: fechado sem decidir (o toque no microfone o reabre).
 * `accepted`: visto, neste aparelho ou agora.
 */
type Notice = 'loading' | 'pending' | 'closed' | 'accepted';

/**
 * Fala "It's your turn" (FR-16, UX-DR74, UX-DR75, UX-DR112 a UX-DR114): a cena
 * com Alex `listen`, o enunciado, a frase-alvo com as Variáveis do Aluno e o
 * microfone. Antes do primeiro uso no aparelho, a folha de privacidade; ENTENDI
 * segue para a permissão do sistema. A transcrição sai com as Variáveis do
 * Aluno trocadas pelos tokens e vai pelo `useEvaluation` (o microfone dispara a
 * Tentativa, sem VERIFICAR). "NÃO POSSO FALAR AGORA" pula (`skipped`, xp 0)
 * até haver Resultado; com o microfone indisponível, vira o botão primário.
 *
 * Com escolhas (3.6): a frase é a escolhida por `chooseSpeechTarget` (a mesma
 * regra da API), com a linha de origem quando veio de `personalized`. Com
 * `listener`, a cena fica sem Alex e o balão diz quem ouve. Com `expressions`,
 * o painel de expressões de apoio, com os termos tocáveis (folha da 1.14).
 *
 * No computador (7.2), a moldura desenha a cena à esquerda: a Fala diz a cena
 * do conteúdo com Alex `listen` (ou sem Alex, com `listener`) e põe a frase-alvo
 * no painel, com o microfone.
 */
export function SpeechActivity({ activity, versionId, setFooter, setSheet, advance }: ActivityProps) {
  const context = useRenderVars();
  const { store } = useVisitor();
  const view = activity as SpeechView;
  const desktopScene = useDesktopScene();
  const listener = view.listener;
  const sceneKey = view.scene;
  useEffect(() => {
    desktopScene?.report({ scene: sceneKey, pose: listener ? null : 'listen' });
  }, [desktopScene, sceneKey, listener]);
  const [heard, setHeard] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>('loading');

  useEffect(() => {
    let alive = true;
    store
      .seen(PRIVACY_SEEN_KEY)
      .catch((error: unknown) => {
        captureError(error);
        return false;
      })
      .then((seen) => {
        if (alive) setNotice(seen ? 'accepted' : 'pending');
      });
    return () => {
      alive = false;
    };
  }, [store]);

  // A frase exibida: a primeira personalizada que se aplica ou a reserva (3.6).
  const { vars, pronoun } = context;
  const sentence = useMemo(() => chooseSpeechTarget(view, vars, pronoun), [view, vars, pronoun]);

  // A EXPECTED ANSWER mostra a frase escolhida aqui, a que o aluno viu. Para o Aluno, é a mesma
  // do servidor quando o perfil em cache está em dia; para o Visitante, o servidor não tem as
  // escolhas do aparelho e devolveria a reserva.
  const expectedLines = useCallback(
    (expected: Answer): ContentText[] =>
      'transcript' in expected && typeof expected.transcript === 'string' ? [sentence.text] : [],
    [sentence.text],
  );

  // Envia a Tentativa: o `check` vem do `useEvaluation`, logo abaixo.
  const send = useRef<(transcript: string) => void>(() => {});
  const onFinal = useCallback((transcript: string) => send.current(transcript), []);
  const mic = useSpeechRecognition({ onFinal });
  // As funções do microfone são estáveis; o objeto `mic` muda a cada render.
  const { cancel, clearMessage, requestAccess, toggle } = mic;

  const onRetry = useCallback(() => {
    setHeard(null);
    clearMessage();
  }, [clearMessage]);

  const { phase, attempts, check, error } = useEvaluation({
    activity,
    versionId,
    setFooter,
    setSheet,
    advance,
    answer: null,
    trigger: 'activity',
    heard,
    onRetry,
    expectedLines,
  });

  // Antes de enviar, o nome e o país viram tokens ({name}): faz o possível para o valor não ir à API.
  // A palavra que a frase-alvo também tem como literal (o aluno se chama Alex) fica como veio.
  // As escolhas (avatar e gostos) entram renderizadas e contam como literal: com o nome Hazel e
  // os olhos `hazel`, "my eyes are hazel" fica como veio. O nome e o país seguem crus.
  const target = useMemo(() => {
    try {
      return renderPlain(chooseVariant(sentence.text, pronoun), choiceVars(vars));
    } catch (failure) {
      captureError(failure);
      return undefined;
    }
  }, [sentence.text, pronoun, vars]);
  useEffect(() => {
    send.current = (transcript: string) => {
      setHeard(transcript);
      void check({ type: 'speech', transcript: tokenizeVariables(transcript, vars, undefined, target) });
    };
  }, [check, vars, target]);

  // Pular passa pela rota `completions` no player (recibo, depois Progresso com xp 0);
  // a falha fica no rodapé, com a folha de aviso fechada.
  // Enquanto a conclusão está no ar, o microfone fica travado (nunca Tentativa e conclusão juntas).
  const [skipping, setSkipping] = useState(false);
  const skip = useCallback(async () => {
    cancel();
    setNotice((value) => (value === 'pending' ? 'closed' : value));
    setSkipping(true);
    try {
      await advance({ outcome: 'skipped', xp: 0 });
    } finally {
      setSkipping(false);
    }
  }, [cancel, advance]);
  const onSkip = useCallback(() => void skip(), [skip]);

  const unavailable = mic.status === 'unavailable';
  const answering = phase === 'answering' || phase === 'checking';

  // O rodapé é da Fala enquanto o aluno responde: o pular, até haver Resultado. Com o
  // microfone indisponível, ele é o botão primário sempre (senão, depois de um TENTAR
  // DE NOVO, não haveria saída). A falha de envio vai na legenda do microfone.
  useEffect(() => {
    if (!answering) return;
    if (attempts > 0 && !unavailable) {
      setFooter(null);
      return;
    }
    setFooter({
      label: SKIP_LABEL,
      variant: unavailable ? 'primary' : 'ghost',
      busy: phase === 'checking',
      onPress: onSkip,
    });
  }, [answering, attempts, unavailable, phase, onSkip, setFooter]);

  const accepting = useRef(false);
  const onAccept = useCallback(async () => {
    if (accepting.current) return;
    accepting.current = true;
    setNotice('accepted');
    try {
      await store.markSeen(PRIVACY_SEEN_KEY);
    } catch (failure) {
      captureError(failure);
    }
    await requestAccess();
  }, [store, requestAccess]);

  const onMic = useCallback(() => {
    if (notice !== 'accepted') {
      setNotice('pending');
      return;
    }
    toggle();
  }, [notice, toggle]);

  // A folha é um Modal por cima de tudo: fecha sem decidir antes de abrir a política ou os termos.
  // Na volta, o toque no microfone a abre de novo.
  const openLegal = useCallback((path: typeof PRIVACY_PATH | typeof TERMS_PATH) => {
    setNotice((value) => (value === 'pending' ? 'closed' : value));
    router.navigate(path);
  }, []);

  // O microfone aceita o toque: o mesmo `onMic` vai para o Espaço do teclado (7.3), só enquanto o
  // aluno responde; indisponível, nada.
  const micEnabled = answering && phase !== 'checking' && mic.status !== 'checking' && !skipping;
  useKeyTarget('mic', micEnabled && !unavailable ? onMic : null);

  const ready = mic.status === 'idle' || mic.status === 'listening';
  const noticeOpen = notice === 'pending' && ready;
  const denied = unavailable && mic.reason === 'denied' && Platform.OS !== 'web';

  const targetBlock = (
    <>
      {view.listener ? (
        <SpeechBubble narration testID="speech-listener">
          {listeningLine(view.listener)}
        </SpeechBubble>
      ) : null}
      <Card testID="speech-target">
        <RenderedText style={styles.target} text={sentence.text} vars={context.vars} pronoun={context.pronoun} />
        {sentence.personalized ? (
          <Text style={styles.origin} testID="speech-origin">
            {originLine(view.listener)}
          </Text>
        ) : null}
      </Card>
    </>
  );
  return (
    <View style={styles.body} testID="speech-activity">
      <View style={desktopScene ? styles.headDesktop : styles.head}>
        <RenderedText
          style={styles.title}
          accessibilityRole="header"
          text={view.title}
          vars={context.vars}
          pronoun={context.pronoun}
        />
        {view.prompt ? (
          <RenderedText style={styles.prompt} text={view.prompt} vars={context.vars} pronoun={context.pronoun} />
        ) : null}
      </View>
      {desktopScene ? (
        // No computador, a cena é da moldura: o balão de quem ouve e a frase-alvo vão direto no painel.
        <View style={styles.targetDesktop} testID="speech-target-panel">
          {targetBlock}
        </View>
      ) : (
        <SceneFrame scene={view.scene} pose={view.listener ? null : 'listen'} testID="speech-scene">
          {targetBlock}
        </SceneFrame>
      )}
      {view.expressions && view.expressions.length > 0 ? (
        <View style={desktopScene ? null : styles.expressions}>
          <Card testID="speech-expressions">
            <Text style={styles.expressionsTitle} accessibilityRole="header">
              {EXPRESSIONS_TITLE}
            </Text>
            {view.expressions.map((line, index) => (
              <RenderedText
                key={index}
                style={styles.expression}
                text={line}
                vars={context.vars}
                pronoun={context.pronoun}
                testID={`speech-expression-${index + 1}`}
              />
            ))}
          </Card>
        </View>
      ) : null}
      <View style={desktopScene ? styles.micDesktop : styles.mic}>
        <MicButton
          listening={mic.status === 'listening'}
          disabled={unavailable}
          onPress={micEnabled ? onMic : undefined}
          message={error ? messageFor(error) : (mic.message ?? undefined)}
        />
        {desktopScene && !unavailable ? (
          <Text style={styles.keys} testID="speech-keys">
            {MIC_KEY_HINT}
            <Kbd>Space</Kbd>
          </Text>
        ) : null}
        {denied ? (
          // Embrulhado: o `Button` se alinha ao início no eixo cruzado, e a coluna centra o embrulho.
          <View>
            <Button
              label={ALLOW_MIC_LABEL}
              variant="ghost"
              small
              onPress={() => {
                Linking.openSettings().catch(captureError);
              }}
              testID="speech-allow-mic"
            />
          </View>
        ) : null}
      </View>
      <NoticeSheet
        open={noticeOpen}
        text={privacyText()}
        confirmLabel={PRIVACY_OK_LABEL}
        onConfirm={() => void onAccept()}
        declineLabel={SKIP_LABEL}
        onDecline={onSkip}
        onRequestClose={() => setNotice('closed')}
        // No computador, diálogo central, como a Expressão Útil.
        dialog={desktopScene !== null}
        links={
          <>
            <TextLink label={PRIVACY_LINK} onPress={() => openLegal(PRIVACY_PATH)} testID="speech-privacy-policy" />
            <TextLink label={TERMS_LINK} onPress={() => openLegal(TERMS_PATH)} testID="speech-privacy-terms" />
          </>
        }
        testID="speech-privacy"
      />
    </View>
  );
}

/** A cena ocupa a largura toda: a moldura tira o recuo lateral. */
SpeechActivity.bleed = true;

const styles = StyleSheet.create({
  body: { gap: spacing[4] },
  head: { paddingHorizontal: spacing.screenX, gap: spacing[2] },
  headDesktop: { gap: spacing[2] },
  targetDesktop: { gap: spacing[3] },
  title: { ...typography.title, color: color.ink },
  prompt: { ...typography.body, color: color.mutedStrong },
  target: { ...typography.target, color: color.ink },
  origin: { ...typography.caption, color: color.mutedStrong, marginTop: spacing[2] },
  expressions: { paddingHorizontal: spacing.screenX },
  expressionsTitle: {
    ...typography.eyebrow,
    fontFamily: fontFamily[900],
    fontWeight: '900',
    color: color.blue,
    textTransform: 'uppercase',
    marginBottom: spacing[2],
  },
  expression: { ...typography.bodyStrong, color: color.ink, marginTop: spacing[1] },
  mic: { alignItems: 'center', gap: spacing[2], paddingHorizontal: spacing.screenX },
  micDesktop: { alignItems: 'center', gap: spacing[2] },
  keys: { ...typography.caption, color: color.mutedStrong, textAlign: 'center' },
});
