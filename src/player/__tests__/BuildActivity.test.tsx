// Matriz da 3.5 (Build a Sentence no App): o Build a Sentence real dentro da
// moldura, com a API respondendo pelo corretor do mock.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mockResponse } from '../../api/mocks/handlers';
import { MOCK_BUILD, mockRoutes, resetMockVisitorRecords } from '../../api/mocks/routes';
import { EXPECTED_LABEL, FEEDBACK_TITLES } from '../../ui';
import { clearVisitorCache } from '../../visitor/useVisitor';
import { PlayerFrame } from '../PlayerFrame';
import { registry, type ActivityResult, type ActivityView, type FooterAction, type SheetSpec } from '../registry';
import { BUILD_MODE_TAG, BuildActivity, EMPTY_SENTENCE, leftOverNotice } from '../types/BuildActivity';
import { CHECK_LABEL, CONTINUE_LABEL, RETRY_LABEL, REVEAL_LABEL } from '../useEvaluation';

jest.mock('../../observability/sentry', () => {
  const actual = jest.requireActual('../../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const ATTEMPT = '/api/v1/visitor/attempts';

const bodies: Record<string, unknown>[] = [];

function api() {
  bodies.length = 0;
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    bodies.push(JSON.parse(String(init?.body)));
    const route = url.endsWith('/reveal') ? '/api/v1/visitor/attempts/reveal' : ATTEMPT;
    return mockResponse(mockRoutes[route].post, new Request(url, init));
  }) as jest.Mock;
}

function Harness({ activity, advance }: { activity: ActivityView; advance: jest.Mock }) {
  const [footer, setFooter] = useState<FooterAction | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <PlayerFrame
        stageNumber={3}
        stageTitle="Coffee Break"
        position={1}
        total={1}
        xp={0}
        online
        footer={footer}
        sheet={sheet}
        onClose={jest.fn()}
        contentKey={activity.activityKey}
      >
        <BuildActivity activity={activity} versionId="v1" setFooter={setFooter} setSheet={setSheet} advance={advance} />
      </PlayerFrame>
    </SafeAreaProvider>
  );
}

async function open(activity: ActivityView = MOCK_BUILD) {
  const advance = jest.fn<void, [ActivityResult?]>();
  const view = await render(<Harness activity={activity} advance={advance} />);
  await act(async () => {});
  return { advance, unmount: view.unmount };
}

const block = (key: string) => screen.getByTestId(`build-block-${key}`);
const placed = (key: string) => screen.getByTestId(`build-placed-${key}`);
const sentence = () => screen.queryAllByTestId(/^build-placed-/).map((el) => String(el.props.testID).slice(13));
const label = (el: { props: Record<string, unknown> }) => String(el.props.accessibilityLabel);
const button = (name: string) => screen.getByRole('button', { name });

async function tap(...keys: string[]) {
  for (const key of keys) await fireEvent.press(block(key));
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  global.__resetSqlite();
  clearVisitorCache();
  resetMockVisitorRecords();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  api();
});

afterEach(() => jest.restoreAllMocks());

describe('leftOverNotice', () => {
  it('um a dez por extenso; acima, o número; zero não avisa', () => {
    expect(leftOverNotice(0)).toBeNull();
    expect(leftOverNotice(1)).toBe('Heads up: one word is left over.');
    expect(leftOverNotice(2)).toBe('Heads up: two words are left over.');
    expect(leftOverNotice(10)).toBe('Heads up: ten words are left over.');
    expect(leftOverNotice(11)).toBe('Heads up: 11 words are left over.');
  });
});

