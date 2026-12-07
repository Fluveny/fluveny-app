// Matriz da 4.2 no App: o Painel web da equipe (entrar, esqueci a senha, layout
// por papel, sair, 401), "Definir senha" em modo de redefinição e os stubs do
// Android. Uma linha por teste.
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
/* eslint-disable import/no-duplicates */
import PanelRootStub from '../../app/(panel)/painel';
import PanelRoot from '../../app/(panel)/painel.web';
import ContasStub from '../../app/(panel)/painel/contas';
import Contas from '../../app/(panel)/painel/contas.web';
import EntrarStub from '../../app/(panel)/painel/entrar';
import EsqueciStub from '../../app/(panel)/painel/esqueci-a-senha';
import ContentMetricsStub from '../../app/(panel)/painel/indicadores-de-conteudo';
import UsageMetricsStub from '../../app/(panel)/painel/indicadores-de-uso';
import PreviaStub from '../../app/(panel)/painel/previa';
import PanelSignIn from '../../app/(panel)/painel/entrar.web';
import PanelForgotPassword from '../../app/(panel)/painel/esqueci-a-senha.web';
import ContentMetrics from '../../app/(panel)/painel/indicadores-de-conteudo.web';
import UsageMetrics from '../../app/(panel)/painel/indicadores-de-uso.web';
import Previa from '../../app/(panel)/painel/previa.web';
import SetUpPassword, {
  DONE_TITLE,
  FORGOT_LINK as SETUP_FORGOT_LINK,
  INVALID_RESET_BODY,
  INVALID_TITLE,
  PASSWORD_FIELD as SETUP_PASSWORD_FIELD,
  SETUP_ERRORS,
  SETUP_GENERIC_ERROR,
  SETUP_LABEL,
  SETUP_TITLE,
  SIGN_IN_LABEL as SETUP_SIGN_IN_LABEL,
} from '../../app/(public)/definir-senha.web';
/* eslint-enable import/no-duplicates */
import Root from '../../app/(public)/index';
import { get } from '../api/client';
import { NETWORK_ERROR } from '../api/errors';
import { mockResponse } from '../api/mocks/handlers';
import {
  deactivateMockStaff,
  expireMockStaffSession,
  forceMockLogin,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_STAFF_PASSWORD,
  mockPasswordResetToken,
  mockRoutes,
  resetMockStudents,
  seedMockAccount,
  seedMockAccountSetup,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { forgetSetupToken } from '../auth/passwordSetup';
import { forgetCachedSession } from '../auth/session';
import { captureError } from '../observability/sentry';
import { PANEL_ERRORS, PANEL_GENERIC_ERROR } from '../staff/errors';
import { CHUNK_ERROR, CHUNK_RETRY_LABEL, forgetLoadedScreens, screensImport } from '../staff/lazy';
import { isPanelPath } from '../staff/paths';
import { BACK_TO_SIGN_IN, EMAIL_PROBLEM_PT, FORGOT_TITLE, SEND_LABEL, SENT_TEXT } from '../staff/PanelForgotPassword';
import { COMING_SOON, NAV_LABEL, RETRY_LABEL, SIGN_OUT_LABEL } from '../staff/PanelShell';
import { PREVIEW_BAND } from '../staff/PanelPreview';
import {
  DEV_ACCOUNTS_TITLE,
  EMAIL_EMPTY,
  EMAIL_FIELD,
  FORGOT_LINK,
  PANEL_SIGN_IN_TITLE,
  PASSWORD_EMPTY,
  PASSWORD_FIELD,
  SESSION_ENDED,
  SIGN_IN_LABEL,
} from '../staff/PanelSignIn';
import { STAFF_QUERY_KEY } from '../staff/staff';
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

const STAFF_LOGIN = '/api/v1/auth/staff/login';
const RESET = '/api/v1/auth/password-reset';
const SETUP = '/api/v1/auth/password-setup';
const RECOVERY = '/api/v1/auth/password-recovery';
const LOGOUT = '/api/v1/auth/logout';

const ADMIN = 'admin@fluveny.local';
const CREATOR = 'criador@fluveny.local';

/** Troca a resposta de uma rota (`MÉTODO caminho`) por um teste. */
let override: Partial<Record<string, () => Response | Promise<Response>>> = {};

type Sent = { method: string; path: string; body: unknown; headers: Headers };
const sent: Sent[] = [];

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
    const routes = mockRoutes as unknown as Record<string, Record<string, (request: Request) => unknown>>;
    const resolve = routes[path]?.[method.toLowerCase()];
    if (!resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${path}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
}

const posts = (path: string) => sent.filter((request) => request.method === 'POST' && request.path === path);

let client = createQueryClient();

const WEB_ROUTES = {
  '(public)/index': Root,
  '(public)/definir-senha': SetUpPassword,
  '(panel)/painel': PanelRoot,
  '(panel)/painel/entrar': PanelSignIn,
  '(panel)/painel/esqueci-a-senha': PanelForgotPassword,
  '(panel)/painel/previa': Previa,
  '(panel)/painel/indicadores-de-conteudo': ContentMetrics,
  '(panel)/painel/indicadores-de-uso': UsageMetrics,
  '(panel)/painel/contas': Contas,
};

async function openApp(initialUrl: string, routes: Record<string, () => React.ReactNode> = WEB_ROUTES) {
  client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  await renderRouter(
    {
      _layout: () => (
        <AppProviders client={client}>
          <RootStack />
        </AppProviders>
      ),
      ...routes,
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

/** Os itens da navegação lateral, na ordem. */
function navItems(): string[] {
  return screen.getAllByRole('link').map((item) => item.props.accessibilityLabel as string);
}

const os = Platform.OS;
const globals = globalThis as unknown as Record<string, unknown>;
const hadDocument = 'document' in globals;
const originalDocument = globals.document;

/** Um `document` mínimo, para o `lang` das páginas. */
const fakeDocument = { documentElement: { lang: 'en' } };

// O jest não roda `import()`: as telas do Painel vêm pelo `requireActual`.
const loadScreens = async () => jest.requireActual<typeof import('../staff/screens')>('../staff/screens');
screensImport.load = loadScreens;
forgetLoadedScreens();

const STAFF_ME = '/api/v1/staff/me';

/** Entra como Aluno pelo login do App (o cookie do mock troca a sessão da equipe). */
async function studentSignsIn(email: string, password: string) {
  seedMockAccount(email, password);
  await act(async () => {
    const response = await fetch('https://api.exemplo.test/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Fluveny-Client': 'web' },
      body: JSON.stringify({ email, password }),
    });
    if (!response.ok) throw new Error(`login do Aluno: ${response.status}`);
  });
  sent.length = 0;
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  Platform.OS = 'web';
  const win = window as unknown as Record<string, unknown>;
  win.addEventListener ??= () => {};
  win.removeEventListener ??= () => {};
  fakeDocument.documentElement.lang = 'en';
  globals.document = fakeDocument;
  global.__resetSqlite();
  global.__resetSecureStore();
  global.__resetNetwork();
  forgetCachedSession();
  clearVisitorCache();
  resetMockStudents();
  forgetSetupToken();
  screensImport.load = loadScreens;
  forgetLoadedScreens();
  override = {};
  sent.length = 0;
  apiResponds();
  (captureError as jest.Mock).mockClear();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = os;
  if (hadDocument) globals.document = originalDocument;
  else delete globals.document;
  jest.restoreAllMocks();
});

describe('Entrar no Painel (4.2)', () => {
  it('Administrador: entra, abre a Prévia com as quatro áreas, o nome e o papel, em pt-BR', async () => {
    await openApp('/painel/entrar');
    expect(fakeDocument.documentElement.lang).toBe('pt-BR');
    await signIn(ADMIN);
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    expect(await screen.findByRole('header', { name: 'Prévia' })).toBeTruthy();
    // A Prévia (4.4) abre com a faixa no lugar do "Em breve." da 4.2.
    expect(await screen.findByText(PREVIEW_BAND)).toBeTruthy();
    expect(screen.queryByText(COMING_SOON)).toBeNull();
    expect(screen.getByLabelText(NAV_LABEL)).toBeTruthy();
    expect(navItems()).toEqual(['Prévia', 'Indicadores de conteúdo', 'Indicadores de uso', 'Contas da equipe']);
    expect(screen.getByText('Coordenação')).toBeTruthy();
    expect(screen.getByText('Administrador')).toBeTruthy();
    expect(button(SIGN_OUT_LABEL)).toBeTruthy();
    // Só o cookie: o corpo leva e-mail e senha, e o cabeçalho do cliente é o do web.
    const [login] = posts(STAFF_LOGIN);
    expect(login!.body).toEqual({ email: ADMIN, password: MOCK_STAFF_PASSWORD });
    expect(login!.headers.get('X-Fluveny-Client')).toBe('web');
    expect(login!.headers.get('Authorization')).toBeNull();
  });

  it('a área atual fica marcada (aria-current) e trocar de área move a marca', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await screen.findByRole('header', { name: 'Prévia' });
    const current = () => screen.getAllByRole('link').filter((item) => item.props['aria-current'] === 'page');
    expect(current().map((item) => item.props.accessibilityLabel)).toEqual(['Prévia']);
    await fireEvent.press(screen.getByRole('link', { name: 'Contas da equipe' }));
    await waitFor(() => expect(screen).toHavePathname('/painel/contas'));
    expect(await screen.findByRole('header', { name: 'Contas da equipe' })).toBeTruthy();
    expect(current().map((item) => item.props.accessibilityLabel)).toEqual(['Contas da equipe']);
  });

  it('trocar de área com o código já carregado não mostra "Carregando o Painel" nem tira o menu', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await screen.findByRole('header', { name: 'Prévia' });
    await fireEvent.press(screen.getByRole('link', { name: 'Contas da equipe' }));
    expect(screen.queryByTestId('panel-chunk-loading')).toBeNull();
    expect(screen.getByLabelText(NAV_LABEL)).toBeTruthy();
    await waitFor(() => expect(screen).toHavePathname('/painel/contas'));
    expect(await screen.findByRole('header', { name: 'Contas da equipe' })).toBeTruthy();
  });

  it('Criador: só Prévia e Indicadores de conteúdo; /painel/contas volta à Prévia', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await screen.findByRole('header', { name: 'Prévia' });
    expect(navItems()).toEqual(['Prévia', 'Indicadores de conteúdo']);
    expect(screen.getByText('Criador de Conteúdo')).toBeTruthy();
    await act(async () => router.replace('/painel/contas'));
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    await act(async () => router.replace('/painel/indicadores-de-uso'));
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    expect(screen.queryByRole('header', { name: 'Indicadores de uso' })).toBeNull();
  });

  it('Aluno com a senha certa: "E-mail ou senha incorretos." e os campos mantidos', async () => {
    seedMockAccount('ana@example.com', 'senha1234');
    await openApp('/painel/entrar');
    await signIn('ana@example.com', 'senha1234');
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(screen).toHavePathname('/painel/entrar');
    expect(screen.getByLabelText(EMAIL_FIELD).props.value).toBe('ana@example.com');
  });

  it('senha errada: a mesma mensagem genérica', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN, 'errada123');
    expect(await screen.findByRole('alert')).toHaveTextContent(PANEL_ERRORS.INVALID_CREDENTIALS!);
  });

  it('desativada com a senha certa: "Sua conta foi desativada."', async () => {
    deactivateMockStaff(ADMIN);
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sua conta foi desativada.');
  });

  it('429 e sem rede: o texto do Painel, sem o Sentry', async () => {
    forceMockLogin('LOGIN_THROTTLED');
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas. Espere um pouco e tente de novo.');
    forceMockLogin(null);
    override[`POST ${STAFF_LOGIN}`] = () => Promise.reject(new TypeError('Network request failed'));
    await fireEvent.press(button(SIGN_IN_LABEL));
    expect(await screen.findByText(PANEL_ERRORS[NETWORK_ERROR]!)).toBeTruthy();
    expect(captureError).not.toHaveBeenCalled();
  });

  it('campos vazios: o que falta em cada um, sem POST', async () => {
    await openApp('/painel/entrar');
    await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
    await fireEvent.press(button(SIGN_IN_LABEL));
    expect(await screen.findByText(EMAIL_EMPTY)).toBeTruthy();
    expect(screen.getByText(PASSWORD_EMPTY)).toBeTruthy();
    expect(posts(STAFF_LOGIN)).toHaveLength(0);
  });

  it('toque duplo em ENTRAR: 1 POST', async () => {
    await openApp('/painel/entrar');
    await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
    await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), ADMIN);
    await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), MOCK_STAFF_PASSWORD);
    await act(async () => {
      fireEvent.press(button(SIGN_IN_LABEL));
      fireEvent.press(button(SIGN_IN_LABEL));
    });
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    expect(posts(STAFF_LOGIN)).toHaveLength(1);
  });

  it('o Aluno que o navegador tinha sai do cache ao entrar', async () => {
    await openApp('/painel/entrar');
    client.setQueryData(['student', 'me'], { email: 'ana@example.com' });
    await signIn(ADMIN);
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    expect(client.getQueryData(['student', 'me'])).toBeUndefined();
  });
});

