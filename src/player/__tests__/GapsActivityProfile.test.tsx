// Matriz da 3.7 (Perfil acadêmico final): a Lacuna `profile` real dentro da
// moldura, com a API respondendo pelo corretor do mock.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mockResponse } from '../../api/mocks/handlers';
import { MOCK_GAPS_PROFILE, mockRoutes, resetMockVisitorRecords } from '../../api/mocks/routes';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../../auth/student';
import { EXPECTED_LABEL, FEEDBACK_TITLES } from '../../ui';
import { color } from '../../ui/tokens';
import { visitorStore } from '../../visitor/store';
import { clearVisitorCache } from '../../visitor/useVisitor';
import { PlayerFrame } from '../PlayerFrame';
import type { ActivityResult, ActivityView, FooterAction, SheetSpec } from '../registry';
import { GapsActivity, PROFILE_CREATED_TITLE, PROFILE_ORIGIN, SAVE_PROFILE_LABEL } from '../types/GapsActivity';
import { CHECK_LABEL, CONTINUE_LABEL, RETRY_LABEL, REVEAL_LABEL } from '../useEvaluation';

jest.mock('../../observability/sentry', () => {
  const actual = jest.requireActual('../../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const VERSION_ID = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data
  .versionId;
type GapsView = Extract<ActivityView, { type: 'gaps' }>;
const PROFILE = MOCK_GAPS_PROFILE as GapsView;
const KEYS = PROFILE.items.map((item) => item.itemKey);

/** Com um cliente, o perfil do Aluno fica no cache (as Variáveis vêm da conta). */
let studentClient: QueryClient | null = null;
/** Troca o `expected` do reveal (o do Aluno com escolhas, que o Visitante do mock não tem). */
let revealExpected: Record<string, string> | null = null;

const bodies: Record<string, unknown>[] = [];

function api() {
  bodies.length = 0;
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    bodies.push(JSON.parse(String(init?.body)));
    const reveal = url.endsWith('/reveal');
    const route = reveal ? '/api/v1/visitor/attempts/reveal' : '/api/v1/visitor/attempts';
    const response = await mockResponse(mockRoutes[route].post, new Request(url, init));
    if (!reveal || !revealExpected) return response;
    const envelope = await response.json();
    const items = KEYS.map((itemKey) => ({ itemKey, value: revealExpected![itemKey]! }));
    const data = { ...envelope.data, expected: { type: 'gaps', items } };
    return new Response(JSON.stringify({ ...envelope, data }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as jest.Mock;
}

function Harness({ activity, advance }: { activity: ActivityView; advance: jest.Mock }) {
  const [footer, setFooter] = useState<FooterAction | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const frame = (
    <SafeAreaProvider initialMetrics={METRICS}>
      <PlayerFrame
        stageNumber={4}
        stageTitle="Final"
        position={1}
        total={1}
        xp={0}
        online
        footer={footer}
        sheet={sheet}
        onClose={jest.fn()}
        contentKey={activity.activityKey}
      >
        <GapsActivity
          activity={activity}
          versionId={VERSION_ID}
          setFooter={setFooter}
          setSheet={setSheet}
          advance={advance}
        />
      </PlayerFrame>
    </SafeAreaProvider>
  );
  return studentClient ? <QueryClientProvider client={studentClient}>{frame}</QueryClientProvider> : frame;
}

async function open(activity: ActivityView = PROFILE) {
  await visitorStore.setVariable('name', 'Ana');
  const advance = jest.fn<void, [ActivityResult?]>();
  await render(<Harness activity={activity} advance={advance} />);
  await act(async () => {});
  return { advance };
}

const word = (key: string) => screen.getByTestId(`gap-fill-word-${key}`);
const button = (name: string) => screen.getByRole('button', { name });

async function fill(...keys: string[]) {
  for (const key of keys) await fireEvent.press(word(key));
}

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  global.__resetSqlite();
  clearVisitorCache();
  resetMockVisitorRecords();
  studentClient = null;
  revealExpected = null;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  api();
});

afterEach(() => {
  studentClient?.clear();
  jest.restoreAllMocks();
});

describe('Perfil acadêmico final: a ficha', () => {
  it('FINAL CHALLENGE; título, linhas e banco no cartão; "Built from your choices."; SAVE PROFILE no lugar de CHECK', async () => {
    await open();
    expect(screen.getByLabelText('FINAL CHALLENGE')).toBeTruthy();
    expect(screen.queryByLabelText('FILL IN THE GAPS')).toBeNull();
    const sheet = screen.getByTestId('gaps-profile');
    expect(within(sheet).getByText('Student profile')).toBeTruthy();
    expect(within(sheet).getByTestId('gap-fill-gap-3')).toBeTruthy();
    expect(within(sheet).getByTestId('gap-fill-bank')).toBeTruthy();
    expect(screen.getByTestId('gaps-origin')).toHaveTextContent(PROFILE_ORIGIN);
    expect(PROFILE_ORIGIN).toBe('Built from your choices.');
    expect(button(SAVE_PROFILE_LABEL)).toBeDisabled();
    expect(screen.queryByRole('button', { name: CHECK_LABEL })).toBeNull();
  });

  it('o chip {name} mostra o nome do aluno (como na 1.17) e vai como token', async () => {
    await open();
    expect(word('me').props.accessibilityLabel).toBe('Ana');
    await fill('me', 'curly', 'brown', 'coffee');
    await fireEvent.press(button(SAVE_PROFILE_LABEL));
    await screen.findByText(PROFILE_CREATED_TITLE);
    expect(bodies[0]).toMatchObject({
      type: 'gaps',
      answer: {
        type: 'gaps',
        items: [
          { itemKey: KEYS[0], value: '{name}' },
          { itemKey: KEYS[1], value: 'curly' },
          { itemKey: KEYS[2], value: 'brown' },
          { itemKey: KEYS[3], value: 'coffee' },
        ],
      },
    });
  });

  it('ficha toda certa: "Profile created!" no lugar de "Nice job!", +6 XP; CONTINUE grava xp 6', async () => {
    const { advance } = await open();
    await fill('me', 'curly', 'brown', 'coffee');
    await fireEvent.press(button(SAVE_PROFILE_LABEL));
    expect(await screen.findByText('Profile created!')).toBeTruthy();
    expect(screen.queryByText(FEEDBACK_TITLES.correct)).toBeNull();
    expect(screen.getByLabelText('+6 XP')).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      expect.stringContaining('Profile created!'),
    );
    await fireEvent.press(button(CONTINUE_LABEL));
    expect(advance).toHaveBeenCalledWith({ outcome: 'completed', xp: 6, resultPct: 100 });
  });

  it('"Alex" no nome: o Erro de sempre; TRY AGAIN e, certa depois, "Profile created!"', async () => {
    await open();
    await fill('alex', 'curly', 'brown', 'coffee');
    await fireEvent.press(button(SAVE_PROFILE_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.wrong)).toBeTruthy();
    expect(screen.getByText('Result: 3 of 4 items · 75%')).toBeTruthy();
    await fireEvent.press(button(RETRY_LABEL));
    expect(button(SAVE_PROFILE_LABEL)).toBeDisabled();
    await fill('me');
    await fireEvent.press(button(SAVE_PROFILE_LABEL));
    expect(await screen.findByText(PROFILE_CREATED_TITLE)).toBeTruthy();
  });

  it('SEE ANSWER: o {avatar.hair} do expected sai com as Variáveis da conta, em ouro', async () => {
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
    revealExpected = {
      [KEYS[0]!]: '{name}',
      [KEYS[1]!]: '{avatar.hair}',
      [KEYS[2]!]: '{avatar.eyes}',
      [KEYS[3]!]: 'coffee',
    };
    await open();
    await fill('alex', 'curly', 'brown', 'tea');
    await fireEvent.press(button(SAVE_PROFILE_LABEL));
    await screen.findByText(FEEDBACK_TITLES.wrong);
    await fireEvent.press(button(REVEAL_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.review)).toBeTruthy();
    expect(screen.getByText(EXPECTED_LABEL)).toBeTruthy();
    const expected = screen.getByTestId('feedback-expected');
    expect(expected).toHaveTextContent(/My name is Bia\..*My hair is curly\..*My eyes are green\..*I like coffee\./);
    const vars = within(expected).getAllByTestId('student-var');
    expect(vars.map((node) => node.props.children)).toEqual(['Bia', 'curly', 'green']);
    for (const node of vars) expect(StyleSheet.flatten(node.props.style)).toMatchObject({ color: color.goldText });
    expect(within(expected).queryByText(/\{|\*\*|___/)).toBeNull();
  });
});

describe('Perfil acadêmico final: sem profile, nada muda', () => {
  it('FILL IN THE GAPS, sem cartão nem origem, CHECK e "Nice job!"', async () => {
    const { profile: _profile, ...plain } = PROFILE;
    await open(plain);
    expect(screen.getByLabelText('FILL IN THE GAPS')).toBeTruthy();
    expect(screen.queryByLabelText('FINAL CHALLENGE')).toBeNull();
    expect(screen.queryByTestId('gaps-profile')).toBeNull();
    expect(screen.queryByTestId('gaps-origin')).toBeNull();
    expect(screen.queryByRole('button', { name: SAVE_PROFILE_LABEL })).toBeNull();
    expect(button(CHECK_LABEL)).toBeDisabled();
  });

  it('a mesma Lacuna com profile: false toda certa diz "Nice job!"', async () => {
    const plain: GapsView = { ...PROFILE, profile: false };
    await open(plain);
    await fill('me', 'curly', 'brown', 'coffee');
    await fireEvent.press(button(CHECK_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.correct)).toBeTruthy();
    expect(screen.queryByText(PROFILE_CREATED_TITLE)).toBeNull();
  });
});
