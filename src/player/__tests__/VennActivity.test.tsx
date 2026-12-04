// Matriz da 3.11 (Diagrama de Venn no App): o Venn real dentro da moldura, com
// a API respondendo pelo corretor do mock. Fora do player, vale o Visitante,
// que não tem gostos: a área certa é a de Alex (coffee e cake) ou fora. Com
// `student()`, o player fica em modo Aluno, com os gostos gravados no mock.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mockResponse } from '../../api/mocks/handlers';
import {
  MOCK_SWIPE,
  MOCK_VENN,
  mockRoutes,
  resetMockStudentRecords,
  resetMockStudents,
  resetMockVisitorRecords,
} from '../../api/mocks/routes';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../../auth/student';
import { captureError } from '../../observability/sentry';
import { EXPECTED_LABEL, FEEDBACK_TITLES } from '../../ui';
import { clearVisitorCache } from '../../visitor/useVisitor';
import { PlayerFrame } from '../PlayerFrame';
import { PlayerSessionContext, VISITOR_SESSION } from '../playerSession';
import { registry, type ActivityResult, type ActivityView, type FooterAction, type SheetSpec } from '../registry';
import {
  areaLabel,
  VENN_COMPARISON_TITLE,
  VENN_MODE_TAG,
  VENN_OUT_NOTICE,
  VennActivity,
  type VennArea,
} from '../types/VennActivity';
import {
  CHECK_LABEL,
  CONTINUE_LABEL,
  RETRY_LABEL,
  REVEAL_LABEL,
  STUDENT_ATTEMPT_PATH,
  STUDENT_REVEAL_PATH,
} from '../useEvaluation';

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

const VERSION_ID = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data
  .versionId;

const bodies: Record<string, unknown>[] = [];
/** Com um cliente, o perfil do Aluno fica no cache (pronome e gostos da conta). */
let studentClient: QueryClient | null = null;
/** O player em modo Aluno: a Tentativa vai às rotas `/students/me/*` do mock. */
let studentMode = false;
/** Troca o `expected` do Resultado (o servidor mandando um `expected` malformado). */
let rewriteExpected: ((expected: unknown) => unknown) | null = null;

