// Sessão da equipe no Painel (4.2, AD-12): entrar, "quem sou eu", sair e o 401
// no meio do uso. No web, a sessão é só o cookie `HttpOnly` (12 h na API); o
// App nunca vê o token, e nada vai a `localStorage`. A equipe no cache fica em
// `['staff', 'me']` (`null` é sem sessão), separada do Aluno: o Painel não usa
// o `signIn`, o `STUDENT_QUERY_KEY` nem a limpeza da loja do Visitante.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { ApiError, get, onUnauthenticated, post, postNoContent, type GetData } from '../api/client';
import { STAFF_QUERY_KEY } from './paths';

export { STAFF_QUERY_KEY };

export const STAFF_ME_PATH = '/api/v1/staff/me';
export const STAFF_LOGIN_PATH = '/api/v1/auth/staff/login';
export const LOGOUT_PATH = '/api/v1/auth/logout';

export type StaffProfile = GetData<typeof STAFF_ME_PATH>;
export type StaffRole = StaffProfile['role'];

/** O `code` do 401 da sessão de uma conta desativada (4.3, UX-DR157). */
export const ACCOUNT_DEACTIVATED = 'ACCOUNT_DEACTIVATED';

/**
 * A equipe da sessão; `null` sem sessão (401) ou com a sessão de um Aluno
 * (403). O 401 `ACCOUNT_DEACTIVATED` (a conta foi desativada) guarda o motivo
 * para Entrar mostrar o aviso, também quando a página abre já assim.
 */
export async function fetchStaff(signal?: AbortSignal): Promise<StaffProfile | null> {
  try {
    return await get(STAFF_ME_PATH, { signal });
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      if (error.status === 401 && error.code === ACCOUNT_DEACTIVATED) endReason = 'deactivated';
      return null;
    }
    throw error;
  }
}

/** A equipe da sessão, relida a cada página logada que monta (a sessão vence em 12 h). */
export function useStaff() {
  return useQuery({
    queryKey: STAFF_QUERY_KEY,
    queryFn: ({ signal }) => fetchStaff(signal),
    retry: false,
  });
}

/**
 * Entra no Painel. Com o 200, a equipe vai ao cache e o Aluno que o navegador
 * tivesse sai dele (a API já encerrou a sessão anterior). Rejeita com o
 * `ApiError` (401, 403, 429, rede) para a tela mostrar o texto.
 */
export async function signInStaff(client: QueryClient, email: string, password: string): Promise<StaffProfile> {
  const { staff } = await post(STAFF_LOGIN_PATH, { email: email.trim(), password });
  clearSessionEnded();
  await client.cancelQueries({ queryKey: ['student'] });
  client.removeQueries({ queryKey: ['student'] });
  client.setQueryData(STAFF_QUERY_KEY, staff);
  return staff;
}

/**
 * Sai: `POST /auth/logout`; com 204 (ou 401, a sessão já não existia), esquece
 * a equipe e o resto do cache do Painel. Sem rede ou outro erro, rejeita e a
 * sessão continua (no web, só o servidor apaga o cookie).
 */
export async function signOutStaff(client: QueryClient): Promise<void> {
  try {
    await postNoContent(LOGOUT_PATH);
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
  clearSessionEnded();
  forgetStaff(client);
}

/**
 * Por que a página logada voltou a Entrar: `session`, a sessão terminou no meio
 * do uso (um 401); `deactivated`, a conta foi desativada (o 401
 * `ACCOUNT_DEACTIVATED`, 4.3). `null`: Entrar sem aviso.
 */
export type StaffSessionEnd = 'session' | 'deactivated';

let endReason: StaffSessionEnd | null = null;

/** O motivo da volta a Entrar; Entrar mostra o aviso e o limpa (`clearSessionEnded`). */
export function staffSessionEnded(): StaffSessionEnd | null {
  return endReason;
}

export function clearSessionEnded() {
  endReason = null;
}

/** Esquece a equipe e o cache do Painel, sem falar com a API. */
export function forgetStaff(client: QueryClient) {
  // A equipe vira `null` no lugar (quem observa vê na hora); o resto do Painel sai do cache.
  client.setQueryData(STAFF_QUERY_KEY, null);
  client.removeQueries({ queryKey: ['staff'], predicate: (query) => query.queryKey[1] !== STAFF_QUERY_KEY[1] });
}

/**
 * Um 401 de sessão em qualquer chamada do Painel (a sessão venceu ou foi
 * encerrada): esquece a equipe, e a página logada volta a Entrar, com o aviso
 * "Sua sessão terminou. Entre de novo." (decisão de 04/12) ou, com o `code`
 * `ACCOUNT_DEACTIVATED`, "Sua conta foi desativada." (4.3, UX-DR157). Montado
 * só nas páginas logadas do Painel (`PanelShell`).
 */
export function useStaffSessionExpiry() {
  const client = useQueryClient();
  useEffect(
    () =>
      onUnauthenticated((error) => {
        const deactivated = error.code === ACCOUNT_DEACTIVATED;
        // O 401 do próprio `/staff/me` já resolve `null`: só age com a equipe no cache.
        if (client.getQueryData(STAFF_QUERY_KEY)) {
          endReason = deactivated ? 'deactivated' : 'session';
          forgetStaff(client);
        } else if (deactivated) {
          endReason = 'deactivated';
        }
      }),
    [client],
  );
}
