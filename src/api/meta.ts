// `GET /api/v1/meta` na abertura do App (AD-11). Abaixo do `minAppVersion`, o App
// fica preso na tela "Atualize o app". Se o /meta falhar (rede ou 5xx), o App
// segue sem bloquear; o erro vai para o log e o Sentry.
import { focusManager, useQuery, type QueryClient } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';

import { captureError } from '../observability/sentry';
import { ApiError, appVersion, get, type GetData } from './client';
import { NETWORK_ERROR } from './errors';
import { isBelow } from './semver';

export type Meta = GetData<'/api/v1/meta'>;

export const META_QUERY_KEY = ['meta'] as const;

export function fetchMeta(): Promise<Meta> {
  return get('/api/v1/meta');
}

/**
 * Registro único de falha do /meta: chamado pelo `onError` do QueryCache
 * (AppProviders), uma vez por falha final, por mais componentes que usem o hook.
 */
let lastReportedNetwork = false;

/** Um /meta respondeu: o próximo NETWORK_ERROR volta a ser reportado. */
export function resetMetaErrorReport(): void {
  lastReportedNetwork = false;
}

export function reportMetaError(error: unknown): void {
  // Sem rede, a tela azul refaz o /meta a cada poucos segundos: um NETWORK_ERROR
  // seguido de outro não é reportado de novo (volta a valer depois de um sucesso).
  const network = error instanceof ApiError && error.code === NETWORK_ERROR;
  if (network && lastReportedNetwork) return;
  lastReportedNetwork = network;
  const message = error instanceof Error ? error.message : String(error);
  console.warn('[meta] falha ao consultar /api/v1/meta; seguindo sem checar a versão', message);
  captureError(error);
}

/**
 * No nativo, o TanStack Query não sabe quando o App volta ao primeiro plano:
 * o `AppState` avisa o `focusManager`. No web, além do `visibilitychange` (troca
 * de aba), o foco da janela (2.2: o Aluno confirma o e-mail em outra janela e
 * volta).
 */
export function watchAppFocus(): () => void {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !window.addEventListener) return () => {};
    focusManager.setEventListener((handleFocus) => {
      const onVisibility = () => handleFocus(typeof document === 'undefined' || document.visibilityState !== 'hidden');
      const onFocus = () => handleFocus(true);
      const onBlur = () => handleFocus(false);
      window.addEventListener('visibilitychange', onVisibility, false);
      window.addEventListener('focus', onFocus, false);
      window.addEventListener('blur', onBlur, false);
      return () => {
        window.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('focus', onFocus);
        window.removeEventListener('blur', onBlur);
      };
    });
    return () => focusManager.setEventListener(() => () => {});
  }
  focusManager.setEventListener((handleFocus) => {
    const subscription = AppState.addEventListener('change', (state) => handleFocus(state === 'active'));
    return () => subscription?.remove();
  });
  return () => focusManager.setEventListener(() => () => {});
}

/** A chave, a busca e o `staleTime` do /meta, comuns ao `useMeta` e ao `ensureMeta`. */
const META_QUERY = { queryKey: META_QUERY_KEY, queryFn: fetchMeta, staleTime: Infinity } as const;

/**
 * Espera o /meta responder ou falhar, sem repetir e sem pausar sem rede (uma
 * falha de rede volta na hora). Nunca rejeita. A página pública (6.1), que não
 * busca o /meta ao abrir, chama antes de sair para uma rota dentro do gate de versão.
 */
export async function ensureMeta(client: QueryClient): Promise<void> {
  try {
    await client.fetchQuery({ ...META_QUERY, retry: false, networkMode: 'always' });
  } catch {
    // A falha fica no cache (o `onError` do QueryCache a reporta); o gate segue sem bloquear.
  }
}

/**
 * O /meta é refeito sempre que o App volta ao primeiro plano. Com `enabled`
 * falso (a página pública do web, 6.1, que não chama a API), não busca: fica
 * pendente até a pilha sair dela.
 */
export function useMeta(enabled = true) {
  const query = useQuery({
    ...META_QUERY,
    enabled,
    // O SplashGate e a pilha usam o hook: montar a pilha não refaz o /meta,
    // nem depois de uma falha (retryOnMount); só a volta ao primeiro plano refaz.
    refetchOnMount: false,
    retryOnMount: false,
    refetchOnWindowFocus: 'always',
  });
  return query;
}

export type VersionStatus = 'checking' | 'ok' | 'outdated';

/**
 * `outdated` só com resposta do /meta e versão do App abaixo do mínimo. Um /meta
 * sem `minAppVersion` válido não bloqueia.
 */
export function versionStatus(meta: Meta | undefined, isPending: boolean, version = appVersion()): VersionStatus {
  if (meta && typeof meta === 'object') {
    const minAppVersion: unknown = (meta as { minAppVersion?: unknown }).minAppVersion;
    return typeof minAppVersion === 'string' && isBelow(version, minAppVersion) ? 'outdated' : 'ok';
  }
  return isPending ? 'checking' : 'ok';
}

export function useVersionStatus(enabled = true): VersionStatus {
  const { data, isPending } = useMeta(enabled);
  return versionStatus(data, isPending);
}