function api() {
  bodies.length = 0;
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    bodies.push(JSON.parse(String(init?.body)));
    const path = new URL(url).pathname;
    const route =
      path === STUDENT_ATTEMPT_PATH || path === STUDENT_REVEAL_PATH
        ? path
        : url.endsWith('/reveal')
          ? '/api/v1/visitor/attempts/reveal'
          : ATTEMPT;
    const response = await mockResponse(mockRoutes[route].post, new Request(url, init));
    if (!rewriteExpected) return response;
    const envelope = await response.json();
    const data = { ...envelope.data, expected: rewriteExpected(envelope.data.expected) };
    return new Response(JSON.stringify({ ...envelope, data }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as jest.Mock;
}

/** Aluno do mock com coffee e tea `like` (o resto, `dislike`), pronome SHE; o mesmo perfil no cache do App. */
async function student() {
  const { data } = await mockRoutes['/api/v1/auth/signup'].post(
    new Request('http://mock/api/v1/auth/signup', {
      method: 'POST',
      headers: { 'X-Fluveny-Client': 'web' },
      body: JSON.stringify({
        email: 'bia@exemplo.test',
        password: 'segredo123',
        birthDate: '1990-05-20',
        name: 'Bia',
        acceptedTermsVersion: '0.2',
        acceptedPrivacyVersion: '0.3',
      }),
    }),
  );
  const likes = { coffee: 'like', tea: 'like', cake: 'dislike', orangeJuice: 'dislike', sandwich: 'dislike' } as const;
  await mockRoutes['/api/v1/students/me/swipe-choices'].put(
    new Request('http://mock', {
      method: 'PUT',
      body: JSON.stringify({ versionId: VERSION_ID, activityKey: MOCK_SWIPE.activityKey, choices: likes }),
    }),
  );
  const profile: StudentProfile = { ...data.student, emailConfirmed: true, pronounSet: 'SHE', likes };
  studentClient = new QueryClient();
  studentClient.setQueryData(STUDENT_QUERY_KEY, profile);
  studentMode = true;
}

function Harness({ activity, advance }: { activity: ActivityView; advance: jest.Mock }) {
  const [footer, setFooter] = useState<FooterAction | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const frame = (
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
  const session = studentMode ? (
    <PlayerSessionContext.Provider value={{ ...VISITOR_SESSION, mode: 'student' }}>
      {frame}
    </PlayerSessionContext.Provider>
  ) : (
    frame
  );
  return studentClient ? <QueryClientProvider client={studentClient}>{session}</QueryClientProvider> : session;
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
  resetMockStudents();
  resetMockStudentRecords();
  studentClient = null;
  studentMode = false;
  rewriteExpected = null;
  jest.mocked(captureError).mockClear();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  api();
});

afterEach(() => {
  studentClient?.clear();
  jest.restoreAllMocks();
});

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

describe('Diagrama de Venn: Aluno com gostos', () => {
  it('coffee em both, tea em student, cake em alex: 100% e as frases both, student, alex e neither', async () => {
    await student();
    await open();
    await put(COFFEE, 'both');
    await put(TEA, 'student');
    await put(CAKE, 'alex');
    await fireEvent.press(button(CHECK_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.correct)).toBeTruthy();
    expect((global.fetch as jest.Mock).mock.calls[0]![0]).toMatch(new RegExp(`${STUDENT_ATTEMPT_PATH}$`));
    expect(screen.getByTestId(`venn-sentence-${COFFEE}`)).toHaveTextContent('We both like coffee.');
    expect(screen.getByTestId(`venn-sentence-${TEA}`)).toHaveTextContent("I like tea, but Alex doesn't.");
    expect(screen.getByTestId(`venn-sentence-${CAKE}`)).toHaveTextContent("Alex likes cake, but I don't.");
    expect(screen.getByTestId(`venn-sentence-${SUB}`)).toHaveTextContent(
      "I don't like sandwiches, and Alex doesn't either.",
    );
  });

  it('frase com variantes de pronome: sai a do pronome do Aluno (SHE) no "Your comparison"', async () => {
    await student();
    const withVariants = {
      ...MOCK_VENN,
      items: MOCK_VENN.items.map((entry) =>
        entry.itemKey === COFFEE
          ? {
              ...entry,
              sentences: {
                ...entry.sentences,
                both: {
                  he: 'HE: we both like coffee.',
                  she: 'SHE: we both like coffee.',
                  they: 'THEY: we both like coffee.',
                },
              },
            }
          : entry,
      ),
    } as ActivityView;
    await open(withVariants);
    await put(COFFEE, 'both');
    await put(TEA, 'student');
    await put(CAKE, 'alex');
    await fireEvent.press(button(CHECK_LABEL));
    await screen.findByText(FEEDBACK_TITLES.correct);
    expect(screen.getByTestId(`venn-sentence-${COFFEE}`)).toHaveTextContent('SHE: we both like coffee.');
    expect(screen.queryByText(/^(HE|THEY): we both/)).toBeNull();
  });

  it('reveal do Aluno: a EXPECTED ANSWER traz a frase both do coffee', async () => {
    await student();
    await open();
    await put(COFFEE, 'student');
    await fireEvent.press(button(CHECK_LABEL));
    await screen.findByText(FEEDBACK_TITLES.wrong);
    await fireEvent.press(button(REVEAL_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.review)).toBeTruthy();
    expect(screen.getByTestId('feedback-expected')).toHaveTextContent(
      /We both like coffee\..*I like tea, but Alex doesn't\./,
    );
  });
});

describe('Diagrama de Venn: expected malformado', () => {
  it.each([
    ['sem placements', () => ({ type: 'venn' })],
    ['área desconhecida', () => ({ type: 'venn', placements: [{ itemKey: COFFEE, area: 'neither' }] })],
  ])('%s: sem "Your comparison" nem frases na EXPECTED ANSWER; a falha vai ao Sentry', async (_, bad) => {
    rewriteExpected = bad;
    await open();
    await put(COFFEE, 'alex');
    await put(CAKE, 'alex');
    await fireEvent.press(button(CHECK_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.correct)).toBeTruthy();
    expect(screen.queryByTestId('venn-comparison')).toBeNull();
    expect(captureError).toHaveBeenCalled();
  });

  it('reveal com expected malformado: a EXPECTED ANSWER fica sem frases', async () => {
    rewriteExpected = () => ({ type: 'venn' });
    await open();
    await put(TEA, 'student');
    await fireEvent.press(button(CHECK_LABEL));
    await screen.findByText(FEEDBACK_TITLES.wrong);
    await fireEvent.press(button(REVEAL_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.review)).toBeTruthy();
    expect(screen.queryByText("I don't like tea, and Alex doesn't either.")).toBeNull();
    expect(screen.queryByTestId('venn-comparison')).toBeNull();
    expect(captureError).toHaveBeenCalled();
  });
});
