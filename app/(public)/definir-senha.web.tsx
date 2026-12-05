import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { NETWORK_ERROR } from '../../src/api/errors';
import { FormFrame } from '../../src/auth/FormFrame';
import {
  forgetSetupToken,
  holdSetupToken,
  MAX_SETUP_TOKEN_LENGTH,
  rememberedSetupToken,
  rememberSetupToken,
  setUpPassword,
} from '../../src/auth/passwordSetup';
import { passwordOk } from '../../src/auth/signupForm';
import { Button, Logo, TextField } from '../../src/ui';
import { color, spacing, typography } from '../../src/ui/tokens';

// Copy de Definir senha (4.1; revisão de UX de 04/12, UX-DR159). Em pt-BR: a página é da equipe.
export const SETUP_TITLE = 'Defina sua senha';
export const SETUP_BODY = 'Use esta senha para entrar no Painel do Fluveny.';
export const PASSWORD_FIELD = 'Senha';
export const PASSWORD_HINT_PT = 'De 8 a 64 caracteres, com pelo menos uma letra e um número.';
export const PASSWORD_PROBLEM_PT =
  'A senha precisa ter de 8 a 64 caracteres, com pelo menos uma letra e um número. Senhas com muitos acentos ou emoji podem precisar ser mais curtas.';
export const SETUP_LABEL = 'DEFINIR SENHA';
export const DONE_TITLE = 'Senha definida.';
export const DONE_BODY = 'Você já pode entrar no Painel.';
export const INVALID_TITLE = 'Este link não vale mais.';
export const INVALID_BODY = 'Peça um novo link à coordenação.';

// [ASSUMPTION: copy] Os erros do envio, por `code`, propostos na 4.1: o catálogo do App (`messageFor`) é
// em inglês, do Aluno, e o do Painel chega com a 4.2.
export const SETUP_ERRORS: Readonly<Record<string, string>> = {
  [NETWORK_ERROR]: 'Sem conexão. Confira a internet e tente de novo.',
  TOO_MANY_REQUESTS: 'Muitas tentativas seguidas. Espere um pouco e tente de novo.',
};
export const SETUP_GENERIC_ERROR = 'Algo deu errado do nosso lado. Tente de novo em instantes.';

/** O texto pt-BR do erro do envio; nunca o `detail` da API. */
export function setupErrorFor(code: string): string {
  return SETUP_ERRORS[code] ?? SETUP_GENERIC_ERROR;
}

/** O `lang` do documento enquanto a página está montada: a página é em pt-BR, o resto do App é em inglês. */
const PAGE_LANG = 'pt-BR';

/** O `token` da query: o primeiro, se vier repetido; vazio vale como ausente. */
function tokenOf(param: string | string[] | undefined): string | null {
  const value = (Array.isArray(param) ? param[0] : param)?.trim();
  return value ? value : null;
}

type Phase = 'form' | 'done' | 'invalid';

/**
 * A página do link de definição de senha da equipe (4.1, FR-32), só no web, sem
 * navegação (o Painel é da 4.2). O tratamento do token é o da redefinição
 * (2.8): lido uma vez, tirado da URL (sem ficar no histórico) e guardado só em
 * memória, fora do componente; sem token ou com mais de 128 caracteres, abre
 * como inválido; não chama a API ao abrir. 204: "Senha definida.". 410: o link
 * inválido. 400, 429 e sem rede: o texto do erro, com a senha no campo e o
 * mesmo token no próximo envio. O mesmo componente atende o "Esqueci a senha"
 * da equipe na 4.2.
 */
export default function SetUpPassword() {
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const navigation = useNavigation();
  const fromUrl = tokenOf(params.token);
  // A URL vence a memória; sem token na URL (já tirado, e o remonte), vale o guardado.
  const [token] = useState(() => {
    if (fromUrl) {
      if (fromUrl.length > MAX_SETUP_TOKEN_LENGTH) {
        forgetSetupToken();
        return null;
      }
      rememberSetupToken(fromUrl);
      return fromUrl;
    }
    return rememberedSetupToken();
  });
  const [phase, setPhase] = useState<Phase>(token ? 'form' : 'invalid');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /** Dois toques no mesmo quadro passariam pelo `sending` (estado): o ref barra o segundo POST. */
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const previous = root.lang;
    root.lang = PAGE_LANG;
    return () => {
      root.lang = previous;
    };
  }, []);

  useEffect(() => {
    // `setParams` da própria tela troca a entrada do histórico (`replaceState`): o token não fica para trás.
    if (params.token !== undefined) navigation.setParams({ token: undefined } as never);
  }, [params.token, navigation]);

  // Saiu da pilha (voltar do navegador): o token sai da memória. O remonte mantém o token.
  useEffect(() => holdSetupToken(), []);

  useEffect(() => {
    if (phase === 'invalid') AccessibilityInfo.announceForAccessibility(INVALID_TITLE);
    if (phase === 'done') AccessibilityInfo.announceForAccessibility(DONE_TITLE);
  }, [phase]);

  const passwordError = (tried && !passwordOk(password)) || rejected ? PASSWORD_PROBLEM_PT : undefined;

  const submit = async () => {
    if (inFlight.current || !token) return;
    setTried(true);
    setRejected(false);
    setFailure(null);
    if (!passwordOk(password)) return;
    inFlight.current = true;
    setSending(true);
    const outcome = await setUpPassword(token, password);
    inFlight.current = false;
    if (outcome.kind === 'invalid') forgetSetupToken();
    if (!mounted.current) return;
    setSending(false);
    if (outcome.kind === 'set') setPhase('done');
    else if (outcome.kind === 'invalid') setPhase('invalid');
    else if (outcome.code === 'VALIDATION_FAILED') setRejected(true);
    else setFailure(outcome.code);
  };

  if (phase !== 'form') {
    const done = phase === 'done';
    return (
      <FormFrame testID={done ? 'setup-done' : 'setup-invalid'} footer={null}>
        <View style={styles.logo}>
          <Logo width={160} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {done ? DONE_TITLE : INVALID_TITLE}
        </Text>
        <Text style={styles.body}>{done ? DONE_BODY : INVALID_BODY}</Text>
      </FormFrame>
    );
  }

  return (
    <FormFrame
      testID="setup-form"
      footer={
        <>
          {failure ? (
            <Text
              style={styles.failureText}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              testID="setup-failure"
            >
              {setupErrorFor(failure)}
            </Text>
          ) : null}
          <Button label={SETUP_LABEL} onPress={() => void submit()} busy={sending} fullWidth testID="setup-submit" />
        </>
      }
    >
      <View style={styles.logo}>
        <Logo width={160} />
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {SETUP_TITLE}
      </Text>
      <Text style={styles.body}>{SETUP_BODY}</Text>
      <TextField
        label={PASSWORD_FIELD}
        value={password}
        onChangeText={(text) => {
          setFailure(null);
          setRejected(false);
          setPassword(text);
        }}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        hint={PASSWORD_HINT_PT}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        error={passwordError}
        errorRole="alert"
        testID="setup-password"
      />
    </FormFrame>
  );
}

const styles = StyleSheet.create({
  logo: { alignItems: 'center', paddingTop: spacing[4], paddingBottom: spacing[2] },
  title: { ...typography.h1, color: color.ink },
  body: { ...typography.body, color: color.mutedStrong },
  failureText: { ...typography.bodyStrong, color: color.redDk, textAlign: 'center' },
});
