// Matriz da 7.5 (boas-vindas do Visitante no computador): no web, a partir de
// 960 px, `/app` sem sessão vira o hero em duas colunas da página pública (logo
// no topo, texto e ações à esquerda, a cena com Alex e o balão à direita,
// decorativa). A janela é trocada pelo `Dimensions.set`, como na 7.1.
import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { useFonts } from 'expo-font';
import { AccessibilityInfo, Dimensions, Platform, StyleSheet, Text } from 'react-native';

import { queryClient, RootLayout } from '../../app/_layout';
import Root, {
  ACCOUNT_DELETED,
  SIGN_IN,
  SIGN_UP,
  SIGN_UP_PATH,
  TRY_NOW,
  WELCOME_BUBBLE,
  WELCOME_GOAL,
  WELCOME_TITLE,
} from '../../app/(public)/app';
import { resetMockStudentRecords, resetMockStudents } from '../api/mocks/routes';
import { ACCOUNT_DELETED_REASON } from '../auth/accountPaths';
import { SIGN_IN_PATH } from '../auth/sessionEnd';
import { PRIVACY_PATH, TERMS_PATH } from '../legal/paths';
import { HOME_PATH, isStudentShellPath } from '../navigation/home';
import { OFFLINE_TEXT } from '../network/text';
import { STUDENT_QUERY_KEY } from '../auth/student';
import { apiResponds, harness, mockAccount } from '../testing/accountHarness';
import { color, landingType, layout } from '../ui/tokens';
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

/** As telas para onde a boas-vindas leva: só o nome, para conferir a navegação. */
const stub = (name: string) =>
  function Stub() {
    return <Text>{name}</Text>;
  };

const routes = {
  _layout: RootLayout,
  '(public)/app': Root,
  '(public)/entrar': stub('sign-in-screen'),
  '(public)/privacidade': stub('privacy-screen'),
  '(public)/termos': stub('terms-screen'),
  '(student)/cadastro': stub('sign-up-screen'),
};

const os = Platform.OS;
const original = Dimensions.get('window');
const hidden = { includeHiddenElements: true };
const onLine = Object.getOwnPropertyDescriptor(globalThis.navigator, 'onLine');

function resize(width: number, height = 768) {
  const metrics = { width, height, scale: 1, fontScale: 1 };
  Dimensions.set({ window: metrics, screen: metrics });
}

function asWeb(online = true) {
  Platform.OS = 'web';
  const win = window as unknown as Record<string, unknown>;
  win.addEventListener ??= () => {};
  win.removeEventListener ??= () => {};
  Object.defineProperty(globalThis.navigator, 'onLine', { value: online, configurable: true });
}

const open = (initialUrl = HOME_PATH) => renderRouter(routes, { initialUrl });
const columnStyle = () => StyleSheet.flatten(screen.getByTestId('column').props.style);
const button = (name: string) => screen.getByRole('button', { name });
const disabled = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.disabled;

/** A boas-vindas aberta (a sessão perguntada à API respondeu 401). */
async function welcome() {
  await open();
  expect(await screen.findByText(WELCOME_TITLE)).toBeTruthy();
}

beforeEach(() => {
  queryClient.clear();
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  asWeb();
  resize(1280);
  (useFonts as jest.Mock).mockReturnValue([true, null]);
  global.__resetNetwork();
  global.__resetSecureStore();
  global.__resetSqlite();
  clearVisitorCache();
  resetMockStudents();
  resetMockStudentRecords();
  harness.override = {};
  harness.sent.length = 0;
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = os;
  Dimensions.set({ window: original, screen: original });
  if (onLine) Object.defineProperty(globalThis.navigator, 'onLine', onLine);
  else delete (globalThis.navigator as unknown as Record<string, unknown>).onLine;
  jest.restoreAllMocks();
});

afterAll(() => queryClient.clear());

