// Matriz da 6.1 (página pública na raiz do web): uma linha por teste.
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useFonts } from 'expo-font';
import { Dimensions, Platform, StyleSheet, Text } from 'react-native';
import type { ReactTestRendererJSON } from 'react-test-renderer';

import { META_SPLASH_TIMEOUT_MS, queryClient, RootLayout } from '../../app/_layout';
import Root, { TRY_NOW } from '../../app/(public)/app';
// O eslint resolve as duas para o `index.web.tsx`; no jest (nativo), a primeira é o redirecionamento do `index.tsx`.
/* eslint-disable import/no-duplicates */
import RootRedirect from '../../app/(public)/index';
import PublicPage, {
  BAND_TITLE,
  FAQ_ID,
  FAQ_TITLE,
  faqItems,
  HOW_CARDS,
  HOW_ID,
  HOW_TITLE,
  NAV_FAQ,
  NAV_HOW,
  PLAY_LINK,
  PUBLIC_BADGE,
  PUBLIC_BODY,
  PUBLIC_FOOTER,
  PUBLIC_TITLE,
  SIGN_IN as PUBLIC_SIGN_IN,
  SIGN_UP as PUBLIC_SIGN_UP,
  TRY_NOW as PUBLIC_TRY_NOW,
  WHO_TITLE,
} from '../../app/(public)/index.web';
/* eslint-enable import/no-duplicates */
import PrivacyPolicy from '../../app/(public)/privacidade';
import StageTwoInvite from '../../app/(student)/convite';
import Player from '../../app/(student)/player';
import TermsOfUse from '../../app/(public)/termos';
import UpdateRequired, { UPDATE_TITLE } from '../../app/atualize';
import { REQUEST_TIMEOUT_MS } from '../api/client';
import { META_QUERY_KEY } from '../api/meta';
import { mockRoutes, resetMockStudents, resetMockVisitorRecords } from '../api/mocks/routes';
import { RETURN_PATHS, returnPath } from '../auth/sessionEnd';
import { forgetCachedSession } from '../auth/session';
import { STUDENT_QUERY_KEY } from '../auth/student';
import { COLD_START_TEXT } from '../ColdStartScreen';
import { LEGAL_BACK } from '../legal/LegalScreen';
import { PRIVACY_LINK, TERMS_LINK } from '../legal/paths';
import { HOME_PATH, isPublicPagePath } from '../navigation/home';
import { CLOSE_LABEL } from '../player/PlayerFrame';
import { apiResponds, bodyOf, harness, json, mockAccount, ofRoute } from '../testing/accountHarness';
import { visitorStore } from '../visitor/store';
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

const SIGN_UP_STUB = 'tela do cadastro';
const SIGN_IN_STUB = 'tela de entrar';

const routes = {
  _layout: RootLayout,
  '(public)/index': PublicPage,
  '(public)/app': Root,
  '(public)/privacidade': PrivacyPolicy,
  '(public)/termos': TermsOfUse,
  '(public)/entrar': () => <Text>{SIGN_IN_STUB}</Text>,
  '(student)/cadastro': () => <Text>{SIGN_UP_STUB}</Text>,
  '(student)/player': Player,
  '(student)/convite': StageTwoInvite,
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

/** Os títulos da página, na ordem (o `h1` do hero e os `h2`/`h3` das seções). */
const HEADINGS = [PUBLIC_TITLE, HOW_TITLE, ...HOW_CARDS.map((card) => card.title), WHO_TITLE, FAQ_TITLE, BAND_TITLE];

/** Um clique de mouse, como o `Link` do expo-router espera no web. */
const click = () => ({ button: 0, currentTarget: { target: undefined }, preventDefault: jest.fn() });

/** A página pública inteira na tela, com as seções na ordem do EXPERIENCE.md. */
function expectPublicPage() {
  expect(screen.getByLabelText('Fluveny')).toBeTruthy();
  expect(screen.getByRole('link', { name: NAV_HOW })).toBeTruthy();
  expect(screen.getByRole('link', { name: NAV_FAQ })).toBeTruthy();
  expect(screen.getByRole('button', { name: PUBLIC_SIGN_IN })).toBeTruthy();
  expect(screen.getByText(PUBLIC_BADGE)).toBeTruthy();
  expect(screen.getByText(PUBLIC_BODY)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: PUBLIC_TRY_NOW })).toHaveLength(2);
  expect(screen.getByRole('button', { name: PUBLIC_SIGN_UP })).toBeTruthy();
  expect(screen.getAllByRole('header').map((node) => texts(node as never).join(''))).toEqual(HEADINGS);
  for (const card of HOW_CARDS) expect(screen.getByText(card.text)).toBeTruthy();
  for (const item of faqItems(false).slice(0, 3))
    expect(screen.getByRole('button', { name: item.question })).toBeTruthy();
  expect(screen.getByRole('link', { name: PRIVACY_LINK })).toBeTruthy();
  expect(screen.getByRole('link', { name: TERMS_LINK })).toBeTruthy();
  expect(screen.getByTestId('public-footer')).toHaveTextContent(PUBLIC_FOOTER);
  // A 6.2 é quem traz o "Delete my account".
  expect(screen.queryByText(/delete my account/i)).toBeNull();
}

