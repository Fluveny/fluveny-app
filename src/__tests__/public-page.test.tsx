// Matrizes da 6.1 (página pública na raiz do web) e da 6.6 (a versão em português): uma linha por teste.
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useFonts } from 'expo-font';
import { AccessibilityInfo, Animated, Dimensions, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import type { ReactTestRendererJSON } from 'react-test-renderer';

import { META_SPLASH_TIMEOUT_MS, queryClient, RootLayout } from '../../app/_layout';
import Root, { TRY_NOW } from '../../app/(public)/app';
// O eslint resolve as duas para o `index.web.tsx`; no jest (nativo), a primeira é o redirecionamento do `index.tsx`.
/* eslint-disable import/no-duplicates */
import RootRedirect from '../../app/(public)/index';
import PublicPage, { FAQ_ID, HOW_ID } from '../../app/(public)/index.web';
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
import {
  faqItems,
  HERO_BUBBLE,
  LANDING_COPY,
  LANGUAGE_NAMES,
  type LandingCopy,
  type LandingLang,
} from '../landing/copy';
import { LANDING_LANG_KEY, readLandingLang, saveLandingLang } from '../landing/language';
import { switchKey } from '../landing/LanguageSwitch';
import { motion } from '../ui/motion';
import { color } from '../ui/tokens';
import { LEGAL_BACK } from '../legal/LegalScreen';
import { PRIVACY_LINK, TERMS_LINK } from '../legal/paths';
import { HOME_PATH, isPublicPagePath } from '../navigation/home';
import { captureError } from '../observability/sentry';
import { CLOSE_LABEL } from '../player/PlayerFrame';
import { apiResponds, bodyOf, harness, json, mockAccount, ofRoute } from '../testing/accountHarness';
// O eslint resolve as duas para o `store.web.ts`; no jest (nativo), a primeira é a loja do SQLite.
/* eslint-disable import/no-duplicates */
import { visitorStore } from '../visitor/store';
import { createVisitorStore as createWebStore } from '../visitor/store.web';
/* eslint-enable import/no-duplicates */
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

const EN = LANDING_COPY.en;
const PT = LANDING_COPY.pt;

/** Os títulos da página, na ordem (o `h1` do hero e os `h2`/`h3` das seções). */
const headings = (copy: LandingCopy) => [
  copy.title,
  copy.howTitle,
  ...copy.howCards.map((card) => card.title),
  copy.whoTitle,
  copy.faqTitle,
  copy.bandTitle,
];

/** Um clique de mouse, como o `Link` do expo-router espera no web. */
const click = () => ({ button: 0, currentTarget: { target: undefined }, preventDefault: jest.fn() });

/** A página pública inteira na tela, no idioma, com as seções na ordem do EXPERIENCE.md. */
function expectPublicPage(lang: LandingLang = 'en') {
  const copy = LANDING_COPY[lang];
  expect(screen.getByLabelText('Fluveny')).toBeTruthy();
  expect(screen.getByRole('link', { name: copy.navHow })).toBeTruthy();
  expect(screen.getByRole('link', { name: copy.navFaq })).toBeTruthy();
  // O grupo não é um elemento acessível por si (as opções são): o RNTL não o acha pelo papel.
  expect(screen.getByTestId('language-switch').props).toMatchObject({
    accessibilityRole: 'radiogroup',
    accessibilityLabel: copy.languageLabel,
  });
  expect(screen.getByRole('radio', { name: LANGUAGE_NAMES[lang] })).toBeChecked();
  expect(screen.getByRole('button', { name: copy.signIn })).toBeTruthy();
  expect(screen.getByText(copy.badge)).toBeTruthy();
  expect(screen.getByText(copy.body)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: copy.tryNow })).toHaveLength(2);
  expect(screen.getByRole('button', { name: copy.signUp })).toBeTruthy();
  expect(screen.getAllByRole('header').map((node) => texts(node as never).join(''))).toEqual(headings(copy));
  for (const card of copy.howCards) expect(screen.getByText(card.text)).toBeTruthy();
  for (const item of faqItems(lang, false)) expect(screen.getByRole('button', { name: item.question })).toBeTruthy();
  expect(screen.getByRole('link', { name: copy.privacyLink })).toBeTruthy();
  expect(screen.getByRole('link', { name: copy.termsLink })).toBeTruthy();
  expect(screen.getByTestId('public-footer')).toHaveTextContent(copy.footer);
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

