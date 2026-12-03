// Matriz da 3.6 (Falas com escolhas anteriores): a Fala real dentro da moldura,
// com o reconhecimento simulado (jest.setup.js), a API pelo corretor do mock e
// as Expressões Úteis da Unidade.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mockResponse } from '../../api/mocks/handlers';
import {
  MOCK_SPEECH_COFFEE,
  MOCK_SPEECH_RECEPTIONIST,
  mockRoutes,
  resetMockVisitorRecords,
} from '../../api/mocks/routes';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../../auth/student';
import { ExpressionsProvider, type UsefulExpression } from '../../renderer';
import { EXPRESSION_CLOSE_LABEL, FEEDBACK_TITLES } from '../../ui';
import { visitorStore } from '../../visitor/store';
import { clearVisitorCache } from '../../visitor/useVisitor';
import { PlayerFrame } from '../PlayerFrame';
import type { ActivityResult, ActivityView, FooterAction, SheetSpec } from '../registry';
import {
  EXPRESSIONS_TITLE,
  listeningLine,
  originLine,
  PRIVACY_SEEN_KEY,
  SKIP_LABEL,
  SpeechActivity,
} from '../types/SpeechActivity';
import { REVEAL_LABEL } from '../useEvaluation';

jest.mock('../../observability/sentry', () => {
  const actual = jest.requireActual('../../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const VERSION_ID = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data
  .versionId;
const METRICS = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

const EXPRESSIONS: UsefulExpression[] = [
  {
    expressionKey: 'can-i-have',
    term: 'Can I have',
    meaning: 'A polite way to ask for something, like food or a drink.',
    examples: ['Can I have a coffee, please?'],
  },
  {
    expressionKey: 'please',
    term: 'please',
    meaning: 'A polite word you add when you ask for something.',
    examples: ['Tea, please.'],
  },
];

/** Com um cliente, o perfil do Aluno fica no cache (as Variáveis vêm da conta). */
let studentClient: QueryClient | null = null;

const bodies: Record<string, unknown>[] = [];

function api() {
  bodies.length = 0;
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    bodies.push(JSON.parse(String(init?.body)));
    const route = url.endsWith('/reveal') ? '/api/v1/visitor/attempts/reveal' : '/api/v1/visitor/attempts';
    return mockResponse(mockRoutes[route].post, new Request(url, init));
  }) as jest.Mock;
}

function Harness({ activity, advance }: { activity: ActivityView; advance: jest.Mock }) {
  const [footer, setFooter] = useState<FooterAction | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const frame = (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ExpressionsProvider expressions={EXPRESSIONS}>
        <PlayerFrame
          stageNumber={3}
          stageTitle="Coffee Break"
          position={1}
          total={2}
          xp={0}
          online
          footer={footer}
          sheet={sheet}
          onClose={jest.fn()}
          contentKey={activity.activityKey}
          bleed
        >
          <SpeechActivity
            activity={activity}
            versionId={VERSION_ID}
            setFooter={setFooter}
            setSheet={setSheet}
            advance={advance}
          />
        </PlayerFrame>
      </ExpressionsProvider>
    </SafeAreaProvider>
  );
  return studentClient ? <QueryClientProvider client={studentClient}>{frame}</QueryClientProvider> : frame;
}

async function open(activity: ActivityView, variables: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(variables)) await visitorStore.setVariable(key, value);
  await visitorStore.markSeen(PRIVACY_SEEN_KEY);
  const advance = jest.fn<void | Promise<void>, [ActivityResult?]>();
  await render(<Harness activity={activity} advance={advance} />);
  await act(async () => {});
  return { advance };
}

const target = () => screen.getByTestId('speech-target');

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  global.__resetSqlite();
  global.__speech.reset();
  jest.clearAllMocks();
  clearVisitorCache();
  resetMockVisitorRecords();
  studentClient = null;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  api();
});

afterEach(() => {
  studentClient?.clear();
  jest.restoreAllMocks();
});

