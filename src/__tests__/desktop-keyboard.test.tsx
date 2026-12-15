// Matriz da 7.3 (teclado no App web), no fluxo: o player e a tela inicial com a
// camada de teclado. O Jest não tem DOM: um documento substituto guarda o
// handler do `keydown` (na captura), diz o elemento com o foco e se há um
// `aria-modal`; cada tecla é um evento entregue a esse handler. As dicas com
// `Kbd` aparecem no computador e somem abaixo de 960 px e no Android.
import { render, screen as rtl } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { useFonts } from 'expo-font';
import { AccessibilityInfo, Dimensions, Platform, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { queryClient, RootLayout } from '../../app/_layout';
import Root, { WELCOME_TITLE } from '../../app/(public)/app';
import Player from '../../app/(student)/player';
import { mockResponse } from '../api/mocks/handlers';
import {
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  mockRoutes,
  resetMockStudentRecords,
  resetMockStudents,
  resetMockVisitorRecords,
} from '../api/mocks/routes';
import { STUDENT_QUERY_KEY } from '../auth/student';
import { DASHBOARD_START } from '../dashboard/StudentDashboard';
import { FOOTER_KEYS_CLOSE, FOOTER_KEYS_CONTINUE, PlayerFrame } from '../player/PlayerFrame';
import { CHECK_LABEL, CONTINUE_LABEL as CONTINUE_SHEET } from '../player/useEvaluation';
import { NAME_LABEL } from '../player/types/DialogueActivity';
import { MIC_KEY_HINT, PRIVACY_SEEN_KEY, SKIP_LABEL } from '../player/types/SpeechActivity';
import { mockAccount } from '../testing/accountHarness';
import { MIC_LABEL, MIC_STOP_LABEL, NAV_KEYS_AFTER, NAV_KEYS_BEFORE, useDesktopLayout } from '../ui';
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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

type Resolver = (request: Request) => unknown;
const mocks = mockRoutes as unknown as Record<string, Record<string, Resolver>>;
const routeOf = (path: string) =>
  mocks[path]
    ? path
    : Object.keys(mocks).find((template) => new RegExp(`^${template.replace(/\{[^}]+\}/g, '[^/]+')}$`).test(path));

const MOCK_STAGE = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data;
type StageActivity = (typeof MOCK_STAGE.activities)[number];
const STAGE_PATH = `/api/v1/units/unit-1/stages/${MOCK_STAGE.stageKey}`;
/** A Escolha com um Item; a A é a certa. */
const NICE_CHOICE = MOCK_STAGE.activities.find((activity) => activity.activityKey === 'nice-to-meet-you-choice')!;
const NICE = NICE_CHOICE.activityKey;
/** A Escolha com três Itens. */
const GREETING_CHOICE = MOCK_STAGE.activities.find((activity) => activity.activityKey === 'greeting-choice')!;
/** A Fala do Estágio 1, sem `listener`. */
const YOUR_TURN = MOCK_STAGE.activities.find((activity) => activity.type === 'speech')!;
/** O Diálogo do mock com a pergunta do nome no fim. */
const NAME_DIALOGUE = {
  activityKey: 'meet-alex-dialogue',
  type: 'dialogue',
  title: 'At the café',
  scene: 'cafe',
  lines: [
    { lineKey: 'hi', speaker: 'Alex', text: 'Hi! This is my favourite café.' },
    { lineKey: 'ask-name', speaker: 'Alex', text: "What's your name?", ask: 'name' },
  ],
} as unknown as StageActivity;

let served: StageActivity[] = [NICE_CHOICE];

const METRICS = { frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function apiResponds() {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = new URL(url).pathname;
    if (path === '/api/v1/meta') return json({ data: { minAppVersion: '0.0.0', activityTypes: [] } });
    if (method === 'GET' && path === STAGE_PATH) return json({ data: { ...MOCK_STAGE, activities: served } });
    const template = routeOf(path);
    const resolve = template ? mocks[template]?.[method.toLowerCase()] : undefined;
    if (!template || !resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${template}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
}

const routes = { _layout: RootLayout, '(public)/app': Root, '(student)/player': Player };
const open = (initialUrl: string) => renderRouter(routes, { initialUrl });

/** O documento do web, só com o que a camada usa. */
type Listener = (event: KeyboardEvent) => void;
let listeners: Listener[] = [];
let focused: unknown = null;
let modalOpen = false;
const fakeDocument = {
  addEventListener: (type: string, listener: Listener, capture?: boolean) => {
    if (type === 'keydown' && capture === true) listeners.push(listener);
  },
  removeEventListener: (type: string, listener: Listener) => {
    if (type === 'keydown') listeners = listeners.filter((entry) => entry !== listener);
  },
  get activeElement() {
    return focused;
  },
  querySelector: (selector: string) => (selector === '[aria-modal="true"]' && modalOpen ? {} : null),
};

/** Um elemento com o foco: a tag e os atributos. */
const element = (tagName: string, attributes: Record<string, string> = {}) => ({
  tagName,
  getAttribute: (name: string) => attributes[name] ?? null,
  hasAttribute: (name: string) => name in attributes,
  closest: () => null,
  blur: jest.fn(),
});

/** Os ouvintes da janela (o `online`/`offline` do `useOnline` no web). */
let windowListeners: { type: string; listener: () => void }[] = [];
const win = window as unknown as Record<string, unknown>;
const originalWindowAdd = win.addEventListener;
const originalWindowRemove = win.removeEventListener;

/** Liga ou desliga a rede no web: `navigator.onLine` e o `online`/`offline` da janela. */
async function setOnline(online: boolean) {
  Object.defineProperty(globalThis.navigator, 'onLine', { value: online, configurable: true });
  const type = online ? 'online' : 'offline';
  await act(async () => {
    for (const entry of windowListeners.filter((item) => item.type === type)) entry.listener();
  });
}

/** Aperta uma tecla: entrega o `keydown` a cada handler registrado e devolve o evento. */
async function press(key: string, extra: Partial<KeyboardEvent> = {}) {
  const event = { key, preventDefault: jest.fn(), ...extra };
  await act(async () => {
    for (const listener of [...listeners]) listener(event as unknown as KeyboardEvent);
  });
  return event;
}

const os = Platform.OS;
const original = Dimensions.get('window');
const hadDocument = 'document' in globalThis;
const originalDocument = (globalThis as { document?: unknown }).document;

function resize(width: number, height = 900) {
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

async function openPlayer(activities: StageActivity[]) {
  served = activities;
  await open('/player');
  await screen.findByText(`1 OF ${activities.length}`);
}

const choiceCard = (letter: string) => screen.getByTestId(`choice-${NICE}-1-${letter}`);
const checkEnabled = () => !screen.getByRole('button', { name: CHECK_LABEL }).props.accessibilityState?.disabled;

beforeEach(() => {
  queryClient.clear();
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  asWeb();
  resize(1280);
  listeners = [];
  windowListeners = [];
  win.addEventListener = (type: string, listener: () => void) => windowListeners.push({ type, listener });
  win.removeEventListener = (type: string, listener: () => void) => {
    windowListeners = windowListeners.filter((entry) => entry.type !== type || entry.listener !== listener);
  };
  focused = null;
  modalOpen = false;
  (globalThis as { document?: unknown }).document = fakeDocument;
  (useFonts as jest.Mock).mockReturnValue([true, null]);
  global.__resetNetwork();
  global.__resetSecureStore();
  global.__resetSqlite();
  global.__speech.reset();
  clearVisitorCache();
  resetMockStudents();
  resetMockStudentRecords();
  resetMockVisitorRecords();
  served = [NICE_CHOICE];
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  const warn = console.warn.bind(console);
  jest.spyOn(console, 'warn').mockImplementation((message?: unknown, ...rest: unknown[]) => {
    if (typeof message === 'string' && message.startsWith('[Layout children]')) return;
    warn(message, ...rest);
  });
});

afterEach(() => {
  win.addEventListener = originalWindowAdd;
  win.removeEventListener = originalWindowRemove;
  Platform.OS = os;
  Dimensions.set({ window: original, screen: original });
  if (hadDocument) (globalThis as { document?: unknown }).document = originalDocument;
  else delete (globalThis as { document?: unknown }).document;
  jest.restoreAllMocks();
});

afterAll(() => queryClient.clear());

describe('teclado no App web (7.3)', () => {
  it('Escolha: a letra marca a alternativa, Enter dá CHECK, Esc com a folha não faz nada e Enter dá CONTINUE', async () => {
    await openPlayer([NICE_CHOICE, YOUR_TURN]);
    expect(listeners).toHaveLength(1);
    // Sem resposta, CHECK desabilitado: o Enter não age e não tira o padrão da tecla.
    const idle = await press('Enter');
    expect(idle.preventDefault).not.toHaveBeenCalled();
    expect(screen.queryByTestId('feedback-sheet')).toBeNull();
    // B marca a segunda alternativa.
    const letter = await press('b');
    expect(letter.preventDefault).toHaveBeenCalled();
    expect(choiceCard('B').props.accessibilityState).toMatchObject({ selected: true });
    expect(checkEnabled()).toBe(true);
    // Item já respondido e sem o foco nele: com um só Item destravado, o "1" troca a resposta para a A.
    const answered = await press('1');
    expect(answered.preventDefault).toHaveBeenCalled();
    expect(choiceCard('A').props.accessibilityState).toMatchObject({ selected: true });
    expect(choiceCard('B').props.accessibilityState?.selected).not.toBe(true);
    // Enter: CHECK, uma vez.
    const check = await press('Enter');
    expect(check.preventDefault).toHaveBeenCalled();
    expect(await screen.findByTestId('feedback-sheet')).toBeTruthy();
    // Com a folha aberta, o topo e o conteúdo ficam fora do foco.
    expect(screen.getByTestId('player-top').props.inert).toBe(true);
    expect(screen.getByTestId('player-body').props.inert).toBe(true);
    // Esc com a folha de feedback aberta: nada (nem sai do player).
    const escape = await press('Escape');
    expect(escape.preventDefault).not.toHaveBeenCalled();
    expect(screen.getByTestId('feedback-sheet')).toBeTruthy();
    // Enter na folha: a primeira ação (CONTINUE).
    expect(screen.getByRole('button', { name: CONTINUE_SHEET })).toBeTruthy();
    await press('Enter');
    expect(await screen.findByText('2 OF 2')).toBeTruthy();
    expect(screen.getByTestId('player-top').props.inert).toBeUndefined();
  });

  it('número além das opções e Item travado: nada; o número escolhe no Item sem resposta', async () => {
    await openPlayer([NICE_CHOICE]);
    const options = (NICE_CHOICE as unknown as { items: { options: unknown[] }[] }).items[0]!.options.length;
    const beyond = await press(String(options + 1 > 4 ? 5 : options + 1));
    expect(beyond.preventDefault).not.toHaveBeenCalled();
    expect(checkEnabled()).toBe(false);
    await press('2');
    expect(choiceCard('B').props.accessibilityState).toMatchObject({ selected: true });
    // Depois do CHECK, o Item trava: a letra não muda nada.
    await press('Enter');
    await screen.findByTestId('feedback-sheet');
    const locked = await press('a');
    expect(locked.preventDefault).not.toHaveBeenCalled();
    expect(choiceCard('A').props.accessibilityState?.selected).not.toBe(true);
  });

  it('V/F: sem letras, fica fora dos números', async () => {
    const trueFalse = {
      ...NICE_CHOICE,
      variant: 'truefalse',
      items: [
        {
          itemKey: '1',
          question: 'Alex is a freshman at college.',
          options: [
            { optionKey: 'true', text: 'True' },
            { optionKey: 'false', text: 'False' },
          ],
        },
      ],
    } as unknown as StageActivity;
    await openPlayer([trueFalse]);
    for (const key of ['1', 'a', 'B']) {
      const event = await press(key);
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    expect(checkEnabled()).toBe(false);
  });

  it('clicar na alternativa (o foco fica no cartão) e Enter: CHECK, sem tocar o cartão de novo', async () => {
    await openPlayer([NICE_CHOICE]);
    expect(choiceCard('B').props.dataSet).toMatchObject({ keyPass: 'enter' });
    await fireEvent.press(choiceCard('B'));
    focused = element('DIV', { role: 'button', 'data-key-pass': 'enter' });
    // Espaço no cartão é dele (o navegador o ativa): a camada não age.
    const space = await press(' ');
    expect(space.preventDefault).not.toHaveBeenCalled();
    const enter = await press('Enter', { stopPropagation: jest.fn() } as Partial<KeyboardEvent>);
    expect(enter.preventDefault).toHaveBeenCalled();
    expect((enter as unknown as { stopPropagation: jest.Mock }).stopPropagation).toHaveBeenCalled();
    expect(await screen.findByTestId('feedback-sheet')).toBeTruthy();
  });

  it('Escolha com vários Itens, sem foco: depois de responder o Item 1, o número marca o Item 2', async () => {
    await openPlayer([GREETING_CHOICE]);
    const card = (item: number, letter: string) =>
      screen.getByTestId(`choice-${GREETING_CHOICE.activityKey}-${item}-${letter}`);
    await press('a');
    expect(card(1, 'A').props.accessibilityState).toMatchObject({ selected: true });
    await press('2');
    expect(card(2, 'B').props.accessibilityState).toMatchObject({ selected: true });
    expect(card(1, 'A').props.accessibilityState).toMatchObject({ selected: true });
    expect(checkEnabled()).toBe(false);
  });

  it('sem rede, com o CHECK pronto: o Enter não age', async () => {
    await openPlayer([NICE_CHOICE]);
    await press('a');
    expect(checkEnabled()).toBe(true);
    await setOnline(false);
    const enter = await press('Enter');
    expect(enter.preventDefault).not.toHaveBeenCalled();
    expect(screen.queryByTestId('feedback-sheet')).toBeNull();
    await setOnline(true);
  });

  it('Ctrl+Enter, Cmd+1, composição (IME) e tecla segurada: nada', async () => {
    await openPlayer([NICE_CHOICE]);
    await press('1', { metaKey: true });
    await press('a', { isComposing: true });
    await press('a', { keyCode: 229 } as Partial<KeyboardEvent>);
    expect(checkEnabled()).toBe(false);
    await press('a');
    await press('Enter', { ctrlKey: true });
    await press('Enter', { repeat: true });
    expect(screen.queryByTestId('feedback-sheet')).toBeNull();
  });

  it('Enter e Espaço com o foco num botão: nada (o navegador já ativa o botão)', async () => {
    await openPlayer([NICE_CHOICE]);
    await press('a');
    focused = element('DIV', { role: 'button' });
    const enter = await press('Enter');
    expect(enter.preventDefault).not.toHaveBeenCalled();
    expect(screen.queryByTestId('feedback-sheet')).toBeNull();
  });

  it('Esc sem folha: igual ao ✕, sai do player', async () => {
    await openPlayer([NICE_CHOICE]);
    const escape = await press('Escape');
    expect(escape.preventDefault).toHaveBeenCalled();
    expect(await screen.findByText(WELCOME_TITLE)).toBeTruthy();
    expect(screen.queryByTestId('player-frame')).toBeNull();
    expect(listeners).toHaveLength(0);
  });

  it('Esc e as outras teclas com um modal aberto (Expressão Útil, aviso): a camada não age; o Modal fecha', async () => {
    await openPlayer([NICE_CHOICE]);
    modalOpen = true;
    for (const key of ['Escape', 'a', 'Enter', ' ']) {
      const event = await press(key);
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    expect(screen.getByTestId('player-frame')).toBeTruthy();
    expect(checkEnabled()).toBe(false);
  });

  it('Fala: Espaço sem o aviso visto abre o aviso; visto, liga e de novo desliga, com a dica "or press Space"', async () => {
    await openPlayer([YOUR_TURN]);
    expect(within(screen.getByTestId('speech-keys')).getByTestId('kbd-space')).toBeTruthy();
    expect(screen.getByTestId('speech-keys')).toHaveTextContent(`${MIC_KEY_HINT}Space`);
    const space = await press(' ');
    expect(space.preventDefault).toHaveBeenCalled();
    expect(await screen.findByTestId('speech-privacy')).toBeTruthy();
  });

  it("Fala: Enter com o rodapé secundário (`ghost`, I CAN'T SPEAK RIGHT NOW) não age", async () => {
    await openPlayer([YOUR_TURN]);
    expect(within(screen.getByTestId('player-footer')).getByRole('button', { name: SKIP_LABEL })).toBeTruthy();
    const enter = await press('Enter');
    expect(enter.preventDefault).not.toHaveBeenCalled();
    expect(screen.getByText('1 OF 1')).toBeTruthy();
  });

  it('Fala com o microfone indisponível: Espaço não age e sem a dica "or press Space"', async () => {
    global.__speech.set({ available: false });
    await openPlayer([YOUR_TURN]);
    await waitFor(() => expect(screen.queryByTestId('speech-keys')).toBeNull());
    const space = await press(' ');
    expect(space.preventDefault).not.toHaveBeenCalled();
    expect(global.__speech.module.start).not.toHaveBeenCalled();
  });

  it('Fala com o foco no microfone: o Espaço é do botão, a camada não age (sem ligar duas vezes)', async () => {
    await visitorStore.markSeen(PRIVACY_SEEN_KEY);
    await openPlayer([YOUR_TURN]);
    await waitFor(() => expect(screen.getByRole('button', { name: MIC_LABEL })).toBeTruthy());
    focused = element('DIV', { role: 'button' });
    const space = await press(' ');
    expect(space.preventDefault).not.toHaveBeenCalled();
    expect(global.__speech.module.start).not.toHaveBeenCalled();
  });

  it('Fala com o aviso visto: Espaço liga e desliga o microfone (o mesmo toque); num campo, nada', async () => {
    await visitorStore.markSeen(PRIVACY_SEEN_KEY);
    await openPlayer([YOUR_TURN]);
    await waitFor(() => expect(screen.getByRole('button', { name: MIC_LABEL })).toBeTruthy());
    focused = element('INPUT');
    await press(' ');
    expect(global.__speech.module.start).not.toHaveBeenCalled();
    focused = null;
    await press(' ');
    expect(global.__speech.module.start).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: MIC_STOP_LABEL })).toBeTruthy();
    await press(' ');
    expect(global.__speech.module.stop).toHaveBeenCalled();
  });

  it('Diálogo: o campo do nome envia sozinho no Enter e a camada não age nele (um disparo só); Esc só tira o foco', async () => {
    await openPlayer([NAME_DIALOGUE, NICE_CHOICE]);
    const field = await screen.findByLabelText(NAME_LABEL);
    expect(field.props.onSubmitEditing).toEqual(expect.any(Function));
    expect(field.props.dataSet).toEqual({ keySubmit: 'self' });
    const name = element('INPUT', { type: 'text', 'data-key-submit': 'self' });
    focused = name;
    await fireEvent.changeText(field, 'Ana');
    // O Enter do campo é dele: a camada não age nem tira o padrão da tecla.
    const enter = await press('Enter');
    expect(enter.preventDefault).not.toHaveBeenCalled();
    expect(screen.getByText('1 OF 2')).toBeTruthy();
    // Esc no campo: tira o foco, sem fechar o player; o nome digitado fica.
    const escape = await press('Escape');
    expect(escape.preventDefault).toHaveBeenCalled();
    expect(name.blur).toHaveBeenCalled();
    expect(screen.getByTestId('player-frame')).toBeTruthy();
    expect(screen.getByLabelText(NAME_LABEL).props.value).toBe('Ana');
    // O envio do próprio campo (o Enter que chegou a ele): CONTINUE.
    await fireEvent(screen.getByLabelText(NAME_LABEL), 'submitEditing');
    expect(await screen.findByText('2 OF 2')).toBeTruthy();
  });

  it('dicas no rodapé do player no computador: "[Esc] closes · [Enter] continues after the feedback"', async () => {
    await openPlayer([NICE_CHOICE]);
    const keys = screen.getByTestId('player-keys');
    expect(within(screen.getByTestId('player-footer')).getByTestId('player-keys')).toBeTruthy();
    expect(within(keys).getByTestId('kbd-esc')).toBeTruthy();
    expect(within(keys).getByTestId('kbd-enter')).toBeTruthy();
    expect(keys).toHaveTextContent(`Esc${FOOTER_KEYS_CLOSE}Enter${FOOTER_KEYS_CONTINUE}`);
  });

  it('abaixo de 960 px: sem dicas, e os atalhos seguem valendo no web', async () => {
    resize(800);
    await openPlayer([YOUR_TURN]);
    expect(screen.queryByTestId('player-keys')).toBeNull();
    expect(screen.queryByTestId('speech-keys')).toBeNull();
    expect(screen.queryByTestId('kbd-enter')).toBeNull();
    expect(listeners).toHaveLength(1);
  });

  it('Android: nenhum atalho e nenhuma dica', async () => {
    Platform.OS = 'android';
    await openPlayer([NICE_CHOICE]);
    expect(listeners).toHaveLength(0);
    expect(screen.queryByTestId('player-keys')).toBeNull();
    expect(screen.getByTestId('player-top').props.inert).toBeUndefined();
  });

  it('tela inicial no computador: a dica KEYBOARD na lateral e Enter abre o START; Tab: lateral antes do conteúdo', async () => {
    const student = await mockAccount();
    queryClient.setQueryData(STUDENT_QUERY_KEY, student);
    await open('/app');
    expect(await screen.findByRole('button', { name: DASHBOARD_START })).toBeTruthy();
    const nav = screen.getByTestId('student-nav');
    const hint = within(nav).getByTestId('student-nav-keys');
    expect(within(hint).getByTestId('kbd-enter')).toBeTruthy();
    expect(hint).toHaveTextContent(`KEYBOARD${NAV_KEYS_BEFORE}Enter${NAV_KEYS_AFTER}`);
    // A ordem do documento (a do Tab): a navegação lateral, depois o conteúdo.
    const shell = screen.getByTestId('student-shell');
    expect(shell.children.map((child) => (child as { props: { testID?: string } }).props.testID)).toEqual([
      'student-nav',
      'student-shell-content',
    ]);
    // Enter com o foco num controle: nada; fora dele, o START.
    focused = element('A', { href: '/badges' });
    await press('Enter');
    expect(screen.queryByTestId('player-frame')).toBeNull();
    focused = null;
    const enter = await press('Enter');
    expect(enter.preventDefault).toHaveBeenCalled();
    expect(await screen.findByTestId('player-frame')).toBeTruthy();
  });

  it('tela inicial no computador sem rede: sem a dica KEYBOARD e o Enter não age', async () => {
    Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true });
    const student = await mockAccount();
    queryClient.setQueryData(STUDENT_QUERY_KEY, student);
    await open('/app');
    expect(await screen.findByTestId('student-nav')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('dashboard-loading')).toBeNull());
    expect(screen.queryByTestId('student-nav-keys')).toBeNull();
    const enter = await press('Enter');
    expect(enter.preventDefault).not.toHaveBeenCalled();
    expect(screen.queryByTestId('player-frame')).toBeNull();
  });

  it('a prévia do Painel (moldura sem `keyboard`): sem `inert` e sem a dica do rodapé', async () => {
    function Preview() {
      const desktop = useDesktopLayout();
      return (
        <SafeAreaProvider initialMetrics={METRICS}>
          <PlayerFrame
            stageNumber={1}
            stageTitle="Meet & Greet"
            position={1}
            total={2}
            online
            footer={{ label: 'CHECK', onPress: () => {} }}
            sheet={{ tone: 'correct', actions: [] }}
            contentKey="a-1"
            desktop={desktop}
          >
            <Text>exercise</Text>
          </PlayerFrame>
        </SafeAreaProvider>
      );
    }
    await render(<Preview />);
    expect(rtl.getByTestId('player-top').props.inert).toBeUndefined();
    expect(rtl.getByTestId('player-body').props.inert).toBeUndefined();
    expect(rtl.queryByTestId('player-keys')).toBeNull();
  });

  it('tela inicial abaixo de 960 px: sem a dica e sem atalho', async () => {
    resize(800);
    const student = await mockAccount();
    queryClient.setQueryData(STUDENT_QUERY_KEY, student);
    await open('/app');
    expect(await screen.findByRole('button', { name: DASHBOARD_START })).toBeTruthy();
    expect(screen.queryByTestId('student-nav-keys')).toBeNull();
    expect(listeners).toHaveLength(0);
  });
});
