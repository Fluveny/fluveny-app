// Matriz da 4.3 no App: Contas da equipe no Painel web (lista, criar,
// desativar com diálogo e teclado, reativar, erros de regra) e o aviso "Sua
// conta foi desativada." depois do 401 `ACCOUNT_DEACTIVATED`. Uma linha por teste.
import { router } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen as rnScreen } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
import PanelRoot from '../../app/(panel)/painel.web';
import Contas from '../../app/(panel)/painel/contas.web';
import PanelSignIn from '../../app/(panel)/painel/entrar.web';
import ContentMetrics from '../../app/(panel)/painel/indicadores-de-conteudo.web';
import UsageMetrics from '../../app/(panel)/painel/indicadores-de-uso.web';
import Previa from '../../app/(panel)/painel/previa.web';
import Root from '../../app/(public)/app';
import { mockResponse } from '../api/mocks/handlers';
import {
  deactivateMockStaff,
  forceMockContentApprover,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_STAFF_PASSWORD,
  mockRoutes,
  reactivateMockStaff,
  resetMockStudents,
  seedMockAccount,
  seedMockStaff,
  forceMockDraftsDisabled,
  resetMockDrafts,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { forgetCachedSession } from '../auth/session';
import { panelFocus } from '../staff/ConfirmDialog';
import { forgetLoadedScreens, screensImport } from '../staff/lazy';
import {
  APPROVER_NO,
  APPROVER_YES,
  approverOn,
  approverSwitchLabel,
  CANCEL_LABEL,
  COLUMNS,
  CREATE_ACCOUNT_LABEL,
  CREATE_LABEL,
  DEACTIVATE_LABEL,
  deactivateBody,
  deactivated,
  deactivateTitle,
  EMAIL_EMPTY,
  EMAIL_FIELD as CREATE_EMAIL_FIELD,
  EMAIL_INVALID,
  inviteSent,
  NAME_EMPTY,
  NAME_FIELD,
  REACTIVATE_LABEL,
  reactivated,
  TeamAccounts,
} from '../staff/PanelTeamAccounts';
import {
  ACCOUNT_DEACTIVATED_NOTICE,
  EMAIL_FIELD,
  PANEL_SIGN_IN_TITLE,
  PASSWORD_FIELD,
  SESSION_ENDED,
  SIGN_IN_LABEL,
} from '../staff/PanelSignIn';
import { clearSessionEnded, staffSessionEnded, STAFF_QUERY_KEY } from '../staff/staff';
import { canDeactivate, TEAM_ACCOUNTS_QUERY_KEY, type TeamAccount } from '../staff/teamAccounts';
import { clearVisitorCache } from '../visitor/useVisitor';

jest.mock('../observability/sentry', () => {
  const actual = jest.requireActual('../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

const ACCOUNTS = '/api/v1/team/accounts';
const ADMIN = 'admin@fluveny.local';
const CREATOR = 'criador@fluveny.local';
const ADMIN_ID = '656e000000000000000000a1';
const CREATOR_ID = '656e000000000000000000b1';

/** Troca a resposta de uma rota (`MÉTODO caminho`) por um teste. */
let override: Partial<Record<string, () => Response | Promise<Response>>> = {};

type Sent = { method: string; path: string; body: unknown; headers: Headers };
const sent: Sent[] = [];

type Resolver = (request: Request) => unknown;
const routes = mockRoutes as unknown as Record<string, Record<string, Resolver>>;

/** A rota do mock (com `{param}` do OpenAPI) que casa com o caminho. */
function routeOf(path: string): string | undefined {
  if (routes[path]) return path;
  return Object.keys(routes).find((template) => new RegExp(`^${template.replace(/\{[^}]+\}/g, '[^/]+')}$`).test(path));
}

/** A API respondendo com os mocks de `routes.ts`. */
function apiResponds() {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = new URL(url).pathname;
    sent.push({
      method,
      path,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      headers: new Headers(init?.headers),
    });
    const forced = override[`${method} ${path}`];
    if (forced) return forced();
    if (path === '/api/v1/meta') return json({ data: { minAppVersion: '0.0.0', activityTypes: [] } });
    const template = routeOf(path);
    const resolve = template ? routes[template]?.[method.toLowerCase()] : undefined;
    if (!template || !resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${template}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
}

const posts = (path: string) => sent.filter((request) => request.method === 'POST' && request.path === path);

const WEB_ROUTES = {
  '(public)/app': Root,
  '(panel)/painel': PanelRoot,
  '(panel)/painel/entrar': PanelSignIn,
  '(panel)/painel/previa': Previa,
  '(panel)/painel/indicadores-de-conteudo': ContentMetrics,
  '(panel)/painel/indicadores-de-uso': UsageMetrics,
  '(panel)/painel/contas': Contas,
};

async function openApp(initialUrl: string) {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  await renderRouter(
    {
      _layout: () => (
        <AppProviders client={client}>
          <RootStack />
        </AppProviders>
      ),
      ...WEB_ROUTES,
    },
    { initialUrl },
  );
}

const button = (name: string) => screen.getByRole('button', { name });

async function signIn(email: string, password = MOCK_STAFF_PASSWORD) {
  await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
  await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), email);
  await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), password);
  await fireEvent.press(button(SIGN_IN_LABEL));
}

/** Entra como Administrador e abre Contas da equipe, já com a tabela. */
async function openAccounts(email = ADMIN) {
  await openApp('/painel/entrar');
  await signIn(email);
  await screen.findByRole('header', { name: 'Prévia' });
  await act(async () => router.replace('/painel/contas'));
  await screen.findByTestId('team-accounts-table');
}

/** A linha da conta. */
const row = (id: string) => within(screen.getByTestId(`team-account-${id}`));

const os = Platform.OS;
const globals = globalThis as unknown as Record<string, unknown>;
const hadDocument = 'document' in globals;
const originalDocument = globals.document;

/** Um `document` mínimo: o `lang` das páginas e quem tem o foco. */
const fakeDocument: { documentElement: { lang: string }; activeElement: unknown } = {
  documentElement: { lang: 'en' },
  activeElement: null,
};

const loadScreens = async () => jest.requireActual<typeof import('../staff/screens')>('../staff/screens');

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  Platform.OS = 'web';
  const win = window as unknown as Record<string, unknown>;
  win.addEventListener ??= () => {};
  win.removeEventListener ??= () => {};
  fakeDocument.documentElement.lang = 'en';
  fakeDocument.activeElement = null;
  globals.document = fakeDocument;
  global.__resetSqlite();
  global.__resetSecureStore();
  global.__resetNetwork();
  forgetCachedSession();
  clearVisitorCache();
  resetMockStudents();
  resetMockDrafts();
  // Como em produção: sem a área Conteúdo (8.2), a raiz abre a Prévia. A área tem os testes dela (content-drafts).
  forceMockDraftsDisabled(true);
  screensImport.load = loadScreens;
  forgetLoadedScreens();
  override = {};
  sent.length = 0;
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  clearSessionEnded();
});

