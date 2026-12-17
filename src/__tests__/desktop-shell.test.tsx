// Matriz da 7.1 (casca de computador e tela inicial): uma linha por teste. O
// layout de computador liga no web com a janela a partir de 960 px
// (`useDesktopLayout`); a janela é trocada pelo `Dimensions.set`, que avisa o
// `useWindowDimensions` como um redimensionamento de verdade.
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { useFonts } from 'expo-font';
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from 'react-native';

import { queryClient, RootLayout } from '../../app/_layout';
import Root, { WELCOME_TITLE } from '../../app/(public)/app';
import SignIn, { SIGN_IN_TITLE } from '../../app/(public)/entrar';
import RecoverPassword, { RECOVER_TITLE } from '../../app/(public)/recuperar-senha';
import Badges from '../../app/(student)/badges';
import SignUp, { SIGNUP_TITLE } from '../../app/(student)/cadastro';
import Account, { ACCOUNT_LOADING } from '../../app/(student)/conta';
import { messageFor } from '../api/errors';
import { resetMockStudentRecords, resetMockStudents } from '../api/mocks/routes';
import { ACCOUNT_TITLE } from '../auth/AccountScreen';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../auth/student';
import { confirmationResent, RESEND_LABEL, studentGreeting } from '../auth/StudentHome';
import { latestBadge, type StudentBadge } from '../badges/badges';
import { BADGES_LOADING, BADGES_TITLE } from '../badges/BadgesScreen';
import type { Dashboard } from '../dashboard/dashboard';
import {
  ACCOUNT_LABEL,
  DASHBOARD_RETRY,
  LATEST_BADGE,
  latestBadgeLabel,
  openBadgesLabel,
  TAKE_SURVEY,
} from '../dashboard/StudentDashboard';
import { HOME_PATH, isStudentShellPath } from '../navigation/home';
import { captureError } from '../observability/sentry';
import { apiResponds, harness, json, mockAccount, ofRoute } from '../testing/accountHarness';
import { isDesktopWidth } from '../ui';
import { layout } from '../ui/tokens';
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

const DASHBOARD = '/api/v1/students/me/dashboard';
const BADGES = '/api/v1/students/me/badges';
const REMOTE_BADGE_URL = 'https://media.exemplo.test/media/unit-1/image-badge-remote.png';
const SURVEY = '/api/v1/students/me/survey';

const routes = {
  _layout: RootLayout,
  '(public)/app': Root,
  '(public)/entrar': SignIn,
  '(public)/recuperar-senha': RecoverPassword,
  '(student)/cadastro': SignUp,
  '(student)/badges': Badges,
  '(student)/conta': Account,
};

const os = Platform.OS;
const original = Dimensions.get('window');

/** Troca a janela como o navegador ao redimensionar: o `useWindowDimensions` ouve o `change`. */
function resize(width: number, height = 900) {
  const metrics = { width, height, scale: 1, fontScale: 1 };
  Dimensions.set({ window: metrics, screen: metrics });
}

/** O web nos testes: `Platform.OS` e os eventos da janela que o `useOnline` escuta. */
function asWeb() {
  Platform.OS = 'web';
  const win = window as unknown as Record<string, unknown>;
  win.addEventListener ??= () => {};
  win.removeEventListener ??= () => {};
  Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
}

/** A conta do mock com a sessão aberta e o Aluno no cache (como logo depois de entrar). */
async function signedIn(extra: Partial<StudentProfile> = {}): Promise<StudentProfile> {
  const student = { ...(await mockAccount()), ...extra };
  queryClient.setQueryData(STUDENT_QUERY_KEY, student);
  return student;
}

const open = (initialUrl: string) => renderRouter(routes, { initialUrl });

const columnStyle = () => StyleSheet.flatten(screen.getByTestId('column').props.style);
const navItem = (key: string) => screen.getByTestId(`student-nav-${key}`);
/** A largura máxima do conteúdo rolável (Badges e Conta): 560 mais as margens de 40. */
const contentMax = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.contentContainerStyle).maxWidth;
const PAGE_MAX = layout.desktopPageMax + 2 * layout.desktopMarginX;

