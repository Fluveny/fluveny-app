// Matriz da 4.1 no App: a página "Definir senha" da equipe (web) e o stub do Android. Uma linha por teste.
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
// O resolvedor do lint escolhe o `.web` para os dois; no jest (nativo), o primeiro é o stub do Android.
/* eslint-disable import/no-duplicates */
import SetUpPasswordStub from '../../app/(public)/definir-senha';
import SetUpPassword, {
  DONE_BODY,
  DONE_TITLE,
  INVALID_BODY,
  INVALID_TITLE,
  PASSWORD_FIELD,
  PASSWORD_HINT_PT,
  PASSWORD_PROBLEM_PT,
  SETUP_BODY,
  SETUP_ERRORS,
  SETUP_LABEL,
  SETUP_TITLE,
  SIGN_IN_LABEL,
} from '../../app/(public)/definir-senha.web';
/* eslint-enable import/no-duplicates */
import Root from '../../app/(public)/app';
import { NETWORK_ERROR } from '../api/errors';
import { mockResponse } from '../api/mocks/handlers';
import {
  MOCK_ACCOUNT_SETUP_TOKEN,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  mockRoutes,
  resetMockStudents,
  seedMockAccountSetup,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { forgetSetupToken } from '../auth/passwordSetup';
import { forgetCachedSession } from '../auth/session';
import { captureError } from '../observability/sentry';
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

const SETUP = '/api/v1/auth/password-setup';

/** Troca a resposta de uma rota (`MÉTODO caminho`) por um teste. */
let override: Partial<Record<string, () => Response | Promise<Response>>> = {};

type Sent = { method: string; path: string; body: unknown };
const sent: Sent[] = [];

/** A API respondendo com os mocks de `routes.ts`. */
function apiResponds() {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = new URL(url).pathname;
    sent.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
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

const setups = () => sent.filter((request) => request.method === 'POST' && request.path === SETUP);

async function openApp(initialUrl: string, page = SetUpPassword) {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  await renderRouter(
    {
      _layout: () => (
        <AppProviders client={client}>
          <RootStack />
        </AppProviders>
      ),
      '(public)/app': Root,
      '(public)/definir-senha': page,
    },
    { initialUrl },
  );
}

const button = (name: string) => screen.getByRole('button', { name });

async function typePassword(password: string) {
  await screen.findByRole('header', { name: SETUP_TITLE });
  await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), password);
}

const PASSWORD = 'senhaForte9';

const os = Platform.OS;
const globals = globalThis as unknown as Record<string, unknown>;
const hadDocument = 'document' in globals;
const originalDocument = globals.document;

/** Um `document` mínimo, para o `lang` da página. */
const fakeDocument = { documentElement: { lang: 'en' } };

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

