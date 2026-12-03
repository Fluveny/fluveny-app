// Matriz da 3.4 (Swipe no App): o Swipe real dentro da moldura.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { MOCK_SWIPE } from '../../api/mocks/routes';
import { messageFor, UNKNOWN_ERROR } from '../../api/errors';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../../auth/student';
import * as sentry from '../../observability/sentry';
import { visitorStore } from '../../visitor/store';
import { clearVisitorCache } from '../../visitor/useVisitor';
import { PlayerFrame } from '../PlayerFrame';
import { PlayerSessionContext, VISITOR_SESSION } from '../playerSession';
import { registry, type ActivityResult, type ActivityView, type FooterAction, type SheetSpec } from '../registry';
import {
  CHOICES_ORIGIN,
  CONTINUE_LABEL,
  DISLIKE_LABEL,
  LIKE_LABEL,
  SwipeActivity,
  TRY_AGAIN_LABEL,
} from '../types/SwipeActivity';

jest.mock('../../observability/sentry', () => {
  const actual = jest.requireActual('../../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

type SwipeView = Extract<ActivityView, { type: 'swipe' }>;

const SWIPE: SwipeView = MOCK_SWIPE;

/** Com um cliente, o Swipe roda no modo Aluno, com o perfil no cache. */
let studentClient: QueryClient | null = null;

function Harness({ activity, advance }: { activity: ActivityView; advance: jest.Mock }) {
  const [footer, setFooter] = useState<FooterAction | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const frame = (
    <SafeAreaProvider initialMetrics={METRICS}>
      <PlayerFrame
        stageNumber={3}
        stageTitle="Coffee Break"
        position={1}
        total={4}
        xp={0}
        online
        footer={footer}
        sheet={sheet}
        onClose={jest.fn()}
        contentKey={activity.activityKey}
      >
        <SwipeActivity activity={activity} versionId="v1" setFooter={setFooter} setSheet={setSheet} advance={advance} />
      </PlayerFrame>
    </SafeAreaProvider>
  );
  if (!studentClient) return frame;
  return (
    <QueryClientProvider client={studentClient}>
      <PlayerSessionContext.Provider value={{ ...VISITOR_SESSION, mode: 'student' }}>
        {frame}
      </PlayerSessionContext.Provider>
    </QueryClientProvider>
  );
}

async function open(activity: ActivityView = SWIPE) {
  const advance = jest.fn<void, [ActivityResult?]>();
  await render(<Harness activity={activity} advance={advance} />);
  // A leitura da loja é assíncrona.
  await act(async () => {});
  return { advance };
}

const like = () => screen.getByTestId('swipe-like');
const dislike = () => screen.getByTestId('swipe-dislike');

/** coffee e cake como gosto, o resto não: a ordem dos cartões do mock. */
const PICKS = ['like', 'dislike', 'like', 'dislike', 'dislike'] as const;
const CHOSEN = { coffee: 'like', tea: 'dislike', cake: 'like', orangeJuice: 'dislike', sandwich: 'dislike' };

async function markAll() {
  for (const pick of PICKS) await fireEvent.press(pick === 'like' ? like() : dislike());
}

beforeEach(() => {
  global.__resetSqlite();
  clearVisitorCache();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  global.fetch = jest.fn() as jest.Mock;
  studentClient = null;
  (sentry.captureError as jest.Mock).mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Swipe: cartões', () => {
  it('está no registro', () => {
    expect(registry.swipe).toBe(SwipeActivity);
  });

  it('tag GAME TIME, título, instrução, "1 of 5" e um cartão por vez com os dois botões lado a lado', async () => {
    await open();
    expect(screen.getByTestId('mode-tag')).toHaveTextContent('GAME TIME');
    expect(screen.getByRole('header', { name: 'What do you like?' })).toBeTruthy();
    expect(screen.getByText('Do you like it?')).toBeTruthy();
    expect(screen.getByTestId('swipe-counter')).toHaveTextContent('1 of 5');
    expect(screen.getByTestId('swipe-item')).toHaveTextContent('coffee');
    expect(within(dislike()).getByText(DISLIKE_LABEL)).toBeTruthy();
    expect(within(like()).getByText(LIKE_LABEL)).toBeTruthy();
    // Os botões do cartão são a ação: o rodapé fica vazio.
    expect(within(screen.getByTestId('player-footer')).queryAllByRole('button')).toHaveLength(0);
  });

  it('I LIKE no "1 of 5" passa ao "2 of 5", e a troca é anunciada; os botões dizem o item em inglês', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'I like coffee' })).toBeTruthy();
    expect(screen.getByRole('button', { name: "I don't like coffee" })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'I like coffee' }));
    expect(screen.getByTestId('swipe-counter')).toHaveTextContent('2 of 5');
    expect(screen.getByTestId('swipe-item')).toHaveTextContent('tea');
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('2 of 5');
    expect(screen.getByRole('button', { name: 'I like tea' })).toBeTruthy();
  });

  it('sempre começa do primeiro cartão, mesmo com escolhas salvas no aparelho', async () => {
    await visitorStore.setVariable('likes.coffee', 'dislike');
    await open();
    expect(screen.getByTestId('swipe-counter')).toHaveTextContent('1 of 5');
    expect(screen.getByTestId('swipe-item')).toHaveTextContent('coffee');
  });
});