/** O painel do mock (uma Unidade em curso e a Unit 2 em breve), com mudanças. */
function dashboard(extra: Partial<Dashboard> = {}, completed = false): Dashboard {
  return {
    name: 'Ana',
    xpTotal: 40,
    badgeCount: 0,
    units: [
      {
        unitKey: 'unit-1',
        order: 1,
        title: 'Unit 1',
        comingSoon: false,
        completed,
        locked: false,
        versionId: 'sha256:1',
        started: true,
        stagesCompleted: 1,
        stagesTotal: 3,
        stages: [
          { stageKey: 'stage-1', title: 'Meet & Greet', state: 'COMPLETED' },
          { stageKey: 'stage-2', title: 'Campus', state: 'CURRENT' },
          { stageKey: 'stage-3', title: 'Classes', state: 'LOCKED' },
        ],
        next: { stageKey: 'stage-2', activityKey: 'a-1', position: 1, total: 5 },
      },
      {
        unitKey: 'unit-2',
        order: 2,
        title: 'Unit 2',
        comingSoon: true,
        completed: false,
        locked: true,
        versionId: 'sha256:2',
        started: false,
        stagesCompleted: 0,
        stagesTotal: 0,
        stages: [],
      },
    ],
    ...extra,
  };
}

const answering = (body: Dashboard) => {
  harness.override[`GET ${DASHBOARD}`] = () => json({ data: body });
};

const badge = (badgeKey: string, name: string, earnedAt: string): StudentBadge => ({
  badgeKey,
  name,
  earnedAt,
  criteria: 'Finish a stage.',
  mediaKey: `badge-${badgeKey}`,
  unitKey: 'unit-1',
});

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
  harness.sent.length = 0;
  (captureError as jest.Mock).mockClear();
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

