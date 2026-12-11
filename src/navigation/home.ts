// A casa do App e a página pública (6.1). No web, `/` é a página pública e a
// casa do App (boas-vindas do Visitante e painel do Aluno) fica em `/app`; no
// nativo, `/` só redireciona para a casa. Todo "voltar ao início" usa `HOME_PATH`.
import { Platform } from 'react-native';

/** A casa do App: boas-vindas sem sessão, painel com sessão. */
export const HOME_PATH = '/app';

/** A página pública, na raiz do web. */
export const PUBLIC_PAGE_PATH = '/';

/**
 * A rota é a página pública (só no web): texto estático, sem API, que abre sem o
 * `/meta` e fora do gate de versão, como a política e os termos.
 */
export function isPublicPagePath(pathname: string): boolean {
  if (Platform.OS !== 'web') return false;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return path === PUBLIC_PAGE_PATH;
}
