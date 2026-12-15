import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';

import { emailOk } from '../auth/signupForm';
import { requestPasswordRecovery } from '../auth/passwordReset';
import { panelErrorFor } from './errors';
import { PanelFormFrame } from './PanelFormFrame';
import { PANEL_SIGN_IN } from './paths';
import { Button, TextField } from '../ui';
import { color, typography } from '../ui/tokens';

// Copy de Esqueci a senha do Painel (4.2, UX-DR151; revisão de UX de 04/12, UX-DR159).
export const FORGOT_TITLE = 'Esqueci a senha';
export const EMAIL_FIELD = 'E-mail';
export const SEND_LABEL = 'ENVIAR LINK';
export const SENT_TEXT =
  'Se o e-mail for de uma conta da equipe, enviamos um link para definir uma nova senha. Ele vale por 1 hora.';
export const BACK_TO_SIGN_IN = 'Voltar para Entrar';
// [ASSUMPTION: copy] A validação local.
export const EMAIL_EMPTY = 'Digite seu e-mail.';
export const EMAIL_PROBLEM_PT = 'Confira o e-mail: ele precisa ser como nome@exemplo.com.';

/** O limite do contrato (`PasswordRecoveryRequest`). */
const EMAIL_MAX = 254;

/**
 * Esqueci a senha do Painel (4.2, FR-4): o `POST /auth/password-recovery` de
 * sempre (202 igual para qualquer e-mail). Depois do 202, sempre a mesma
 * mensagem e "Voltar para Entrar" (que o formulário também tem); o link do e-mail da equipe abre "Definir
 * senha" em modo de redefinição. 429, 400 e sem rede: o texto do erro, com o
 * campo mantido. O e-mail nunca vai à URL.
 */
export function PanelForgotPassword() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (sent) AccessibilityInfo.announceForAccessibility(SENT_TEXT);
  }, [sent]);

  const trimmed = email.trim();
  const emailError = !tried ? undefined : !trimmed ? EMAIL_EMPTY : !emailOk(trimmed) ? EMAIL_PROBLEM_PT : undefined;

  const submit = async () => {
    if (inFlight.current) return;
    setTried(true);
    setFailure(null);
    if (!trimmed || !emailOk(trimmed)) return;
    inFlight.current = true;
    setSending(true);
    const outcome = await requestPasswordRecovery(trimmed);
    inFlight.current = false;
    if (!mounted.current) return;
    setSending(false);
    if (outcome.kind === 'sent') setSent(true);
    else setFailure(outcome.code);
  };

  const backToSignIn = () => router.replace(PANEL_SIGN_IN);

  if (sent) {
    return (
      <PanelFormFrame testID="panel-forgot-sent">
        <Text style={styles.title} accessibilityRole="header">
          {FORGOT_TITLE}
        </Text>
        <Text style={styles.body} testID="panel-forgot-sent-text">
          {SENT_TEXT}
        </Text>
        <Button label={BACK_TO_SIGN_IN} onPress={backToSignIn} fullWidth testID="panel-forgot-back" />
      </PanelFormFrame>
    );
  }

  return (
    <PanelFormFrame testID="panel-forgot">
      <Text style={styles.title} accessibilityRole="header">
        {FORGOT_TITLE}
      </Text>
      <TextField
        label={EMAIL_FIELD}
        value={email}
        onChangeText={(text) => {
          setFailure(null);
          setEmail(text);
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        maxLength={EMAIL_MAX}
        returnKeyType="send"
        onSubmitEditing={() => void submit()}
        error={emailError}
        errorRole="alert"
        testID="panel-forgot-email"
      />
      {failure ? (
        <Text
          style={styles.failure}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="panel-forgot-failure"
        >
          {panelErrorFor(failure)}
        </Text>
      ) : null}
      <Button label={SEND_LABEL} onPress={() => void submit()} busy={sending} fullWidth testID="panel-forgot-submit" />
      <Button label={BACK_TO_SIGN_IN} variant="ghost" onPress={backToSignIn} fullWidth testID="panel-forgot-back" />
    </PanelFormFrame>
  );
}

const styles = StyleSheet.create({
  title: { ...typography.h1, color: color.ink },
  body: { ...typography.body, color: color.mutedStrong },
  failure: { ...typography.bodyStrong, color: color.redDk, textAlign: 'center' },
});
