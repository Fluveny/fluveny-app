// Matriz da 3.16 no App (Badges): o aviso "New badge!" no meio do Estágio, os
// Badges no Resumo e no convite do Visitante, a tela Badges e as entradas pelo
// painel e pela Conta. O mock da API dá `sharp-mind` no primeiro Acerto (Aluno
// e Visitante); o teste troca a resposta quando precisa de outros Badges.
import type { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text } from 'react-native';

import { RootStack } from '../../app/_layout';
import Root from '../../app/(public)/app';
import Badges from '../../app/(student)/badges';
import SignUp from '../../app/(student)/cadastro';
import Account from '../../app/(student)/conta';
import Player from '../../app/(student)/player';
import { messageFor } from '../api/errors';
import { mockResponse } from '../api/mocks/handlers';
import {
  MOCK_CORRECT_BADGE,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_SPEECH_BADGE,
  MOCK_STAGE_BADGE,
  mockRoutes,
  resetMockStudentRecords,
  resetMockStudents,
  resetMockVisitorRecords,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { SEE_ALL_BADGES } from '../auth/AccountScreen';
import { forgetCachedSession } from '../auth/session';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../auth/student';
import { badgeLabel, BADGES_QUERY_KEY, lockedBadgeLabel, type NewBadge } from '../badges/badges';
import { BADGES_RETRY, BADGES_TITLE, NO_BADGES } from '../badges/BadgesScreen';
import { openBadgesLabel } from '../dashboard/StudentDashboard';
import { DASHBOARD_QUERY_KEY } from '../dashboard/dashboard';
import { PRIVACY_VERSION, TERMS_VERSION } from '../legal/versions';
import { CLOSE_LABEL } from '../player/PlayerFrame';
import { registry, type ActivityProps, type ActivityRegistry } from '../player/registry';
import { INVITE_BADGE, INVITE_BADGES, INVITE_BODY } from '../player/StageInvite';
import { SUMMARY_BADGES } from '../player/StageSummary';
import { CHECK_LABEL, CONTINUE_LABEL } from '../player/useEvaluation';
import { BADGE_TOAST_MS, BADGE_TOAST_TITLE, badgeToastAnnouncement } from '../ui';
import { clearVisitorCache } from '../visitor/useVisitor';

jest.mock('../observability/sentry', () => {
  const actual = jest.requireActual('../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

const BADGES = '/api/v1/students/me/badges';
const STUDENT_ATTEMPTS = '/api/v1/students/me/attempts';
const STUDENT_COMPLETIONS = '/api/v1/students/me/completions';
/** O rodapé do Tipo de teste que conclui como vista. */
const VIEWED_LABEL = 'SEEN';
const VISITOR_ATTEMPTS = '/api/v1/visitor/attempts';
const STAGE_PATH = '/api/v1/units/unit-1/stages/stage-1';

const MOCK_STAGE = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data;
type StageActivity = (typeof MOCK_STAGE.activities)[number];
const CHOICES = MOCK_STAGE.activities.filter(
  (activity): activity is Extract<StageActivity, { type: 'choice' }> => activity.type === 'choice',
);
const CHOICE = CHOICES[0]!;
const DIALOGUE = MOCK_STAGE.activities.find((activity) => activity.type === 'dialogue')!;

let servedStage: typeof MOCK_STAGE = { ...MOCK_STAGE, activities: [CHOICE, CHOICES[1]!] };

type Forced = (request: Request) => Response | Promise<Response>;
let override: Partial<Record<string, Forced>> = {};
const sent: { method: string; path: string; body: Record<string, unknown> | undefined }[] = [];
const ofRoute = (method: string, path: string) =>
  sent.filter((request) => request.method === method && request.path === path);

const routes = mockRoutes as unknown as Record<string, Record<string, (request: Request) => unknown>>;

/** A resposta do mock para a requisição, como o `fetch` de sempre. */
function fromMock(request: Request): Promise<Response> | Response {
  const path = new URL(request.url).pathname;
  const method = request.method.toUpperCase();
  const resolve = routes[path]?.[method.toLowerCase()];
  if (!resolve) return json({ code: 'NOT_FOUND' }, 404);
  const key = `${method} ${path}`;
  return mockResponse(resolve, request, MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
}

function apiResponds() {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = new URL(url).pathname;
    sent.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    const request = new Request(url, init);
    const forced = override[`${method} ${path}`];
    if (forced) return forced(request);
    if (path === '/api/v1/meta') return json({ data: { minAppVersion: '0.0.0', activityTypes: [] } });
    if (path === STAGE_PATH) return json({ data: servedStage });
    if (path === '/api/v1/units/unit-1') return json(mockRoutes['/api/v1/units/{unitKey}'].get(new Request(url)));
    return fromMock(request);
  }) as jest.Mock;
}

/** A Tentativa corrigida pelo mock, com os `newBadges` trocados por `badges`. */
function attemptsWith(badges: NewBadge[]): Forced {
  return async (request) => {
    const response = await fromMock(request);
    const body = (await response.json()) as { data: Record<string, unknown> };
    return json({ data: { ...body.data, newBadges: badges } });
  };
}

const ADULT = {
  email: 'ana@exemplo.test',
  password: 'segredo123',
  birthDate: '1990-05-20',
  name: 'Ana',
  acceptedTermsVersion: TERMS_VERSION,
  acceptedPrivacyVersion: PRIVACY_VERSION,
};

/** Uma conta com sessão aberta no mock (Android, token no armazenamento seguro). */
async function signedUp(): Promise<StudentProfile> {
  const { data } = await mockRoutes['/api/v1/auth/signup'].post(
    new Request('http://mock/api/v1/auth/signup', {
      method: 'POST',
      headers: { 'X-Fluveny-Client': 'android' },
      body: JSON.stringify(ADULT),
    }),
  );
  global.__secureStore.set('fluveny.session', data.sessionToken!);
  forgetCachedSession();
  return { ...data.student, emailConfirmed: true };
}

let client: QueryClient;

async function openApp(initialUrl: string, student?: StudentProfile) {
  client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  if (student) client.setQueryData(STUDENT_QUERY_KEY, student);
  await renderRouter(
    {
      _layout: () => (
        <AppProviders client={client}>
          <RootStack />
        </AppProviders>
      ),
      '(public)/app': Root,
      '(student)/player': Player,
      '(student)/cadastro': SignUp,
      '(student)/conta': Account,
      '(student)/badges': Badges,
    },
    { initialUrl },
  );
}

const button = (name: string) => screen.getByRole('button', { name });

/** Responde a primeira Escolha com o Acerto (A, B, B) e espera a folha. */
async function answerChoice() {
  await screen.findByTestId(`choice-${CHOICE.items[0]!.itemKey}-A`);
  for (const [item, letter] of ['A', 'B', 'B'].entries()) {
    await fireEvent.press(screen.getByTestId(`choice-${CHOICE.items[item]!.itemKey}-${letter}`));
  }
  await fireEvent.press(button(CHECK_LABEL));
  await screen.findByRole('button', { name: CONTINUE_LABEL });
}

const announce = () => AccessibilityInfo.announceForAccessibility as jest.Mock;
const os = Platform.OS;

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  Platform.OS = 'android';
  global.__resetSqlite();
  global.__resetSecureStore();
  global.__resetNetwork();
  forgetCachedSession();
  clearVisitorCache();
  resetMockStudents();
  resetMockStudentRecords();
  resetMockVisitorRecords();
  override = {};
  sent.length = 0;
  servedStage = { ...MOCK_STAGE, activities: [CHOICE, CHOICES[1]!] };
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  // O `announceForAccessibility` já é um `jest.fn` do setup: as chamadas do teste anterior ficariam.
  announce().mockClear();
});

afterEach(() => {
  Platform.OS = os;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('aviso "New badge!" no player (3.16)', () => {
  it('Aluno, Badge no meio: só depois do CONTINUAR, anunciado, o toque passa; Badges e painel invalidados', async () => {
    const student = await signedUp();
    await openApp('/player', student);
    client.setQueryData(BADGES_QUERY_KEY, { badges: [], catalog: [] });
    client.setQueryData(DASHBOARD_QUERY_KEY, { name: 'Ana', xpTotal: 0, badgeCount: 0, units: [] });
    await answerChoice();
    // Na folha do Acerto, ainda sem aviso.
    expect(screen.queryByTestId('badge-toast')).toBeNull();
    expect(client.getQueryState(BADGES_QUERY_KEY)?.isInvalidated).toBe(true);
    expect(client.getQueryState(DASHBOARD_QUERY_KEY)?.isInvalidated).toBe(true);
    await fireEvent.press(button(CONTINUE_LABEL));
    const toast = await screen.findByTestId('badge-toast');
    expect(screen.getByText(BADGE_TOAST_TITLE)).toBeTruthy();
    expect(screen.getByText(MOCK_CORRECT_BADGE.name)).toBeTruthy();
    await waitFor(() =>
      expect(announce()).toHaveBeenCalledWith(
        badgeToastAnnouncement(MOCK_CORRECT_BADGE.name, MOCK_CORRECT_BADGE.criteria),
      ),
    );
    expect(StyleSheet.flatten(toast.props.style).pointerEvents).toBe('none');
    expect(StyleSheet.flatten(screen.getByTestId('player-overlay').props.style).pointerEvents).toBe('box-none');
    // O toque passa: a Atividade seguinte responde com o aviso na tela.
    const next = CHOICES[1]!;
    await fireEvent.press(screen.getByTestId(`choice-${next.items[0]!.itemKey}-A`));
    expect(screen.getByTestId(`choice-${next.items[0]!.itemKey}-A`).props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
  });

  it(`vários Badges de uma vez: um aviso por vez, na ordem, cada um some em ${BADGE_TOAST_MS} ms`, async () => {
    override[`POST ${STUDENT_ATTEMPTS}`] = attemptsWith([MOCK_SPEECH_BADGE, MOCK_CORRECT_BADGE]);
    const student = await signedUp();
    await openApp('/player', student);
    await answerChoice();
    jest.useFakeTimers();
    await fireEvent.press(button(CONTINUE_LABEL));
    expect(await screen.findByText(MOCK_SPEECH_BADGE.name)).toBeTruthy();
    expect(screen.queryByText(MOCK_CORRECT_BADGE.name)).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(BADGE_TOAST_MS);
    });
    expect(screen.queryByText(MOCK_SPEECH_BADGE.name)).toBeNull();
    expect(screen.getByText(MOCK_CORRECT_BADGE.name)).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(BADGE_TOAST_MS);
    });
    expect(screen.queryByTestId('badge-toast')).toBeNull();
  });

  it('Aluno, Badge na última Atividade: sem aviso; o Resumo lista o Badge com o texto alternativo', async () => {
    servedStage = { ...MOCK_STAGE, activities: [CHOICE] };
    const student = await signedUp();
    await openApp('/player', student);
    await answerChoice();
    await fireEvent.press(button(CONTINUE_LABEL));
    expect(await screen.findByTestId('stage-summary')).toBeTruthy();
    expect(screen.queryByTestId('badge-toast')).toBeNull();
    expect(screen.getByText(SUMMARY_BADGES)).toBeTruthy();
    expect(screen.getByRole('image', { name: badgeLabel(MOCK_CORRECT_BADGE) }).props.testID).toBe(
      'stage-badge-sharp-mind',
    );
  });

  it('Badge com arte remota (8.6) na última Atividade: o Resumo desenha a imagem pela URL dos newBadges', async () => {
    servedStage = { ...MOCK_STAGE, activities: [CHOICE] };
    override[`POST ${STUDENT_ATTEMPTS}`] = attemptsWith([REMOTE_CORRECT_BADGE]);
    const student = await signedUp();
    await openApp('/player', student);
    await answerChoice();
    await fireEvent.press(button(CONTINUE_LABEL));
    expect(await screen.findByTestId('stage-summary')).toBeTruthy();
    expect(screen.getByTestId('stage-badge-sharp-mind-remote', HIDDEN).props.source).toEqual({ uri: REMOTE_URL });
  });

  it('Visitante, Badge no meio: o mesmo aviso depois do CONTINUAR', async () => {
    await openApp('/player');
    await answerChoice();
    expect(screen.queryByTestId('badge-toast')).toBeNull();
    await fireEvent.press(button(CONTINUE_LABEL));
    expect(await screen.findByTestId('badge-toast')).toBeTruthy();
    await waitFor(() =>
      expect(announce()).toHaveBeenCalledWith(
        badgeToastAnnouncement(MOCK_CORRECT_BADGE.name, MOCK_CORRECT_BADGE.criteria),
      ),
    );
    // O corpo da Tentativa do Visitante não mudou: nada de Badge vai à API.
    const bodies = sent.filter((request) => request.path === VISITOR_ATTEMPTS).map((request) => request.body);
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) {
      expect(Object.keys(body ?? {}).sort()).toEqual(
        ['activityKey', 'answer', 'attemptId', 'deviceId', 'studyTimeMs', 'type', 'versionId'].sort(),
      );
    }
  });

  it('Badge pela conclusão (vista) chega ao aviso; o mesmo badgeKey de novo não repete aviso nem entrada no Resumo', async () => {
    servedStage = { ...MOCK_STAGE, activities: [DIALOGUE, CHOICE] };
    override[`POST ${STUDENT_COMPLETIONS}`] = attemptsWith([MOCK_STAGE_BADGE]);
    override[`POST ${STUDENT_ATTEMPTS}`] = attemptsWith([MOCK_STAGE_BADGE, MOCK_CORRECT_BADGE]);
    const student = await signedUp();
    const types = registry as ActivityRegistry;
    const previous = types.dialogue;
    types.dialogue = function Viewed({ activity, setFooter, advance }: ActivityProps) {
      useEffect(() => {
        setFooter({ label: VIEWED_LABEL, onPress: () => void advance({ outcome: 'viewed', xp: 0 }) });
      }, [setFooter, advance]);
      return <Text>{activity.activityKey}</Text>;
    };
    try {
      await openApp('/player', student);
      await fireEvent.press(await screen.findByRole('button', { name: VIEWED_LABEL }));
      expect(await screen.findByText(MOCK_STAGE_BADGE.name)).toBeTruthy();
      expect(ofRoute('POST', STUDENT_COMPLETIONS)).toHaveLength(1);
      await answerChoice();
      await fireEvent.press(button(CONTINUE_LABEL));
      expect(await screen.findByTestId('stage-summary')).toBeTruthy();
      expect(screen.getAllByTestId('stage-badge-meet-and-greet')).toHaveLength(1);
      expect(screen.getByTestId('stage-badge-sharp-mind')).toBeTruthy();
      const announced = announce().mock.calls.filter(
        ([text]) => text === badgeToastAnnouncement(MOCK_STAGE_BADGE.name, MOCK_STAGE_BADGE.criteria),
      );
      expect(announced.length).toBeLessThanOrEqual(1);
    } finally {
      types.dialogue = previous!;
    }
  });

  it('fechar o player com o aviso na tela: os relógios dele são limpos, sem anúncio depois', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    await openApp('/player');
    await answerChoice();
    jest.useFakeTimers();
    await fireEvent.press(button(CONTINUE_LABEL));
    expect(await screen.findByTestId('badge-toast')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: CLOSE_LABEL }));
    await act(async () => {
      jest.advanceTimersByTime(BADGE_TOAST_MS * 2);
    });
    expect(screen.queryByTestId('badge-toast')).toBeNull();
    expect(announce()).not.toHaveBeenCalledWith(
      badgeToastAnnouncement(MOCK_CORRECT_BADGE.name, MOCK_CORRECT_BADGE.criteria),
    );
    expect(errors).not.toHaveBeenCalled();
  });

  it('Visitante com Badge no fim do Estágio 1: o Resumo lista o Badge e o convite diz que ele só fica salvo com a conta', async () => {
    servedStage = { ...MOCK_STAGE, activities: [CHOICE] };
    await openApp('/player');
    await answerChoice();
    await fireEvent.press(button(CONTINUE_LABEL));
    expect(await screen.findByTestId('stage-invite')).toBeTruthy();
    expect(screen.getByTestId('stage-invite-badges')).toHaveTextContent(INVITE_BADGE);
    expect(screen.getByText(INVITE_BODY)).toBeTruthy();
    expect(screen.getByRole('image', { name: badgeLabel(MOCK_CORRECT_BADGE) })).toBeTruthy();
  });

  it('Visitante com dois Badges: o convite no plural', async () => {
    servedStage = { ...MOCK_STAGE, activities: [CHOICE] };
    override[`POST ${VISITOR_ATTEMPTS}`] = attemptsWith([MOCK_STAGE_BADGE, MOCK_CORRECT_BADGE]);
    await openApp('/player');
    await answerChoice();
    await fireEvent.press(button(CONTINUE_LABEL));
    expect(await screen.findByTestId('stage-invite-badges')).toHaveTextContent(INVITE_BADGES);
    expect(screen.getByTestId('stage-badge-meet-and-greet')).toBeTruthy();
    expect(screen.getByTestId('stage-badge-sharp-mind')).toBeTruthy();
  });

  it('Visitante sem Badge: o convite de sempre, sem a linha dos Badges', async () => {
    servedStage = { ...MOCK_STAGE, activities: [CHOICE] };
    override[`POST ${VISITOR_ATTEMPTS}`] = async (request) => {
      const response = await fromMock(request);
      const { data } = (await response.json()) as { data: Record<string, unknown> };
      const { newBadges: _newBadges, ...rest } = data;
      return json({ data: rest });
    };
    await openApp('/player');
    await answerChoice();
    await fireEvent.press(button(CONTINUE_LABEL));
    expect(await screen.findByTestId('stage-invite')).toBeTruthy();
    expect(screen.queryByTestId('stage-invite-badges')).toBeNull();
    expect(screen.queryByTestId('stage-badges')).toBeNull();
  });
});