const tryNow = (copy: LandingCopy = EN) => screen.getAllByRole('button', { name: copy.tryNow })[0]!;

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
    ['SIGN IN', '/entrar', () => screen.getByRole('button', { name: EN.signIn })],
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
    await fireEvent.press(screen.getAllByRole('button', { name: EN.tryNow })[1]!);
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
    for (const button of screen.getAllByRole('button', { name: EN.tryNow })) {
      expect(button.props.accessibilityState).toMatchObject({ busy: true });
      expect(button).toBeDisabled();
    }
    expect(screen.getByRole('button', { name: EN.signUp })).toBeDisabled();
    expect(screen.getByRole('button', { name: EN.signIn })).toBeDisabled();
    await act(async () => release());
    await waitFor(() => expect(screen).toHavePathname('/player'));
    await waitFor(() => expect(sessions()).toHaveLength(1));
    expect(ofRoute('GET', '/api/v1/units/unit-1').length).toBeLessThanOrEqual(2);
  });

  it('CREATE ACCOUNT abre o cadastro; SIGN IN abre Entrar', async () => {
    await open('/');
    await fireEvent.press(screen.getByRole('button', { name: EN.signUp }));
    expect(screen).toHavePathname('/cadastro');
    expect(await screen.findByText(SIGN_UP_STUB)).toBeTruthy();
    await open('/');
    await fireEvent.press(screen.getByRole('button', { name: EN.signIn }));
    expect(screen).toHavePathname('/entrar');
    expect(await screen.findByText(SIGN_IN_STUB)).toBeTruthy();
  });

  it('as âncoras são links para as seções e não saem da página', async () => {
    await open('/');
    const how = screen.getByRole('link', { name: EN.navHow });
    const faq = screen.getByRole('link', { name: EN.navFaq });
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
    for (const item of faqItems('en', false)) {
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
    const [first, second] = faqItems('en', false);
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
    expect(screen.queryByText(EN.playLink)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: faqItems('en', false)[3]!.question }));
    expect(screen.getByText(faqItems('en', false)[3]!.answer)).toBeTruthy();
  });

  it('Play: com EXPO_PUBLIC_PLAY_LISTING_URL, a linha com o link da loja', async () => {
    process.env.EXPO_PUBLIC_PLAY_LISTING_URL = PLAY_URL;
    await open('/');
    const link = screen.getByRole('link', { name: EN.playLink });
    expect(link.props.href).toBe(PLAY_URL);
    await fireEvent.press(screen.getByRole('button', { name: faqItems('en', true)[3]!.question }));
    expect(screen.getByText(faqItems('en', true)[3]!.answer)).toBeTruthy();
  });

  it.each([
    [360, 'column', 'en'],
    [1440, 'row', 'en'],
    [360, 'column', 'pt'],
    [1440, 'row', 'pt'],
  ] as const)(
    'largura %i: o hero em %s e, no celular, links e seletor numa linha e o SIGN IN embaixo (%s)',
    async (width, direction, lang) => {
      jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 800, scale: 1, fontScale: 1 });
      await open('/');
      if (lang === 'pt') await fireEvent.press(screen.getByRole('radio', { name: LANGUAGE_NAMES.pt }));
      const hero = screen.getByTestId('public-hero');
      expect(StyleSheet.flatten(hero.props.style).flexDirection ?? 'column').toBe(direction);
      // Na ordem da leitura, empilhado ou em linha: texto, ações, cena.
      const order = texts(hero as never);
      const copy = LANDING_COPY[lang];
      expect(order.indexOf(copy.title)).toBeLessThan(order.indexOf(copy.tryNow));
      expect(order.indexOf(copy.tryNow)).toBeLessThan(order.indexOf(HERO_BUBBLE));
      // Empilhado, o SIGN IN ocupa a última linha do cabeçalho, nos dois idiomas; em linha, fica ao lado do seletor.
      const slot = StyleSheet.flatten(screen.getByTestId('sign-in-slot').props.style);
      expect(slot.width).toBe(direction === 'column' ? '100%' : undefined);
      // E, no celular, os links e o seletor numa linha que não quebra.
      const row = screen.getByTestId('nav-row');
      expect(StyleSheet.flatten(row.props.style).flexWrap ?? 'nowrap').toBe(direction === 'column' ? 'nowrap' : 'wrap');
      expect(texts(row as never)).toEqual(expect.arrayContaining([copy.navHow, copy.navFaq, 'EN', 'PT']));
      expectPublicPage(lang);
    },
  );

  it('nativo, /: a abertura do App redireciona para /app', async () => {
    Platform.OS = 'android';
    await open('/', { ...routes, '(public)/index': RootRedirect });
    expect(await screen.findByRole('button', { name: TRY_NOW })).toBeTruthy();
    expect(screen).toHavePathname(HOME_PATH);
    expect(screen.queryByText(EN.badge)).toBeNull();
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

/** Um `document` mínimo, para o `lang` da página. */
const fakeDocument = { documentElement: { lang: 'en' } };
const globals = globalThis as unknown as Record<string, unknown>;
const hadDocument = 'document' in globals;
const originalDocument = globals.document;
const win = window as unknown as Record<string, unknown>;

/** Um `localStorage` em memória sobre o mapa. */
function memoryStorage(data: Map<string, string>) {
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

function setLocalStorage(descriptor: PropertyDescriptor) {
  Object.defineProperty(win, 'localStorage', { configurable: true, ...descriptor });
}

/** O `lang` mais próximo do nó (o próprio ou de um ancestral); `undefined` é o do documento. */
type TreeNode = { props: Record<string, unknown>; parent: TreeNode | null };
function langOf(node: TreeNode | null): string | undefined {
  for (let current = node; current; current = current.parent) {
    if (typeof current.props.lang === 'string') return current.props.lang;
  }
  return undefined;
}

const radio = (lang: LandingLang) => screen.getByRole('radio', { name: LANGUAGE_NAMES[lang] });

/** Troca o idioma pelo seletor, como no toque. */
async function choose(lang: LandingLang) {
  await fireEvent.press(radio(lang));
}

/** Nenhum texto da versão em inglês na tela (o que é igual nas duas fica de fora). */
function expectNoEnglishCopy() {
  const english = [
    EN.navHow,
    EN.navFaq,
    EN.signIn,
    EN.badge,
    EN.title,
    EN.body,
    EN.note,
    EN.tryNow,
    EN.signUp,
    EN.howEyebrow,
    EN.howTitle,
    ...EN.howCards.flatMap((card) => [card.title, card.text]),
    EN.whoEyebrow,
    EN.whoTitle,
    EN.whoBody,
    ...EN.whoPoints,
    EN.faqTitle,
    ...EN.faq.flatMap((item) => [item.question, item.answer]),
    EN.bandTitle,
    EN.privacyLink,
    EN.termsLink,
  ];
  for (const text of english) expect(screen.queryByText(text)).toBeNull();
}

/** Todo texto de um valor da copy (objetos e listas, a fundo). */
function allStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(allStrings);
  return [];
}

/** Cada texto do inglês com o par em português (FAQ pelo `id`, listas pela posição), com o caminho; sem o `id`. */
function pairedStrings(en: unknown, pt: unknown, path = ''): [string, string, unknown][] {
  if (typeof en === 'string') return [[path, en, pt]];
  if (Array.isArray(en)) {
    return en.flatMap((item, index) => {
      const id = (item as { id?: string }).id;
      const other = id ? (pt as { id?: string }[]).find((entry) => entry.id === id) : (pt as unknown[])[index];
      return pairedStrings(item, other, `${path}[${id ?? index}]`);
    });
  }
  if (en && typeof en === 'object') {
    return Object.entries(en)
      .filter(([key]) => key !== 'id')
      .flatMap(([key, value]) =>
        pairedStrings(value, (pt as Record<string, unknown>)[key], path ? `${path}.${key}` : key),
      );
  }
  return [];
}

/** O idioma do navegador (`navigator.language` e `languages`); devolve o que desfaz. */
function setBrowserLanguage(language: string) {
  const nav = globalThis.navigator;
  const saved = (['language', 'languages'] as const).map(
    (key) => [key, Object.getOwnPropertyDescriptor(nav, key)] as const,
  );
  Object.defineProperty(nav, 'language', { value: language, configurable: true });
  Object.defineProperty(nav, 'languages', { value: [language], configurable: true });
  return () => {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(nav, key, descriptor);
      else delete (nav as unknown as Record<string, unknown>)[key];
    }
  };
}

describe('página pública em português (6.6)', () => {
  let stored: Map<string, string>;

  beforeEach(() => {
    jest.mocked(captureError).mockClear();
    fakeDocument.documentElement.lang = 'en';
    globals.document = fakeDocument;
    stored = new Map();
    setLocalStorage({ value: memoryStorage(stored), writable: true });
  });

  afterEach(() => {
    if (hadDocument) globals.document = originalDocument;
    else delete globals.document;
    delete win.localStorage;
  });

  it('primeira visita, com o navegador em pt-BR: em inglês, com lang="en", o seletor no cabeçalho e EN marcado', async () => {
    const restore = setBrowserLanguage('pt-BR');
    try {
      expect([navigator.language, navigator.languages]).toEqual(['pt-BR', ['pt-BR']]);
      await open('/');
      expectPublicPage('en');
      expect(radio('pt')).not.toBeChecked();
      expect(fakeDocument.documentElement.lang).toBe('en');
      expect(stored.has(LANDING_LANG_KEY)).toBe(false);
      expect(global.fetch).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it('escolher PT: copy, botões e rótulos em português na hora, lang="pt-BR" e a escolha guardada', async () => {
    await open('/');
    await choose('pt');
    expectPublicPage('pt');
    expectNoEnglishCopy();
    expect(radio('en')).not.toBeChecked();
    expect(screen.getByRole('button', { name: PT.faq.at(-1)!.question })).toBeTruthy();
    expect(fakeDocument.documentElement.lang).toBe('pt-BR');
    expect(stored.get(LANDING_LANG_KEY)).toBe('pt');
    expect(screen).toHavePathname('/');
    expect(global.fetch).not.toHaveBeenCalled();
    // E volta.
    await choose('en');
    expectPublicPage('en');
    expect(fakeDocument.documentElement.lang).toBe('en');
    expect(stored.get(LANDING_LANG_KEY)).toBe('en');
  });

  it.each([360, 1440])(
    'largura %i, em PT: o balão do Alex e as amostras seguem em inglês, com lang="en"',
    async (width) => {
      jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 800, scale: 1, fontScale: 1 });
      stored.set(LANDING_LANG_KEY, 'pt');
      await open('/');
      const bubble = screen.getByLabelText(`Alex: ${HERO_BUBBLE}`);
      expect(langOf(bubble as unknown as TreeNode)).toBe('en');
      for (const sample of ['Where are you from?', 'My name', 'am']) {
        expect(langOf(screen.getByText(sample, { includeHiddenElements: true }) as unknown as TreeNode)).toBe('en');
      }
      // O resto da página fica no `lang` do documento.
      expect(langOf(screen.getByText(PT.title) as unknown as TreeNode)).toBeUndefined();
    },
  );

  it.each([
    ['pt', 'pt', 'pt-BR'],
    ['fr', 'en', 'en'],
    ['', 'en', 'en'],
  ] as const)('voltar com "%s" guardado: abre em %s', async (value, lang, htmlLang) => {
    stored.set(LANDING_LANG_KEY, value);
    await open('/');
    expectPublicPage(lang);
    expect(fakeDocument.documentElement.lang).toBe(htmlLang);
  });

  it.each([
    [
      'o acesso ao localStorage lança',
      () =>
        setLocalStorage({
          get() {
            throw new Error('bloqueado');
          },
        }),
    ],
    [
      'getItem e setItem lançam',
      () =>
        setLocalStorage({
          value: {
            getItem: () => {
              throw new Error('bloqueado');
            },
            setItem: () => {
              throw new Error('cheio');
            },
          },
        }),
    ],
    ['sem localStorage', () => delete win.localStorage],
  ])('storage bloqueado (%s): abre em inglês, a troca vale na visita e nada vai ao Sentry', async (_, block) => {
    block();
    await open('/');
    expectPublicPage('en');
    await choose('pt');
    expectPublicPage('pt');
    expect(fakeDocument.documentElement.lang).toBe('pt-BR');
    expect(captureError).not.toHaveBeenCalled();
  });

  it('EXPERIMENTAR AGORA: a mesma regra do TRY IT NOW (player); o player e a casa do App em inglês', async () => {
    await open('/');
    await choose('pt');
    await fireEvent.press(tryNow(PT));
    await waitFor(() => expect(screen).toHavePathname('/player'));
    await waitFor(() => expect(sessions()).toHaveLength(1));
    expect(fakeDocument.documentElement.lang).toBe('en');
    await fireEvent.press(await screen.findByRole('button', { name: CLOSE_LABEL }));
    await waitFor(() => expect(screen).toHavePathname(HOME_PATH));
    expect(await screen.findByRole('button', { name: TRY_NOW })).toBeTruthy();
    expect(fakeDocument.documentElement.lang).toBe('en');
  });

  it('EXPERIMENTAR AGORA da faixa final, com o Estágio 1 completo no aparelho: o convite', async () => {
    await stageDone();
    stored.set(LANDING_LANG_KEY, 'pt');
    await open('/');
    await fireEvent.press(screen.getAllByRole('button', { name: PT.tryNow })[1]!);
    expect(await screen.findByTestId('stage-two-invite')).toBeTruthy();
    expect(screen).toHavePathname('/convite');
    expect(sessions()).toHaveLength(0);
  });

  it('CRIAR CONTA: o cadastro, com o lang em inglês', async () => {
    await open('/');
    await choose('pt');
    await fireEvent.press(screen.getByRole('button', { name: PT.signUp }));
    expect(screen).toHavePathname('/cadastro');
    expect(await screen.findByText(SIGN_UP_STUB)).toBeTruthy();
    expect(fakeDocument.documentElement.lang).toBe('en');
  });

  it('ENTRAR: Entrar, com o lang em inglês; ao voltar, a página de novo em português', async () => {
    stored.set(LANDING_LANG_KEY, 'pt');
    await open('/');
    await fireEvent.press(screen.getByRole('button', { name: PT.signIn }));
    expect(screen).toHavePathname('/entrar');
    expect(await screen.findByText(SIGN_IN_STUB)).toBeTruthy();
    expect(fakeDocument.documentElement.lang).toBe('en');
    await act(async () => router.back());
    await waitFor(() => expect(screen).toHavePathname('/'));
    expectPublicPage('pt');
    expect(fakeDocument.documentElement.lang).toBe('pt-BR');
  });

  it('âncora depois da troca de idioma: rola até onde a seção está na hora do toque; sem ela no DOM, até a guardada', async () => {
    // O hero muda de altura com o idioma e a seção só se move: no web, o `onLayout` dela não vem de novo.
    const top: Record<string, number> = { [HOW_ID]: 1200, [FAQ_ID]: 3400 };
    globals.document = {
      ...fakeDocument,
      getElementById: (id: string) => (id in top ? { offsetTop: top[id] } : null),
    };
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
    await open('/');
    const section = screen.container.queryAll((node) => node.type === 'View' && node.props.nativeID === HOW_ID)[0]!;
    await fireEvent(section, 'layout', { nativeEvent: { layout: { x: 0, y: 1200, width: 1440, height: 900 } } });
    await choose('pt');
    top[HOW_ID] = 1268;
    top[FAQ_ID] = 3528;
    await fireEvent.press(screen.getByRole('link', { name: PT.navHow }), { preventDefault: jest.fn() });
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 1268, animated: true });
    await fireEvent.press(screen.getByRole('link', { name: PT.navFaq }), { preventDefault: jest.fn() });
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 3528, animated: true });
    delete top[HOW_ID];
    await fireEvent.press(screen.getByRole('link', { name: PT.navHow }), { preventDefault: jest.fn() });
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 1200, animated: true });
  });

  it('FAQ: com a 2ª pergunta aberta, trocar de idioma não fecha nada nem reabre a 1ª', async () => {
    await open('/');
    const [first, second] = faqItems('en', false);
    await fireEvent.press(screen.getByRole('button', { name: second!.question }));
    await fireEvent.press(screen.getByRole('button', { name: first!.question }));
    await choose('pt');
    const [ptFirst, ptSecond, , , ptLanguage] = faqItems('pt', false);
    expect(screen.getByRole('button', { name: ptFirst!.question })).toBeCollapsed();
    expect(screen.getByRole('button', { name: ptSecond!.question })).toBeExpanded();
    expect(screen.getByText(ptSecond!.answer)).toBeTruthy();
    expect(screen.getByRole('button', { name: ptLanguage!.question })).toBeCollapsed();
    await fireEvent.press(screen.getByRole('button', { name: ptLanguage!.question }));
    expect(screen.getByText(ptLanguage!.answer)).toBeTruthy();
    await choose('en');
    expect(screen.getByRole('button', { name: second!.question })).toBeExpanded();
    expect(screen.getByRole('button', { name: first!.question })).toBeCollapsed();
    expect(screen.queryByText(ptLanguage!.question)).toBeNull();
  });

  it('seletor: grupo de rádio com o nome no idioma, opções de 48 px com o nome na própria língua e bandeiras ocultas', async () => {
    await open('/');
    const group = screen.getByTestId('language-switch');
    expect(group.props).toMatchObject({ accessibilityRole: 'radiogroup', accessibilityLabel: EN.languageLabel });
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    for (const lang of ['en', 'pt'] as const) {
      const option = radio(lang);
      expect(StyleSheet.flatten(option.props.style).minHeight).toBeGreaterThanOrEqual(48);
      expect(langOf(option as unknown as TreeNode)).toBe(lang === 'en' ? 'en' : 'pt-BR');
    }
    expect(screen.queryByTestId('flag-us')).toBeNull();
    expect(screen.getByTestId('flag-us', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('flag-br', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('EN')).toBeTruthy();
    expect(screen.getByText('PT')).toBeTruthy();
    // No cabeçalho, antes do SIGN IN, e sem encolher.
    let nav = group.parent as TreeNode | null;
    while (nav && nav.props.role !== 'navigation') nav = nav.parent;
    const order = texts(nav as never);
    expect(order.indexOf('PT')).toBeLessThan(order.indexOf(EN.signIn));
    expect(StyleSheet.flatten(group.props.style).flexShrink).toBe(0);
    await choose('pt');
    expect(screen.getByTestId('language-switch').props.accessibilityLabel).toBe(PT.languageLabel);
    // Tocar na opção marcada não muda nada.
    await choose('pt');
    expect(radio('pt')).toBeChecked();
  });

  /** Dá ao seletor as posições das opções, como o `onLayout` do web. */
  async function layoutOptions() {
    await fireEvent(radio('en'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 80, height: 48 } } });
    await fireEvent(radio('pt'), 'layout', { nativeEvent: { layout: { x: 84, y: 0, width: 76, height: 48 } } });
  }

  /** As animações da pastilha do seletor (as outras da página não contam). */
  function thumbRuns(timing: jest.SpyInstance) {
    return timing.mock.calls.filter(([, config]) => config.duration === motion.switchMs).map(([, config]) => config);
  }

  it('seletor: antes de medir, a marcada tem o fundo fixo; depois, a pastilha desliza até a opção escolhida', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    await open('/');
    expect(screen.queryByTestId('language-thumb', { includeHiddenElements: true })).toBeNull();
    expect(StyleSheet.flatten(radio('en').props.style).backgroundColor).toBe(color.surface);
    await layoutOptions();
    const thumb = screen.getByTestId('language-thumb', { includeHiddenElements: true });
    expect(StyleSheet.flatten(thumb.props.style)).toMatchObject({ left: 0, width: 80, backgroundColor: color.surface });
    expect(StyleSheet.flatten(radio('en').props.style).backgroundColor).toBeUndefined();
    expect(thumbRuns(timing)).toHaveLength(0);
    await choose('pt');
    expect(thumbRuns(timing)).toEqual([expect.objectContaining({ toValue: 1, useNativeDriver: false })]);
    expect(radio('pt')).toBeChecked();
    timing.mockRestore();
  });

  it('seletor: com "reduzir movimento", a pastilha troca de lugar sem animação', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const timing = jest.spyOn(Animated, 'timing');
    await open('/');
    await layoutOptions();
    await choose('pt');
    expect(thumbRuns(timing)).toHaveLength(0);
    expect(radio('pt')).toBeChecked();
    timing.mockRestore();
  });

  it('teclado: Espaço marca a opção focada, as setas marcam a outra e levam o foco a ela; com Ctrl, Cmd ou Alt, nada', async () => {
    await open('/');
    const enFocus = jest.fn();
    const ptFocus = jest.fn();
    const querySelectorAll = jest.fn((_selector: string) => [{ focus: enFocus }, { focus: ptFocus }]);
    const key = async (lang: LandingLang, init: Record<string, unknown>) => {
      const preventDefault = jest.fn();
      enFocus.mockClear();
      ptFocus.mockClear();
      const currentTarget = { parentNode: { querySelectorAll } };
      await fireEvent(radio(lang), 'keyDown', { preventDefault, currentTarget, ...init });
      return preventDefault;
    };
    expect(await key('pt', { key: ' ' })).toHaveBeenCalled();
    expect(radio('pt')).toBeChecked();
    expect(stored.get(LANDING_LANG_KEY)).toBe('pt');
    expect(enFocus).not.toHaveBeenCalled();
    expect(ptFocus).not.toHaveBeenCalled();
    expect(await key('pt', { key: 'ArrowLeft' })).toHaveBeenCalled();
    expect(radio('en')).toBeChecked();
    expect(enFocus).toHaveBeenCalledTimes(1);
    expect(ptFocus).not.toHaveBeenCalled();
    expect(await key('en', { key: 'ArrowRight' })).toHaveBeenCalled();
    expect(radio('pt')).toBeChecked();
    expect(ptFocus).toHaveBeenCalledTimes(1);
    expect(enFocus).not.toHaveBeenCalled();
    expect(querySelectorAll.mock.calls).toEqual([['[role="radio"]'], ['[role="radio"]']]);
    await choose('en');
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
      expect(await key('en', { key: 'ArrowRight', [modifier]: true })).not.toHaveBeenCalled();
      expect(radio('en')).toBeChecked();
      expect(ptFocus).not.toHaveBeenCalled();
    }
    expect(await key('en', { key: 'Tab' })).not.toHaveBeenCalled();
    expect(radio('en')).toBeChecked();
  });

  it.each([
    [' ', 'en', 'en'],
    ['Spacebar', 'pt', 'pt'],
    ['ArrowRight', 'en', 'pt'],
    ['ArrowDown', 'en', 'pt'],
    ['ArrowLeft', 'pt', 'en'],
    ['ArrowUp', 'pt', 'en'],
    ['Enter', 'en', null],
    ['a', 'pt', null],
  ] as const)('switchKey(%j, %s) → %s', (key, focused, expected) => {
    expect(switchKey(key, focused)).toBe(expected);
  });

  it('as duas versões têm as mesmas chaves; o FAQ em PT tem as do inglês, na ordem, e "O App é em português?"', () => {
    expect(Object.keys(PT).sort()).toEqual(Object.keys(EN).sort());
    for (const key of Object.keys(EN) as (keyof LandingCopy)[]) {
      const [en, pt] = [EN[key], PT[key]];
      expect(typeof pt).toBe(typeof en);
      if (typeof en === 'string') expect((pt as string).trim()).not.toBe('');
    }
    expect(PT.howCards).toHaveLength(EN.howCards.length);
    PT.howCards.forEach((card, index) => expect(Object.keys(card)).toEqual(Object.keys(EN.howCards[index]!)));
    expect(PT.whoPoints).toHaveLength(EN.whoPoints.length);
    expect(PT.faq.map((item) => item.id)).toEqual([...EN.faq.map((item) => item.id), 'app-language']);
    for (const item of EN.faq) {
      const pt = PT.faq.find((entry) => entry.id === item.id)!;
      expect(Object.keys(pt).sort()).toEqual(Object.keys(item).sort());
    }
    expect(PT.faq.at(-1)).toMatchObject({ question: 'O App é em português?' });
    expect(new Set(PT.faq.map((item) => item.id)).size).toBe(PT.faq.length);
    // O inglês é o mesmo da 6.1, e os links da política e dos termos do resto do App não mudaram.
    expect(EN.privacyLink).toBe(PRIVACY_LINK);
    expect(EN.termsLink).toBe(TERMS_LINK);
    expect(PRIVACY_LINK).toBe('Privacy policy');
    expect(TERMS_LINK).toBe('Terms of use');
  });

  it('nenhum texto das duas versões tem número (UX-DR148), nem o balão do Alex', () => {
    const strings = [...allStrings(LANDING_COPY), HERO_BUBBLE];
    const play = [...EN.faq, ...PT.faq].flatMap((item) => (item.answerPlay ? [item.answerPlay] : []));
    expect(play).toHaveLength(2);
    expect(strings).toEqual(expect.arrayContaining(play));
    expect(strings.filter((text) => /\d/.test(text))).toEqual([]);
  });

  it('cada texto em PT é diferente do seu par em inglês (nada ficou sem tradução)', () => {
    const pairs = pairedStrings(EN, PT);
    expect(pairs.length).toBeGreaterThan(Object.keys(EN).length);
    expect(pairs.map(([path]) => path)).toEqual(expect.arrayContaining(['navFaq', 'faq[where].answerPlay']));
    expect(pairs.filter(([, en, pt]) => en === pt).map(([path]) => path)).toEqual([]);
  });

  it('em PT: sem número e sem requisição, nem depois do teto da splash', async () => {
    jest.useFakeTimers();
    stored.set(LANDING_LANG_KEY, 'pt');
    await open('/');
    expectPublicPage('pt');
    await fireEvent.press(screen.getByRole('button', { name: PT.faq.at(-1)!.question }));
    expect(texts(screen.toJSON()).join(' ')).not.toMatch(/\d/);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(META_SPLASH_TIMEOUT_MS * 2);
    });
    expect(screen.queryByText(COLD_START_TEXT)).toBeNull();
    await choose('en');
    await choose('pt');
    expectPublicPage('pt');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('Play em PT: com EXPO_PUBLIC_PLAY_LISTING_URL, "Também na Google Play." e a resposta com o Android', async () => {
    process.env.EXPO_PUBLIC_PLAY_LISTING_URL = PLAY_URL;
    stored.set(LANDING_LANG_KEY, 'pt');
    await open('/');
    expect(screen.getByRole('link', { name: PT.playLink }).props.href).toBe(PLAY_URL);
    const where = faqItems('pt', true)[3]!;
    expect(where.answer).not.toBe(faqItems('pt', false)[3]!.answer);
    await fireEvent.press(screen.getByRole('button', { name: where.question }));
    expect(screen.getByText(where.answer)).toBeTruthy();
  });

  it('a escolha fica fora da loja do Visitante: o sair (2.3) não a apaga', async () => {
    const storage = memoryStorage(stored);
    saveLandingLang('pt', storage);
    const store = createWebStore(storage);
    await store.deviceId();
    await store.setVariable('name', 'Ana');
    await store.clear();
    expect(readLandingLang(storage)).toBe('pt');
    expect(LANDING_LANG_KEY.startsWith('fluveny:visitor:')).toBe(false);
  });

  it('readLandingLang e saveLandingLang toleram storage ausente ou que lança', () => {
    const broken = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('cheio');
      },
    };
    expect(readLandingLang(undefined)).toBe('en');
    expect(readLandingLang(broken)).toBe('en');
    expect(() => saveLandingLang('pt', broken)).not.toThrow();
    expect(() => saveLandingLang('pt', undefined)).not.toThrow();
  });
});
