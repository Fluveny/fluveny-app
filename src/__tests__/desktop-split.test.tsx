// Matriz da 7.4 (formulários e mensagens no computador): no web, a partir de
// 960 px, as telas de formulário e de mensagem ficam no `SceneSplit` (logo e
// voltar no topo, a cena com Alex e o balão à esquerda, decorativa, e o painel de
// 480 à direita). A janela é trocada pelo `Dimensions.set`, como na 7.1.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { render } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { useFonts } from 'expo-font';
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from 'react-native';

import { queryClient, RootLayout } from '../../app/_layout';
import Root from '../../app/(public)/app';
import { SIGN_UP_PATH } from '../../app/(public)/app';
import ConfirmEmail, { CONFIRMED_SCENE_LINE, CONFIRMED_TITLE, INVALID_TITLE } from '../../app/(public)/confirmar-email';
import ConfirmEmailChange, {
  CHANGED_SCENE_LINE,
  CHANGED_TITLE,
  INVALID_TITLE as CHANGE_INVALID_TITLE,
  TAKEN_SCENE_LINE,
  TAKEN_TITLE,
} from '../../app/(public)/confirmar-novo-email';
import SetUpPassword, {
  DONE_SCENE_LINE,
  DONE_TITLE,
  INVALID_SCENE_LINE as SETUP_INVALID_LINE,
  INVALID_TITLE as SETUP_INVALID_TITLE,
  PASSWORD_FIELD as SETUP_PASSWORD_FIELD,
  RESET_SCENE_LINE as SETUP_RESET_LINE,
  SETUP_LABEL,
  SETUP_SCENE_LINE,
  SETUP_TITLE,
} from '../../app/(public)/definir-senha.web';
import ComingSoon, { SOON_SCENE_LINE, SOON_TITLE } from '../../app/(public)/em-breve';
import SignIn, { SIGN_IN_SCENE_LINE, SIGN_IN_TITLE } from '../../app/(public)/entrar';
import RecoverPassword, { RECOVER_SCENE_LINE, RECOVER_TITLE } from '../../app/(public)/recuperar-senha';
import ResetPassword, {
  INVALID_TITLE as RESET_INVALID_TITLE,
  NEW_PASSWORD_FIELD,
  RESET_SCENE_LINE,
  RESET_TITLE,
  SAVE_PASSWORD_LABEL,
} from '../../app/(public)/redefinir-senha';
import SignUp, {
  ACCEPT_LABEL,
  BIRTH_FIELD,
  CREATE_LABEL,
  EMAIL_FIELD,
  NAME_FIELD,
  PASSWORD_FIELD,
  PRONOUNS_TITLE,
  SIGNUP_SCENE_LINE,
  SIGNUP_TITLE,
} from '../../app/(student)/cadastro';
import UpdateRequired, { UPDATE_SCENE_LINE, UPDATE_TITLE } from '../../app/atualize';
import { messageFor } from '../api/errors';
import { resetMockStudentRecords, resetMockStudents } from '../api/mocks/routes';
import { CONFIRM_EMAIL_CHANGE_PATH } from '../auth/accountPaths';
import { forgetConfirmation } from '../auth/emailConfirmation';
import { forgetEmailChange } from '../auth/emailChange';
import { FORM_BACK_ID, SCENE_BACK_ID } from '../auth/FormFrame';
import { forgetResetToken, RECOVER_PASSWORD_SCREEN, rememberedResetToken } from '../auth/passwordReset';
import { forgetSetupToken, rememberedSetupToken } from '../auth/passwordSetup';
import { LINK_ERROR_SCENE_LINE, LINK_INVALID_SCENE_LINE } from '../auth/sceneLines';
import { SIGN_IN_PATH } from '../auth/sessionEnd';
import { HOME_PATH, isSceneSplitPath, SCENE_SPLIT_PATHS } from '../navigation/home';
import { apiResponds, harness, json } from '../testing/accountHarness';
import { color, layout } from '../ui/tokens';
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