describe('Build a Sentence', () => {
  it('o registro liga o build ao Build a Sentence', () => {
    expect(registry.build).toBe(BuildActivity);
  });

  it('BUILD A SENTENCE, título, prompt, a frase vazia, o aviso e o banco; CHECK desabilitado', async () => {
    await open();
    expect(screen.getByLabelText(BUILD_MODE_TAG)).toBeTruthy();
    expect(screen.getByText(MOCK_BUILD.title as string)).toBeTruthy();
    expect(screen.getByText(MOCK_BUILD.prompt as string)).toBeTruthy();
    expect(screen.getByText(EMPTY_SENTENCE)).toBeTruthy();
    expect(screen.getByText('Heads up: two words are left over.')).toBeTruthy();
    for (const entry of MOCK_BUILD.blocks) {
      expect(block(entry.blockKey)).toBeEnabled();
      expect(label(block(entry.blockKey))).toBe(`${entry.text as string}, add to the sentence`);
    }
    expect(screen.getAllByRole('button', { name: /, add to the sentence$/ })).toHaveLength(6);
    expect(button(CHECK_LABEL)).toBeDisabled();
  });

  it('sem blocos sobrando, sem aviso', async () => {
    await open({ ...MOCK_BUILD, leftOver: 0 });
    expect(screen.queryByTestId('build-left-over')).toBeNull();
  });

  it('o banco aparece embaralhado, e a ordem é estável', async () => {
    const view = await open();
    const order = () => screen.getAllByTestId(/^build-block-/).map((el) => String(el.props.testID).slice(12));
    const first = order();
    expect(first).not.toEqual(MOCK_BUILD.blocks.map((entry) => entry.blockKey));
    expect([...first].sort()).toEqual(MOCK_BUILD.blocks.map((entry) => entry.blockKey).sort());
    await act(async () => view.unmount());
    await open();
    expect(order()).toEqual(first);
  });

  it('tocar no banco põe o bloco no fim da frase; tocar na frase o devolve', async () => {
    await open();
    await tap('i');
    expect(button(CHECK_LABEL)).toBeEnabled();
    await tap('dont', 'cake');
    expect(sentence()).toEqual(['i', 'dont', 'cake']);
    expect(label(placed('dont'))).toBe("Word 2: don't, tap to remove");
    expect(placed('dont').props.accessibilityState).toMatchObject({ selected: true });
    expect(label(block('dont'))).toBe("don't, used");
    expect(block('dont')).toBeDisabled();
    expect(screen.queryByText(EMPTY_SENTENCE)).toBeNull();

    await fireEvent.press(placed('dont'));
    expect(sentence()).toEqual(['i', 'cake']);
    expect(label(placed('cake'))).toBe('Word 2: cake, tap to remove');
    expect(block('dont')).toBeEnabled();
    await tap('dont');
    expect(sentence()).toEqual(['i', 'cake', 'dont']);

    for (const key of ['i', 'cake', 'dont']) await fireEvent.press(placed(key));
    expect(screen.getByText(EMPTY_SENTENCE)).toBeTruthy();
    expect(button(CHECK_LABEL)).toBeDisabled();
  });

  it('acerto: "Nice job!", +8 XP, os blockKey na Tentativa; a frase trava certa; CONTINUE grava xp 8', async () => {
    const { advance } = await open();
    await tap('i', 'dont', 'like', 'cake');
    await fireEvent.press(button(CHECK_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.correct)).toBeTruthy();
    expect(screen.getByLabelText('+8 XP')).toBeTruthy();
    expect(bodies[0]).toMatchObject({
      activityKey: MOCK_BUILD.activityKey,
      type: 'build',
      answer: { type: 'build', blocks: ['i', 'dont', 'like', 'cake'] },
    });
    expect(label(placed('i'))).toBe('Word 1: I, right');
    expect(placed('i')).toBeDisabled();
    expect(block('tea')).toBeDisabled();
    await fireEvent.press(button(CONTINUE_LABEL));
    expect(advance).toHaveBeenCalledWith({ outcome: 'completed', xp: 8, resultPct: 100 });
  });

  it('ordem errada: a frase fica errada; TRY AGAIN limpa a frase', async () => {
    await open();
    await tap('like', 'i', 'dont', 'cake');
    await fireEvent.press(button(CHECK_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.wrong)).toBeTruthy();
    expect(label(placed('like'))).toBe('Word 1: like, wrong');
    expect(placed('like')).toBeDisabled();

    await fireEvent.press(button(RETRY_LABEL));
    expect(sentence()).toEqual([]);
    expect(screen.getByText(EMPTY_SENTENCE)).toBeTruthy();
    expect(block('like')).toBeEnabled();
    expect(button(CHECK_LABEL)).toBeDisabled();
  });

  it(`ver resposta: "Let's review" com os blocos do expected juntos por espaço`, async () => {
    await open();
    await tap('i', 'likes', 'cake');
    await fireEvent.press(button(CHECK_LABEL));
    await screen.findByText(FEEDBACK_TITLES.wrong);
    await fireEvent.press(button(REVEAL_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.review)).toBeTruthy();
    expect(screen.getByText(EXPECTED_LABEL)).toBeTruthy();
    expect(screen.getByText("I don't like cake")).toBeTruthy();
    expect(screen.queryByRole('button', { name: RETRY_LABEL })).toBeNull();
  });
});

describe('Build a Sentence no corretor do mock', () => {
  async function attempt(answer: unknown) {
    const request = new Request(`https://api.exemplo.test${ATTEMPT}`, {
      method: 'POST',
      body: JSON.stringify({
        attemptId: '11111111-1111-4111-8111-111111111111',
        versionId: 'v1',
        activityKey: MOCK_BUILD.activityKey,
        type: 'build',
        answer,
      }),
    });
    return mockResponse(mockRoutes[ATTEMPT].post, request);
  }

  it('acerto: um Item com a activityKey e o expected montado com os blocos', async () => {
    const response = await attempt({ type: 'build', blocks: ['i', 'dont', 'like', 'cake'] });
    expect(response.status).toBe(200);
    expect((await response.json()).data).toMatchObject({
      resultPct: 100,
      items: [{ itemKey: MOCK_BUILD.activityKey, correct: true }],
      expected: { type: 'build', blocks: ['i', 'dont', 'like', 'cake'] },
    });
  });

  it.each([
    ['bloco repetido', ['i', 'i']],
    ['bloco desconhecido', ['i', 'hate']],
    ['lista vazia', []],
  ])('%s: 400 INVALID_ANSWER', async (_, blocks) => {
    const response = await attempt({ type: 'build', blocks });
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('INVALID_ANSWER');
  });
});