describe('Swipe do Visitante', () => {
  it('o último cartão grava likes.* só no aparelho, sem rede, e mostra "Your menu"; CONTINUE conclui com viewed', async () => {
    const { advance } = await open();
    await markAll();
    const menu = await screen.findByTestId('swipe-menu');
    expect(within(menu).getByRole('header', { name: 'Your menu' })).toBeTruthy();
    // As frases na ordem dos cartões.
    const sentences = SWIPE.items.map((item) => screen.getByTestId(`swipe-sentence-${item.itemKey}`));
    expect(sentences.map((node) => node.props.accessibilityLabel)).toEqual([
      'I like coffee.',
      "I don't like tea.",
      'I like cake.',
      "I don't like orange juice.",
      "I don't like sandwiches.",
    ]);
    expect(within(menu).getByTestId('swipe-origin')).toHaveTextContent(CHOICES_ORIGIN);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(`Your menu. ${CHOICES_ORIGIN}`);
    expect(screen.queryByTestId('swipe-card')).toBeNull();
    const stored = await visitorStore.variables();
    for (const [itemKey, preference] of Object.entries(CHOSEN)) expect(stored[`likes.${itemKey}`]).toBe(preference);
    expect(advance).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE_LABEL }));
    expect(advance).toHaveBeenCalledWith({ outcome: 'viewed', xp: 0 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('o leitor de tela ouve a frase do conteúdo, sem o ponto final', async () => {
    const custom: SwipeView = {
      ...SWIPE,
      items: [
        { itemKey: 'tea', label: 'tea', likeSentence: 'Tea is great!', dislikeSentence: 'No tea for me.' },
        ...SWIPE.items.slice(1),
      ],
    };
    await open(custom);
    expect(screen.getByRole('button', { name: 'Tea is great' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'No tea for me' })).toBeTruthy();
  });

  it('a loja falha: UNKNOWN_ERROR e TRY AGAIN no rodapé, vai ao Sentry, sem menu; TRY AGAIN grava tudo e mostra o menu', async () => {
    const original = visitorStore.setVariable.bind(visitorStore);
    const spy = jest.spyOn(visitorStore, 'setVariable').mockRejectedValueOnce(new Error('disco cheio'));
    await open();
    await markAll();
    expect(await screen.findByRole('button', { name: TRY_AGAIN_LABEL })).toBeTruthy();
    expect(screen.getByText(messageFor(UNKNOWN_ERROR))).toBeTruthy();
    expect(sentry.captureError).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('swipe-menu')).toBeNull();
    spy.mockImplementation(original);
    await fireEvent.press(screen.getByRole('button', { name: TRY_AGAIN_LABEL }));
    await screen.findByTestId('swipe-menu');
    const stored = await visitorStore.variables();
    for (const [itemKey, preference] of Object.entries(CHOSEN)) expect(stored[`likes.${itemKey}`]).toBe(preference);
  });
});

