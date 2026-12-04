// Matriz da 3.11 (Diagrama de Venn no App): o Venn real dentro da moldura, com
// a API respondendo pelo corretor do mock. Fora do player, vale o Visitante,
// que não tem gostos: a área certa é a de Alex (coffee e cake) ou fora.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mockResponse } from '../../api/mocks/handlers';
import { MOCK_VENN, mockRoutes, resetMockVisitorRecords } from '../../api/mocks/routes';
import { EXPECTED_LABEL, FEEDBACK_TITLES } from '../../ui';
import { clearVisitorCache } from '../../visitor/useVisitor';
import { PlayerFrame } from '../PlayerFrame';
import { registry, type ActivityResult, type ActivityView, type FooterAction, type SheetSpec } from '../registry';
import {
  areaLabel,
  VENN_COMPARISON_TITLE,
  VENN_MODE_TAG,
  VENN_OUT_NOTICE,
  VennActivity,
  type VennArea,
} from '../types/VennActivity';
import { CHECK_LABEL, CONTINUE_LABEL, RETRY_LABEL, REVEAL_LABEL } from '../useEvaluation';

jest.mock('../../observability/sentry', () => {
  const actual = jest.requireActual('../../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const ATTEMPT = '/api/v1/visitor/attempts';
const COFFEE = 's3-cmp-coffee';
const TEA = 's3-cmp-tea';
const CAKE = 's3-cmp-cake';
const SUB = 's3-cmp-sub';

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
        <VennActivity activity={activity} versionId="v1" setFooter={setFooter} setSheet={setSheet} advance={advance} />
      </PlayerFrame>
    </SafeAreaProvider>
  );
}

async function open(activity: ActivityView = MOCK_VENN) {
  const advance = jest.fn<void, [ActivityResult?]>();
  const view = await render(<Harness activity={activity} advance={advance} />);
  await act(async () => {});
  return { advance, unmount: view.unmount };
}

const item = (key: string) => screen.getByTestId(`venn-item-${key}`);
const placed = (key: string) => screen.getByTestId(`venn-placed-${key}`);
const target = (area: VennArea) => screen.getByTestId(`venn-target-${area}`);
const bank = () => screen.queryAllByTestId(/^venn-item-/).map((el) => String(el.props.testID).slice(10));
const label = (el: { props: Record<string, unknown> }) => String(el.props.accessibilityLabel);
const button = (name: string) => screen.getByRole('button', { name });

/** Toca o item do banco e depois a área. */
async function put(key: string, area: VennArea) {
  await fireEvent.press(item(key));
  await fireEvent.press(target(area));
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

describe('areaLabel', () => {
  it('o nome da área e a contagem', () => {
    expect(areaLabel('student', 0)).toBe('I like, no items');
    expect(areaLabel('both', 1)).toBe('Both, 1 item');
    expect(areaLabel('alex', 3)).toBe('Alex likes, 3 items');
  });
});

describe('Diagrama de Venn', () => {
  it('o registro liga o venn ao Diagrama de Venn', () => {
    expect(registry.venn).toBe(VennActivity);
  });

  it('VENN DIAGRAM, título, prompt, as três áreas vazias, o aviso e o banco; CHECK liberado', async () => {
    await open();
    expect(screen.getByLabelText(VENN_MODE_TAG)).toBeTruthy();
    expect(screen.getByText(MOCK_VENN.title as string)).toBeTruthy();
    expect(screen.getByText(MOCK_VENN.prompt as string)).toBeTruthy();
    for (const area of ['student', 'both', 'alex'] as const) {
      expect(label(target(area))).toBe(areaLabel(area, 0));
      expect(target(area)).toBeDisabled();
    }
    expect(screen.getByText('I like')).toBeTruthy();
    expect(screen.getByText('Both')).toBeTruthy();
    expect(screen.getByText('Alex likes')).toBeTruthy();
    expect(screen.getByText(VENN_OUT_NOTICE)).toBeTruthy();
    expect(bank()).toEqual([COFFEE, TEA, CAKE, SUB]);
    expect(label(item(COFFEE))).toBe('coffee, tap to choose');
    expect(button(CHECK_LABEL)).toBeEnabled();
    expect(screen.queryByTestId('venn-comparison')).toBeNull();
  });

  it('tocar o item o seleciona; tocar a área o põe lá; tocar o posto o devolve ao banco', async () => {
    await open();
    await fireEvent.press(item(COFFEE));
    expect(item(COFFEE).props.accessibilityState).toMatchObject({ selected: true });
    expect(target('both')).toBeEnabled();
    // Tocar de novo desfaz a seleção.
    await fireEvent.press(item(COFFEE));
    expect(item(COFFEE).props.accessibilityState).toMatchObject({ selected: false });
    expect(target('both')).toBeDisabled();

    await put(COFFEE, 'both');
    expect(bank()).toEqual([TEA, CAKE, SUB]);
    expect(label(placed(COFFEE))).toBe('coffee, in Both, tap to remove');
    expect(label(target('both'))).toBe('Both, 1 item');
    // A caixa toda da área aceita o toque.
    await fireEvent.press(item(TEA));
    await fireEvent.press(screen.getByTestId('venn-area-both'));
    expect(label(target('both'))).toBe('Both, 2 items');

    await fireEvent.press(placed(COFFEE));
    expect(bank()).toEqual([COFFEE, CAKE, SUB]);
    expect(screen.queryByTestId(`venn-placed-${COFFEE}`)).toBeNull();
    expect(label(target('both'))).toBe('Both, 1 item');
  });

  it('acerto: "Nice job!", +20 XP, as áreas na Tentativa, os itens travam certos e "Your comparison"', async () => {
    const { advance } = await open();
    await put(COFFEE, 'alex');
    await put(CAKE, 'alex');
    await fireEvent.press(button(CHECK_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.correct)).toBeTruthy();
    expect(screen.getByLabelText('+20 XP')).toBeTruthy();
    expect(bodies[0]).toMatchObject({
      activityKey: MOCK_VENN.activityKey,
      type: 'venn',
      answer: {
        type: 'venn',
        placements: [
          { itemKey: COFFEE, area: 'alex' },
          { itemKey: CAKE, area: 'alex' },
        ],
      },
    });
    expect(label(placed(COFFEE))).toBe('coffee, in Alex likes, right');
    expect(placed(COFFEE)).toBeDisabled();
    expect(label(item(TEA))).toBe('tea, left out, right');
    expect(item(TEA)).toBeDisabled();

    expect(screen.getByText(VENN_COMPARISON_TITLE)).toBeTruthy();
    expect(screen.getByTestId(`venn-sentence-${COFFEE}`)).toHaveTextContent("Alex likes coffee, but I don't.");
    expect(screen.getByTestId(`venn-sentence-${TEA}`)).toHaveTextContent("I don't like tea, and Alex doesn't either.");
    expect(screen.getByTestId(`venn-sentence-${SUB}`)).toHaveTextContent(
      "I don't like sandwiches, and Alex doesn't either.",
    );

    await fireEvent.press(button(CONTINUE_LABEL));
    expect(advance).toHaveBeenCalledWith({ outcome: 'completed', xp: 20, resultPct: 100 });
  });

  it('erro parcial: cada item certo ou errado; sem "Your comparison"; TRY AGAIN volta tudo ao banco', async () => {
    await open();
    await put(COFFEE, 'both');
    await put(CAKE, 'alex');
    await fireEvent.press(button(CHECK_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.wrong)).toBeTruthy();
    expect(label(placed(COFFEE))).toBe('coffee, in Both, wrong');
    expect(label(placed(CAKE))).toBe('cake, in Alex likes, right');
    expect(label(item(TEA))).toBe('tea, left out, right');
    expect(screen.queryByTestId('venn-comparison')).toBeNull();

    await fireEvent.press(button(RETRY_LABEL));
    expect(bank()).toEqual([COFFEE, TEA, CAKE, SUB]);
    expect(label(target('both'))).toBe('Both, no items');
    expect(item(COFFEE)).toBeEnabled();
    expect(label(item(COFFEE))).toBe('coffee, tap to choose');
  });

  it('todos fora: CHECK manda a lista vazia', async () => {
    await open();
    await fireEvent.press(button(CHECK_LABEL));
    await screen.findByText(FEEDBACK_TITLES.wrong);
    expect(bodies[0]).toMatchObject({ answer: { type: 'venn', placements: [] } });
  });

  it(`ver resposta: "Let's review" com as frases da área certa, e "Your comparison" com as mesmas`, async () => {
    await open();
    await put(TEA, 'student');
    await fireEvent.press(button(CHECK_LABEL));
    await screen.findByText(FEEDBACK_TITLES.wrong);
    await fireEvent.press(button(REVEAL_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.review)).toBeTruthy();
    expect(screen.getByText(EXPECTED_LABEL)).toBeTruthy();
    expect(screen.queryByRole('button', { name: RETRY_LABEL })).toBeNull();
    // A caixa EXPECTED ANSWER e o bloco "Your comparison" trazem as mesmas quatro frases.
    for (const sentence of [
      "Alex likes coffee, but I don't.",
      "I don't like tea, and Alex doesn't either.",
      "Alex likes cake, but I don't.",
      "I don't like sandwiches, and Alex doesn't either.",
    ]) {
      expect(screen.getAllByText(sentence)).toHaveLength(2);
    }
    expect(screen.getByTestId('venn-comparison')).toBeTruthy();
  });
});
