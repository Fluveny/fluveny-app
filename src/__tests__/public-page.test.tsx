// Matriz da 6.1 (página pública na raiz do web): uma linha por teste.
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useFonts } from 'expo-font';
import { Linking, Platform } from 'react-native';
import type { ReactTestRendererJSON } from 'react-test-renderer';

import { META_SPLASH_TIMEOUT_MS, queryClient, RootLayout } from '../../app/_layout';
import Root, { TRY_NOW } from '../../app/(public)/app';
// O eslint resolve as duas para o `index.web.tsx`; no jest (nativo), a primeira é o redirecionamento do `index.tsx`.
/* eslint-disable import/no-duplicates */
import RootRedirect from '../../app/(public)/index';
import PublicPage, {
  OPEN_APP,
  PLAY_LINK,
  PUBLIC_BODY,
  PUBLIC_CARDS,
  PUBLIC_FOOTER,
  PUBLIC_TITLE,
} from '../../app/(public)/index.web';
/* eslint-enable import/no-duplicates */
import PrivacyPolicy from '../../app/(public)/privacidade';
import TermsOfUse from '../../app/(public)/termos';
import UpdateRequired, { UPDATE_TITLE } from '../../app/atualize';
import { META_QUERY_KEY } from '../api/meta';
import { resetMockStudents } from '../api/mocks/routes';
import { RETURN_PATHS, returnPath } from '../auth/sessionEnd';
import { forgetCachedSession } from '../auth/session';
import { STUDENT_QUERY_KEY } from '../auth/student';
import { COLD_START_TEXT } from '../ColdStartScreen';
import { LEGAL_BACK } from '../legal/LegalScreen';
import { PRIVACY_LINK, TERMS_LINK } from '../legal/paths';
import { HOME_PATH, isPublicPagePath } from '../navigation/home';
import { apiResponds, harness, mockAccount } from '../testing/accountHarness';
import { clearVisitorCache } from '../visitor/useVisitor';