/** A arte remota (8.6): uma chave fora do registro, com a URL no `media`. */
const REMOTE_KEY = 'image-badge-remote';
const REMOTE_URL = 'https://media.exemplo.test/media/unit-1/image-badge-remote.png';
const REMOTE_MEDIA = { [REMOTE_KEY]: { url: REMOTE_URL } };
const HIDDEN = { includeHiddenElements: true } as const;
const REMOTE_CORRECT_BADGE: NewBadge = { ...MOCK_CORRECT_BADGE, mediaKey: REMOTE_KEY, media: REMOTE_MEDIA };

const CATALOG = [
  { ...MOCK_STAGE_BADGE, earned: true, earnedAt: '2026-12-04T10:00:00Z' },
  { ...MOCK_SPEECH_BADGE, earned: false },
  { ...MOCK_CORRECT_BADGE, earned: false },
];

describe('tela Badges (3.16)', () => {
  it('catálogo com 1 ganho e 2 não: arte e badgeLabel no ganho; cadeado e "Locked: <nome>. <critério>" nos outros', async () => {
    override[`GET ${BADGES}`] = () => json({ data: { badges: [], catalog: CATALOG } });
    const student = await signedUp();
    await openApp('/badges', student);
    expect(await screen.findByRole('header', { name: BADGES_TITLE })).toBeTruthy();
    expect(await screen.findByRole('image', { name: badgeLabel(MOCK_STAGE_BADGE) })).toBeTruthy();
    expect(screen.getByRole('image', { name: lockedBadgeLabel(MOCK_SPEECH_BADGE) }).props.testID).toBe(
      'badge-locked-first-words',
    );
    expect(
      screen.getByRole('image', { name: `Locked: ${MOCK_CORRECT_BADGE.name}. ${MOCK_CORRECT_BADGE.criteria}` }),
    ).toBeTruthy();
    // Nome e critério visíveis em todos, na ordem da API.
    const names = CATALOG.map((entry) => screen.getByText(entry.name, { includeHiddenElements: true }));
    expect(names).toHaveLength(3);
    expect(screen.getByText(MOCK_SPEECH_BADGE.criteria, { includeHiddenElements: true })).toBeTruthy();
    const tiles = screen.getAllByTestId(/^badge-(meet-and-greet|first-words|sharp-mind)$/);
    expect(tiles.map((tile) => tile.props.testID)).toEqual([
      'badge-meet-and-greet',
      'badge-first-words',
      'badge-sharp-mind',
    ]);
  });

  it('mediaKey sem arte: cai no texto alternativo', async () => {
    override[`GET ${BADGES}`] = () =>
      json({ data: { badges: [], catalog: [{ ...CATALOG[0], mediaKey: 'badge-who-knows' }] } });
    const student = await signedUp();
    await openApp('/badges', student);
    expect(await screen.findByTestId('badge-art-meet-and-greet-missing')).toHaveTextContent(
      badgeLabel(MOCK_STAGE_BADGE),
    );
  });

  it('Badge com arte remota (8.6): a imagem pela URL do `media` da resposta', async () => {
    override[`GET ${BADGES}`] = () =>
      json({ data: { badges: [], catalog: [{ ...CATALOG[0], mediaKey: REMOTE_KEY }], media: REMOTE_MEDIA } });
    const student = await signedUp();
    await openApp('/badges', student);
    expect((await screen.findByTestId('badge-art-meet-and-greet-remote', HIDDEN)).props.source).toEqual({
      uri: REMOTE_URL,
    });
  });

  it('catálogo vazio: "No badges yet."', async () => {
    override[`GET ${BADGES}`] = () => json({ data: { badges: [], catalog: [] } });
    const student = await signedUp();
    await openApp('/badges', student);
    expect(await screen.findByText(NO_BADGES)).toBeTruthy();
  });

  it('erro: messageFor(code) e TRY AGAIN lê de novo', async () => {
    override[`GET ${BADGES}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    const student = await signedUp();
    await openApp('/badges', student);
    expect(await screen.findByText(messageFor('INTERNAL_ERROR'))).toBeTruthy();
    delete override[`GET ${BADGES}`];
    await fireEvent.press(button(BADGES_RETRY));
    await waitFor(() => expect(screen.getAllByTestId(/^badge-locked-/).length).toBeGreaterThan(0));
  });

  it('sem sessão: volta à casa do App', async () => {
    await openApp('/badges');
    await waitFor(() => expect(screen).toHavePathname('/app'));
  });
});

describe('entradas da tela Badges (3.16)', () => {
  it('painel: o stat BADGES é um botão "Badges: n. Open badges." que abre /badges', async () => {
    const student = await signedUp();
    await openApp('/app', student);
    const stat = await screen.findByRole('button', { name: openBadgesLabel(0) });
    await fireEvent.press(stat);
    await waitFor(() => expect(screen).toHavePathname('/badges'));
    expect(await screen.findByRole('header', { name: BADGES_TITLE })).toBeTruthy();
  });

  it('Conta: o Badge com arte remota (8.6) no perfil, pela URL do `media` dos Badges', async () => {
    const { earned: _earned, ...entry } = CATALOG[0]!;
    override[`GET ${BADGES}`] = () =>
      json({ data: { badges: [{ ...entry, mediaKey: REMOTE_KEY }], catalog: [], media: REMOTE_MEDIA } });
    const student = await signedUp();
    await openApp('/conta', student);
    expect((await screen.findByTestId('account-badge-meet-and-greet-remote', HIDDEN)).props.source).toEqual({
      uri: REMOTE_URL,
    });
  });

  it('Conta: SEE ALL BADGES abre /badges', async () => {
    const student = await signedUp();
    await openApp('/conta', student);
    await fireEvent.press(await screen.findByRole('button', { name: SEE_ALL_BADGES }));
    await waitFor(() => expect(screen).toHavePathname('/badges'));
  });
});
