// Os caminhos do Painel da equipe (4.2). Leve de propósito: o layout raiz o
// importa (a coluna de 440 px vale só fora do Painel), e nada do Painel pode
// entrar no chunk da primeira tela do Aluno.

/** A raiz do Painel: abre a primeira área do papel. */
export const PANEL_ROOT = '/painel';
export const PANEL_SIGN_IN = '/painel/entrar';
export const PANEL_FORGOT_PASSWORD = '/painel/esqueci-a-senha';

/** Se o caminho é do Painel (`/painel` e o que vem abaixo). */
export function isPanelPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === PANEL_ROOT || pathname.startsWith(`${PANEL_ROOT}/`);
}

/** A equipe da sessão no cache do TanStack Query (`null` é sem sessão). Aqui, e não em `staff.ts`, para "Definir senha" a esquecer sem puxar o código do Painel. */
export const STAFF_QUERY_KEY = ['staff', 'me'] as const;