const os = Platform.OS;

/** O web nos testes: `Platform.OS` e os eventos da janela que o `useOnline` escuta. */
function asWeb() {
  Platform.OS = 'web';
  const win = window as unknown as Record<string, unknown>;
  win.addEventListener ??= () => {};
  win.removeEventListener ??= () => {};
}

/** `navigator.onLine` do web (o `useOnline`). */
function setWebOnline(online: boolean) {
  Object.defineProperty(globalThis.navigator, 'onLine', { value: online, configurable: true });
}

/** A Unidade e o Estágio do Visitante pelos mocks (o harness só casa caminho literal). */
const UNIT = mockRoutes['/api/v1/units/{unitKey}'].get(new Request('http://mock/api/v1/units/unit-1')).data;
const STAGE_KEY = UNIT.stages[0]!.stageKey;
const STAGE_PATH = `/api/v1/units/unit-1/stages/${STAGE_KEY}`;
const STAGE = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request(`http://mock${STAGE_PATH}`)).data;

function serveStage() {
  harness.override['GET /api/v1/units/unit-1'] = () => json({ data: UNIT });
  harness.override[`GET ${STAGE_PATH}`] = () => json({ data: STAGE });
}

/** Todas as Atividades do Estágio 1 no Progresso do aparelho. */
async function stageDone() {
  for (const activity of STAGE.activities) {
    await visitorStore.recordProgress({ activityKey: activity.activityKey, outcome: 'completed', xp: 10 });
  }
}

const sessions = () =>
  ofRoute('POST', '/api/v1/visitor/events').filter((request) => bodyOf(request)?.type === 'VISITOR_SESSION_STARTED');

const tryNow = () => screen.getAllByRole('button', { name: PUBLIC_TRY_NOW })[0]!;

let warn: jest.SpyInstance;