describe('Fala com escolhas: ouvinte', () => {
  it('com listener: sem Alex na cena e o balão "The receptionist is listening"', async () => {
    await open(MOCK_SPEECH_RECEPTIONIST);
    expect(screen.queryByTestId('alex-listen')).toBeNull();
    expect(within(screen.getByTestId('speech-scene')).queryByTestId(/^alex-/)).toBeNull();
    // Narração, não fala: sem falante nem rabicho, e o leitor ouve só a linha.
    expect(screen.getByTestId('speech-listener-line')).toHaveProp('accessibilityLabel', listeningLine('receptionist'));
    expect(within(screen.getByTestId('speech-listener')).queryByText('receptionist')).toBeNull();
    expect(screen.queryByTestId(/^speech-listener-tail-/, { includeHiddenElements: true })).toBeNull();
    expect(listeningLine('receptionist')).toBe('The receptionist is listening');
  });

  it('scene do conteúdo (3.8): cafe atrás do ouvinte, no lugar do quarto', async () => {
    await open({ ...MOCK_SPEECH_RECEPTIONIST, scene: 'cafe' });
    expect(
      within(screen.getByTestId('speech-scene')).getByTestId('cafe', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.queryByTestId('room', { includeHiddenElements: true })).toBeNull();
  });
});

describe('Fala com escolhas: frase personalizada', () => {
  it('com a Variável: a frase do avatar com o cabelo em ouro e a linha de origem', async () => {
    await open(MOCK_SPEECH_RECEPTIONIST, { 'avatar.hair': 'curly' });
    expect(target()).toHaveTextContent('My hair is curly.', { exact: false });
    expect(screen.getAllByTestId('student-var').map((node) => node.props.children)).toEqual(['curly']);
    expect(screen.getByTestId('speech-origin')).toHaveTextContent(
      "Built from your choices. You'll read this to the receptionist.",
    );
    expect(originLine()).toBe("Built from your choices. You'll read this to Alex.");
  });

  it('sem a Variável: a reserva, sem linha de origem', async () => {
    await open(MOCK_SPEECH_RECEPTIONIST);
    expect(target()).toHaveTextContent(MOCK_SPEECH_RECEPTIONIST.target as string);
    expect(screen.queryByTestId('speech-origin')).toBeNull();
  });

  it('cafeteria: tea dislike e coffee like mostram "Coffee, please." com a origem para o barista', async () => {
    await open(MOCK_SPEECH_COFFEE, { 'likes.tea': 'dislike', 'likes.coffee': 'like' });
    expect(target()).toHaveTextContent('Coffee, please.', { exact: false });
    expect(screen.getByTestId('speech-origin')).toHaveTextContent(originLine('barista'));
  });

  it('EXPECTED ANSWER: a frase escolhida no App (o servidor do Visitante devolve a reserva)', async () => {
    await open(MOCK_SPEECH_COFFEE, { 'likes.tea': 'dislike', 'likes.coffee': 'like' });
    await fireEvent.press(screen.getByTestId('mic'));
    await act(async () => global.__speech.finish('good night'));
    await fireEvent.press(await screen.findByRole('button', { name: REVEAL_LABEL }));
    expect(await screen.findByText(FEEDBACK_TITLES.review)).toBeTruthy();
    expect(screen.getByTestId('feedback-expected')).toHaveTextContent(/Coffee, please\.$/);
  });
});

describe('Fala com escolhas: tokenização', () => {
  it('a frase escolhida, com as escolhas renderizadas: os olhos "hazel" ficam, mesmo com o nome Hazel', async () => {
    const eyes: ActivityView = {
      ...MOCK_SPEECH_RECEPTIONIST,
      personalized: [{ target: 'My eyes are {avatar.eyes}.' }],
    };
    await open(eyes, { name: 'Hazel', 'avatar.eyes': 'hazel' });
    expect(target()).toHaveTextContent('My eyes are hazel.', { exact: false });
    await fireEvent.press(screen.getByTestId('mic'));
    await act(async () => global.__speech.finish('my eyes are hazel'));
    const sent = bodies.filter((body) => body.answer !== undefined).map((body) => body.answer);
    expect(sent).toEqual([{ type: 'speech', transcript: 'my eyes are hazel' }]);
  });

  it('o nome que não está na frase escolhida ainda vira token', async () => {
    await open(MOCK_SPEECH_RECEPTIONIST, { name: 'Hazel', 'avatar.hair': 'curly' });
    await fireEvent.press(screen.getByTestId('mic'));
    await act(async () => global.__speech.finish("my hair is curly i'm hazel"));
    const sent = bodies.filter((body) => body.answer !== undefined).map((body) => body.answer);
    expect(sent).toEqual([{ type: 'speech', transcript: "my hair is curly i'm {name}" }]);
  });
});

describe('Fala com escolhas: painel de expressões', () => {
  it('o cartão "Expressions you can use"; tocar o termo abre a folha de dicionário', async () => {
    await open(MOCK_SPEECH_COFFEE);
    const panel = screen.getByTestId('speech-expressions');
    expect(within(panel).getByText(EXPRESSIONS_TITLE)).toBeTruthy();
    expect(screen.getByTestId('speech-expression-1')).toHaveTextContent('Can I have a tea?');
    expect(screen.getByTestId('speech-expression-2')).toHaveTextContent('A coffee, please.');
    expect(screen.getByTestId('expression-please')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('expression-can-i-have'));
    expect(screen.getByTestId('expression-sheet')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: EXPRESSION_CLOSE_LABEL }));
    expect(screen.queryByTestId('expression-sheet')).toBeNull();
  });

  it('sem expressions: sem painel', async () => {
    await open(MOCK_SPEECH_RECEPTIONIST);
    expect(screen.queryByTestId('speech-expressions')).toBeNull();
  });
});

describe('Fala com escolhas: pular', () => {
  it('Aluno com as Variáveis: "I CAN\'T SPEAK RIGHT NOW" conclui skipped, sem XP', async () => {
    const profile: StudentProfile = {
      email: 'bia@exemplo.test',
      name: 'Bia',
      country: 'Canada',
      pronounSet: 'SHE',
      emailConfirmed: true,
      emailConfirmationOverdue: false,
      avatar: { skinTone: 'brown', height: 'tall', hair: 'curly', eyes: 'green' },
      likes: { coffee: 'like', tea: 'dislike' },
    };
    studentClient = new QueryClient();
    studentClient.setQueryData(STUDENT_QUERY_KEY, profile);
    const { advance } = await open(MOCK_SPEECH_COFFEE);
    expect(target()).toHaveTextContent('Coffee, please.', { exact: false });
    expect(screen.getByTestId('speech-origin')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: SKIP_LABEL }));
    expect(advance).toHaveBeenCalledWith({ outcome: 'skipped', xp: 0 });
  });
});