describe('casca de computador e tela inicial (7.1)', () => {
  it('painel no computador: a lateral com HOME marcado, sem o ícone de perfil, o cartão azul e as duas colunas', async () => {
    await signedIn();
    answering(dashboard());
    await open('/app');
    expect(await screen.findByRole('header', { name: studentGreeting('Ana') })).toBeTruthy();
    // A casca em largura total, com a navegação lateral.
    expect(columnStyle().maxWidth).toBe('100%');
    expect(screen.getByTestId('student-nav')).toBeTruthy();
    expect(navItem('home').props['aria-current']).toBe('page');
    expect(navItem('badges').props['aria-current']).toBeUndefined();
    expect(navItem('account').props['aria-current']).toBeUndefined();
    expect(screen.queryByTestId('dashboard-account')).toBeNull();
    expect(screen.queryByRole('button', { name: ACCOUNT_LABEL })).toBeNull();
    // Um só h1; o quarto e Alex fora da árvore de acessibilidade.
    expect(screen.getAllByRole('header')).toHaveLength(1);
    const scene = screen.getByTestId('dashboard-hero-scene', { includeHiddenElements: true });
    expect(scene.props.accessible).toBe(false);
    expect(scene.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(scene.props['aria-hidden']).toBe(true);
    expect(within(scene).getByTestId('alex-wave', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('alex-wave')).toBeNull();
    // Os números na coluna da direita; a Unidade e os Estágios na da esquerda.
    const aside = screen.getByTestId('dashboard-aside');
    expect(within(aside).getByLabelText(openBadgesLabel(0))).toBeTruthy();
    expect(within(aside).getByTestId('coming-soon-unit-2')).toBeTruthy();
    expect(within(aside).queryByTestId('unit-card')).toBeNull();
    expect(within(screen.getByTestId('dashboard-stages')).getByTestId('stage-card-stage-2')).toBeTruthy();
  });

  it('painel no computador, falha da leitura: a mesma mensagem e TRY AGAIN, dentro da casca', async () => {
    await signedIn();
    harness.override[`GET ${DASHBOARD}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await open('/app');
    expect(await screen.findByRole('button', { name: DASHBOARD_RETRY })).toBeTruthy();
    expect(screen.getByText(messageFor('INTERNAL_ERROR'))).toBeTruthy();
    expect(screen.getByTestId('student-nav')).toBeTruthy();
    expect(columnStyle().maxWidth).toBe('100%');
  });

  // Desde a 7.5, a boas-vindas sai do cartão central: largura total, no hero em duas colunas.
  it('visitante no computador, /app: largura total, no hero, sem a lateral', async () => {
    await open('/app');
    expect(await screen.findByText(WELCOME_TITLE)).toBeTruthy();
    expect(columnStyle().maxWidth).toBe('100%');
    expect(screen.getByTestId('welcome-hero')).toBeTruthy();
    expect(screen.queryByTestId('student-nav')).toBeNull();
  });

  // Desde a 7.4, os formulários saem do cartão central: largura total, com a cena e o painel (`SceneSplit`).
  it.each([
    ['/entrar', SIGN_IN_TITLE],
    ['/cadastro', SIGNUP_TITLE],
    ['/recuperar-senha', RECOVER_TITLE],
  ])('visitante no computador, %s: no SceneSplit, sem a lateral', async (url, title) => {
    await open(url);
    expect(await screen.findByText(title)).toBeTruthy();
    expect(columnStyle().maxWidth).toBe('100%');
    expect(within(screen.getByTestId('scene-split-panel')).getByText(title)).toBeTruthy();
    expect(screen.getByTestId('scene-split-scene', { includeHiddenElements: true }).props['aria-hidden']).toBe(true);
    expect(screen.queryByTestId('student-nav')).toBeNull();
  });

  it('redimensionar 1280 → 800: volta ao layout de hoje sem remontar; a faixa, a pesquisa e a consulta ficam', async () => {
    const student = await signedIn({ emailConfirmed: false });
    answering(dashboard({}, true));
    await open('/app');
    expect(await screen.findByRole('button', { name: TAKE_SURVEY })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: RESEND_LABEL }));
    expect(await screen.findByText(confirmationResent(student.email))).toBeTruthy();
    expect(ofRoute('GET', DASHBOARD)).toHaveLength(1);
    expect(ofRoute('GET', SURVEY)).toHaveLength(1);

    await act(async () => resize(800));
    expect(screen.queryByTestId('student-nav')).toBeNull();
    expect(screen.getByTestId('dashboard-account')).toBeTruthy();
    expect(columnStyle().maxWidth).toBe(layout.columnMax);
    expect(columnStyle().borderRadius).toBeUndefined();
    // Nada remontou: nem a releitura do painel (que roda ao montar), nem a da pesquisa, nem o estado da faixa.
    expect(screen.getByText(confirmationResent(student.email))).toBeTruthy();
    expect(screen.getByRole('button', { name: TAKE_SURVEY })).toBeTruthy();
    expect(ofRoute('GET', DASHBOARD)).toHaveLength(1);
    expect(ofRoute('GET', SURVEY)).toHaveLength(1);
    expect(screen).toHavePathname(HOME_PATH);

    await act(async () => resize(1280));
    expect(screen.getByTestId('student-nav')).toBeTruthy();
    expect(screen.getByText(confirmationResent(student.email))).toBeTruthy();
    expect(ofRoute('GET', DASHBOARD)).toHaveLength(1);
  });

  it('sem Badge (badgeCount 0): sem o cartão LATEST BADGE e sem pedir /badges', async () => {
    await signedIn();
    answering(dashboard({ badgeCount: 0 }));
    await open('/app');
    expect(await screen.findByTestId('dashboard-aside')).toBeTruthy();
    expect(screen.queryByText(LATEST_BADGE)).toBeNull();
    expect(ofRoute('GET', BADGES)).toHaveLength(0);
  });

  it('com Badge: o LATEST BADGE é o de maior earnedAt, com a arte e o nome', async () => {
    await signedIn();
    answering(dashboard({ badgeCount: 2 }));
    harness.override[`GET ${BADGES}`] = () =>
      json({
        data: {
          badges: [
            badge('meet-and-greet', 'Meet & Greet', '2026-12-10T10:00:00Z'),
            badge('first-words', 'First Words', '2026-12-12T10:00:00Z'),
          ],
          catalog: [],
        },
      });
    await open('/app');
    const card = await screen.findByLabelText(latestBadgeLabel('First Words'));
    expect(within(card).getByText(LATEST_BADGE)).toBeTruthy();
    // A arte fica oculta do leitor: o rótulo do cartão já diz o nome.
    expect(
      within(card).getByTestId('dashboard-latest-badge-first-words', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(ofRoute('GET', BADGES)).toHaveLength(1);
  });

  it('LATEST BADGE com arte remota (8.6): a imagem pela URL do `media` dos Badges', async () => {
    await signedIn();
    answering(dashboard({ badgeCount: 1 }));
    harness.override[`GET ${BADGES}`] = () =>
      json({
        data: {
          badges: [{ ...badge('first-words', 'First Words', '2026-12-12T10:00:00Z'), mediaKey: 'image-badge-remote' }],
          catalog: [],
          media: { 'image-badge-remote': { url: REMOTE_BADGE_URL } },
        },
      });
    await open('/app');
    await screen.findByLabelText(latestBadgeLabel('First Words'));
    expect(
      screen.getByTestId('dashboard-latest-badge-first-words-remote', { includeHiddenElements: true }).props.source,
    ).toEqual({ uri: REMOTE_BADGE_URL });
  });

  it('com Badge e a leitura dos Badges falhando: o cartão some, o resto fica', async () => {
    await signedIn();
    answering(dashboard({ badgeCount: 1 }));
    harness.override[`GET ${BADGES}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await open('/app');
    await waitFor(() => expect(ofRoute('GET', BADGES)).toHaveLength(1));
    expect(screen.queryByText(LATEST_BADGE)).toBeNull();
    expect(screen.getByTestId('dashboard-aside')).toBeTruthy();
    await waitFor(() => expect(captureError).toHaveBeenCalled());
  });

  it.each([
    ['android, 1280 px', 'android', 1280],
    ['web, 800 px', 'web', 800],
  ])('%s: igual a hoje (sem lateral, ícone de perfil, sem cartão central)', async (_, platform, width) => {
    Platform.OS = platform as typeof Platform.OS;
    resize(width);
    await signedIn();
    answering(dashboard({ badgeCount: 1 }));
    await open('/app');
    expect(await screen.findByTestId('dashboard-account')).toBeTruthy();
    expect(screen.queryByTestId('student-nav')).toBeNull();
    expect(screen.queryByTestId('dashboard-hero')).toBeNull();
    expect(screen.queryByTestId('dashboard-aside')).toBeNull();
    expect(columnStyle().maxWidth).toBe(layout.columnMax);
    expect(columnStyle().borderRadius).toBeUndefined();
    // O celular não pede os Badges para o LATEST BADGE.
    expect(ofRoute('GET', BADGES)).toHaveLength(0);
  });

  it('BADGES e ACCOUNT abrem dentro da lateral, até 560; HOME volta ao painel', async () => {
    await signedIn();
    answering(dashboard());
    await open('/app');
    await fireEvent.press(await screen.findByTestId('student-nav-badges'));
    expect(await screen.findByRole('header', { name: BADGES_TITLE })).toBeTruthy();
    expect(screen).toHavePathname('/badges');
    expect(navItem('badges').props['aria-current']).toBe('page');
    expect(columnStyle().maxWidth).toBe('100%');
    expect(contentMax('badges-scroll')).toBe(PAGE_MAX);

    await fireEvent.press(navItem('account'));
    expect(await screen.findByRole('header', { name: ACCOUNT_TITLE })).toBeTruthy();
    expect(screen).toHavePathname('/conta');
    expect(navItem('account').props['aria-current']).toBe('page');
    expect(contentMax('account-scroll')).toBe(PAGE_MAX);

    // ACCOUNT trocou BADGES (replace): o Back da Conta volta direto ao painel.
    await fireEvent.press(screen.getByTestId('account-back'));
    expect(await screen.findByRole('header', { name: studentGreeting('Ana') })).toBeTruthy();
    expect(screen).toHavePathname(HOME_PATH);

    await fireEvent.press(navItem('badges'));
    expect(await screen.findByRole('header', { name: BADGES_TITLE })).toBeTruthy();
    await fireEvent.press(navItem('home'));
    expect(await screen.findByRole('header', { name: studentGreeting('Ana') })).toBeTruthy();
    expect(screen).toHavePathname(HOME_PATH);
    expect(navItem('home').props['aria-current']).toBe('page');
  });

  it('Badges carregando no computador: já dentro da lateral', async () => {
    await mockAccount();
    harness.override['GET /api/v1/students/me'] = () => new Promise<Response>(() => {});
    await open('/badges');
    expect(await screen.findByLabelText(BADGES_LOADING)).toBeTruthy();
    expect(screen.getByTestId('student-nav')).toBeTruthy();
    expect(navItem('badges').props['aria-current']).toBe('page');
    expect(columnStyle().maxWidth).toBe('100%');
  });

  it('Conta carregando no computador: já dentro da lateral', async () => {
    await mockAccount();
    harness.override['GET /api/v1/students/me'] = () => new Promise<Response>(() => {});
    await open('/conta');
    expect(await screen.findByLabelText(ACCOUNT_LOADING)).toBeTruthy();
    expect(screen.getByTestId('student-nav')).toBeTruthy();
    expect(navItem('account').props['aria-current']).toBe('page');
    expect(columnStyle().maxWidth).toBe('100%');
  });
});

describe('peças da 7.1', () => {
  it('o limite de 960 mora num ponto só', () => {
    expect(layout.desktopMin).toBe(960);
    expect(isDesktopWidth(959)).toBe(false);
    expect(isDesktopWidth(960)).toBe(true);
  });

  it('largura total: Badges, Conta e /app (com ou sem sessão, 7.5)', () => {
    expect(isStudentShellPath('/badges')).toBe(true);
    expect(isStudentShellPath('/conta/')).toBe(true);
    expect(isStudentShellPath('/app')).toBe(true);
    expect(isStudentShellPath('/player')).toBe(false);
    expect(isStudentShellPath('/')).toBe(false);
  });

  it('latestBadge: o maior earnedAt; no empate, o último; sem Badge, nenhum', () => {
    const a = badge('a', 'A', '2026-12-10T10:00:00Z');
    const b = badge('b', 'B', '2026-12-12T10:00:00Z');
    const c = badge('c', 'C', '2026-12-12T10:00:00Z');
    expect(latestBadge([b, a])?.badgeKey).toBe('b');
    expect(latestBadge([a, b, c])?.badgeKey).toBe('c');
    expect(latestBadge([])).toBeUndefined();
    expect(latestBadge(null)).toBeUndefined();
  });
});