const routes = {
  _layout: RootLayout,
  '(public)/app': Root,
  '(public)/entrar': SignIn,
  '(public)/recuperar-senha': RecoverPassword,
  '(public)/redefinir-senha': ResetPassword,
  '(public)/definir-senha': SetUpPassword,
  '(public)/confirmar-email': ConfirmEmail,
  '(public)/confirmar-novo-email': ConfirmEmailChange,
  '(public)/em-breve': ComingSoon,
  '(student)/cadastro': SignUp,
  atualize: UpdateRequired,
};

const CONFIRM_API = 'POST /api/v1/account/email-confirmation';
const CHANGE_API = 'POST /api/v1/account/email-change/confirm';
const SETUP_API = 'POST /api/v1/auth/password-setup';
const RESET_API = 'POST /api/v1/auth/password-reset';
const noContent = () => new Response(null, { status: 204 });
/** Uma resposta que não chega (o envio fica em curso). */
const pending = () => new Promise<Response>(() => {});

const os = Platform.OS;
const original = Dimensions.get('window');
const hidden = { includeHiddenElements: true };

function resize(width: number, height = 768) {
  const metrics = { width, height, scale: 1, fontScale: 1 };
  Dimensions.set({ window: metrics, screen: metrics });
}

function asWeb() {
  Platform.OS = 'web';
  const win = window as unknown as Record<string, unknown>;
  win.addEventListener ??= () => {};
  win.removeEventListener ??= () => {};
  Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
}

const open = (initialUrl: string) => renderRouter(routes, { initialUrl });
const columnStyle = () => StyleSheet.flatten(screen.getByTestId('column').props.style);
/** O voltar é o `Button` `ghost` (face branca com borda), não um link de texto. */
const expectGhostBack = (testID: string) =>
  expect(StyleSheet.flatten(screen.getByTestId(testID).props.style)).toMatchObject({
    backgroundColor: color.surface,
    borderColor: color.line,
  });
const panel = () => within(screen.getByTestId('scene-split-panel'));
const scene = () => screen.getByTestId('scene-split-scene', hidden);

/** O layout de computador de uma tela: painel de 480, cena oculta com a fala e um só Alex, um só h1. */
function expectSplit(title: string, line: string, pose: 'wave' | 'cheer' = 'wave') {
  expect(panel().getByText(title)).toBeTruthy();
  expect(StyleSheet.flatten(screen.getByTestId('scene-split-panel').props.style).width).toBe(layout.scenePanel);
  const side = scene();
  expect(side.props['aria-hidden']).toBe(true);
  expect(side.props.accessible).toBe(false);
  expect(side.props.importantForAccessibility).toBe('no-hide-descendants');
  expect(within(side).getByText(line, hidden)).toBeTruthy();
  expect(within(side).getByTestId(`alex-${pose}`, hidden)).toBeTruthy();
  // Um só Alex na tela (o de dentro da mensagem sai) e nada da cena no leitor.
  expect(screen.queryAllByTestId(/^alex-/, hidden)).toHaveLength(1);
  expect(screen.queryByText(line)).toBeNull();
  expect(screen.getAllByRole('header')).toHaveLength(1);
}

let warn: jest.SpyInstance;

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
  forgetConfirmation();
  forgetEmailChange();
  forgetResetToken();
  forgetSetupToken();
  harness.sent.length = 0;
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = os;
  Dimensions.set({ window: original, screen: original });
  warn.mockRestore();
  jest.restoreAllMocks();
});

afterAll(() => queryClient.clear());

