// A casa do App e a página pública (6.1). No web, `/` é a página pública e a
// casa do App (boas-vindas do Visitante e painel do Aluno) fica em `/app`; no
// nativo, `/` só redireciona para a casa. Todo "voltar ao início" usa `HOME_PATH`.
import { Platform } from 'react-native';

import { ACCOUNT_PATH, CONFIRM_EMAIL_CHANGE_PATH } from '../auth/accountPaths';
import { BADGES_ROUTE } from '../badges/paths';
import { PLAYER_PATH } from '../player/playerRoute';
import { SURVEY_PATH } from '../survey/paths';

/** A casa do App: boas-vindas sem sessão, painel com sessão. */
export const HOME_PATH = '/app';

/** O convite ao cadastro do Visitante, no lugar do Estágio 2 (1.20). */
export const INVITE_PATH = '/convite';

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

/**
 * A rota abre na casca do Aluno no computador (7.1): a navegação lateral em
 * largura total. Badges e a Conta sempre (logadas, também carregando); a casa do
 * App (`/app`) só com o Aluno da sessão (o Visitante vê a boas-vindas no cartão
 * central). Quem decide se é computador é o `useDesktopLayout` do kit.
 */
export function isStudentShellPath(pathname: string, signedIn: boolean): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (path === BADGES_ROUTE || path === ACCOUNT_PATH) return true;
  return signedIn && path === HOME_PATH;
}

/**
 * As telas de formulário e de mensagem que, no computador, ficam no `SceneSplit`
 * (7.4): cadastro, Entrar, as senhas, as confirmações de e-mail, Atualize e Em
 * breve. Os caminhos de Entrar (`SIGN_IN_PATH`) e de Esqueci a senha
 * (`RECOVER_PASSWORD_SCREEN`) moram em módulos que já importam este (ciclo); o
 * `desktop-split.test.tsx` confere que são os mesmos.
 */
export const SCENE_SPLIT_PATHS: readonly string[] = [
  '/cadastro',
  '/entrar',
  '/recuperar-senha',
  '/redefinir-senha',
  '/definir-senha',
  '/confirmar-email',
  CONFIRM_EMAIL_CHANGE_PATH,
  '/atualize',
  '/em-breve',
];

/**
 * A rota é de formulário ou mensagem (7.4): no computador, em largura total, com
 * a cena ao lado do painel (`SceneSplit`), com ou sem sessão.
 */
export function isSceneSplitPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return SCENE_SPLIT_PATHS.includes(path);
}

/**
 * A rota é do player ou de uma tela de fim fora dele (7.2): no computador, em
 * largura total, com ou sem sessão. O player monta o topo e o painel; o convite
 * e a pesquisa ficam no cartão central de 560 (`EndCard`).
 */
export function isPlayerSurfacePath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return path === PLAYER_PATH || path === INVITE_PATH || path === SURVEY_PATH;
}