describe('Contas de teste em Entrar no Painel (desenvolvimento e homologação)', () => {
  const env = process.env.EXPO_PUBLIC_LOCAL_SEED_PASSWORD;
  afterEach(() => {
    process.env.EXPO_PUBLIC_LOCAL_SEED_PASSWORD = env;
  });

  it('com a senha local no ambiente, o atalho preenche e-mail e senha e ENTRAR abre o Painel', async () => {
    process.env.EXPO_PUBLIC_LOCAL_SEED_PASSWORD = MOCK_STAFF_PASSWORD;
    await openApp('/painel/entrar');
    expect(await screen.findByText(DEV_ACCOUNTS_TITLE)).toBeTruthy();
    await fireEvent.press(button('Criador de Conteúdo'));
    expect(screen.getByTestId('panel-signin-email').props.value).toBe(CREATOR);
    expect(screen.getByTestId('panel-signin-password').props.value).toBe(MOCK_STAFF_PASSWORD);
    await fireEvent.press(button('ENTRAR'));
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    expect(posts(STAFF_LOGIN)[0]!.body).toEqual({ email: CREATOR, password: MOCK_STAFF_PASSWORD });
  });

  it('sem a senha local, o atalho preenche só o e-mail', async () => {
    delete process.env.EXPO_PUBLIC_LOCAL_SEED_PASSWORD;
    await openApp('/painel/entrar');
    await fireEvent.press(await screen.findByRole('button', { name: 'Administrador' }));
    expect(screen.getByTestId('panel-signin-email').props.value).toBe(ADMIN);
    expect(screen.getByTestId('panel-signin-password').props.value).toBe('');
    expect(posts(STAFF_LOGIN)).toHaveLength(0);
  });

  const panelEnv = () => ({
    admin: process.env.EXPO_PUBLIC_PANEL_ADMIN_EMAIL,
    creator: process.env.EXPO_PUBLIC_PANEL_CREATOR_EMAIL,
    sentry: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT,
  });
  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  const restorePanelEnv = (saved: ReturnType<typeof panelEnv>) => {
    restore('EXPO_PUBLIC_PANEL_ADMIN_EMAIL', saved.admin);
    restore('EXPO_PUBLIC_PANEL_CREATOR_EMAIL', saved.creator);
    restore('EXPO_PUBLIC_SENTRY_ENVIRONMENT', saved.sentry);
  };

  it('fora do desenvolvimento (!__DEV__) e sem os e-mails do build, não há atalhos', async () => {
    const dev = __DEV__;
    const saved = panelEnv();
    (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
    delete process.env.EXPO_PUBLIC_PANEL_ADMIN_EMAIL;
    delete process.env.EXPO_PUBLIC_PANEL_CREATOR_EMAIL;
    process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT = 'homolog';
    try {
      await openApp('/painel/entrar');
      await screen.findByRole('header', { name: 'Entrar no Painel' });
      expect(screen.queryByText(DEV_ACCOUNTS_TITLE)).toBeNull();
      expect(screen.queryByTestId('panel-signin-dev-accounts')).toBeNull();
    } finally {
      (globalThis as unknown as { __DEV__: boolean }).__DEV__ = dev;
      restorePanelEnv(saved);
    }
  });

  it('um export fora da homologação, mesmo com os e-mails, não mostra atalhos', async () => {
    const dev = __DEV__;
    const saved = panelEnv();
    (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
    process.env.EXPO_PUBLIC_PANEL_ADMIN_EMAIL = 'teste.admin@example.com';
    delete process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT;
    try {
      await openApp('/painel/entrar');
      await screen.findByRole('header', { name: 'Entrar no Painel' });
      expect(screen.queryByTestId('panel-signin-dev-accounts')).toBeNull();
    } finally {
      (globalThis as unknown as { __DEV__: boolean }).__DEV__ = dev;
      restorePanelEnv(saved);
    }
  });

  it('no export de homologação, os atalhos usam os e-mails do build e preenchem só o e-mail', async () => {
    const dev = __DEV__;
    const saved = panelEnv();
    (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
    process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT = 'homolog';
    process.env.EXPO_PUBLIC_LOCAL_SEED_PASSWORD = MOCK_STAFF_PASSWORD;
    process.env.EXPO_PUBLIC_PANEL_ADMIN_EMAIL = ' teste.admin@example.com ';
    process.env.EXPO_PUBLIC_PANEL_CREATOR_EMAIL = '';
    try {
      await openApp('/painel/entrar');
      expect(await screen.findByText(DEV_ACCOUNTS_TITLE)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Criador de Conteúdo' })).toBeNull();
      await fireEvent.press(button('Administrador'));
      expect(screen.getByTestId('panel-signin-email').props.value).toBe('teste.admin@example.com');
      expect(screen.getByTestId('panel-signin-password').props.value).toBe('');
      expect(posts(STAFF_LOGIN)).toHaveLength(0);
    } finally {
      (globalThis as unknown as { __DEV__: boolean }).__DEV__ = dev;
      restorePanelEnv(saved);
    }
  });
});

describe('Proteção no cliente (4.2)', () => {
  it('sem sessão: a área logada e a raiz do Painel vão a Entrar', async () => {
    await openApp('/painel/previa');
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    await act(async () => router.replace('/painel'));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
  });

  it('sessão de Aluno (403 no /staff/me): a área logada vai a Entrar, sem o erro do Painel', async () => {
    await studentSignsIn('ana@example.com', 'senha1234');
    await openApp('/painel/previa');
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    expect(sent.some((request) => request.path === STAFF_ME)).toBe(true);
    expect(screen.queryByTestId('panel-error')).toBeNull();
    expect(screen.queryByText(SESSION_ENDED)).toBeNull();
  });

  it('/staff/me com 5xx ou sem rede: o erro do Painel e TENTAR DE NOVO, que relê a sessão', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await screen.findByRole('header', { name: 'Prévia' });
    client.clear();
    override[`GET ${STAFF_ME}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await act(async () => router.replace('/painel/indicadores-de-conteudo'));
    expect(await screen.findByRole('alert')).toHaveTextContent(PANEL_GENERIC_ERROR);
    expect(screen.getByTestId('panel-error')).toBeTruthy();
    override[`GET ${STAFF_ME}`] = () => Promise.reject(new TypeError('Network request failed'));
    await fireEvent.press(button(RETRY_LABEL));
    expect(await screen.findByText(PANEL_ERRORS[NETWORK_ERROR]!)).toBeTruthy();
    delete override[`GET ${STAFF_ME}`];
    await fireEvent.press(button(RETRY_LABEL));
    expect(await screen.findByRole('header', { name: 'Indicadores de conteúdo' })).toBeTruthy();
    expect(screen).toHavePathname('/painel/indicadores-de-conteudo');
  });

  it('com sessão: /painel/entrar vai à raiz do Painel e à primeira área', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    await act(async () => router.replace('/painel/entrar'));
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
  });

  it('sessão vencida: o 401 de uma chamada do Painel volta a Entrar', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await screen.findByRole('header', { name: 'Prévia' });
    expireMockStaffSession();
    await act(async () => {
      await get('/api/v1/staff/me').catch(() => undefined);
    });
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    expect(client.getQueryData(STAFF_QUERY_KEY)).toBeNull();
    expect(await screen.findByRole('alert')).toHaveTextContent(SESSION_ENDED);
    // O aviso vale uma vez e sai no próximo envio.
    await signIn(ADMIN);
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    await act(async () => router.replace('/painel/entrar'));
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
  });

  it('sessão vencida ao trocar de área: a página relê a sessão e volta a Entrar', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await screen.findByRole('header', { name: 'Prévia' });
    expireMockStaffSession();
    await fireEvent.press(screen.getByRole('link', { name: 'Indicadores de conteúdo' }));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    expect(await screen.findByText(SESSION_ENDED)).toBeTruthy();
  });

  it('sem sessão desde o início: Entrar sem o aviso de sessão terminada', async () => {
    await openApp('/painel/previa');
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
    expect(screen.queryByText(SESSION_ENDED)).toBeNull();
  });
});

describe('Carregamento do código do Painel (4.2)', () => {
  it('o import() falha: o texto de sem conexão e TENTAR DE NOVO, que refaz o import()', async () => {
    const load = jest.fn().mockRejectedValueOnce(new Error('ChunkLoadError')).mockImplementation(loadScreens);
    screensImport.load = load;
    forgetLoadedScreens();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await openApp('/painel/entrar');
    expect(await screen.findByRole('alert')).toHaveTextContent(CHUNK_ERROR);
    await fireEvent.press(button(CHUNK_RETRY_LABEL));
    expect(await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE })).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('Sair (4.2)', () => {
  it('SAIR: 204, a equipe sai do cache e volta a Entrar; a área logada não abre mais', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await screen.findByRole('header', { name: 'Prévia' });
    await fireEvent.press(button(SIGN_OUT_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    expect(posts(LOGOUT)).toHaveLength(1);
    expect(client.getQueryData(STAFF_QUERY_KEY)).toBeNull();
    await act(async () => router.replace('/painel/previa'));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
  });

  it('sem rede: o texto do erro e a sessão continua', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await screen.findByRole('header', { name: 'Prévia' });
    override[`POST ${LOGOUT}`] = () => Promise.reject(new TypeError('Network request failed'));
    await fireEvent.press(button(SIGN_OUT_LABEL));
    expect(await screen.findByRole('alert')).toHaveTextContent(PANEL_ERRORS[NETWORK_ERROR]!);
    expect(screen).toHavePathname('/painel/previa');
  });
});

describe('Esqueci a senha do Painel (4.2)', () => {
  it('pela Entrar: e-mail da equipe, 202, a mensagem de sempre e Voltar para Entrar', async () => {
    await openApp('/painel/entrar');
    await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
    await fireEvent.press(button(FORGOT_LINK));
    await waitFor(() => expect(screen).toHavePathname('/painel/esqueci-a-senha'));
    await screen.findByRole('header', { name: FORGOT_TITLE });
    await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), ADMIN);
    await fireEvent.press(button(SEND_LABEL));
    expect(await screen.findByText(SENT_TEXT)).toBeTruthy();
    expect(posts(RECOVERY).map((request) => request.body)).toEqual([{ email: ADMIN }]);
    expect(mockPasswordResetToken()).not.toBeNull();
    await fireEvent.press(button(BACK_TO_SIGN_IN));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
  });

  it('o formulário também tem Voltar para Entrar, antes de enviar', async () => {
    await openApp('/painel/esqueci-a-senha');
    await screen.findByRole('header', { name: FORGOT_TITLE });
    await fireEvent.press(button(BACK_TO_SIGN_IN));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    expect(posts(RECOVERY)).toHaveLength(0);
  });

  it('e-mail sem conta: a mesma mensagem, nada emitido', async () => {
    await openApp('/painel/esqueci-a-senha');
    await screen.findByRole('header', { name: FORGOT_TITLE });
    await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), 'ninguem@example.com');
    await fireEvent.press(button(SEND_LABEL));
    expect(await screen.findByText(SENT_TEXT)).toBeTruthy();
    expect(mockPasswordResetToken()).toBeNull();
  });

  it('e-mail fora do formato: o erro no campo, sem POST; 429: o texto do Painel', async () => {
    await openApp('/painel/esqueci-a-senha');
    await screen.findByRole('header', { name: FORGOT_TITLE });
    await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), 'nao-e-email');
    await fireEvent.press(button(SEND_LABEL));
    expect(await screen.findByRole('alert')).toHaveTextContent(EMAIL_PROBLEM_PT);
    expect(posts(RECOVERY)).toHaveLength(0);
    override[`POST ${RECOVERY}`] = () => json({ code: 'TOO_MANY_REQUESTS' }, 429);
    await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), ADMIN);
    await fireEvent.press(button(SEND_LABEL));
    expect(await screen.findByRole('alert')).toHaveTextContent(PANEL_ERRORS.TOO_MANY_REQUESTS!);
    expect(screen.getByLabelText(EMAIL_FIELD).props.value).toBe(ADMIN);
  });
});

describe('Definir senha em modo de redefinição (4.2)', () => {
  async function resetToken(email: string): Promise<string> {
    await act(async () => {
      await fetch(`https://api.exemplo.test${RECOVERY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
    });
    const token = mockPasswordResetToken();
    if (!token) throw new Error('sem token');
    sent.length = 0;
    return token;
  }

  it('tipo=redefinicao: POST no password-reset, "Senha definida." e ENTRAR leva a Entrar no Painel', async () => {
    const token = await resetToken(ADMIN);
    await openApp(`/definir-senha?token=${token}&tipo=redefinicao`);
    await screen.findByRole('header', { name: SETUP_TITLE });
    await waitFor(() => expect(screen).toHaveSearchParams({}));
    await fireEvent.changeText(screen.getByLabelText(SETUP_PASSWORD_FIELD), 'novaSenha9');
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('header', { name: DONE_TITLE })).toBeTruthy();
    expect(posts(RESET).map((request) => request.body)).toEqual([{ token, password: 'novaSenha9' }]);
    expect(posts(SETUP)).toHaveLength(0);
    await fireEvent.press(button(SETUP_SIGN_IN_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    await signIn(ADMIN, 'novaSenha9');
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
  });

  it('a redefinição esquece a equipe do cache; ENTRAR fica em Entrar no Painel', async () => {
    const token = await resetToken(ADMIN);
    await openApp(`/definir-senha?token=${token}&tipo=redefinicao`);
    await screen.findByRole('header', { name: SETUP_TITLE });
    client.setQueryData(STAFF_QUERY_KEY, { name: 'Coordenação', email: ADMIN, role: 'ADMIN' });
    await fireEvent.changeText(screen.getByLabelText(SETUP_PASSWORD_FIELD), 'novaSenha9');
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('header', { name: DONE_TITLE })).toBeTruthy();
    expect(client.getQueryData(STAFF_QUERY_KEY)).toBeNull();
    await fireEvent.press(button(SETUP_SIGN_IN_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
    expect(await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE })).toBeTruthy();
    expect(screen).toHavePathname('/painel/entrar');
  });

  it('tipo=redefinicao com o token usado: "Este link não vale mais." e o link para Esqueci a senha', async () => {
    await openApp('/definir-senha?token=desconhecido&tipo=redefinicao');
    await screen.findByRole('header', { name: SETUP_TITLE });
    await fireEvent.changeText(screen.getByLabelText(SETUP_PASSWORD_FIELD), 'novaSenha9');
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('header', { name: INVALID_TITLE })).toBeTruthy();
    expect(screen.getByText(INVALID_RESET_BODY)).toBeTruthy();
    expect(posts(RESET)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: SETUP_SIGN_IN_LABEL })).toBeNull();
    await fireEvent.press(button(SETUP_FORGOT_LINK));
    await waitFor(() => expect(screen).toHavePathname('/painel/esqueci-a-senha'));
  });

  it('modo de definição (convite): o sucesso também tem ENTRAR, que leva a Entrar no Painel', async () => {
    const token = seedMockAccountSetup();
    await openApp(`/definir-senha?token=${token}`);
    await screen.findByRole('header', { name: SETUP_TITLE });
    await fireEvent.changeText(screen.getByLabelText(SETUP_PASSWORD_FIELD), 'novaSenha9');
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('header', { name: DONE_TITLE })).toBeTruthy();
    expect(posts(SETUP)).toHaveLength(1);
    await fireEvent.press(button(SETUP_SIGN_IN_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/painel/entrar'));
  });

  it('remonte sem a query: o modo fica com o token guardado', async () => {
    const token = await resetToken(CREATOR);
    await openApp(`/definir-senha?token=${token}&tipo=redefinicao`);
    await screen.findByRole('header', { name: SETUP_TITLE });
    await act(async () => router.replace('/definir-senha'));
    await fireEvent.changeText(screen.getByLabelText(SETUP_PASSWORD_FIELD), 'novaSenha9');
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('header', { name: DONE_TITLE })).toBeTruthy();
    expect(posts(RESET)).toHaveLength(1);
    expect(posts(SETUP)).toHaveLength(0);
  });
});