jest.mock('expo-font', () => ({
  ...jest.requireActual('expo-font'),
  useFonts: jest.fn(() => [true, null]),
}));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hideAsync: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('../observability/sentry', () => {
  const actual = jest.requireActual('../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const PLAY_URL = 'https://play.google.com/store/apps/details?id=br.edu.unifal.fluveny';

const routes = {
  _layout: RootLayout,
  '(public)/index': PublicPage,
  '(public)/app': Root,
  '(public)/privacidade': PrivacyPolicy,
  '(public)/termos': TermsOfUse,
  atualize: UpdateRequired,
};

const open = (initialUrl: string, routeMap: Parameters<typeof renderRouter>[0] = routes) =>
  renderRouter(routeMap, { initialUrl });

/** Todo texto visível da tela. */
function texts(node: ReactTestRendererJSON | ReactTestRendererJSON[] | string | null): string[] {
  if (node == null) return [];
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(texts);
  return (node.children ?? []).flatMap((child) => texts(child as ReactTestRendererJSON | string));
}

/** A página pública inteira na tela. */
function expectPublicPage() {
  expect(screen.getByRole('header', { name: PUBLIC_TITLE })).toBeTruthy();
  expect(screen.getByText(PUBLIC_BODY)).toBeTruthy();
  expect(screen.getByRole('button', { name: OPEN_APP })).toBeTruthy();
  for (const card of PUBLIC_CARDS) {
    expect(screen.getByRole('header', { name: card.title })).toBeTruthy();
    expect(screen.getByText(card.text)).toBeTruthy();
  }
  expect(screen.getByRole('button', { name: PRIVACY_LINK })).toBeTruthy();
  expect(screen.getByRole('button', { name: TERMS_LINK })).toBeTruthy();
  expect(screen.getByText(PUBLIC_FOOTER)).toBeTruthy();
  expect(screen.getByLabelText('Fluveny')).toBeTruthy();
}

const os = Platform.OS;

/** O web nos testes: `Platform.OS` e os eventos da janela que o `useOnline` escuta. */
function asWeb() {
  Platform.OS = 'web';
  const win = window as unknown as Record<string, unknown>;
  win.addEventListener ??= () => {};
  win.removeEventListener ??= () => {};
}

let warn: jest.SpyInstance;

beforeEach(() => {
  queryClient.clear();
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  delete process.env.EXPO_PUBLIC_PLAY_LISTING_URL;
  asWeb();
  (useFonts as jest.Mock).mockReturnValue([true, null]);
  global.__resetNetwork();
  global.__resetSecureStore();
  global.__resetSqlite();
  forgetCachedSession();
  clearVisitorCache();
  resetMockStudents();
  harness.override = {};
  harness.sent.length = 0;
  apiResponds();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = os;
  delete process.env.EXPO_PUBLIC_PLAY_LISTING_URL;
  warn.mockRestore();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

afterAll(() => queryClient.clear());

describe('página pública (6.1)', () => {
  it('web, /: a proposta, OPEN THE APP e os links da política e dos termos, sem número e sem requisição', async () => {
    jest.useFakeTimers();
    await open('/');
    expectPublicPage();
    expect(screen).toHavePathname('/');
    expect(texts(screen.toJSON()).join(' ')).not.toMatch(/\d/);
    // Nem o /meta sai, e o teto da splash não troca a página pela tela azul.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(META_SPLASH_TIMEOUT_MS * 2);
    });
    expect(screen.queryByText(COLD_START_TEXT)).toBeNull();
    expectPublicPage();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('web, /: com o /meta fora do ar, a página abre só com as fontes', async () => {
    global.fetch = jest.fn(() => new Promise<Response>(() => {}));
    await open('/');
    expectPublicPage();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('web, /: com o App desatualizado, a página abre fora do gate de versão', async () => {
    queryClient.setQueryData(META_QUERY_KEY, { minAppVersion: '99.0.0', activityTypes: [] });
    await open('/');
    expectPublicPage();
    expect(screen.queryByText(UPDATE_TITLE)).toBeNull();
    expect(screen).toHavePathname('/');
  });

  it('web, /: com sessão, a mesma página, sem consultar a sessão', async () => {
    const student = await mockAccount();
    queryClient.setQueryData(STUDENT_QUERY_KEY, student);
    await open('/');
    expectPublicPage();
    expect(screen.queryByText(`Hi, ${student.name}!`)).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('OPEN THE APP sem sessão: /app com a boas-vindas', async () => {
    await open('/');
    await fireEvent.press(screen.getByRole('button', { name: OPEN_APP }));
    expect(screen).toHavePathname(HOME_PATH);
    expect(await screen.findByRole('button', { name: TRY_NOW })).toBeTruthy();
  });

  it('OPEN THE APP depois do teto da splash, com o /meta rápido: /app sem a tela azul', async () => {
    jest.useFakeTimers();
    await open('/');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(META_SPLASH_TIMEOUT_MS * 2);
    });
    await fireEvent.press(screen.getByRole('button', { name: OPEN_APP }));
    expect(screen.queryByText(COLD_START_TEXT)).toBeNull();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByText(COLD_START_TEXT)).toBeNull();
    expect(await screen.findByRole('button', { name: TRY_NOW })).toBeTruthy();
    expect(screen).toHavePathname(HOME_PATH);
  });

  it('OPEN THE APP com sessão: /app com o painel', async () => {
    const student = await mockAccount();
    await open('/');
    await fireEvent.press(screen.getByRole('button', { name: OPEN_APP }));
    expect(screen).toHavePathname(HOME_PATH);
    expect(await screen.findByText(`Hi, ${student.name}!`)).toBeTruthy();
  });

  it('os links da política e dos termos abrem os documentos', async () => {
    await open('/');
    await fireEvent.press(screen.getByRole('button', { name: PRIVACY_LINK }));
    expect(screen).toHavePathname('/privacidade');
    expect(screen.getByRole('header', { name: PRIVACY_LINK })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: LEGAL_BACK }));
    expect(screen).toHavePathname('/');
    await fireEvent.press(screen.getByRole('button', { name: TERMS_LINK }));
    expect(screen).toHavePathname('/termos');
    expect(screen.getByRole('header', { name: TERMS_LINK })).toBeTruthy();
  });

  it('Play: sem EXPO_PUBLIC_PLAY_LISTING_URL, sem link', async () => {
    process.env.EXPO_PUBLIC_PLAY_LISTING_URL = '  ';
    await open('/');
    expectPublicPage();
    expect(screen.queryByRole('button', { name: PLAY_LINK })).toBeNull();
  });

  it('Play: com EXPO_PUBLIC_PLAY_LISTING_URL, o link abre a URL', async () => {
    process.env.EXPO_PUBLIC_PLAY_LISTING_URL = PLAY_URL;
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await open('/');
    await fireEvent.press(screen.getByRole('button', { name: PLAY_LINK }));
    expect(openURL).toHaveBeenCalledWith(PLAY_URL);
  });

  it('nativo, /: a abertura do App redireciona para /app', async () => {
    Platform.OS = 'android';
    await open('/', { ...routes, '(public)/index': RootRedirect });
    expect(await screen.findByRole('button', { name: TRY_NOW })).toBeTruthy();
    expect(screen).toHavePathname(HOME_PATH);
    expect(screen.queryByText(OPEN_APP)).toBeNull();
  });

  it('só no web a raiz é a página pública', () => {
    expect(isPublicPagePath('/')).toBe(true);
    expect(isPublicPagePath(HOME_PATH)).toBe(false);
    Platform.OS = 'android';
    expect(isPublicPagePath('/')).toBe(false);
  });

  it('voltar ao início: /app, nunca a página pública; volta desconhecido também vai a /app', () => {
    expect(HOME_PATH).toBe('/app');
    expect(RETURN_PATHS).not.toContain('/');
    expect(returnPath('/app')).toBe(HOME_PATH);
    expect(returnPath('/')).toBe(HOME_PATH);
    expect(returnPath('/desconhecido')).toBe(HOME_PATH);
    expect(returnPath(undefined)).toBe(HOME_PATH);
  });
});
