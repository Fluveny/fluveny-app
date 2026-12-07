import { API_MOCK } from '../api/mocks';

/** Uma conta de teste já cadastrada no ambiente (local ou homologação), para entrar com um clique. */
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
 * Os atalhos de Entrar no Painel. No desenvolvimento (`npx expo start`), são as contas que o
 * carregador local da API cria (`AccountLocalSeeder`) e as do mock, com os mesmos e-mails.
 * No export, só existem quando o build recebe os e-mails das contas de teste
 * (`EXPO_PUBLIC_PANEL_ADMIN_EMAIL` e `EXPO_PUBLIC_PANEL_CREATOR_EMAIL`) e é o de homologação
 * (`EXPO_PUBLIC_SENTRY_ENVIRONMENT=homolog`). Ali as contas são criadas à mão pelo Painel e o atalho preenche só o
 * e-mail: senha nenhuma entra no bundle. Qualquer outro export não mostra nada.
 */
export function devStaffAccounts(): DevAccount[] {
  if (!__DEV__) return testStaffAccounts();
  const password = API_MOCK ? MOCK_STAFF_PASSWORD : seedPassword();
  return [
    { label: 'Administrador', email: 'admin@fluveny.local', password },
    { label: 'Criador de Conteúdo', email: 'criador@fluveny.local', password },
  ];
}

/** As contas de teste do export, com o e-mail vindo do build. O Expo só embute `process.env.EXPO_PUBLIC_*` lido direto. */
function testStaffAccounts(): DevAccount[] {
  // Só no build de homologação: um export com as variáveis por engano, em outro ambiente, não mostra nada.
  if (process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT !== 'homolog') return [];
  const accounts = [
    { label: 'Administrador', email: process.env.EXPO_PUBLIC_PANEL_ADMIN_EMAIL?.trim() },
    { label: 'Criador de Conteúdo', email: process.env.EXPO_PUBLIC_PANEL_CREATOR_EMAIL?.trim() },
  ];
  return accounts.flatMap(({ label, email }) => (email ? [{ label, email, password: null }] : []));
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