describe('/definir-senha no web (4.1)', () => {
  it('abrir o link: a URL perde o token, a página em pt-BR aparece e nenhum POST sai', async () => {
    await openApp(`/definir-senha?token=${MOCK_ACCOUNT_SETUP_TOKEN}`);
    expect(await screen.findByRole('header', { name: SETUP_TITLE })).toBeTruthy();
    await waitFor(() => expect(screen).toHaveSearchParams({}));
    expect(screen).toHavePathname('/definir-senha');
    expect(screen.getByText(SETUP_BODY)).toBeTruthy();
    expect(screen.getByLabelText('Fluveny')).toBeTruthy();
    const field = screen.getByLabelText(PASSWORD_FIELD);
    expect(field.props.secureTextEntry).toBe(true);
    expect(field.props.autoComplete).toBe('new-password');
    expect(screen.getByText(PASSWORD_HINT_PT, { includeHiddenElements: true })).toBeTruthy();
    expect(button(SETUP_LABEL)).toBeTruthy();
    expect(fakeDocument.documentElement.lang).toBe('pt-BR');
    expect(setups()).toHaveLength(0);
  });

  it('definir (204): 1 POST com token e senha, a confirmação e o link morto ao reabrir', async () => {
    const token = seedMockAccountSetup();
    await openApp(`/definir-senha?token=${token}`);
    await typePassword(PASSWORD);
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('header', { name: DONE_TITLE })).toBeTruthy();
    expect(screen.getByText(DONE_BODY)).toBeTruthy();
    expect(setups().map((request) => request.body)).toEqual([{ token, password: PASSWORD }]);
    expect(screen.queryByRole('button', { name: SETUP_LABEL })).toBeNull();
    // ENTRAR leva a Entrar no Painel (4.2, decisão de 04/12); a navegação está no staff-panel.test.
    expect(button(SIGN_IN_LABEL)).toBeTruthy();
    // Sem token na URL, a memória já o esqueceu.
    await act(async () => router.replace('/definir-senha'));
    expect(await screen.findByRole('header', { name: INVALID_TITLE })).toBeTruthy();
    // O mesmo link de novo: a API responde 410.
    await act(async () => router.replace(`/definir-senha?token=${token}`));
    await typePassword(PASSWORD);
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('header', { name: INVALID_TITLE })).toBeTruthy();
    expect(screen.getByText(INVALID_BODY)).toBeTruthy();
    expect(setups()).toHaveLength(2);
  });

  it('senha fora da regra: o erro em pt-BR com role=alert, sem POST', async () => {
    await openApp(`/definir-senha?token=${MOCK_ACCOUNT_SETUP_TOKEN}`);
    await typePassword('curta1');
    await fireEvent.press(button(SETUP_LABEL));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(PASSWORD_PROBLEM_PT);
    expect(setups()).toHaveLength(0);
  });

  it('410: "Este link não vale mais." e o token esquecido', async () => {
    await openApp('/definir-senha?token=desconhecido');
    await typePassword(PASSWORD);
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('header', { name: INVALID_TITLE })).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(INVALID_TITLE);
    await act(async () => router.replace('/definir-senha'));
    expect(await screen.findByRole('header', { name: INVALID_TITLE })).toBeTruthy();
    expect(setups()).toHaveLength(1);
  });

  it('400 do servidor: o erro da regra no campo, a senha fica e o próximo envio usa o mesmo token', async () => {
    const token = seedMockAccountSetup();
    override[`POST ${SETUP}`] = () => json({ code: 'VALIDATION_FAILED' }, 400);
    await openApp(`/definir-senha?token=${token}`);
    await typePassword(PASSWORD);
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('alert')).toHaveTextContent(PASSWORD_PROBLEM_PT);
    expect(screen.getByLabelText(PASSWORD_FIELD).props.value).toBe(PASSWORD);
    delete override[`POST ${SETUP}`];
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('header', { name: DONE_TITLE })).toBeTruthy();
    expect(setups().map((request) => (request.body as { token: string }).token)).toEqual([token, token]);
  });

  it('429 e sem rede: o texto em pt-BR com role=alert e a senha mantida', async () => {
    override[`POST ${SETUP}`] = () => json({ code: 'TOO_MANY_REQUESTS' }, 429);
    await openApp(`/definir-senha?token=${MOCK_ACCOUNT_SETUP_TOKEN}`);
    await typePassword(PASSWORD);
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('alert')).toHaveTextContent(SETUP_ERRORS.TOO_MANY_REQUESTS!);
    override[`POST ${SETUP}`] = () => Promise.reject(new TypeError('Network request failed'));
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByText(SETUP_ERRORS[NETWORK_ERROR]!)).toBeTruthy();
    expect(screen.getByLabelText(PASSWORD_FIELD).props.value).toBe(PASSWORD);
    expect(captureError).not.toHaveBeenCalled();
  });

  it('sem token: o link inválido, sem POST', async () => {
    await openApp('/definir-senha');
    expect(await screen.findByRole('header', { name: INVALID_TITLE })).toBeTruthy();
    expect(screen.getByText(INVALID_BODY)).toBeTruthy();
    expect(setups()).toHaveLength(0);
  });

  it('token com mais de 128 caracteres: o link inválido, sem POST', async () => {
    await openApp(`/definir-senha?token=${'a'.repeat(129)}`);
    expect(await screen.findByRole('header', { name: INVALID_TITLE })).toBeTruthy();
    expect(setups()).toHaveLength(0);
  });

  it('remonte: a página monta de novo sem o token na URL e o token guardado vale', async () => {
    const token = seedMockAccountSetup();
    await openApp(`/definir-senha?token=${token}`);
    await screen.findByRole('header', { name: SETUP_TITLE });
    await act(async () => router.replace('/definir-senha'));
    await typePassword(PASSWORD);
    await fireEvent.press(button(SETUP_LABEL));
    expect(await screen.findByRole('header', { name: DONE_TITLE })).toBeTruthy();
    expect(setups().map((request) => request.body)).toEqual([{ token, password: PASSWORD }]);
  });

  it('voltar do navegador esquece o token: abrir /definir-senha de novo sem token é o link inválido', async () => {
    await openApp('/app');
    await act(async () => router.push(`/definir-senha?token=${MOCK_ACCOUNT_SETUP_TOKEN}`));
    await screen.findByRole('header', { name: SETUP_TITLE });
    await act(async () => router.back());
    await waitFor(() => expect(screen).toHavePathname('/app'));
    await act(async () => router.replace('/definir-senha'));
    expect(await screen.findByRole('header', { name: INVALID_TITLE })).toBeTruthy();
    expect(setups()).toHaveLength(0);
  });

  it('sair por outra rota esquece o token', async () => {
    await openApp(`/definir-senha?token=${MOCK_ACCOUNT_SETUP_TOKEN}`);
    await screen.findByRole('header', { name: SETUP_TITLE });
    await act(async () => router.replace('/app'));
    await waitFor(() => expect(screen).toHavePathname('/app'));
    await act(async () => router.replace('/definir-senha'));
    expect(await screen.findByRole('header', { name: INVALID_TITLE })).toBeTruthy();
    expect(setups()).toHaveLength(0);
  });

  it('toque duplo em DEFINIR SENHA: 1 POST', async () => {
    let answer!: (response: Response) => void;
    override[`POST ${SETUP}`] = () => new Promise<Response>((resolve) => (answer = resolve));
    await openApp(`/definir-senha?token=${MOCK_ACCOUNT_SETUP_TOKEN}`);
    await typePassword(PASSWORD);
    await act(async () => {
      fireEvent.press(button(SETUP_LABEL));
      fireEvent.press(button(SETUP_LABEL));
    });
    expect(setups()).toHaveLength(1);
    await act(async () => answer(new Response(null, { status: 204 })));
    expect(await screen.findByRole('header', { name: DONE_TITLE })).toBeTruthy();
  });

  it('ao sair da página, o lang do documento volta ao do App', async () => {
    await openApp(`/definir-senha?token=${MOCK_ACCOUNT_SETUP_TOKEN}`);
    await screen.findByRole('header', { name: SETUP_TITLE });
    expect(fakeDocument.documentElement.lang).toBe('pt-BR');
    await act(async () => router.replace('/app'));
    await waitFor(() => expect(fakeDocument.documentElement.lang).toBe('en'));
  });
});

describe('/definir-senha no Android (4.1)', () => {
  it('o stub volta à casa do App sem quebrar e sem chamar a API', async () => {
    Platform.OS = 'android';
    delete globals.document;
    await openApp(`/definir-senha?token=${MOCK_ACCOUNT_SETUP_TOKEN}`, SetUpPasswordStub);
    await waitFor(() => expect(screen).toHavePathname('/app'));
    expect(screen.queryByRole('header', { name: SETUP_TITLE })).toBeNull();
    expect(setups()).toHaveLength(0);
  });
});
