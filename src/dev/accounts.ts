import { API_MOCK } from '../api/mocks';

/** Uma conta já cadastrada no ambiente local, para entrar com um clique. */
export type DevAccount = { label: string; email: string; password: string | null };

/** A senha das contas da equipe do mock (igual a `MOCK_STAFF_PASSWORD`, de `src/api/mocks/routes.ts`). */
const MOCK_STAFF_PASSWORD = 'painel1234';

/**
 * A senha das contas criadas pelo carregador local da API (`LOCAL_SEED_PASSWORD`), vinda de
 * `EXPO_PUBLIC_LOCAL_SEED_PASSWORD` no `.env.local` (fora do git). Sem ela, `null`: o atalho
 * preenche só o e-mail.
 */
function seedPassword(): string | null {
  return process.env.EXPO_PUBLIC_LOCAL_SEED_PASSWORD || null;
}

/**
 * Os atalhos de Entrar no Painel, só no desenvolvimento (`npx expo start`). No export de
 * homologação e produção, `__DEV__` é falso e a lista não existe. As contas são as que o
 * carregador local da API cria (`AccountLocalSeeder`) e as do mock, com os mesmos e-mails.
 */
export function devStaffAccounts(): DevAccount[] {
  if (!__DEV__) return [];
  const password = API_MOCK ? MOCK_STAFF_PASSWORD : seedPassword();
  return [
    { label: 'Administrador', email: 'admin@fluveny.local', password },
    { label: 'Criador de Conteúdo', email: 'criador@fluveny.local', password },
  ];
}

/**
 * Os atalhos de Entrar do Aluno, só no desenvolvimento e só com a API local: o mock não tem
 * Aluno pré-cadastrado (a conta nasce no cadastro). As contas são as do `AccountLocalSeeder`.
 */
export function devStudentAccounts(): DevAccount[] {
  if (!__DEV__ || API_MOCK) return [];
  const password = seedPassword();
  return [
    { label: 'Student', email: 'aluno@fluveny.local', password },
    { label: 'Student without pronouns', email: 'aluno.sem.pronomes@fluveny.local', password },
    { label: 'Student, email not confirmed', email: 'aluno.atrasado@fluveny.local', password },
    { label: 'Deactivated student', email: 'aluno.desativado@fluveny.local', password },
  ];
}
