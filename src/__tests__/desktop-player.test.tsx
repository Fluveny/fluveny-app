// Matriz da 7.2 (player no computador): uma linha por teste. O layout de
// computador liga no web com a janela a partir de 960 px (`useDesktopLayout`);
// a janela é trocada pelo `Dimensions.set`, que avisa o `useWindowDimensions`
// como um redimensionamento de verdade. O Jest não mede layout: os testes
// conferem a árvore, os estilos e a ordem; as medidas foram vistas no navegador.
import { render, screen as rtl } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Dimensions,
  Platform,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { queryClient, RootLayout } from '../../app/_layout';
import Root from '../../app/(public)/app';
import StageTwoInvite from '../../app/(student)/convite';
import Survey from '../../app/(student)/pesquisa';
import Player from '../../app/(student)/player';
import { mockResponse } from '../api/mocks/handlers';
import {
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_SPEECH_COFFEE,
  mockRoutes,
  resetMockStudentRecords,
  resetMockStudents,
  resetMockVisitorRecords,
} from '../api/mocks/routes';
import { STUDENT_QUERY_KEY } from '../auth/student';
import { desktopPose, PlayerFrame, positionLine } from '../player/PlayerFrame';
import { useDesktopScene } from '../player/desktopScene';
import type { FooterAction, SheetSpec } from '../player/registry';
import { StageSummary } from '../player/StageSummary';
import { UnitDone } from '../player/UnitDone';
import { CHECK_LABEL, CONTINUE_LABEL as CONTINUE_SHEET } from '../player/useEvaluation';
import { NAME_LABEL } from '../player/types/DialogueActivity';
import { mockAccount } from '../testing/accountHarness';
import { EXPRESSION_CLOSE_LABEL, useDesktopLayout } from '../ui';
import { color, layout, rounded } from '../ui/tokens';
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

/** O Estágio 1 do mock; cada teste escolhe as Atividades que a API serve. */
const MOCK_STAGE = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data;
type StageActivity = (typeof MOCK_STAGE.activities)[number];
const STAGE_PATH = `/api/v1/units/unit-1/stages/${MOCK_STAGE.stageKey}`;
/** A Escolha com o trecho "Nice to meet you" (Expressão Útil); a A é a certa. */
const NICE_CHOICE = MOCK_STAGE.activities.find((activity) => activity.activityKey === 'nice-to-meet-you-choice')!;
/** O Diálogo do mock (a mesma chave, que o mock deixa concluir), agora no café. */
const CAFE_DIALOGUE = {
  activityKey: 'meet-alex-dialogue',
  type: 'dialogue',
  title: 'At the café',
  scene: 'cafe',
  lines: [
    { lineKey: 'hi', speaker: 'Alex', text: 'Hi! This is my favourite café.' },
    { lineKey: 'ask-name', speaker: 'Alex', text: "What's your name?", ask: 'name' },
    { lineKey: 'nice', speaker: 'Alex', text: 'Nice to meet you, {name}!' },
  ],
} as unknown as StageActivity;

/** A Fala do Estágio 1, sem `listener`: Alex ouve. */
const YOUR_TURN = MOCK_STAGE.activities.find((activity) => activity.type === 'speech')!;

let served: StageActivity[] = [NICE_CHOICE];
/** Troca a resposta de uma rota (`MÉTODO caminho`) por um teste. */
let override: Partial<Record<string, () => Response>> = {};

function apiResponds() {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = new URL(url).pathname;
    const forced = override[`${method} ${path}`];
    if (forced) return forced();
    if (path === '/api/v1/meta') return json({ data: { minAppVersion: '0.0.0', activityTypes: [] } });
    if (method === 'GET' && path === STAGE_PATH) return json({ data: { ...MOCK_STAGE, activities: served } });
    const template = routeOf(path);
    const resolve = template ? mocks[template]?.[method.toLowerCase()] : undefined;
    if (!template || !resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${template}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
}

const routes = {
  _layout: RootLayout,
  '(public)/app': Root,
  '(student)/player': Player,
  '(student)/convite': StageTwoInvite,
  '(student)/pesquisa': Survey,
};

const open = (initialUrl: string) => renderRouter(routes, { initialUrl });

const os = Platform.OS;
const original = Dimensions.get('window');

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

const flat = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID, { includeHiddenElements: true }).props.style);
const hidden = { includeHiddenElements: true } as const;
const scene = () => within(screen.getByTestId('player-scene', hidden));
const panel = () => within(screen.getByTestId('player-panel'));