describe('boas-vindas do Visitante no computador (7.5)', () => {
  it('/app é largo no computador com ou sem sessão', () => {
    expect(isStudentShellPath(HOME_PATH)).toBe(true);
    expect(isStudentShellPath('/app/')).toBe(true);
    expect(isStudentShellPath('/badges')).toBe(true);
    expect(isStudentShellPath('/player')).toBe(false);
    expect(isStudentShellPath('/')).toBe(false);
  });

  it('a 1280: largura total, logo no topo, texto e ações à esquerda, a cena oculta com o balão', async () => {
    await welcome();
    expect(columnStyle().maxWidth).toBe('100%');
    expect(screen.queryByTestId('student-nav')).toBeNull();
    expect(screen.getByTestId('welcome-desktop')).toBeTruthy();
    expect(within(screen.getByTestId('welcome-top')).getByTestId('logo', hidden)).toBeTruthy();
    // Um só h1, no tipo do hero (46/50).
    const headers = screen.getAllByRole('header');
    expect(headers).toHaveLength(1);
    expect(StyleSheet.flatten(headers[0]!.props.style).fontSize).toBe(landingType.welcome.fontSize);
    expect(screen.getByText(WELCOME_GOAL)).toBeTruthy();
    // A cena: decorativa, com o quarto, Alex `wave` e o balão, fora do leitor.
    const scene = screen.getByTestId('welcome-scene', hidden);
    expect(scene.props['aria-hidden']).toBe(true);
    expect(scene.props.accessible).toBe(false);
    expect(scene.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(within(scene).getByText(WELCOME_BUBBLE, hidden)).toBeTruthy();
    expect(within(scene).getByTestId('alex-wave', hidden)).toBeTruthy();
    expect(screen.queryByText(WELCOME_BUBBLE)).toBeNull();
    expect(screen.queryAllByTestId(/^alex-/, hidden)).toHaveLength(1);
    // O conteúdo até 1100, com as margens de 40.
    const content = StyleSheet.flatten(screen.getByTestId('welcome-scroll').props.contentContainerStyle);
    expect(content.maxWidth).toBe(layout.desktopContentMax + 2 * layout.desktopMarginX);
  });

  it.each([
    [SIGN_UP, 'sign-up-screen', SIGN_UP_PATH],
    [SIGN_IN, 'sign-in-screen', SIGN_IN_PATH],
  ])('a 1280, %s leva à tela de sempre', async (label, text, path) => {
    await welcome();
    await fireEvent.press(button(label));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen).toHavePathname(path);
  });

  it.each([
    ['welcome-privacy', 'privacy-screen', PRIVACY_PATH],
    ['welcome-terms', 'terms-screen', TERMS_PATH],
  ])('a 1280, o link %s abre a página legal', async (testID, text, path) => {
    await welcome();
    await fireEvent.press(screen.getByTestId(testID));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen).toHavePathname(path);
  });

  it('sem rede e com a conta excluída: as faixas acima do hero', async () => {
    asWeb(false);
    await open(`${HOME_PATH}?motivo=${ACCOUNT_DELETED_REASON}`);
    expect(await screen.findByText(WELCOME_TITLE)).toBeTruthy();
    expect(screen.getByText(OFFLINE_TEXT)).toBeTruthy();
    expect(screen.getByTestId('welcome-account-deleted')).toBeTruthy();
    expect(screen.getByText(ACCOUNT_DELETED)).toBeTruthy();
    expect(within(screen.getByTestId('welcome-hero')).queryByText(OFFLINE_TEXT)).toBeNull();
  });

  it('a 1280, com a sessão ainda sendo conferida: a espera no canvas, sem azul na janela', async () => {
    harness.override['GET /api/v1/students/me'] = () => new Promise<Response>(() => {});
    await open();
    const checking = await screen.findByTestId('root-checking');
    const style = StyleSheet.flatten(checking.props.style);
    expect(style.backgroundColor).toBe(color.canvas);
    expect(style.backgroundColor).not.toBe(color.blue);
    expect(columnStyle().maxWidth).toBe('100%');
  });

  it('a 1280, com o Aluno: o painel na casca, como antes', async () => {
    queryClient.setQueryData(STUDENT_QUERY_KEY, await mockAccount());
    await open();
    expect(await screen.findByTestId('student-dashboard')).toBeTruthy();
    expect(screen.getByTestId('student-nav')).toBeTruthy();
    expect(screen.queryByText(WELCOME_TITLE)).toBeNull();
  });

  it('sem rede, 1280 → 800 → 1280: a faixa não é anunciada de novo', async () => {
    asWeb(false);
    await welcome();
    const announced = () =>
      (AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls.filter(([text]) => text === OFFLINE_TEXT);
    // Ao abrir, a faixa é anunciada (o número depende da abertura); a troca de layout não soma nenhum.
    const before = announced().length;
    expect(before).toBeGreaterThan(0);
    await act(async () => resize(800));
    await act(async () => resize(1280));
    expect(screen.getByText(OFFLINE_TEXT)).toBeTruthy();
    expect(announced()).toHaveLength(before);
  });

  it('TRY IT NOW ocupado desabilita as outras ações e os links; 1280 → 800 → 1280 sem perder o estado', async () => {
    // A conferência do Estágio fica em curso: o TRY IT NOW continua ocupado.
    jest.spyOn(visitorStore, 'progress').mockReturnValue(new Promise(() => {}));
    await open(`${HOME_PATH}?motivo=${ACCOUNT_DELETED_REASON}`);
    expect(await screen.findByText(WELCOME_TITLE)).toBeTruthy();
    await fireEvent.press(button(TRY_NOW));
    // Os mesmos controles nos dois layouts (nada remonta): o foco fica onde estava.
    const controls = [button(TRY_NOW), button(SIGN_UP), screen.getByTestId('welcome-privacy')];
    const expectBusy = () => {
      expect(button(TRY_NOW).props.accessibilityState).toMatchObject({ busy: true });
      expect(button(SIGN_UP).props.accessibilityState).toMatchObject({ disabled: true });
      expect(button(SIGN_IN).props.accessibilityState).toMatchObject({ disabled: true });
      expect(disabled('welcome-privacy')).toBe(true);
      expect(disabled('welcome-terms')).toBe(true);
      expect(screen.getByTestId('welcome-account-deleted')).toBeTruthy();
    };
    expectBusy();

    await act(async () => resize(800));
    expect(screen.queryByTestId('welcome-desktop')).toBeNull();
    expect(screen.queryByTestId('welcome-scene', hidden)).toBeNull();
    expect(columnStyle().maxWidth).toBe(layout.columnMax);
    expectBusy();

    await act(async () => resize(1280));
    expect(screen.getByTestId('welcome-desktop')).toBeTruthy();
    expect(columnStyle().maxWidth).toBe('100%');
    expectBusy();
    expect([button(TRY_NOW), button(SIGN_UP), screen.getByTestId('welcome-privacy')]).toEqual(controls);
    expect(button(TRY_NOW)).toBe(controls[0]);
    expect(screen).toHavePathname(HOME_PATH);
  });

  it('abaixo de 960: igual a hoje, sem o topo nem a cena do computador', async () => {
    resize(800);
    await welcome();
    expect(columnStyle().maxWidth).toBe(layout.columnMax);
    expect(screen.queryByTestId('welcome-desktop')).toBeNull();
    expect(screen.queryByTestId('welcome-top')).toBeNull();
    expect(screen.queryByText(WELCOME_BUBBLE, hidden)).toBeNull();
    expect(screen.getAllByRole('header')).toHaveLength(1);
    expect(screen.getByRole('button', { name: TRY_NOW })).toBeTruthy();
  });

  it('no Android, a qualquer largura: igual a hoje', async () => {
    Platform.OS = 'android';
    await welcome();
    expect(screen.queryByTestId('welcome-desktop')).toBeNull();
    expect(screen.queryByText(WELCOME_BUBBLE, hidden)).toBeNull();
  });
});