describe('Swipe do Aluno', () => {
  const PROFILE: StudentProfile = {
    email: 'ana@exemplo.test',
    name: 'Ana',
    country: null,
    pronounSet: 'SHE',
    emailConfirmed: true,
    emailConfirmationOverdue: false,
  };

  function asStudent(profile: StudentProfile = PROFILE) {
    process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
    studentClient = new QueryClient();
    studentClient.setQueryData(STUDENT_QUERY_KEY, profile);
  }

  const bodies = () =>
    (global.fetch as jest.Mock).mock.calls.map(([url, init]: [string, RequestInit]) => ({
      url: String(url),
      method: init.method,
      body: JSON.parse(String(init.body)),
    }));

  it('o último cartão faz o PUT com as cinco escolhas, junta ao likes em cache e mostra o menu; nada vai ao aparelho', async () => {
    asStudent({ ...PROFILE, likes: { pizza: 'like' } });
    (global.fetch as jest.Mock).mockResolvedValue(new Response(null, { status: 204 }));
    const { advance } = await open();
    await markAll();
    await screen.findByTestId('swipe-menu');
    expect(bodies()).toEqual([
      {
        url: 'https://api.exemplo.test/api/v1/students/me/swipe-choices',
        method: 'PUT',
        body: { versionId: 'v1', activityKey: SWIPE.activityKey, choices: CHOSEN },
      },
    ]);
    expect(studentClient!.getQueryData<StudentProfile>(STUDENT_QUERY_KEY)?.likes).toEqual({
      pizza: 'like',
      ...CHOSEN,
    });
    expect(await visitorStore.variables()).not.toHaveProperty('likes.coffee');
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE_LABEL }));
    expect(advance).toHaveBeenCalledWith({ outcome: 'viewed', xp: 0 });
  });

  it('PUT recusado: messageFor no rodapé e TRY AGAIN, a tela fica; TRY AGAIN reenvia o mesmo corpo e mostra o menu', async () => {
    asStudent();
    (global.fetch as jest.Mock).mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'VALIDATION_FAILED' }), {
        status: 400,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
    );
    const { advance } = await open();
    await markAll();
    expect(await screen.findByText(messageFor('VALIDATION_FAILED'))).toBeTruthy();
    expect(screen.queryByTestId('swipe-menu')).toBeNull();
    expect(screen.getByTestId('swipe-counter')).toHaveTextContent('5 of 5');
    expect(like()).toBeDisabled();
    expect(dislike()).toBeDisabled();
    expect(studentClient!.getQueryData<StudentProfile>(STUDENT_QUERY_KEY)?.likes).toBeUndefined();
    expect(advance).not.toHaveBeenCalled();
    expect(sentry.captureError).not.toHaveBeenCalled();

    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response(null, { status: 204 }));
    await fireEvent.press(screen.getByRole('button', { name: TRY_AGAIN_LABEL }));
    await screen.findByTestId('swipe-menu');
    expect(screen.queryByText(messageFor('VALIDATION_FAILED'))).toBeNull();
    const sent = bodies();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    expect(studentClient!.getQueryData<StudentProfile>(STUDENT_QUERY_KEY)?.likes).toEqual(CHOSEN);
  });

  it('toque duplo no último cartão e no TRY AGAIN: um só PUT de cada vez', async () => {
    asStudent();
    let answer!: (response: Response) => void;
    (global.fetch as jest.Mock).mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    await open();
    for (const pick of PICKS.slice(0, -1)) await fireEvent.press(pick === 'like' ? like() : dislike());
    const last = dislike();
    await act(async () => {
      fireEvent.press(last);
      fireEvent.press(last);
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    await act(async () =>
      answer(
        new Response(JSON.stringify({ code: 'VALIDATION_FAILED' }), {
          status: 400,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
      ),
    );
    const retry = await screen.findByRole('button', { name: TRY_AGAIN_LABEL });
    await act(async () => {
      fireEvent.press(retry);
      fireEvent.press(retry);
    });
    expect(global.fetch).toHaveBeenCalledTimes(2);
    await act(async () => answer(new Response(null, { status: 204 })));
    await screen.findByTestId('swipe-menu');
  });

  it('sem rede: messageFor(NETWORK_ERROR) e TRY AGAIN', async () => {
    asStudent();
    (global.fetch as jest.Mock).mockRejectedValue(new TypeError('Network request failed'));
    await open();
    await markAll();
    expect(await screen.findByRole('button', { name: TRY_AGAIN_LABEL })).toBeTruthy();
    expect(screen.getByText(messageFor('NETWORK_ERROR'))).toBeTruthy();
    expect(screen.queryByTestId('swipe-menu')).toBeNull();
  });

  it('desmontado durante o PUT: sem mostrar o menu nem avançar', async () => {
    asStudent();
    let answer!: (response: Response) => void;
    (global.fetch as jest.Mock).mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    const { advance } = await open();
    await markAll();
    await act(async () => screen.unmount());
    await act(async () => answer(new Response(null, { status: 204 })));
    expect(advance).not.toHaveBeenCalled();
    await waitFor(() => expect(studentClient!.getQueryData<StudentProfile>(STUDENT_QUERY_KEY)?.likes).toEqual(CHOSEN));
  });
});
