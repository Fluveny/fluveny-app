// Contas da equipe no Painel (4.3, FR-32, UX-DR156): a lista, a criação por
// convite, a desativação e a reativação, só do Administrador. A lista fica em
// `['staff', 'team-accounts']`: sai do cache com a equipe (`forgetStaff`).
import { useQuery } from '@tanstack/react-query';

import { get, post, postNoContentAt, putNoContentAt, type GetData, type PostBody } from '../api/client';

export const TEAM_ACCOUNTS_PATH = '/api/v1/team/accounts';
export const DEACTIVATE_PATH = '/api/v1/team/accounts/{id}/deactivate';
export const REACTIVATE_PATH = '/api/v1/team/accounts/{id}/reactivate';
/** A marca de Aprovador de conteúdo (8.9, AD-12). */
export const CONTENT_APPROVER_PATH = '/api/v1/team/accounts/{id}/content-approver';

export const TEAM_ACCOUNTS_QUERY_KEY = ['staff', 'team-accounts'] as const;

export type TeamAccount = GetData<typeof TEAM_ACCOUNTS_PATH>[number];
export type TeamRole = TeamAccount['role'];
export type TeamStatus = TeamAccount['status'];
export type NewTeamAccount = PostBody<typeof TEAM_ACCOUNTS_PATH>;

/** O status na coluna Status. */
export const STATUS_LABELS: Readonly<Record<TeamStatus, string>> = {
  ACTIVE: 'Ativa',
  INVITED: 'Convite enviado',
  DEACTIVATED: 'Desativada',
};

/** A equipe, em qualquer status, na ordem da API (nome, depois e-mail). */
export function useTeamAccounts() {
  return useQuery({
    queryKey: TEAM_ACCOUNTS_QUERY_KEY,
    queryFn: ({ signal }) => get(TEAM_ACCOUNTS_PATH, { signal }),
    retry: false,
  });
}

/** Cria a conta `INVITED` e manda o convite; rejeita com o `ApiError` (409 `EMAIL_TAKEN`, 400, rede). */
export function createTeamAccount(account: NewTeamAccount): Promise<TeamAccount> {
  return post(TEAM_ACCOUNTS_PATH, account);
}

/** Desativa a conta; rejeita com o `ApiError` (409 `SELF_DEACTIVATION`, 409 `LAST_ACTIVE_ADMIN`, 404). */
export function deactivateTeamAccount(id: string): Promise<void> {
  return postNoContentAt(DEACTIVATE_PATH, { id });
}

/** Reativa a conta desativada; rejeita com o `ApiError` (404). */
export function reactivateTeamAccount(id: string): Promise<void> {
  return postNoContentAt(REACTIVATE_PATH, { id });
}

/**
 * Marca (`true`) ou desmarca (`false`) a conta como Aprovadora de conteúdo; vale na próxima requisição
 * da pessoa. Rejeita com o `ApiError` (404: conta desativada ou inexistente; 400, rede).
 */
export function setContentApprover(id: string, contentApprover: boolean): Promise<void> {
  return putNoContentAt(CONTENT_APPROVER_PATH, { id }, { contentApprover });
}

/** Se a linha mostra o controle do Aprovador de conteúdo: só a conta ativa ou convidada (a API recusa a desativada). */
export function canMarkApprover(account: TeamAccount): boolean {
  return account.status !== 'DEACTIVATED';
}

/**
 * Se a linha mostra DESATIVAR: nunca na conta desativada, na própria conta
 * (`ownEmail`, o e-mail da sessão) nem no último Administrador ativo. A regra
 * de verdade é da API (409); aqui só some o botão que daria erro.
 */
export function canDeactivate(account: TeamAccount, accounts: readonly TeamAccount[], ownEmail: string): boolean {
  if (account.status === 'DEACTIVATED') return false;
  if (account.email.toLowerCase() === ownEmail.toLowerCase()) return false;
  if (account.role === 'ADMIN' && account.status === 'ACTIVE') {
    return accounts.filter((other) => other.role === 'ADMIN' && other.status === 'ACTIVE').length > 1;
  }
  return true;
}

/** O nome na tabela e no diálogo; sem nome (o primeiro Administrador pode não ter), o e-mail. */
export function displayName(account: TeamAccount): string {
  return account.name?.trim() || account.email;
}