/** Os `testID` da árvore, na ordem do documento (a ordem do leitor). */
function documentOrder(): string[] {
  const ids: string[] = [];
  const walk = (node: { props: Record<string, unknown>; children: unknown[] }) => {
    if (typeof node.props.testID === 'string') ids.push(node.props.testID);
    for (const child of node.children) if (typeof child === 'object' && child) walk(child as typeof node);
  };
  walk(screen.getByTestId('player-frame') as unknown as Parameters<typeof walk>[0]);
  return ids;
}

/** O player do Visitante no computador, na primeira Atividade. */
async function openPlayer(activities: StageActivity[]) {
  served = activities;
  await open('/player');
  await screen.findByText(`1 OF ${activities.length}`);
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
  global.__speech.reset();
  clearVisitorCache();
  resetMockStudents();
  resetMockStudentRecords();
  resetMockVisitorRecords();
  served = [NICE_CHOICE];
  override = {};
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  // Só o aviso conhecido do expo-router: o teste registra parte das rotas do `_layout`.
  const warn = console.warn.bind(console);
  jest.spyOn(console, 'warn').mockImplementation((message?: unknown, ...rest: unknown[]) => {
    if (typeof message === 'string' && message.startsWith('[Layout children]')) return;
    warn(message, ...rest);
  });
});

afterEach(() => {
  Platform.OS = os;
  Dimensions.set({ window: original, screen: original });
  jest.restoreAllMocks();
});

afterAll(() => queryClient.clear());

