import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { captureError } from '../observability/sentry';
import { panelErrorFor } from './errors';
import { LOADING_LABEL } from './PanelShell';
import { devStaffAccounts, type DevAccount } from '../dev/accounts';
import { PanelFormFrame } from './PanelFormFrame';
import { PANEL_FORGOT_PASSWORD, PANEL_ROOT } from './paths';
import { clearSessionEnded, signInStaff, staffSessionEnded, useStaff } from './staff';
import { Button, TextField } from '../ui';
import { color, size, spacing, typography } from '../ui/tokens';
import { useDocumentLang } from '../ui/useDocumentLang';

// Copy de Entrar no Painel (4.2, UX-DR151; revisão de UX de 04/12, UX-DR159). Os erros, em `src/staff/errors.ts`.
export const PANEL_SIGN_IN_TITLE = 'Entrar no Painel';
export const EMAIL_FIELD = 'E-mail';
export const PASSWORD_FIELD = 'Senha';
export const SIGN_IN_LABEL = 'ENTRAR';
export const FORGOT_LINK = 'Esqueci a senha';
// [ASSUMPTION: copy] A validação local só de preenchimento.
export const EMAIL_EMPTY = 'Digite seu e-mail.';
export const PASSWORD_EMPTY = 'Digite sua senha.';
/** O aviso da sessão que terminou no meio do uso (decisão de 04/12). */
export const SESSION_ENDED = 'Sua sessão terminou. Entre de novo.';
/** O aviso da conta desativada no meio do uso (4.3, UX-DR157). */
export const ACCOUNT_DEACTIVATED_NOTICE = 'Sua conta foi desativada.';
/** Os atalhos das contas locais, só no desenvolvimento (`src/dev/accounts.ts`). */
export const DEV_ACCOUNTS_TITLE = 'Contas de teste (só no desenvolvimento)';

/** O limite do contrato (`LoginRequest`). */
const EMAIL_MAX = 254;
const PASSWORD_MAX = 256;

/**
 * Entrar no Painel (4.2, FR-3): e-mail e senha, validação local só de
 * preenchimento e o `POST /auth/staff/login`. Com sucesso, vai à raiz do Painel
 * (a primeira área do papel), sem Entrar no histórico. Erro: o texto pt-BR no
 * lugar do erro, com os campos mantidos. Com sessão da equipe, vai direto ao
 * Painel. Se a sessão terminou no meio do uso (um 401), mostra o aviso até o
 * próximo envio: "Sua conta foi desativada." quando o 401 é
 * `ACCOUNT_DEACTIVATED` (4.3), senão "Sua sessão terminou. Entre de novo.".
 */
export function PanelSignIn() {
  useDocumentLang('pt-BR');
  const router = useRouter();
  const client = useQueryClient();
  const staff = useStaff();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [ended, setEnded] = useState(staffSessionEnded);
  // Cada leitura do `/staff/me` daqui pode guardar o motivo (aberta já com a sessão de uma conta
  // desativada, ou relida ao montar): lido a cada leitura nova, e mostrado até o próximo envio.
  const readAt = staff.isPending ? null : staff.dataUpdatedAt;
  const [seenAt, setSeenAt] = useState<number | null>(null);
  if (readAt !== null && readAt !== seenAt) {
    setSeenAt(readAt);
    const reason = staffSessionEnded();
    if (reason && !ended) setEnded(reason);
  }
  // O motivo vale uma vez: limpo ao montar e depois de cada leitura, fora do render (StrictMode).
  useEffect(() => clearSessionEnded(), [seenAt]);
  /** Dois toques no mesmo quadro passariam pelo `sending` (estado): o ref barra o segundo POST. */
  const inFlight = useRef(false);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const devAccounts = devStaffAccounts();
  const fillDevAccount = (account: DevAccount) => {
    setFailure(null);
    setEmail(account.email);
    setPassword(account.password ?? '');
    if (!account.password) passwordRef.current?.focus();
  };

  const emailError = tried && !email.trim() ? EMAIL_EMPTY : undefined;
  const passwordError = tried && !password ? PASSWORD_EMPTY : undefined;

  const submit = async () => {
    if (inFlight.current) return;
    setTried(true);
    setFailure(null);
    setEnded(null);
    if (!email.trim() || !password) return;
    inFlight.current = true;
    setSending(true);
    try {
      await signInStaff(client, email, password);
      if (mounted.current) router.replace(PANEL_ROOT);
    } catch (error) {
      if (!(error instanceof ApiError)) captureError(error);
      if (mounted.current) setFailure(error instanceof ApiError ? error.code : UNKNOWN_ERROR);
    } finally {
      inFlight.current = false;
      if (mounted.current) setSending(false);
    }
  };

  // Já com sessão (e fora de um envio, que leva à raiz por conta própria): direto ao Painel.
  if (staff.data && !sending) return <Redirect href={PANEL_ROOT} />;
  if (staff.isPending) {
    return (
      <View style={styles.loading} testID="panel-signin-loading">
        <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
      </View>
    );
  }

  return (
    <PanelFormFrame testID="panel-signin">
      <Text style={styles.title} accessibilityRole="header">
        {PANEL_SIGN_IN_TITLE}
      </Text>
      {ended ? (
        <Text style={styles.notice} accessibilityRole="alert" testID="panel-signin-session-ended">
          {ended === 'deactivated' ? ACCOUNT_DEACTIVATED_NOTICE : SESSION_ENDED}
        </Text>
      ) : null}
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
        textContentType="username"
        maxLength={EMAIL_MAX}
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        error={emailError}
        errorRole="alert"
        testID="panel-signin-email"
      />
      <TextField
        label={PASSWORD_FIELD}
        inputRef={passwordRef}
        value={password}
        onChangeText={(text) => {
          setFailure(null);
          setPassword(text);
        }}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        maxLength={PASSWORD_MAX}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        error={passwordError}
        errorRole="alert"
        testID="panel-signin-password"
      />
      {failure ? (
        <Text
          style={styles.failure}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="panel-signin-failure"
        >
          {panelErrorFor(failure)}
        </Text>
      ) : null}
      <Button
        label={SIGN_IN_LABEL}
        onPress={() => void submit()}
        busy={sending}
        fullWidth
        testID="panel-signin-submit"
      />
      <Button
        label={FORGOT_LINK}
        variant="ghost"
        onPress={() => router.push(PANEL_FORGOT_PASSWORD)}
        fullWidth
        testID="panel-signin-forgot"
      />
      {devAccounts.length > 0 ? (
        <View style={styles.dev} testID="panel-signin-dev-accounts">
          <Text style={styles.devTitle}>{DEV_ACCOUNTS_TITLE}</Text>
          {devAccounts.map((account) => (
            <Button
              key={account.email}
              label={account.label}
              variant="ghost"
              small
              fullWidth
              accessibilityHint={`Preenche ${account.email}`}
              onPress={() => fillDevAccount(account)}
              testID={`panel-signin-dev-${account.email}`}
            />
          ))}
        </View>
      ) : null}
    </PanelFormFrame>
  );
}

const styles = StyleSheet.create({
  title: { ...typography.h1, color: color.ink },
  failure: { ...typography.bodyStrong, color: color.redDk, textAlign: 'center' },
  notice: { ...typography.body, color: color.mutedStrong },
  dev: { gap: spacing[2], paddingTop: spacing[4], borderTopWidth: size.border, borderTopColor: color.line },
  devTitle: { ...typography.caption, color: color.muted, textAlign: 'center' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.canvas },
});