afterEach(() => {
  Platform.OS = os;
  if (hadDocument) globals.document = originalDocument;
  else delete globals.document;
  jest.restoreAllMocks();
});

describe('Contas da equipe (4.3)', () => {
  it('lista a equipe com nome, e-mail, papel e status, em tabela com cabeçalho', async () => {
    await openAccounts();
    expect(screen.getByRole('header', { name: 'Contas da equipe' })).toBeTruthy();
    expect(button(CREATE_ACCOUNT_LABEL)).toBeTruthy();
    expect(screen.getByTestId('team-accounts-table').props.role).toBe('table');
    for (const column of COLUMNS) expect(screen.getByText(column)).toBeTruthy();
    expect(row(ADMIN_ID).getByText('Coordenação')).toBeTruthy();
    expect(row(ADMIN_ID).getByText(ADMIN)).toBeTruthy();
    expect(row(ADMIN_ID).getByText('Administrador')).toBeTruthy();
    expect(row(ADMIN_ID).getByText('Ativa')).toBeTruthy();
    expect(row(CREATOR_ID).getByText('Letras')).toBeTruthy();
    expect(row(CREATOR_ID).getByText('Criador de Conteúdo')).toBeTruthy();
    // Ordem da API: Coordenação, Letras.
    const ids = screen.getAllByTestId(/^team-account-656e/).map((node) => node.props.testID);
    expect(ids).toEqual([`team-account-${ADMIN_ID}`, `team-account-${CREATOR_ID}`]);
  });

  it('sem DESATIVAR na própria linha e na do último Administrador ativo', async () => {
    await openAccounts();
    // O Administrador da sessão é também o único ativo.
    expect(row(ADMIN_ID).queryByRole('button', { name: `${DEACTIVATE_LABEL} Coordenação` })).toBeNull();
    expect(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` })).toBeTruthy();
  });

  it('com outro Administrador ativo: DESATIVAR nele, não na própria linha', async () => {
    const other = seedMockStaff('bia@fluveny.local', 'Bia', 'ADMIN');
    await openAccounts();
    expect(row(ADMIN_ID).queryByRole('button', { name: `${DEACTIVATE_LABEL} Coordenação` })).toBeNull();
    expect(row(other).getByRole('button', { name: `${DEACTIVATE_LABEL} Bia` })).toBeTruthy();
  });

  it('canDeactivate: desativada, própria e último Administrador ativo não; convite sim', () => {
    const account = (id: string, role: TeamAccount['role'], status: TeamAccount['status']): TeamAccount => ({
      id,
      name: id,
      email: `${id}@x.com`,
      role,
      status,
      contentApprover: false,
    });
    const admin = account('a', 'ADMIN', 'ACTIVE');
    const invitedAdmin = account('b', 'ADMIN', 'INVITED');
    const gone = account('c', 'CONTENT_CREATOR', 'DEACTIVATED');
    const list = [admin, invitedAdmin, gone];
    expect(canDeactivate(admin, list, 'z@x.com')).toBe(false);
    expect(canDeactivate(invitedAdmin, list, 'z@x.com')).toBe(true);
    expect(canDeactivate(gone, list, 'z@x.com')).toBe(false);
    expect(canDeactivate(invitedAdmin, list, 'B@X.COM')).toBe(false);
  });

  it('cria a conta: Criador de Conteúdo por padrão, a linha com "Convite enviado" e o aviso', async () => {
    await openAccounts();
    await fireEvent.press(button(CREATE_ACCOUNT_LABEL));
    expect(screen.getByRole('radio', { name: 'Criador de Conteúdo' }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    await fireEvent.changeText(screen.getByLabelText(NAME_FIELD), '  Davi  ');
    await fireEvent.changeText(screen.getByLabelText(CREATE_EMAIL_FIELD), 'davi@fluveny.local');
    await fireEvent.press(button(CREATE_LABEL));
    expect(await screen.findByText(inviteSent('davi@fluveny.local'))).toBeTruthy();
    expect(screen.getByText('Convite enviado')).toBeTruthy();
    expect(screen.queryByTestId('team-create-form')).toBeNull();
    const [create] = posts(ACCOUNTS);
    expect(create!.body).toEqual({ name: 'Davi', email: 'davi@fluveny.local', role: 'CONTENT_CREATOR' });
    expect(create!.headers.get('X-Fluveny-Client')).toBe('web');
  });

  it('cria um Administrador ao escolher o papel', async () => {
    await openAccounts();
    await fireEvent.press(button(CREATE_ACCOUNT_LABEL));
    await fireEvent.press(screen.getByRole('radio', { name: 'Administrador' }));
    await fireEvent.changeText(screen.getByLabelText(NAME_FIELD), 'Eva');
    await fireEvent.changeText(screen.getByLabelText(CREATE_EMAIL_FIELD), 'eva@fluveny.local');
    await fireEvent.press(button(CREATE_LABEL));
    await screen.findByText(inviteSent('eva@fluveny.local'));
    expect(posts(ACCOUNTS)[0]!.body).toMatchObject({ role: 'ADMIN' });
  });

  it('erros de campo: nome e e-mail vazios, e-mail inválido; nada é enviado', async () => {
    await openAccounts();
    await fireEvent.press(button(CREATE_ACCOUNT_LABEL));
    await fireEvent.press(button(CREATE_LABEL));
    expect(screen.getByText(NAME_EMPTY)).toBeTruthy();
    expect(screen.getByText(EMAIL_EMPTY)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(NAME_FIELD), 'Davi');
    await fireEvent.changeText(screen.getByLabelText(CREATE_EMAIL_FIELD), 'davi');
    await fireEvent.press(button(CREATE_LABEL));
    expect(screen.getByText(EMAIL_INVALID)).toBeTruthy();
    expect(posts(ACCOUNTS)).toHaveLength(0);
  });

  it('e-mail de outra conta (inclusive de Aluno): "Já existe uma conta com este e-mail."', async () => {
    seedMockAccount('ana@example.com', 'senha1234');
    await openAccounts();
    await fireEvent.press(button(CREATE_ACCOUNT_LABEL));
    await fireEvent.changeText(screen.getByLabelText(NAME_FIELD), 'Ana');
    await fireEvent.changeText(screen.getByLabelText(CREATE_EMAIL_FIELD), 'ana@example.com');
    await fireEvent.press(button(CREATE_LABEL));
    expect(await screen.findByText('Já existe uma conta com este e-mail.')).toBeTruthy();
    expect(screen.getByTestId('team-create-form')).toBeTruthy();
    expect(screen.queryByText(inviteSent('ana@example.com'))).toBeNull();
  });

  it('CANCELAR fecha o formulário sem enviar', async () => {
    await openAccounts();
    await fireEvent.press(button(CREATE_ACCOUNT_LABEL));
    await fireEvent.press(button(CANCEL_LABEL));
    expect(screen.queryByTestId('team-create-form')).toBeNull();
    expect(button(CREATE_ACCOUNT_LABEL)).toBeTruthy();
    expect(posts(ACCOUNTS)).toHaveLength(0);
  });

  it('desativar: o diálogo com o nome e o e-mail; DESATIVAR muda a linha para "Desativada" e REATIVAR', async () => {
    await openAccounts();
    await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` }));
    const dialog = screen.getByTestId('team-deactivate-dialog');
    expect(within(dialog).getByText(deactivateTitle('Letras'))).toBeTruthy();
    expect(within(dialog).getByText(deactivateBody('Letras', CREATOR))).toBeTruthy();
    await fireEvent.press(within(dialog).getByRole('button', { name: DEACTIVATE_LABEL }));
    await waitFor(() => expect(row(CREATOR_ID).getByText('Desativada')).toBeTruthy());
    expect(screen.queryByTestId('team-deactivate-dialog')).toBeNull();
    expect(row(CREATOR_ID).getByRole('button', { name: `${REACTIVATE_LABEL} Letras` })).toBeTruthy();
    expect(posts(`${ACCOUNTS}/${CREATOR_ID}/deactivate`)).toHaveLength(1);
  });

  it('teclado: o foco vai ao diálogo, CANCELAR o devolve ao botão de origem', async () => {
    const focus = jest.spyOn(panelFocus, 'focus');
    const origin = { focus: jest.fn() };
    await openAccounts();
    fakeDocument.activeElement = origin;
    await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` }));
    const dialog = screen.getByTestId('team-deactivate-dialog');
    expect(dialog.props.role).toBe('alertdialog');
    expect(dialog.props['aria-label']).toBe(deactivateTitle('Letras'));
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0]![0]).not.toBe(origin);
    await fireEvent.press(within(dialog).getByRole('button', { name: CANCEL_LABEL }));
    expect(screen.queryByTestId('team-deactivate-dialog')).toBeNull();
    await waitFor(() => expect(origin.focus).toHaveBeenCalledWith({ preventScroll: true }));
    expect(posts(`${ACCOUNTS}/${CREATOR_ID}/deactivate`)).toHaveLength(0);
  });

  it('Esc cancela: o diálogo fecha sem desativar e o foco volta ao botão de origem', async () => {
    const origin = { focus: jest.fn() };
    await openAccounts();
    fakeDocument.activeElement = origin;
    await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` }));
    // No web, o `Modal` chama o `onRequestClose` no Esc.
    await fireEvent(screen.getByTestId('team-deactivate-dialog'), 'requestClose');
    expect(screen.queryByTestId('team-deactivate-dialog')).toBeNull();
    await waitFor(() => expect(origin.focus).toHaveBeenCalled());
    expect(posts(`${ACCOUNTS}/${CREATOR_ID}/deactivate`)).toHaveLength(0);
    expect(row(CREATOR_ID).getByText('Ativa')).toBeTruthy();
  });

  it.each([
    ['LAST_ACTIVE_ADMIN', 'Não é possível desativar o último Administrador ativo.'],
    ['SELF_DEACTIVATION', 'Você não pode desativar a própria conta.'],
  ])('a regra da API (409 %s) aparece em texto e a lista é relida', async (code, text) => {
    await openAccounts();
    override[`POST ${ACCOUNTS}/${CREATOR_ID}/deactivate`] = () => json({ code }, 409);
    await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` }));
    const lists = sent.filter((request) => request.method === 'GET' && request.path === ACCOUNTS).length;
    await fireEvent.press(
      within(screen.getByTestId('team-deactivate-dialog')).getByRole('button', { name: DEACTIVATE_LABEL }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByTestId('team-deactivate-dialog')).toBeNull();
    await waitFor(() =>
      expect(sent.filter((request) => request.method === 'GET' && request.path === ACCOUNTS).length).toBe(lists + 1),
    );
  });

  it('reativar: a conta volta a "Ativa" e a pessoa entra com a mesma senha', async () => {
    await openAccounts();
    await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` }));
    await fireEvent.press(
      within(screen.getByTestId('team-deactivate-dialog')).getByRole('button', { name: DEACTIVATE_LABEL }),
    );
    await fireEvent.press(await row(CREATOR_ID).findByRole('button', { name: `${REACTIVATE_LABEL} Letras` }));
    await waitFor(() => expect(row(CREATOR_ID).getByText('Ativa')).toBeTruthy());
    expect(posts(`${ACCOUNTS}/${CREATOR_ID}/reactivate`)).toHaveLength(1);
    // A pessoa reativada entra com a senha antiga.
    await fireEvent.press(button('SAIR'));
    await signIn(CREATOR);
    expect(await screen.findByRole('header', { name: 'Prévia' })).toBeTruthy();
  });

  it('o convite desativado volta a "Convite enviado" ao reativar', async () => {
    await openAccounts();
    await fireEvent.press(button(CREATE_ACCOUNT_LABEL));
    await fireEvent.changeText(screen.getByLabelText(NAME_FIELD), 'Davi');
    await fireEvent.changeText(screen.getByLabelText(CREATE_EMAIL_FIELD), 'davi@fluveny.local');
    await fireEvent.press(button(CREATE_LABEL));
    await screen.findByText(inviteSent('davi@fluveny.local'));
    await fireEvent.press(button(`${DEACTIVATE_LABEL} Davi`));
    await fireEvent.press(
      within(screen.getByTestId('team-deactivate-dialog')).getByRole('button', { name: DEACTIVATE_LABEL }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: `${REACTIVATE_LABEL} Davi` }));
    expect(await screen.findByText('Convite enviado')).toBeTruthy();
  });

  it('o corpo descreve o diálogo (aria-describedby aponta para o texto)', async () => {
    await openAccounts();
    await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` }));
    const dialog = screen.getByTestId('team-deactivate-dialog');
    const body = screen.getByTestId('team-deactivate-dialog-body');
    expect(body.props.nativeID).toBe('team-deactivate-dialog-body');
    expect(dialog.props['aria-describedby']).toBe(body.props.nativeID);
    expect(body).toHaveTextContent(deactivateBody('Letras', CREATOR));
  });

  it('depois de desativar e de reativar, o aviso diz o que aconteceu', async () => {
    await openAccounts();
    await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` }));
    await fireEvent.press(
      within(screen.getByTestId('team-deactivate-dialog')).getByRole('button', { name: DEACTIVATE_LABEL }),
    );
    expect(await screen.findByText(deactivated('Letras'))).toBeTruthy();
    await fireEvent.press(await row(CREATOR_ID).findByRole('button', { name: `${REACTIVATE_LABEL} Letras` }));
    expect(await screen.findByText(reactivated('Letras'))).toBeTruthy();
    expect(screen.queryByText(deactivated('Letras'))).toBeNull();
  });

  it.each(['deactivate', 'reactivate'])('404 em %s: "a lista foi atualizada" e mais um GET', async (action) => {
    await openAccounts();
    if (action === 'reactivate') {
      await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` }));
      await fireEvent.press(
        within(screen.getByTestId('team-deactivate-dialog')).getByRole('button', { name: DEACTIVATE_LABEL }),
      );
      await row(CREATOR_ID).findByRole('button', { name: `${REACTIVATE_LABEL} Letras` });
    }
    override[`POST ${ACCOUNTS}/${CREATOR_ID}/${action}`] = () => json({ code: 'NOT_FOUND' }, 404);
    const lists = () => sent.filter((request) => request.method === 'GET' && request.path === ACCOUNTS).length;
    const before = lists();
    if (action === 'deactivate') {
      await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` }));
      await fireEvent.press(
        within(screen.getByTestId('team-deactivate-dialog')).getByRole('button', { name: DEACTIVATE_LABEL }),
      );
    } else {
      await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${REACTIVATE_LABEL} Letras` }));
    }
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta conta mudou enquanto você olhava. A lista foi atualizada.',
    );
    await waitFor(() => expect(lists()).toBe(before + 1));
  });

  it('sem a sessão lida, nenhuma linha mostra DESATIVAR nem REATIVAR', async () => {
    const queries = createQueryClient();
    queries.setDefaultOptions({ queries: { retry: false } });
    queries.setQueryData<TeamAccount[]>(TEAM_ACCOUNTS_QUERY_KEY, [
      { id: 'a', name: 'Ana', email: 'ana@x.com', role: 'CONTENT_CREATOR', status: 'ACTIVE', contentApprover: false },
      {
        id: 'b',
        name: 'Beto',
        email: 'beto@x.com',
        role: 'CONTENT_CREATOR',
        status: 'DEACTIVATED',
        contentApprover: false,
      },
    ]);
    let answer: (response: Response) => void = () => {};
    override['GET /api/v1/staff/me'] = () => new Promise<Response>((resolve) => (answer = resolve));
    await render(
      <QueryClientProvider client={queries}>
        <TeamAccounts />
      </QueryClientProvider>,
    );
    expect(await rnScreen.findByText('Ana')).toBeTruthy();
    expect(rnScreen.queryByRole('button', { name: `${DEACTIVATE_LABEL} Ana` })).toBeNull();
    expect(rnScreen.queryByRole('button', { name: `${REACTIVATE_LABEL} Beto` })).toBeNull();
    await act(async () => answer(json({ data: { name: 'Coordenação', email: ADMIN, role: 'ADMIN' } })));
    await waitFor(() => expect(queries.getQueryData(STAFF_QUERY_KEY)).toBeTruthy());
    expect(await rnScreen.findByRole('button', { name: `${DEACTIVATE_LABEL} Ana` })).toBeTruthy();
    expect(rnScreen.getByRole('button', { name: `${REACTIVATE_LABEL} Beto` })).toBeTruthy();
  });
});

describe('Conta desativada no meio do uso (4.3, UX-DR157)', () => {
  it('o Criador desativado: a próxima ação leva a Entrar com "Sua conta foi desativada." e o login dá 403', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await screen.findByRole('header', { name: 'Prévia' });
    // O Administrador o desativa em outro navegador.
    deactivateMockStaff(CREATOR);
    await fireEvent.press(screen.getByRole('link', { name: 'Indicadores de conteúdo' }));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    expect(await screen.findByText(ACCOUNT_DEACTIVATED_NOTICE)).toBeTruthy();
    // O login com a senha certa: 403, o mesmo texto.
    await signIn(CREATOR);
    expect(await screen.findByRole('alert')).toHaveTextContent(ACCOUNT_DEACTIVATED_NOTICE);
    expect(screen).toHavePathname('/painel/entrar');
  });

  it('um 401 ACCOUNT_DEACTIVATED numa ação de Contas da equipe também leva a Entrar com o aviso', async () => {
    await openAccounts();
    deactivateMockStaff(ADMIN);
    await fireEvent.press(row(CREATOR_ID).getByRole('button', { name: `${DEACTIVATE_LABEL} Letras` }));
    await fireEvent.press(
      within(screen.getByTestId('team-deactivate-dialog')).getByRole('button', { name: DEACTIVATE_LABEL }),
    );
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    expect(await screen.findByText(ACCOUNT_DEACTIVATED_NOTICE)).toBeTruthy();
  });

  it('aberta já com a sessão de uma conta desativada: Entrar mostra o aviso', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await screen.findByRole('header', { name: 'Prévia' });
    deactivateMockStaff(ADMIN);
    await openApp('/painel/contas');
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    expect(await screen.findByText(ACCOUNT_DEACTIVATED_NOTICE)).toBeTruthy();
  });

  it('reativada, a sessão de antes não volta: Entrar com "Sua sessão terminou." e o login entra', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await screen.findByRole('header', { name: 'Prévia' });
    deactivateMockStaff(CREATOR);
    reactivateMockStaff(CREATOR);
    await fireEvent.press(screen.getByRole('link', { name: 'Indicadores de conteúdo' }));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    expect(await screen.findByText(SESSION_ENDED)).toBeTruthy();
    expect(screen.queryByText(ACCOUNT_DEACTIVATED_NOTICE)).toBeNull();
    await signIn(CREATOR);
    expect(await screen.findByRole('header', { name: 'Prévia' })).toBeTruthy();
  });

  it('o aviso vale uma vez: mostrado, some ao voltar a Entrar e não fica para o próximo login', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await screen.findByRole('header', { name: 'Prévia' });
    deactivateMockStaff(CREATOR);
    await fireEvent.press(screen.getByRole('link', { name: 'Indicadores de conteúdo' }));
    expect(await screen.findByText(ACCOUNT_DEACTIVATED_NOTICE)).toBeTruthy();
    await waitFor(() => expect(staffSessionEnded()).toBeNull());
    // Outra pessoa entra e sai no mesmo navegador: Entrar abre sem aviso.
    await signIn(ADMIN);
    await screen.findByRole('header', { name: 'Prévia' });
    expect(staffSessionEnded()).toBeNull();
    await fireEvent.press(button('SAIR'));
    await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
    expect(screen.queryByText(ACCOUNT_DEACTIVATED_NOTICE)).toBeNull();
    expect(screen.queryByText(SESSION_ENDED)).toBeNull();
  });
});

describe('Aprovador de conteúdo em Contas da equipe (8.9)', () => {
  const approverSwitch = (id: string) => screen.getByTestId(`team-account-approver-${id}`);
  const checked = (id: string) => approverSwitch(id).props.accessibilityState?.checked;
  const puts = (id: string) =>
    sent.filter((request) => request.method === 'PUT' && request.path === `${ACCOUNTS}/${id}/content-approver`);

  it('cada conta ativa ou convidada tem o switch com rótulo; o Administrador do mock é Aprovador, o Criador não', async () => {
    await openAccounts();
    expect(screen.getByText('Aprovador de conteúdo')).toBeTruthy();
    expect(approverSwitch(ADMIN_ID).props.accessibilityRole).toBe('switch');
    expect(approverSwitch(ADMIN_ID).props.accessibilityLabel).toBe(approverSwitchLabel('Coordenação'));
    expect(checked(ADMIN_ID)).toBe(true);
    expect(checked(CREATOR_ID)).toBe(false);
    // O Sim/Não ao lado do trilho é só visual: o leitor ouve o estado do switch.
    expect(row(ADMIN_ID).getByText(APPROVER_YES, { includeHiddenElements: true })).toBeTruthy();
    expect(row(CREATOR_ID).getByText(APPROVER_NO, { includeHiddenElements: true })).toBeTruthy();
  });

  it('marca: o Administrador liga a marca do Criador, o switch fica ligado e a conta passa a aprovar', async () => {
    await openAccounts();
    await fireEvent.press(screen.getByRole('switch', { name: approverSwitchLabel('Letras') }));
    await waitFor(() => expect(puts(CREATOR_ID)).toHaveLength(1));
    expect(puts(CREATOR_ID)[0]!.body).toEqual({ contentApprover: true });
    expect(await screen.findByText(approverOn('Letras'))).toBeTruthy();
    expect(checked(CREATOR_ID)).toBe(true);
    // A próxima requisição da conta já vê a marca (a API lê a cada requisição).
    const team = (await (await fetch(`https://api.exemplo.test${ACCOUNTS}`)).json()) as { data: TeamAccount[] };
    expect(team.data.find((account) => account.id === CREATOR_ID)?.contentApprover).toBe(true);
    // Desligar de novo manda `false`.
    await fireEvent.press(screen.getByRole('switch', { name: approverSwitchLabel('Letras') }));
    await waitFor(() => expect(puts(CREATOR_ID)).toHaveLength(2));
    expect(puts(CREATOR_ID)[1]!.body).toEqual({ contentApprover: false });
    await waitFor(() => expect(checked(CREATOR_ID)).toBe(false));
  });

  it('a própria conta: o Administrador desliga a sua marca e `staff/me` é relido', async () => {
    await openAccounts();
    const staffReads = () => sent.filter((request) => request.method === 'GET' && request.path === '/api/v1/staff/me');
    const before = staffReads().length;
    await fireEvent.press(screen.getByRole('switch', { name: approverSwitchLabel('Coordenação') }));
    await waitFor(() => expect(puts(ADMIN_ID)).toHaveLength(1));
    expect(puts(ADMIN_ID)[0]!.body).toEqual({ contentApprover: false });
    await waitFor(() => expect(staffReads().length).toBeGreaterThan(before));
    await waitFor(() => expect(checked(ADMIN_ID)).toBe(false));
  });

  it('erro: o switch volta ao valor anterior e mostra a mensagem', async () => {
    forceMockContentApprover({ status: 400, code: 'VALIDATION_FAILED' });
    await openAccounts();
    await fireEvent.press(screen.getByRole('switch', { name: approverSwitchLabel('Letras') }));
    expect(await screen.findByTestId('team-accounts-failure')).toHaveTextContent(
      'Confira o que você digitou e tente de novo.',
    );
    expect(checked(CREATOR_ID)).toBe(false);
  });

  it('conta desativada: mostra Sim ou Não sem controle', async () => {
    const other = seedMockStaff('bia@fluveny.local', 'Bia', 'CONTENT_CREATOR', true);
    deactivateMockStaff('bia@fluveny.local');
    await openAccounts();
    expect(row(other).queryByRole('switch')).toBeNull();
    // A desativação tira a marca (como a API).
    expect(row(other).getByText(APPROVER_NO)).toBeTruthy();
  });
});