beforeEach(() => {
  queryClient.clear();
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  delete process.env.EXPO_PUBLIC_PLAY_LISTING_URL;
  asWeb();
  setWebOnline(true);
  (useFonts as jest.Mock).mockReturnValue([true, null]);
  global.__resetNetwork();
  global.__resetSecureStore();
  global.__resetSqlite();
  forgetCachedSession();
  clearVisitorCache();
  resetMockStudents();
  resetMockVisitorRecords();
  harness.override = {};
  harness.sent.length = 0;
  apiResponds();
  serveStage();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = os;
  setWebOnline(true);
  delete process.env.EXPO_PUBLIC_PLAY_LISTING_URL;
  warn.mockRestore();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

afterAll(() => queryClient.clear());

describe('página pública (6.1)', () => {
  it('web, /: as seções na ordem, sem número e sem requisição', async () => {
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

  it('TRY IT NOW com o Estágio 1 incompleto: VISITOR_SESSION_STARTED e o player; fechar leva a /app', async () => {
    await open('/');
    await fireEvent.press(tryNow());
    await waitFor(() => expect(screen).toHavePathname('/player'));
    await waitFor(() => expect(sessions()).toHaveLength(1));
    expect(await screen.findByRole('button', { name: CLOSE_LABEL })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: CLOSE_LABEL }));
    await waitFor(() => expect(screen).toHavePathname(HOME_PATH));
    expect(await screen.findByRole('button', { name: TRY_NOW })).toBeTruthy();
  });

  it('web, /: a página ocupa a largura toda, fora da coluna de 440 px', async () => {
    await open('/');
    expect(StyleSheet.flatten(screen.getByTestId('column').props.style).maxWidth).toBe('100%');
  });

  it.each([
    ['TRY IT NOW', '/player', () => tryNow()],
    ['SIGN IN', '/entrar', () => screen.getByRole('button', { name: PUBLIC_SIGN_IN })],
  ])(
    '%s com o /meta preso: fica na página até o /meta responder, e depois sai sem perder a rota',
    async (_, path, target) => {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      harness.override['GET /api/v1/meta'] = async () => {
        await held;
        return json({ data: { minAppVersion: '0.0.0', activityTypes: [] } });
      };
      await open('/');
      await fireEvent.press(target());
      await act(async () => {});
      expect(screen).toHavePathname('/');
      expect(ofRoute('GET', '/api/v1/meta')).toHaveLength(1);
      await act(async () => release());
      await waitFor(() => expect(screen).toHavePathname(path));
    },
  );

  it('TRY IT NOW depois do teto da splash, com o /meta pendente: o player depois do /meta, sem perder a rota', async () => {
    jest.useFakeTimers();
    await open('/');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(META_SPLASH_TIMEOUT_MS * 2);
    });
    await fireEvent.press(tryNow());
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    await waitFor(() => expect(screen).toHavePathname('/player'));
    expect(screen.queryByText(COLD_START_TEXT)).toBeNull();
  });

  it('TRY IT NOW da faixa final segue a mesma regra', async () => {
    await open('/');
    await fireEvent.press(screen.getAllByRole('button', { name: PUBLIC_TRY_NOW })[1]!);
    await waitFor(() => expect(screen).toHavePathname('/player'));
    await waitFor(() => expect(sessions()).toHaveLength(1));
  });

  it('TRY IT NOW com o Estágio 1 completo no aparelho: o convite, sem sessão do Visitante', async () => {
    await stageDone();
    await open('/');
    await fireEvent.press(tryNow());
    expect(await screen.findByTestId('stage-two-invite')).toBeTruthy();
    expect(screen).toHavePathname('/convite');
    expect(sessions()).toHaveLength(0);
  });

  it('TRY IT NOW sem rede: direto ao player, que mostra o aviso', async () => {
    await stageDone();
    setWebOnline(false);
    await open('/');
    await fireEvent.press(tryNow());
    await waitFor(() => expect(screen).toHavePathname('/player'));
    expect(screen.queryByTestId('stage-two-invite')).toBeNull();
  });

  it('TRY IT NOW com a API falhando: o player, que mostra o erro', async () => {
    await stageDone();
    harness.override['GET /api/v1/units/unit-1'] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await open('/');
    await fireEvent.press(tryNow());
    await waitFor(() => expect(screen).toHavePathname('/player'));
    expect(screen.queryByTestId('stage-two-invite')).toBeNull();
  });

  it('TRY IT NOW com a conferência presa: no prazo único (REQUEST_TIMEOUT_MS), segue para o player', async () => {
    jest.useFakeTimers();
    await stageDone();
    harness.override['GET /api/v1/units/unit-1'] = () => new Promise<Response>(() => {});
    await open('/');
    await fireEvent.press(tryNow());
    await act(async () => {
      await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    });
    await waitFor(() => expect(screen).toHavePathname('/player'));
    expect(screen.queryByTestId('stage-two-invite')).toBeNull();
  });

  it('TRY IT NOW com toque duplo: uma navegação só, com o botão ocupado e as outras ações esperando', async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    harness.override['GET /api/v1/units/unit-1'] = async () => {
      await held;
      return json({ data: UNIT });
    };
    await open('/');
    await fireEvent.press(tryNow());
    await fireEvent.press(tryNow());
    for (const button of screen.getAllByRole('button', { name: PUBLIC_TRY_NOW })) {
      expect(button.props.accessibilityState).toMatchObject({ busy: true });
      expect(button).toBeDisabled();
    }
    expect(screen.getByRole('button', { name: PUBLIC_SIGN_UP })).toBeDisabled();
    expect(screen.getByRole('button', { name: PUBLIC_SIGN_IN })).toBeDisabled();
    await act(async () => release());
    await waitFor(() => expect(screen).toHavePathname('/player'));
    await waitFor(() => expect(sessions()).toHaveLength(1));
    expect(ofRoute('GET', '/api/v1/units/unit-1').length).toBeLessThanOrEqual(2);
  });

  it('CREATE ACCOUNT abre o cadastro; SIGN IN abre Entrar', async () => {
    await open('/');
    await fireEvent.press(screen.getByRole('button', { name: PUBLIC_SIGN_UP }));
    expect(screen).toHavePathname('/cadastro');
    expect(await screen.findByText(SIGN_UP_STUB)).toBeTruthy();
    await open('/');
    await fireEvent.press(screen.getByRole('button', { name: PUBLIC_SIGN_IN }));
    expect(screen).toHavePathname('/entrar');
    expect(await screen.findByText(SIGN_IN_STUB)).toBeTruthy();
  });

  it('as âncoras são links para as seções e não saem da página', async () => {
    await open('/');
    const how = screen.getByRole('link', { name: NAV_HOW });
    const faq = screen.getByRole('link', { name: NAV_FAQ });
    expect(how.props.href).toBe(`#${HOW_ID}`);
    expect(faq.props.href).toBe(`#${FAQ_ID}`);
    const preventDefault = jest.fn();
    await fireEvent.press(how, { preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    await fireEvent.press(faq, { preventDefault });
    expect(screen).toHavePathname('/');
  });

  it('FAQ: cada pergunta é um botão dentro de um h3, com o nome só da pergunta (sem o + ou −)', async () => {
    await open('/');
    for (const item of faqItems(false)) {
      const button = screen.getByRole('button', { name: item.question });
      let node = button.parent;
      while (node && node.props.accessibilityRole !== 'header') node = node.parent;
      expect(node?.props['aria-level']).toBe(3);
    }
    expect(screen.queryByText('+')).toBeNull();
    expect(screen.queryByText('−')).toBeNull();
    expect(screen.getAllByText('+', { includeHiddenElements: true })).toHaveLength(3);
  });

  it('FAQ: a primeira pergunta abre aberta; cada uma abre e fecha, com o estado anunciado', async () => {
    await open('/');
    const [first, second] = faqItems(false);
    const firstButton = screen.getByRole('button', { name: first!.question });
    const secondButton = screen.getByRole('button', { name: second!.question });
    expect(firstButton).toBeExpanded();
    expect(screen.getByText(first!.answer)).toBeTruthy();
    expect(secondButton).toBeCollapsed();
    expect(screen.queryByText(second!.answer)).toBeNull();
    await fireEvent.press(secondButton);
    expect(screen.getByRole('button', { name: second!.question })).toBeExpanded();
    expect(screen.getByText(second!.answer)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: first!.question }));
    expect(screen.getByRole('button', { name: first!.question })).toBeCollapsed();
    expect(screen.queryByText(first!.answer)).toBeNull();
  });

  it('os links da política e dos termos abrem os documentos', async () => {
    await open('/');
    await fireEvent.press(screen.getByRole('link', { name: PRIVACY_LINK }), click());
    expect(screen).toHavePathname('/privacidade');
    expect(screen.getByRole('header', { name: PRIVACY_LINK })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: LEGAL_BACK }));
    expect(screen).toHavePathname('/');
    await fireEvent.press(screen.getByRole('link', { name: TERMS_LINK }), click());
    expect(screen).toHavePathname('/termos');
    expect(screen.getByRole('header', { name: TERMS_LINK })).toBeTruthy();
  });

  it('Play: sem EXPO_PUBLIC_PLAY_LISTING_URL, sem a linha', async () => {
    process.env.EXPO_PUBLIC_PLAY_LISTING_URL = '  ';
    await open('/');
    expectPublicPage();
    expect(screen.queryByText(PLAY_LINK)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: faqItems(false)[3]!.question }));
    expect(screen.getByText(faqItems(false)[3]!.answer)).toBeTruthy();
  });

  it('Play: com EXPO_PUBLIC_PLAY_LISTING_URL, a linha com o link da loja', async () => {
    process.env.EXPO_PUBLIC_PLAY_LISTING_URL = PLAY_URL;
    await open('/');
    const link = screen.getByRole('link', { name: PLAY_LINK });
    expect(link.props.href).toBe(PLAY_URL);
    await fireEvent.press(screen.getByRole('button', { name: faqItems(true)[3]!.question }));
    expect(screen.getByText(faqItems(true)[3]!.answer)).toBeTruthy();
  });

  it.each([
    [360, 'column'],
    [1440, 'row'],
  ])('largura %i: o hero em %s', async (width, direction) => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 800, scale: 1, fontScale: 1 });
    await open('/');
    const hero = screen.getByTestId('public-hero');
    expect(StyleSheet.flatten(hero.props.style).flexDirection ?? 'column').toBe(direction);
    expectPublicPage();
  });

  it('nativo, /: a abertura do App redireciona para /app', async () => {
    Platform.OS = 'android';
    await open('/', { ...routes, '(public)/index': RootRedirect });
    expect(await screen.findByRole('button', { name: TRY_NOW })).toBeTruthy();
    expect(screen).toHavePathname(HOME_PATH);
    expect(screen.queryByText(PUBLIC_BADGE)).toBeNull();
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
