// Definição de senha da equipe (4.1): o link de uso único do e-mail do primeiro
// Administrador (e, na 4.3, do convite) ativa a conta convidada com a senha
// (204, sem sessão). Desde a 4.2, a mesma página atende o "Esqueci a senha" da
// equipe (`tipo=redefinicao`): o token é o de redefinição, e o envio vai ao
// `password-reset` da 2.8, que encerra as sessões da conta. O token fica só em
// memória, fora do componente, como o da redefinição (2.8): nunca na URL depois
// de lido, na loja, em log ou no Sentry.
import { ApiError, postNoContent } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { captureError } from '../observability/sentry';

export const PASSWORD_SETUP_PATH = '/api/v1/auth/password-setup';
export const STAFF_PASSWORD_RESET_PATH = '/api/v1/auth/password-reset';

/** O que o link faz: definir a senha de uma conta convidada (4.1) ou redefinir a da equipe (4.2). */
export type SetupMode = 'definicao' | 'redefinicao';

/** O `tipo` da query do link da redefinição da equipe (4.2). */
export const RESET_MODE_PARAM = 'redefinicao';

/** O maior token que a API aceita; acima disso, o link já é inválido e nem vai à API. */
export const MAX_SETUP_TOKEN_LENGTH = 128;

/** O resultado de definir a senha: definida (204), link que não vale mais (410) ou outro erro. */
export type SetupOutcome = { kind: 'set' } | { kind: 'invalid' } | { kind: 'error'; code: string };

/**
 * Define a senha com o token do link. O 204 esquece o token. O 400 (senha
 * recusada) não gasta o token: ele fica para o próximo envio. Nunca rejeita: o
 * erro vira um `SetupOutcome`.
 */
export async function setUpPassword(
  token: string,
  password: string,
  mode: SetupMode = 'definicao',
): Promise<SetupOutcome> {
  try {
    if (mode === 'redefinicao') await postNoContent(STAFF_PASSWORD_RESET_PATH, { token, password });
    else await postNoContent(PASSWORD_SETUP_PATH, { token, password });
  } catch (error) {
    if (error instanceof ApiError) {
      return error.status === 410 ? { kind: 'invalid' } : { kind: 'error', code: error.code };
    }
    captureError(error);
    return { kind: 'error', code: UNKNOWN_ERROR };
  }
  forgetSetupToken();
  return { kind: 'set' };
}

/** O token do link, só em memória: a tela pode montar de novo (já sem ele na URL) e o envio seguinte usa o mesmo. */
let currentToken: string | null = null;
/** O modo do token guardado. */
let currentMode: SetupMode = 'definicao';

/** Guarda o token lido da URL e o modo do link. */
export function rememberSetupToken(token: string, mode: SetupMode = 'definicao') {
  currentToken = token;
  currentMode = mode;
}

/** O token guardado; `null` depois da senha definida, do link inválido ou de sair da tela. */
export function rememberedSetupToken(): string | null {
  return currentToken;
}

/** O modo do token guardado (`definicao` sem token). */
export function rememberedSetupMode(): SetupMode {
  return currentToken ? currentMode : 'definicao';
}

/** Quantas telas de definição estão montadas agora. */
let holders = 0;

/**
 * Chamada pela tela ao montar; a função devolvida, ao desmontar. Quando a última
 * tela sai (voltar do navegador), o token é esquecido. A espera até o fim do
 * commit deixa a mesma tela montar de novo (o remonte) sem perder o token. O
 * molde é o `holdResetToken` da 2.8.
 */
export function holdSetupToken(): () => void {
  holders += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holders -= 1;
    void Promise.resolve().then(() => {
      if (holders === 0) forgetSetupToken();
    });
  };
}

/** Esquece o token (senha definida, link inválido, sair da tela e testes). */
export function forgetSetupToken() {
  currentToken = null;
  currentMode = 'definicao';
}