describe('formulários e mensagens no computador (7.4)', () => {
  it('os caminhos do SceneSplit são os das telas (as constantes que existem)', () => {
    expect(SCENE_SPLIT_PATHS).toContain(SIGN_IN_PATH);
    expect(SCENE_SPLIT_PATHS).toContain(RECOVER_PASSWORD_SCREEN);
    expect(SCENE_SPLIT_PATHS).toContain(SIGN_UP_PATH);
    expect(SCENE_SPLIT_PATHS).toContain(CONFIRM_EMAIL_CHANGE_PATH);
    expect(SCENE_SPLIT_PATHS).toHaveLength(9);
    // Sem constante de rota: cada caminho é um arquivo de rota que existe.
    const appDir = join(__dirname, '../../app');
    const routeFiles = (path: string) =>
      ['(public)', '(student)', '']
        .flatMap((group) => ['.tsx', '.web.tsx'].map((ext) => join(appDir, group, `${path.slice(1)}${ext}`)))
        .filter(existsSync);
    for (const path of SCENE_SPLIT_PATHS) expect(routeFiles(path).length).toBeGreaterThan(0);
    expect(isSceneSplitPath('/entrar/')).toBe(true);
    expect(isSceneSplitPath('/pesquisa')).toBe(false);
    expect(isSceneSplitPath(HOME_PATH)).toBe(false);
  });

  it.each([
    ['/cadastro', SIGNUP_TITLE, SIGNUP_SCENE_LINE, true],
    ['/entrar', SIGN_IN_TITLE, SIGN_IN_SCENE_LINE, true],
    ['/recuperar-senha', RECOVER_TITLE, RECOVER_SCENE_LINE, true],
    ['/redefinir-senha', RESET_INVALID_TITLE, LINK_INVALID_SCENE_LINE, false],
    ['/definir-senha', SETUP_INVALID_TITLE, SETUP_INVALID_LINE, false],
    ['/confirmar-email', INVALID_TITLE, LINK_INVALID_SCENE_LINE, false],
    ['/confirmar-novo-email', CHANGE_INVALID_TITLE, LINK_INVALID_SCENE_LINE, false],
    ['/em-breve', SOON_TITLE, SOON_SCENE_LINE, false],
  ])('%s a 1280: largura total, a cena com o balão e o painel', async (url, title, line, back) => {
    await open(url);
    expect(await screen.findByText(title)).toBeTruthy();
    expect(columnStyle().maxWidth).toBe('100%');
    expectSplit(title, line);
    // O voltar no topo (quando a tela tem um), não dentro do painel.
    expect(screen.queryByTestId('scene-split-back') != null).toBe(back);
    if (back) expect(panel().queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('Definir senha (equipe) no computador: o logo de dentro sai, o do topo fica', async () => {
    await open('/definir-senha');
    expect(await screen.findByText(SETUP_INVALID_TITLE)).toBeTruthy();
    expect(screen.getAllByTestId('logo')).toHaveLength(1);
    expect(within(screen.getByTestId('scene-split-top')).getByTestId('logo')).toBeTruthy();
  });

  it('o voltar do topo é o mesmo da tela: aberta direto, vai à casa do App', async () => {
    await open('/entrar');
    await fireEvent.press(await screen.findByTestId('scene-split-back'));
    expect(screen).toHavePathname(HOME_PATH);
  });

  it.each([
    [
      'confirmado',
      'confirmar-email',
      CONFIRM_API,
      () => json({ data: {} }),
      CONFIRMED_TITLE,
      CONFIRMED_SCENE_LINE,
      'cheer',
    ],
    [
      'erro',
      'confirmar-email',
      CONFIRM_API,
      () => json({ code: 'INTERNAL_ERROR' }, 500),
      messageFor('INTERNAL_ERROR'),
      LINK_ERROR_SCENE_LINE,
      'wave',
    ],
    ['trocado', 'confirmar-novo-email', CHANGE_API, noContent, CHANGED_TITLE, CHANGED_SCENE_LINE, 'cheer'],
    [
      'tomado',
      'confirmar-novo-email',
      CHANGE_API,
      () => json({ code: 'EMAIL_ALREADY_REGISTERED' }, 409),
      TAKEN_TITLE,
      TAKEN_SCENE_LINE,
      'wave',
    ],
    [
      'erro',
      'confirmar-novo-email',
      CHANGE_API,
      () => json({ code: 'INTERNAL_ERROR' }, 500),
      messageFor('INTERNAL_ERROR'),
      LINK_ERROR_SCENE_LINE,
      'wave',
    ],
  ] as const)('/%s (%s) a 1280: a fala e a pose do resultado', async (_kind, route, api, answer, title, line, pose) => {
    harness.override[api] = answer;
    await open(`/${route}?token=abc`);
    expect(await screen.findByText(title)).toBeTruthy();
    expectSplit(title, line, pose);
  });

  it('/definir-senha com token: um só logo e a fala da definição; enviada, a fala de pronto', async () => {
    harness.override[SETUP_API] = noContent;
    await open('/definir-senha?token=abc');
    expect(await screen.findByText(SETUP_TITLE)).toBeTruthy();
    expectSplit(SETUP_TITLE, SETUP_SCENE_LINE);
    expect(screen.getAllByTestId('logo')).toHaveLength(1);
    await fireEvent.changeText(screen.getByLabelText(SETUP_PASSWORD_FIELD), 'segredo123');
    await fireEvent.press(screen.getByRole('button', { name: SETUP_LABEL }));
    expect(await screen.findByText(DONE_TITLE)).toBeTruthy();
    expectSplit(DONE_TITLE, DONE_SCENE_LINE);
  });

  it('/definir-senha na redefinição: a fala da senha nova, sem as boas-vindas', async () => {
    await open('/definir-senha?token=abc&tipo=redefinicao');
    expect(await screen.findByText(SETUP_TITLE)).toBeTruthy();
    expectSplit(SETUP_TITLE, SETUP_RESET_LINE);
    expect(screen.queryByText(SETUP_SCENE_LINE, hidden)).toBeNull();
    expect(rememberedSetupToken()).toBe('abc');
  });

  it('/atualize pela raiz, com o /meta acima da versão: largura total e o painel com o título', async () => {
    harness.override['GET /api/v1/meta'] = () => json({ data: { minAppVersion: '999.0.0', activityTypes: [] } });
    await open('/app');
    expect(await screen.findByText(UPDATE_TITLE)).toBeTruthy();
    expect(screen).toHavePathname('/atualize');
    expect(columnStyle().maxWidth).toBe('100%');
    expectSplit(UPDATE_TITLE, UPDATE_SCENE_LINE);
  });

  it('/redefinir-senha: o voltar do topo esquece o token e sai como a tela', async () => {
    await open('/redefinir-senha?token=abc');
    expect(await screen.findByText(RESET_TITLE)).toBeTruthy();
    expectSplit(RESET_TITLE, RESET_SCENE_LINE);
    expect(rememberedResetToken()).toBe('abc');
    await fireEvent.press(screen.getByTestId(SCENE_BACK_ID));
    expect(screen).toHavePathname(HOME_PATH);
    expect(rememberedResetToken()).toBeNull();
  });

  it('/redefinir-senha: durante o envio, o voltar do topo fica desabilitado', async () => {
    harness.override[RESET_API] = pending;
    await open('/redefinir-senha?token=abc');
    await fireEvent.changeText(await screen.findByLabelText(NEW_PASSWORD_FIELD), 'segredo123');
    await fireEvent.press(screen.getByRole('button', { name: SAVE_PASSWORD_LABEL }));
    expect(screen.getByTestId(SCENE_BACK_ID)).toBeDisabled();
  });

  it('com o foco no voltar, cruzar os 960 px leva o foco ao voltar do outro layout', async () => {
    await open('/entrar');
    expect(await screen.findByTestId(SCENE_BACK_ID)).toBeTruthy();
    expectGhostBack(SCENE_BACK_ID);
    // O jest não tem DOM: um documento de mentira com o voltar do topo focado, dentro da moldura.
    const focus = jest.fn();
    const found: string[] = [];
    const frame = {
      contains: () => true,
      querySelector: (selector: string) => {
        found.push(selector);
        return { focus };
      },
    };
    const active = { getAttribute: () => SCENE_BACK_ID };
    const g = globalThis as unknown as { document?: unknown };
    const saved = g.document;
    g.document = { activeElement: active, querySelector: () => frame };
    try {
      await act(async () => resize(800));
      expect(screen.getByTestId(FORM_BACK_ID)).toBeTruthy();
      expectGhostBack(FORM_BACK_ID);
      expect(found).toEqual([`[data-testid="${FORM_BACK_ID}"]`]);
      expect(focus).toHaveBeenCalledTimes(1);
      // Sem o foco no voltar, a troca não mexe no foco.
      active.getAttribute = () => 'signin-email';
      await act(async () => resize(1280));
      expect(focus).toHaveBeenCalledTimes(1);
    } finally {
      g.document = saved;
    }
  });

  it('Atualize a 1280: a cena com a fala; o Alex de dentro sai', async () => {
    await render(<UpdateRequired />);
    expectSplit(UPDATE_TITLE, UPDATE_SCENE_LINE);
    expect(isSceneSplitPath('/atualize')).toBe(true);
  });

  it('pronomes a 1280: a pergunta vira a fala; o título fica só para o leitor', async () => {
    await open('/cadastro');
    await fireEvent.changeText(await screen.findByLabelText(NAME_FIELD), 'Ana');
    await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), 'ana@exemplo.test');
    await fireEvent.changeText(screen.getByLabelText(BIRTH_FIELD), '20051990');
    await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), 'segredo123');
    await fireEvent.press(screen.getByRole('checkbox', { name: ACCEPT_LABEL }));
    await fireEvent.press(screen.getByRole('button', { name: CREATE_LABEL }));
    expect(await screen.findByTestId('signup-pronouns')).toBeTruthy();
    expect(within(scene()).getByText(PRONOUNS_TITLE, hidden)).toBeTruthy();
    expect(screen.getAllByRole('header')).toHaveLength(1);
    expect(screen.getByRole('header', { name: PRONOUNS_TITLE })).toBeTruthy();
    expect(screen.queryByTestId('scene-split-back')).toBeNull();
  });

  it('redimensionar 1280 → 800 → 1280 no cadastro pela metade: o texto fica e os campos não remontam', async () => {
    await open('/cadastro');
    await fireEvent.changeText(await screen.findByLabelText(NAME_FIELD), 'Ana');
    await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), 'ana@exemplo.test');
    const field = screen.getByLabelText(EMAIL_FIELD);

    await act(async () => resize(800));
    expect(screen.queryByTestId('scene-split-scene', hidden)).toBeNull();
    expect(screen.queryByTestId('scene-split-top')).toBeNull();
    expect(columnStyle().maxWidth).toBe(layout.columnMax);
    // O voltar volta para o alto do conteúdo, como hoje.
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.getByLabelText(EMAIL_FIELD)).toBe(field);
    expect(screen.getByLabelText(NAME_FIELD).props.value).toBe('Ana');

    await act(async () => resize(1280));
    expect(scene()).toBeTruthy();
    expect(screen.getByLabelText(EMAIL_FIELD)).toBe(field);
    expect(screen.getByLabelText(EMAIL_FIELD).props.value).toBe('ana@exemplo.test');
    expect(screen.getByLabelText(NAME_FIELD).props.value).toBe('Ana');
  });

  it.each(['/entrar', '/em-breve', '/confirmar-email'])('%s abaixo de 960: igual a hoje, sem a cena', async (url) => {
    resize(800);
    await open(url);
    await screen.findAllByRole('header');
    expect(screen.queryByTestId('scene-split-scene', hidden)).toBeNull();
    expect(screen.queryByTestId('scene-split-top')).toBeNull();
    expect(columnStyle().maxWidth).toBe(layout.columnMax);
    expect(StyleSheet.flatten(screen.getByTestId('scene-split-panel').props.style).width).toBeUndefined();
  });

  it('no Android, a qualquer largura: igual a hoje', async () => {
    Platform.OS = 'android';
    await open('/em-breve');
    expect(await screen.findByText(SOON_TITLE)).toBeTruthy();
    expect(screen.queryByTestId('scene-split-scene', hidden)).toBeNull();
    expect(screen.getByTestId('alex-wave')).toBeTruthy();
  });
});