describe('Textos (4.2)', () => {
  it('"Definir senha" usa os mesmos textos de erro do catálogo do Painel', () => {
    for (const [code, text] of Object.entries(SETUP_ERRORS)) expect(text).toBe(PANEL_ERRORS[code]);
    expect(SETUP_GENERIC_ERROR).toBe(PANEL_GENERIC_ERROR);
  });

  it('a falha do código do Painel usa o texto de sem conexão e o TENTAR DE NOVO do Painel', () => {
    expect(CHUNK_ERROR).toBe(PANEL_ERRORS[NETWORK_ERROR]);
    expect(CHUNK_RETRY_LABEL).toBe(RETRY_LABEL);
  });
});

describe('isPanelPath (4.2)', () => {
  it.each([
    ['/painel', true],
    ['/painel/previa', true],
    ['/', false],
    ['/painelx', false],
    ['/definir-senha', false],
    [null, false],
  ])('%s → %s', (pathname, expected) => {
    expect(isPanelPath(pathname)).toBe(expected);
  });
});

describe('Painel no Android (4.2)', () => {
  it.each([
    ['/painel', '(panel)/painel', PanelRootStub],
    ['/painel/entrar', '(panel)/painel/entrar', EntrarStub],
    ['/painel/esqueci-a-senha', '(panel)/painel/esqueci-a-senha', EsqueciStub],
    ['/painel/previa', '(panel)/painel/previa', PreviaStub],
    ['/painel/indicadores-de-conteudo', '(panel)/painel/indicadores-de-conteudo', ContentMetricsStub],
    ['/painel/indicadores-de-uso', '(panel)/painel/indicadores-de-uso', UsageMetricsStub],
    ['/painel/contas', '(panel)/painel/contas', ContasStub],
  ])('%s: o stub volta à raiz sem quebrar e sem chamar a API do Painel', async (url, name, stub) => {
    Platform.OS = 'android';
    delete globals.document;
    await openApp(url, { '(public)/index': Root, [name]: stub });
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(sent.filter((request) => request.path.includes('staff'))).toHaveLength(0);
  });
});