describe('player no computador (7.2)', () => {
  it('escolha no computador: topo de largura total, a cena com Alex listen à esquerda e o painel de 460 com CHECK', async () => {
    await openPlayer([NICE_CHOICE]);
    // Largura total, sem a navegação lateral.
    expect(StyleSheet.flatten(screen.getByTestId('column').props.style).maxWidth).toBe('100%');
    expect(screen.queryByTestId('student-nav')).toBeNull();
    // O topo: faixa branca com borda embaixo.
    const top = flat('player-top');
    expect(top.backgroundColor).toBe(color.surface);
    expect(top.borderBottomWidth).toBeGreaterThan(0);
    // A cena: o quarto (a Escolha não tem cena) com Alex ouvindo, fora do leitor.
    expect(screen.queryByTestId('player-scene')).toBeNull();
    const side = screen.getByTestId('player-scene', hidden);
    expect(side.props['aria-hidden']).toBe(true);
    expect(side.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(scene().getByTestId('room', hidden)).toBeTruthy();
    expect(scene().getByTestId('alex-listen', hidden)).toBeTruthy();
    // A cena tem a altura da linha, sem piso: termina junto do painel.
    expect(StyleSheet.flatten(scene().getByTestId('player-scene-frame', hidden).props.style).minHeight).toBeUndefined();
    // O painel: 460, cantos `xl`, com o exercício e o CHECK dentro.
    const box = flat('player-panel');
    expect(box.width).toBe(layout.playerPanel);
    expect(box.borderRadius).toBe(rounded.xl);
    expect(panel().getByTestId('choice-activity')).toBeTruthy();
    expect(panel().getByRole('button', { name: CHECK_LABEL })).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId('player-content').props.contentContainerStyle).padding).toBe(
      layout.playerPanelPadding,
    );
  });

  it('ordem do leitor: topo, linha de posição e painel; a cena fica fora', async () => {
    await openPlayer([NICE_CHOICE]);
    const order = documentOrder();
    expect(order.indexOf('player-top')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('player-top')).toBeLessThan(order.indexOf('player-panel'));
    expect(order.indexOf('player-scene')).toBeLessThan(order.indexOf('player-panel'));
    // A linha de posição fica entre o topo e o painel.
    expect(order.indexOf('player-position')).toBeGreaterThan(order.indexOf('player-top'));
    expect(order.indexOf('player-position')).toBeLessThan(order.indexOf('player-panel'));
    expect(within(screen.getByTestId('player-position')).getByText(positionLine(1, 1))).toBeTruthy();
    // A cena e Alex não são achados sem os ocultos.
    expect(screen.queryByTestId('alex-listen')).toBeNull();
  });

  it('acerto: a folha de feedback dentro do painel e Alex da cena em cheer; a folha sem Alex nem bordas laterais', async () => {
    await openPlayer([NICE_CHOICE]);
    await fireEvent.press(screen.getByTestId(`choice-${NICE_CHOICE.activityKey}-1-A`));
    await fireEvent.press(screen.getByRole('button', { name: CHECK_LABEL }));
    const sheet = await panel().findByTestId('feedback-sheet');
    expect(scene().getByTestId('alex-cheer', hidden)).toBeTruthy();
    expect(scene().queryByTestId('alex-listen', hidden)).toBeNull();
    // Um Alex só: o da cena. A folha usa a borda do painel.
    expect(within(sheet).queryByTestId('alex-cheer', hidden)).toBeNull();
    expect(StyleSheet.flatten(sheet.props.style)).toMatchObject({ borderLeftWidth: 0, borderRightWidth: 0 });
  });

  it('janela baixa (1366×640): a linha fica com a altura que sobra, a cena sem piso e o rodapé no painel', async () => {
    resize(1366, 640);
    await openPlayer([NICE_CHOICE]);
    expect(flat('player-keyboard')).toMatchObject({ flex: 1, minHeight: 0, flexDirection: 'row' });
    expect(flat('player-scene-frame').minHeight).toBeUndefined();
    expect(panel().getByTestId('player-footer')).toBeTruthy();
    expect(panel().getByRole('button', { name: CHECK_LABEL })).toBeTruthy();
  });

  it('topo alinhado ao corpo: o mesmo limite e o mesmo recuo lateral', async () => {
    await openPlayer([NICE_CHOICE]);
    const inner = screen.getByTestId('player-top').children[0] as unknown as { props: { style: StyleProp<ViewStyle> } };
    const top = StyleSheet.flatten(inner.props.style);
    const body = flat('player-keyboard');
    expect(top?.maxWidth).toBe(body.maxWidth);
    expect(top?.paddingHorizontal).toBe(body.paddingHorizontal);
    expect(body.maxWidth).toBe(layout.playerContentMax + 2 * layout.desktopMarginX);
  });

  it('falha ao ler o Estágio: o topo na faixa e o TRY AGAIN na largura do painel', async () => {
    override[`GET ${STAGE_PATH}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await open('/player');
    // O `retry: 1` do cliente tenta de novo antes de mostrar a falha.
    expect(await screen.findByRole('button', { name: 'TRY AGAIN' }, { timeout: 5000 })).toBeTruthy();
    expect(flat('player-top').borderBottomWidth).toBeGreaterThan(0);
    expect(flat('player-message-footer').maxWidth).toBe(layout.playerPanel);
    expect(flat('player-footer').paddingHorizontal).toBe(layout.playerPanelPadding);
  });

  it('Diálogo e depois Escolha: a Escolha segue no café, com Alex listen e sem wave', async () => {
    await openPlayer([CAFE_DIALOGUE, NICE_CHOICE]);
    await fireEvent.changeText(screen.getByLabelText(NAME_LABEL), 'Ana');
    await fireEvent.press(screen.getByRole('button', { name: 'CONTINUE' }));
    await panel().findByText('Nice to meet you, Ana!');
    await fireEvent.press(screen.getByRole('button', { name: 'CONTINUE' }));
    expect(await screen.findByText('2 OF 2')).toBeTruthy();
    expect(scene().getByTestId('cafe', hidden)).toBeTruthy();
    expect(scene().getByTestId('alex-listen', hidden)).toBeTruthy();
    expect(scene().queryByTestId('alex-wave', hidden)).toBeNull();
  });

  it('fala sem listener: a cena com Alex listen; o aviso de privacidade é o diálogo central', async () => {
    await openPlayer([YOUR_TURN]);
    expect(scene().getByTestId('alex-listen', hidden)).toBeTruthy();
    expect(panel().getByTestId('speech-target')).toBeTruthy();
    expect(panel().getByTestId('mic')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('mic'));
    expect(await screen.findByTestId('speech-privacy')).toBeTruthy();
    expect(flat('speech-privacy').maxWidth).toBe(layout.dialogMax);
    expect(flat('speech-privacy-root').justifyContent).toBe('center');
  });

  it('Aluno com conta abre o player: sem a navegação lateral, com a cena e o painel', async () => {
    const student = await mockAccount();
    queryClient.setQueryData(STUDENT_QUERY_KEY, student);
    await openPlayer([NICE_CHOICE]);
    expect(screen.queryByTestId('student-nav')).toBeNull();
    expect(screen.getByTestId('player-scene', hidden)).toBeTruthy();
    expect(panel().getByRole('button', { name: CHECK_LABEL })).toBeTruthy();
  });

  it('erro: Alex segue ouvindo, nunca triste', async () => {
    await openPlayer([NICE_CHOICE]);
    await fireEvent.press(screen.getByTestId(`choice-${NICE_CHOICE.activityKey}-1-B`));
    await fireEvent.press(screen.getByRole('button', { name: CHECK_LABEL }));
    expect(await panel().findByTestId('feedback-sheet')).toBeTruthy();
    expect(scene().getByTestId('alex-listen', hidden)).toBeTruthy();
  });

  it('expressão útil: diálogo central até 480 sobre o scrim, sem a alça; com a folha de feedback aberta, nada abre', async () => {
    await openPlayer([NICE_CHOICE]);
    await fireEvent.press(screen.getByTestId('expression-nice-to-meet-you'));
    const dialog = flat('expression-sheet');
    expect(dialog.maxWidth).toBe(layout.dialogMax);
    expect(dialog.borderBottomLeftRadius).toBe(rounded.xl);
    expect(dialog.borderTopLeftRadius).toBe(rounded.xl);
    expect(flat('expression-sheet-root').justifyContent).toBe('center');
    expect(flat('expression-sheet-root').backgroundColor).toBe(color.scrim);
    await fireEvent.press(screen.getByRole('button', { name: EXPRESSION_CLOSE_LABEL }));
    expect(screen.queryByTestId('expression-sheet')).toBeNull();

    // Nunca duas folhas: com o feedback aberto, o termo não responde.
    await fireEvent.press(screen.getByTestId(`choice-${NICE_CHOICE.activityKey}-1-A`));
    await fireEvent.press(screen.getByRole('button', { name: CHECK_LABEL }));
    expect(await screen.findByTestId('feedback-sheet')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('expression-nice-to-meet-you'));
    expect(screen.queryByTestId('expression-sheet')).toBeNull();
  });

  it('diálogo: a cena do café com Alex wave à esquerda; as falas e a pergunta no painel', async () => {
    await openPlayer([CAFE_DIALOGUE]);
    expect(scene().getByTestId('cafe', hidden)).toBeTruthy();
    expect(scene().getByTestId('alex-wave', hidden)).toBeTruthy();
    expect(screen.queryByTestId('dialogue-scene', hidden)).toBeNull();
    const lines = panel().getByTestId('dialogue-lines');
    expect(lines.props.accessibilityLiveRegion).toBe('polite');
    expect(within(lines).getByTestId('dialogue-line-hi')).toBeTruthy();
    expect(within(lines).getByTestId('dialogue-line-ask-name')).toBeTruthy();
    expect(panel().getByLabelText(NAME_LABEL)).toBeTruthy();
    expect(panel().getByRole('button', { name: 'CONTINUE' })).toBeTruthy();
  });

  it('fala com listener: a cena sem Alex; a frase-alvo e o microfone no painel', async () => {
    await openPlayer([MOCK_SPEECH_COFFEE as unknown as StageActivity]);
    expect(scene().getByTestId('room', hidden)).toBeTruthy();
    expect(scene().queryByTestId(/^alex-/, hidden)).toBeNull();
    expect(screen.queryByTestId('speech-scene', hidden)).toBeNull();
    expect(panel().getByTestId('speech-target')).toBeTruthy();
    expect(panel().getByTestId('speech-listener')).toBeTruthy();
    expect(panel().getByTestId('mic')).toBeTruthy();
  });

  it('redimensionar 1280 → 800 no meio do Diálogo: o layout de celular sem recarregar; falas e nome digitado ficam', async () => {
    await openPlayer([CAFE_DIALOGUE]);
    await fireEvent.changeText(screen.getByLabelText(NAME_LABEL), 'Ana');
    const field = screen.getByLabelText(NAME_LABEL);

    await act(async () => resize(800));
    expect(screen.queryByTestId('player-scene', hidden)).toBeNull();
    const mobileScene = screen.getByTestId('dialogue-scene');
    expect(within(mobileScene).getByTestId('dialogue-line-hi')).toBeTruthy();
    expect(within(mobileScene).getByTestId('dialogue-line-ask-name')).toBeTruthy();
    // O campo é o mesmo (não remontou) e guarda o nome.
    expect(screen.getByLabelText(NAME_LABEL)).toBe(field);
    expect(screen.getByLabelText(NAME_LABEL).props.value).toBe('Ana');
    expect(StyleSheet.flatten(screen.getByTestId('column').props.style).maxWidth).toBe(layout.columnMax);

    // De volta ao computador, a mesma resposta; CONTINUE segue a sequência.
    await act(async () => resize(1280));
    expect(scene().getByTestId('cafe', hidden)).toBeTruthy();
    expect(screen.getByLabelText(NAME_LABEL).props.value).toBe('Ana');
    await fireEvent.press(screen.getByRole('button', { name: 'CONTINUE' }));
    expect(await panel().findByText('Nice to meet you, Ana!')).toBeTruthy();
  });

  it('fim do Estágio: o Resumo num cartão central de até 560, com Alex cheer', async () => {
    await openPlayer([NICE_CHOICE]);
    await fireEvent.press(screen.getByTestId(`choice-${NICE_CHOICE.activityKey}-1-A`));
    await fireEvent.press(screen.getByRole('button', { name: CHECK_LABEL }));
    await fireEvent.press(await screen.findByRole('button', { name: CONTINUE_SHEET }));
    const card = await screen.findByTestId('end-card');
    expect(within(card).getByTestId('stage-summary')).toBeTruthy();
    const style = StyleSheet.flatten(card.props.style);
    expect(style.maxWidth).toBe(layout.endCardMax);
    expect(style.borderRadius).toBe(rounded.xl);
    expect(flat('end-card-page').backgroundColor).toBe(color.canvas);
    // O Resumo já tem Alex: o cartão não põe outro.
    expect(within(card).getByTestId('alex-cheer')).toBeTruthy();
    expect(screen.queryByTestId('end-card-alex', hidden)).toBeNull();
    expect(screen.queryByTestId('player-scene', hidden)).toBeNull();
  });

  it('convite: no cartão central, com o Alex do convite', async () => {
    for (const activity of MOCK_STAGE.activities) {
      await visitorStore.recordProgress({ activityKey: activity.activityKey, outcome: 'completed', xp: 10 });
    }
    served = MOCK_STAGE.activities;
    await open('/convite');
    const invite = await screen.findByTestId('stage-two-invite');
    const card = screen.getByTestId('end-card');
    expect(within(card).getByTestId('stage-two-invite')).toBe(invite);
    expect(StyleSheet.flatten(card.props.style).maxWidth).toBe(layout.endCardMax);
    expect(StyleSheet.flatten(screen.getByTestId('column').props.style).maxWidth).toBe('100%');
    expect(within(card).getByTestId('alex-cheer')).toBeTruthy();
  });

  it('pesquisa: o formulário no cartão central ganha Alex cheer, decorativo', async () => {
    const student = await mockAccount();
    queryClient.setQueryData(STUDENT_QUERY_KEY, student);
    await open('/pesquisa');
    const form = await screen.findByTestId('survey');
    const card = screen.getByTestId('end-card');
    expect(within(card).getByTestId('survey')).toBe(form);
    expect(StyleSheet.flatten(screen.getByTestId('column').props.style).maxWidth).toBe('100%');
    expect(screen.queryByTestId('end-card-alex')).toBeNull();
    const alex = screen.getByTestId('end-card-alex', hidden);
    expect(alex.props['aria-hidden']).toBe(true);
    expect(within(alex).getByTestId('alex-cheer', hidden)).toBeTruthy();
  });

  it('pesquisa já respondida: o agradecimento no cartão central, sem o Alex do cartão', async () => {
    const student = await mockAccount();
    queryClient.setQueryData(STUDENT_QUERY_KEY, student);
    override['GET /api/v1/students/me/survey'] = () => json({ data: { answered: true } });
    await open('/pesquisa');
    const thanks = await screen.findByTestId('survey-thanks');
    expect(within(screen.getByTestId('end-card')).getByTestId('survey-thanks')).toBe(thanks);
    expect(screen.queryByTestId('end-card-alex', hidden)).toBeNull();
  });

  it('abaixo de 960 px: o player como hoje, sem cena nem painel, e a Expressão na folha inferior', async () => {
    resize(800);
    await openPlayer([NICE_CHOICE]);
    expect(screen.queryByTestId('player-scene', hidden)).toBeNull();
    expect(flat('player-top')?.borderBottomWidth).toBeUndefined();
    expect(flat('player-panel')?.width).toBeUndefined();
    expect(StyleSheet.flatten(screen.getByTestId('column').props.style).maxWidth).toBe(layout.columnMax);
    await fireEvent.press(screen.getByTestId('expression-nice-to-meet-you'));
    expect(flat('expression-sheet').maxWidth).toBe(layout.columnMax);
    expect(flat('expression-sheet-root').justifyContent).toBe('flex-end');
  });
});

describe('telas de fim e moldura no computador, soltas (7.2)', () => {
  const METRICS = { frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

  it('conclusão da Unidade: cartão central azul até 560, com Alex cheer no topo', async () => {
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <UnitDone
          summary={{
            unitKey: 'unit-1',
            versionId: 'sha256:1',
            completedAt: '2026-12-03T12:00:00Z',
            xpAwarded: 120,
            skippedCount: 0,
            studyTimeMs: 60_000,
            media: {},
          }}
          name="Ana"
          onContinue={jest.fn()}
        />
      </SafeAreaProvider>,
    );
    const card = rtl.getByTestId('end-card');
    const style = StyleSheet.flatten(card.props.style);
    expect(style.maxWidth).toBe(layout.endCardMax);
    expect(style.backgroundColor).toBe(color.blue);
    expect(within(card).getByTestId('unit-done')).toBeTruthy();
    expect(within(rtl.getByTestId('end-card-alex', hidden)).getByTestId('alex-cheer', hidden)).toBeTruthy();
  });

  it('abaixo de 960 px, o Resumo: só os filhos, sem cartão nem Alex a mais', async () => {
    resize(800);
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <StageSummary
          stageNumber={1}
          stageTitle="Meet & Greet"
          completion={null}
          summary={{ xp: 10, resultPct: 100, minutes: 1, skipped: 0 }}
          online
          onClose={jest.fn()}
          onSignUp={jest.fn()}
        />
      </SafeAreaProvider>,
    );
    expect(StyleSheet.flatten(rtl.getByTestId('end-card').props.style).maxWidth).toBeUndefined();
    expect(rtl.queryByTestId('end-card-alex', hidden)).toBeNull();
  });

  /** Uma Atividade de teste que abre a folha pedida e diz (ou não) a cena. */
  function Probe({
    sheet,
    online = true,
    report,
  }: {
    sheet: SheetSpec | null;
    online?: boolean;
    report?: { scene: string; pose: 'listen' | null };
  }) {
    const desktop = useDesktopLayout();
    const [footer, setFooter] = useState<FooterAction | null>(null);
    useEffect(() => setFooter({ label: 'CHECK', onPress: () => {} }), []);
    return (
      <SafeAreaProvider initialMetrics={METRICS}>
        <PlayerFrame
          stageNumber={1}
          stageTitle="Meet & Greet"
          position={1}
          total={2}
          online={online}
          footer={footer}
          sheet={sheet}
          contentKey="a-1"
          desktop={desktop}
        >
          {report ? <Reporter report={report} /> : <Text>exercise</Text>}
        </PlayerFrame>
      </SafeAreaProvider>
    );
  }

  function Reporter({ report }: { report: { scene: string; pose: 'listen' | null } }) {
    const scene = useDesktopScene();
    useEffect(() => scene?.report(report), [scene, report]);
    return <Text>speaking</Text>;
  }

  it('sem rede: o rodapé de hoje, "NO CONNECTION", dentro do painel', async () => {
    await render(<Probe sheet={null} online={false} />);
    const box = within(rtl.getByTestId('player-panel'));
    expect(box.getByTestId('player-footer')).toBeTruthy();
    expect(box.getByTestId('player-action').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('a cena dita pela Atividade e Alex fora de cena: o Acerto não traz Alex de volta', async () => {
    const report = { scene: 'office', pose: null } as const;
    await render(<Probe sheet={{ tone: 'correct', actions: [] }} report={report} />);
    await waitFor(() => expect(rtl.getByTestId('office', hidden)).toBeTruthy());
    // A folha do Acerto tem o próprio Alex; a cena, nenhum.
    expect(within(rtl.getByTestId('player-scene', hidden)).queryByTestId(/^alex-/, hidden)).toBeNull();
  });

  it('desktopPose: cheer só no Acerto com Alex em cena; listen sem nada dito; nunca triste', () => {
    const correct = { tone: 'correct', actions: [] } as SheetSpec;
    const wrong = { tone: 'wrong', actions: [] } as SheetSpec;
    expect(desktopPose(null, null)).toBe('listen');
    expect(desktopPose(null, wrong)).toBe('listen');
    expect(desktopPose(null, correct)).toBe('cheer');
    expect(desktopPose({ scene: 'cafe', pose: 'wave' }, null)).toBe('wave');
    expect(desktopPose({ scene: 'cafe', pose: 'wave' }, correct)).toBe('cheer');
    expect(desktopPose({ scene: 'cafe', pose: null }, correct)).toBeNull();
  });
});
