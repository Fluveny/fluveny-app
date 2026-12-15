import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { messageFor, UNKNOWN_ERROR } from '../api/errors';
import { FormFrame } from '../auth/FormFrame';
import { OFFLINE_LABEL, OFFLINE_TEXT } from '../network/text';
import { useOnline } from '../network/useOnline';
import { captureError } from '../observability/sentry';
import { CloseButton } from '../player/PlayerFrame';
import { Alex, Button, EndCard, RatingScale, StatusBanner, TextField, type RatingPoint } from '../ui';
import { color, size, spacing, typography } from '../ui/tokens';
import { answerSurvey, SURVEY_COMMENT_MAX, surveyBody } from './survey';

// Copy da pesquisa (3.10, EXPERIENCE.md Voice and Tone, UX-DR106, UX-DR107).
// Do EXPERIENCE.md/Letras: o eyebrow, a frase de confiança, SEND e o agradecimento.
export const SURVEY_EYEBROW = 'QUICK SURVEY · OPTIONAL';
export const CONFIDENCE_QUESTION = 'I feel more confident introducing myself in English.';
export const SURVEY_SEND = 'SEND';
export const SURVEY_THANKS = 'Thanks for answering!';
export const SURVEY_THANKS_LINE = 'It helps the team improve the next units.';
// [ASSUMPTION: copy] Propostos na 3.10, a revisar com UX e Letras.
export const SURVEY_TITLE = 'How was Unit 1?';
export const OVERALL_QUESTION = 'How would you rate the unit?';
export const SCALE_DISAGREE = 'DISAGREE';
export const SCALE_AGREE = 'AGREE';
export const COMMENT_LABEL = 'Anything else you want to tell us? (optional)';
export const SURVEY_CLOSE_LABEL = 'Close the survey';
export const SURVEY_CONTINUE = 'CONTINUE';
/** Os nomes curtos das escalas no rótulo de cada ponto ("Confidence: 4 of 5"). */
export const CONFIDENCE_NAME = 'Confidence';
export const OVERALL_NAME = 'Unit rating';

type Props = {
  /** Já respondida (o `GET` disse `answered: true`): abre no agradecimento. */
  answered: boolean;
  /** O ✕ e o voltar: fecham sem gravar e voltam ao painel. */
  onClose: () => void;
  /** O CONTINUE do agradecimento: volta ao painel. */
  onDone: () => void;
};

/**
 * A pesquisa de satisfação do fim da Unidade (3.10, FR-34, UX-DR106,
 * UX-DR107): "QUICK SURVEY · OPTIONAL", as escalas de 1 a 5 de confiança e de
 * nota geral, o comentário opcional e SEND, liberado só com as duas notas.
 * Depois do 201 (ou do 409, que diz que já estava gravada): Alex `cheer`,
 * "Thanks for answering!" e CONTINUE. Outro erro: `messageFor(code)` e SEND
 * de novo. O comentário fica só no `TextField` e no corpo do POST: nunca é
 * mostrado como conteúdo (nem pelo `RenderedText`), nem vai a cache ou Sentry.
 */
export function SurveyScreen({ answered, onClose, onDone }: Props) {
  const client = useQueryClient();
  const online = useOnline();
  const [confidence, setConfidence] = useState<RatingPoint | null>(null);
  const [overall, setOverall] = useState<RatingPoint | null>(null);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const inFlight = useRef(false);

  // Respondida agora, ou a releitura chegou com `answered: true` (o cache estava velho ou o GET falhou): o agradecimento.
  const done = answered || sent;

  // No computador (7.2), no cartão central de 560: o agradecimento já tem Alex; o formulário o ganha no topo.
  if (done) {
    return (
      <EndCard>
        <FormFrame
          testID="survey-thanks"
          footer={<Button label={SURVEY_CONTINUE} onPress={onDone} fullWidth testID="survey-continue" />}
        >
          <View style={styles.top}>
            <CloseButton onPress={onClose} label={SURVEY_CLOSE_LABEL} testID="survey-close" />
          </View>
          <View style={styles.grow} />
          <View style={styles.alex}>
            <Alex pose="cheer" size={size.stageAlex} />
          </View>
          <View style={styles.heading}>
            <Text style={styles.title} accessibilityRole="header">
              {SURVEY_THANKS}
            </Text>
            <Text style={styles.line}>{SURVEY_THANKS_LINE}</Text>
          </View>
          <View style={styles.grow} />
        </FormFrame>
      </EndCard>
    );
  }

  const ready = confidence !== null && overall !== null;
  const send = async () => {
    if (!ready || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      await answerSurvey(client, surveyBody(confidence, overall, comment));
      setSent(true);
      // O SEND, que tinha o foco, some: o leitor de tela ouve o agradecimento.
      AccessibilityInfo.announceForAccessibility(`${SURVEY_THANKS} ${SURVEY_THANKS_LINE}`);
    } catch (failure) {
      // Só o status e o código vão ao Sentry (a mensagem do `ApiError`); nunca o corpo.
      if (!(failure instanceof ApiError)) captureError(failure);
      setError(messageFor(failure instanceof ApiError ? failure.code : UNKNOWN_ERROR));
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  return (
    <EndCard alex>
      <FormFrame
        testID="survey"
        footer={
          <>
            {error && online ? (
              <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}
            <Button
              label={online ? SURVEY_SEND : OFFLINE_LABEL}
              disabled={!ready || !online}
              busy={sending}
              onPress={() => void send()}
              fullWidth
              testID="survey-send"
            />
          </>
        }
      >
        <View style={styles.top}>
          <CloseButton onPress={onClose} label={SURVEY_CLOSE_LABEL} testID="survey-close" />
        </View>
        {online ? null : <StatusBanner tone="offline" text={OFFLINE_TEXT} />}
        <View style={styles.heading}>
          <Text style={styles.eyebrow}>{SURVEY_EYEBROW}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {SURVEY_TITLE}
          </Text>
        </View>
        <View style={styles.question}>
          <Text style={styles.prompt}>{CONFIDENCE_QUESTION}</Text>
          <RatingScale
            name={CONFIDENCE_NAME}
            value={confidence}
            onChange={setConfidence}
            question={CONFIDENCE_QUESTION}
            low={SCALE_DISAGREE}
            high={SCALE_AGREE}
            disabled={sending}
            testID="survey-confidence"
          />
        </View>
        <View style={styles.question}>
          <Text style={styles.prompt}>{OVERALL_QUESTION}</Text>
          <RatingScale
            name={OVERALL_NAME}
            value={overall}
            onChange={setOverall}
            question={OVERALL_QUESTION}
            disabled={sending}
            testID="survey-overall"
          />
        </View>
        <TextField
          label={COMMENT_LABEL}
          value={comment}
          onChangeText={setComment}
          multiline
          maxLength={SURVEY_COMMENT_MAX}
          editable={!sending}
          testID="survey-comment"
        />
      </FormFrame>
    </EndCard>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', marginHorizontal: -spacing[2] },
  heading: { gap: spacing[2] },
  eyebrow: { ...typography.eyebrow, color: color.mutedStrong },
  title: { ...typography.display, color: color.ink },
  line: { ...typography.bodyStrong, color: color.mutedStrong },
  question: { gap: spacing[3] },
  prompt: { ...typography.item, color: color.ink },
  error: { ...typography.bodyStrong, color: color.redDk, textAlign: 'center' },
  alex: { alignItems: 'center' },
  grow: { flexGrow: 1 },
});
