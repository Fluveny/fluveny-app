// Matriz da 2.5 no App (painel do Aluno, sequência e retomada): uma linha por teste.
// O painel lê `GET /students/me/dashboard` (o mock calcula dos registros do Aluno, ou o
// teste responde à mão) e o player abre no Estágio e na Atividade da URL.
import type { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
import SignIn, { EMAIL_FIELD, PASSWORD_FIELD, SESSION_ENDED, SIGN_IN_LABEL } from '../../app/(public)/entrar';
import Root, { TRY_NOW } from '../../app/(public)/app';
import Account from '../../app/(student)/conta';
import SignUp, {
  ACCEPT_LABEL,
  BIRTH_FIELD,
  CREATE_LABEL,
  EMAIL_FIELD as SIGNUP_EMAIL_FIELD,
  NAME_FIELD,
  PASSWORD_FIELD as SIGNUP_PASSWORD_FIELD,
  PRONOUNS_LATER,
} from '../../app/(student)/cadastro';
import StageTwoInvite from '../../app/(student)/convite';
import Survey from '../../app/(student)/pesquisa';
import Player, { BACK_HOME_LABEL } from '../../app/(student)/player';
import { messageFor, NETWORK_ERROR, STAGE_LOCKED } from '../api/errors';
import { mockResponse } from '../api/mocks/handlers';
import {
  addMockOptionalActivity,
  CHOICE_VARIANTS_STAGE_KEY,
  expireMockSession,
  forceMockStageLocked,
  markMockConfirmationOverdue,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  mockRoutes,
  resetMockStudentRecords,
  resetMockStudents,
  resetMockVisitorRecords,
  seedMockStudentRecord,
  seedMockVisitorRecord,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { returnPath } from '../auth/sessionEnd';
import { forgetCachedSession } from '../auth/session';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../auth/student';
import { CONFIRM_TO_RECOVER, SIGN_OUT_LABEL, studentGreeting } from '../auth/StudentHome';
import type { Dashboard, DashboardUnit } from '../dashboard/dashboard';
import { focusUnit } from '../dashboard/dashboard';
import {
  ACCOUNT_LABEL,
  ALL_DONE,
  DASHBOARD_CONTINUE,
  DASHBOARD_RETRY,
  DASHBOARD_START,
  DASHBOARD_SUBTITLE,
  LOCKED_HINT,
  lockedUnitLine,
  NO_RESULT_LABEL,
  NO_UNIT,
  OPTIONAL_LINE,
  OPTIONAL_TRY,
  openBadgesLabel,
  optionalLabel,
  TAKE_SURVEY,
  UNLOCKED_SOON,
} from '../dashboard/StudentDashboard';
import { PRIVACY_VERSION, TERMS_VERSION } from '../legal/versions';
import { OFFLINE_LABEL, OFFLINE_TEXT } from '../network/text';
import { captureError } from '../observability/sentry';
import { CLOSE_LABEL } from '../player/PlayerFrame';
import { registry, type ActivityProps, type ActivityRegistry } from '../player/registry';
import { CHECK_LABEL, CONTINUE_LABEL, REVEAL_LABEL } from '../player/useEvaluation';
import { FEEDBACK_TITLES } from '../ui';
import { SURVEY_EYEBROW } from '../survey/SurveyScreen';
import { SURVEY_QUERY_KEY } from '../survey/survey';
import { visitorStore } from '../visitor/store';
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

const DASHBOARD = '/api/v1/students/me/dashboard';
const ATTEMPTS = '/api/v1/students/me/attempts';
const COMPLETIONS = '/api/v1/students/me/completions';
const STAGE_PATH = '/api/v1/units/unit-1/stages/stage-1';

const MOCK_STAGE = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data;
type StageActivity = (typeof MOCK_STAGE.activities)[number];
const CHOICES = MOCK_STAGE.activities.filter(
  (activity): activity is Extract<StageActivity, { type: 'choice' }> => activity.type === 'choice',
);
const CHOICE = CHOICES[0]!;
const DIALOGUE = MOCK_STAGE.activities.find((activity) => activity.type === 'dialogue')!;

/** O Estágio que a API responde (cada teste escolhe as Atividades). */
let servedStage: typeof MOCK_STAGE = { ...MOCK_STAGE, activities: [CHOICE, CHOICES[1]!, CHOICES[2]!] };

let override: Partial<Record<string, () => Response | Promise<Response>>> = {};

type Sent = { method: string; path: string; body: Record<string, unknown> | undefined };
const sent: Sent[] = [];
const ofRoute = (method: string, path: string) =>
  sent.filter((request) => request.method === method && request.path === path);

function apiResponds() {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = new URL(url).pathname;
    sent.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    const forced = override[`${method} ${path}`];
    if (forced) return forced();
    if (path === '/api/v1/meta') return json({ data: { minAppVersion: '0.0.0', activityTypes: [] } });
    if (path === STAGE_PATH) return json({ data: servedStage });
    if (path === '/api/v1/units/unit-1') return json(mockRoutes['/api/v1/units/{unitKey}'].get(new Request(url)));
    const routes = mockRoutes as unknown as Record<string, Record<string, (request: Request) => unknown>>;
    const resolve = routes[path]?.[method.toLowerCase()];
    if (!resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${path}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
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
async function signedUp(confirmed = true): Promise<StudentProfile> {
  const { data } = await mockRoutes['/api/v1/auth/signup'].post(
    new Request('http://mock/api/v1/auth/signup', {
      method: 'POST',
      headers: { 'X-Fluveny-Client': 'android' },
      body: JSON.stringify(ADULT),
    }),
  );
  global.__secureStore.set('fluveny.session', data.sessionToken!);
  forgetCachedSession();
  return { ...data.student, emailConfirmed: confirmed };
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
      '(public)/entrar': SignIn,
      '(student)/player': Player,
      '(student)/convite': StageTwoInvite,
      '(student)/cadastro': SignUp,
      '(student)/conta': Account,
      '(student)/pesquisa': Survey,
    },
    { initialUrl },
  );
}

const button = (name: string) => screen.getByRole('button', { name });

/** Responde a primeira Escolha com o Acerto (A, B, B). */
async function answerChoice() {
  for (const [item, letter] of ['A', 'B', 'B'].entries()) {
    await fireEvent.press(screen.getByTestId(`choice-${CHOICE.items[item]!.itemKey}-${letter}`));
  }
  await fireEvent.press(button(CHECK_LABEL));
}

/** O painel do mock para uma conta sem registros, com mudanças na Unit 1. */
function dashboard(unit: Partial<DashboardUnit> = {}, extra: Partial<Dashboard> = {}): Dashboard {
  return {
    name: 'Ana',
    xpTotal: 0,
    badgeCount: 0,
    units: [
      {
        unitKey: 'unit-1',
        order: 1,
        title: 'Unit 1',
        comingSoon: false,
        completed: false,
        locked: false,
        versionId: MOCK_STAGE.versionId,
        started: false,
        stagesCompleted: 0,
        stagesTotal: 1,
        stages: [{ stageKey: 'stage-1', title: 'Meet & Greet', state: 'CURRENT' }],
        next: { stageKey: 'stage-1', activityKey: CHOICE.activityKey, position: 1, total: 3 },
        ...unit,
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
  override[`GET ${DASHBOARD}`] = () => json({ data: body });
};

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
  servedStage = { ...MOCK_STAGE, activities: [CHOICE, CHOICES[1]!, CHOICES[2]!] };
  (captureError as jest.Mock).mockClear();
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = os;
  jest.restoreAllMocks();
});

describe('painel do Aluno (2.5)', () => {
  it('primeira vez: "Hi, {nome}!", COMEÇAR, 0, 0, 0/2 e "–"; o Estágio 1 em azul (do mock)', async () => {
    const student = await signedUp();
    await openApp('/app', student);
    expect(await screen.findByRole('header', { name: studentGreeting('Ana') })).toBeTruthy();
    expect(screen.getByText(DASHBOARD_SUBTITLE)).toBeTruthy();
    expect(button(DASHBOARD_START)).toBeTruthy();
    expect(screen.getByLabelText('0 XP')).toBeTruthy();
    expect(screen.getByLabelText('Total XP: 0')).toBeTruthy();
    expect(screen.getByLabelText(openBadgesLabel(0))).toBeTruthy();
    expect(screen.getByLabelText('Stages: 0 of 2')).toBeTruthy();
    expect(screen.getByLabelText(NO_RESULT_LABEL)).toBeTruthy();
    expect(screen.getByText('UNIT 1 · 0 OF 2 STAGES')).toBeTruthy();
    const card = screen.getByTestId('stage-card-stage-1');
    expect(card.props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
    expect(ofRoute('GET', DASHBOARD)).toHaveLength(1);
    expect(captureError).not.toHaveBeenCalled();
  });

  it('retomar: CONTINUAR abre o player em next ("3 OF 13" no painel, a Atividade 3 no player)', async () => {
    const student = await signedUp();
    answering(
      dashboard({
        started: true,
        next: { stageKey: 'stage-1', activityKey: CHOICES[2]!.activityKey, position: 3, total: 13 },
      }),
    );
    await openApp('/app', student);
    expect(await screen.findByText('ACTIVITY 3 OF 13')).toBeTruthy();
    await fireEvent.press(button(DASHBOARD_CONTINUE));
    await waitFor(() => expect(screen).toHavePathname('/player'));
    expect(screen).toHaveSearchParams({ unidade: 'unit-1', estagio: 'stage-1', atividade: CHOICES[2]!.activityKey });
    expect(await screen.findByText('3 OF 3')).toBeTruthy();
  });

  it('cartão atual: abre o Estágio do início, e a Atividade na tela vai para a URL', async () => {
    const student = await signedUp();
    answering(
      dashboard({
        started: true,
        next: { stageKey: 'stage-1', activityKey: CHOICES[1]!.activityKey, position: 2, total: 3 },
      }),
    );
    await openApp('/app', student);
    await fireEvent.press(await screen.findByTestId('stage-card-stage-1'));
    expect(await screen.findByText('1 OF 3')).toBeTruthy();
    await waitFor(() =>
      expect(screen).toHaveSearchParams({ unidade: 'unit-1', estagio: 'stage-1', atividade: CHOICE.activityKey }),
    );
  });

  it('concluído e bloqueado: ✓ tocável (abre do início); bloqueado sem toque e com o aviso ao leitor', async () => {
    const student = await signedUp();
    answering(
      dashboard({
        started: true,
        stagesCompleted: 1,
        stagesTotal: 3,
        averageResultPct: 87,
        stages: [
          { stageKey: 'stage-1', title: 'Meet & Greet', state: 'COMPLETED' },
          { stageKey: 'stage-2', title: 'Campus', state: 'CURRENT' },
          { stageKey: 'stage-3', title: 'Classes', state: 'LOCKED' },
        ],
        next: { stageKey: 'stage-2', activityKey: 'a-1', position: 1, total: 5 },
      }),
    );
    await openApp('/app', student);
    expect(await screen.findByLabelText('Stage 1, Meet & Greet, completed')).toBeTruthy();
    expect(screen.getByLabelText('Stage 2, Campus, current')).toBeTruthy();
    expect(screen.getByLabelText('Average result: 87%')).toBeTruthy();
    expect(screen.getByLabelText('Stages: 1 of 3')).toBeTruthy();
    const locked = screen.getByLabelText(`Stage 3, Classes. ${LOCKED_HINT}`);
    expect(locked.props.accessibilityRole).toBeUndefined();
    expect(locked.props.onPress).toBeUndefined();
    expect(screen.queryByRole('button', { name: /Estágio 3/ })).toBeNull();
    await fireEvent.press(screen.getByTestId('stage-card-stage-1'));
    await waitFor(() => expect(screen).toHavePathname('/player'));
    expect(await screen.findByText('1 OF 3')).toBeTruthy();
  });

  it('tudo concluído: sem botão e sem subtítulo, com a linha dos Estágios disponíveis', async () => {
    const student = await signedUp();
    answering(
      dashboard({
        started: true,
        stagesCompleted: 1,
        stages: [{ stageKey: 'stage-1', title: 'Meet & Greet', state: 'COMPLETED' }],
        next: undefined,
      }),
    );
    await openApp('/app', student);
    expect(await screen.findByText(ALL_DONE)).toBeTruthy();
    expect(screen.queryByTestId('dashboard-play')).toBeNull();
    expect(screen.queryByText(DASHBOARD_SUBTITLE)).toBeNull();
  });

  it('em breve: a Unit 2 bloqueada, sem toque', async () => {
    const student = await signedUp();
    await openApp('/app', student);
    const soon = await screen.findByLabelText(`Unit 2, ${lockedUnitLine(2)}`);
    expect(soon.props.accessibilityRole).toBeUndefined();
    expect(screen.queryByRole('button', { name: /Unit 2/ })).toBeNull();
  });

  it('sem nome: "Hi, friend!"', async () => {
    const student = await signedUp();
    answering(dashboard({}, { name: undefined }));
    await openApp('/app', { ...student, name: null });
    expect(await screen.findByRole('header', { name: 'Hi, friend!' })).toBeTruthy();
  });

  it('sem Unidade liberada: a linha, sem botão', async () => {
    const student = await signedUp();
    const body = dashboard();
    answering({ ...body, units: body.units.filter((unit) => unit.comingSoon) });
    await openApp('/app', student);
    expect(await screen.findByText(NO_UNIT)).toBeTruthy();
    expect(screen.queryByTestId('dashboard-play')).toBeNull();
  });

  it('gravou: o painel é relido, e ao fechar o player ele mostra os números novos', async () => {
    const student = await signedUp();
    await openApp('/app', student);
    await fireEvent.press(await screen.findByRole('button', { name: DASHBOARD_START }));
    // O mock começa o `next` na primeira Atividade do Estágio completo: fora do Estágio servido, a 1.
    expect(await screen.findByText('1 OF 3')).toBeTruthy();
    const before = ofRoute('GET', DASHBOARD).length;
    await answerChoice();
    expect(await screen.findByText(FEEDBACK_TITLES.correct)).toBeTruthy();
    await waitFor(() => expect(ofRoute('GET', DASHBOARD).length).toBeGreaterThan(before));
    await fireEvent.press(button(CONTINUE_LABEL));
    await fireEvent.press(button(CLOSE_LABEL));
    expect(await screen.findByLabelText('Total XP: 10')).toBeTruthy();
    expect(button(DASHBOARD_CONTINUE)).toBeTruthy();
  });

  it('outro aparelho: a mesma conta, com outro cache, vê o mesmo painel e o mesmo next', async () => {
    const student = await signedUp();
    await openApp('/app', student);
    await fireEvent.press(await screen.findByRole('button', { name: DASHBOARD_START }));
    expect(await screen.findByText('1 OF 3')).toBeTruthy();
    await answerChoice();
    expect(await screen.findByText(FEEDBACK_TITLES.correct)).toBeTruthy();
    await act(async () => {});
    const seen = client.getQueryData<Dashboard>(['student', 'dashboard']);
    // Outro aparelho: um cache novo, a mesma conta.
    await openApp('/app', student);
    expect(await screen.findByLabelText('Total XP: 10')).toBeTruthy();
    expect(button(DASHBOARD_CONTINUE)).toBeTruthy();
    await waitFor(() => expect(client.getQueryData<Dashboard>(['student', 'dashboard'])).toEqual(seen));
    expect(focusUnit(seen)?.next?.activityKey).toBeDefined();
  });

  it('leitura falha (500): a mensagem e TENTAR DE NOVO; a saudação, a faixa e o Sair ficam; Sentry', async () => {
    const student = await signedUp(false);
    override[`GET ${DASHBOARD}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await openApp('/app', student);
    expect(await screen.findByText(messageFor('INTERNAL_ERROR'))).toBeTruthy();
    expect(screen.getByRole('header', { name: studentGreeting('Ana') })).toBeTruthy();
    expect(screen.getByTestId('email-confirmation-banner')).toBeTruthy();
    expect(screen.getByRole('button', { name: ACCOUNT_LABEL })).toBeTruthy();
    expect(screen.queryByRole('button', { name: SIGN_OUT_LABEL })).toBeNull();
    expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }));
    delete override[`GET ${DASHBOARD}`];
    await fireEvent.press(button(DASHBOARD_RETRY));
    expect(await screen.findByRole('button', { name: DASHBOARD_START })).toBeTruthy();
  });

  it('sem rede: a faixa offline, o painel do cache, o botão "NO CONNECTION" e os cartões sem toque', async () => {
    const student = await signedUp();
    await openApp('/app', student);
    expect(await screen.findByRole('button', { name: DASHBOARD_START })).toBeTruthy();
    await act(async () => global.__setNetwork({ isConnected: false, isInternetReachable: false }));
    expect(await screen.findByText(OFFLINE_TEXT)).toBeTruthy();
    const play = screen.getByRole('button', { name: OFFLINE_LABEL });
    expect(play.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    const card = screen.getByTestId('stage-card-stage-1');
    expect(card.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.press(card);
    expect(screen).toHavePathname('/app');
    expect(screen.getByLabelText('Total XP: 0')).toBeTruthy();
  });

  it('volta da rede: o painel é relido uma vez e a faixa offline some', async () => {
    const student = await signedUp();
    await openApp('/app', student);
    expect(await screen.findByRole('button', { name: DASHBOARD_START })).toBeTruthy();
    await act(async () => global.__setNetwork({ isConnected: false, isInternetReachable: false }));
    expect(await screen.findByText(OFFLINE_TEXT)).toBeTruthy();
    const before = ofRoute('GET', DASHBOARD).length;
    await act(async () => global.__setNetwork({ isConnected: true, isInternetReachable: true }));
    await waitFor(() => expect(screen.queryByText(OFFLINE_TEXT)).toBeNull());
    await act(async () => {});
    expect(ofRoute('GET', DASHBOARD).length).toBe(before + 1);
  });

  it('sem rede e sem cache: uma mensagem só (a faixa) e TENTAR DE NOVO desabilitado', async () => {
    const student = await signedUp();
    global.__setNetwork({ isConnected: false, isInternetReachable: false });
    override[`GET ${DASHBOARD}`] = () => Promise.reject(new TypeError('Network request failed'));
    await openApp('/app', student);
    expect(await screen.findByText(OFFLINE_TEXT)).toBeTruthy();
    expect(screen.getAllByText(messageFor(NETWORK_ERROR))).toHaveLength(1);
    expect(button(DASHBOARD_RETRY).props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
  });

  it('painel sem name: a saudação usa o nome do perfil', async () => {
    const student = await signedUp();
    answering(dashboard({}, { name: undefined }));
    await openApp('/app', student);
    expect(await screen.findByRole('header', { name: studentGreeting('Ana') })).toBeTruthy();
  });

  it('faixa dos 7 dias: o texto da 2.8 no painel', async () => {
    const student = await signedUp(false);
    markMockConfirmationOverdue(ADULT.email);
    await openApp('/app', { ...student, emailConfirmationOverdue: true });
    expect(await screen.findByText(CONFIRM_TO_RECOVER)).toBeTruthy();
  });

  it('mock: o painel sem sessão dá 401', () => {
    expect(() => mockRoutes['/api/v1/students/me/dashboard'].get(new Request('http://mock'))).toThrow(
      expect.objectContaining({ status: 401, code: 'UNAUTHENTICATED' }),
    );
  });
});

describe('Atividade opcional depois da conclusão (3.8)', () => {
  const optionalNext = { stageKey: 'stage-1', activityKey: CHOICES[1]!.activityKey, position: 2, total: 3 };

  it('concluído com optionalNext: a linha e o TRY IT, que abre o player nessa Atividade; o cartão abre do início', async () => {
    const student = await signedUp();
    answering(
      dashboard({
        started: true,
        stagesCompleted: 1,
        stagesTotal: 2,
        stages: [
          { stageKey: 'stage-1', title: 'Meet & Greet', state: 'COMPLETED', optionalNext },
          { stageKey: 'stage-2', title: 'Campus', state: 'CURRENT' },
        ],
        next: { stageKey: 'stage-2', activityKey: 'a-1', position: 1, total: 5 },
      }),
    );
    await openApp('/app', student);
    expect(await screen.findByText(OPTIONAL_LINE)).toBeTruthy();
    // O cartão concluído não muda: mesmo rótulo e sem a linha "ACTIVITY n OF m".
    expect(screen.getByLabelText('Stage 1, Meet & Greet, completed')).toBeTruthy();
    expect(screen.queryByText('ACTIVITY 2 OF 3')).toBeNull();
    const tryIt = screen.getByRole('button', { name: optionalLabel(1, 'Meet & Greet') });
    expect(screen.getByText(OPTIONAL_TRY)).toBeTruthy();
    await fireEvent.press(tryIt);
    await waitFor(() =>
      expect(screen).toHaveSearchParams({ unidade: 'unit-1', estagio: 'stage-1', atividade: CHOICES[1]!.activityKey }),
    );
    expect(await screen.findByText('2 OF 3')).toBeTruthy();
  });

  it('só no concluído: sem optionalNext ou fora de COMPLETED, nada de linha nem TRY IT', async () => {
    const student = await signedUp();
    answering(
      dashboard({
        started: true,
        stagesCompleted: 1,
        stagesTotal: 3,
        stages: [
          { stageKey: 'stage-1', title: 'Meet & Greet', state: 'COMPLETED' },
          { stageKey: 'stage-2', title: 'Campus', state: 'CURRENT', optionalNext },
          { stageKey: 'stage-3', title: 'Classes', state: 'LOCKED', optionalNext },
        ],
        next: { stageKey: 'stage-2', activityKey: 'a-1', position: 1, total: 5 },
      }),
    );
    await openApp('/app', student);
    expect(await screen.findByLabelText('Stage 1, Meet & Greet, completed')).toBeTruthy();
    expect(screen.queryByText(OPTIONAL_LINE)).toBeNull();
    expect(screen.queryByText(OPTIONAL_TRY)).toBeNull();
  });

  it('sem rede: o TRY IT fica desabilitado', async () => {
    const student = await signedUp();
    answering(
      dashboard({
        started: true,
        stagesCompleted: 1,
        stages: [{ stageKey: 'stage-1', title: 'Meet & Greet', state: 'COMPLETED', optionalNext }],
        next: undefined,
      }),
    );
    await openApp('/app', student);
    const tryIt = await screen.findByRole('button', { name: optionalLabel(1, 'Meet & Greet') });
    await act(async () => global.__setNetwork({ isConnected: false, isInternetReachable: false }));
    await waitFor(() => expect(tryIt).toBeDisabled());
  });

  it('mock: a Atividade nova não reabre o Estágio concluído e vira optionalNext até ter registro', async () => {
    const student = await signedUp();
    const keys = MOCK_STAGE.activities.map((activity) => activity.activityKey);
    const fresh = keys[keys.length - 1]!;
    addMockOptionalActivity(fresh);
    for (const activityKey of keys.slice(0, -1)) {
      seedMockStudentRecord(student.email, { activityKey, outcome: 'VIEWED', xpAwarded: 0, studyTimeMs: 0 });
    }
    const read = () =>
      mockRoutes[DASHBOARD].get(
        new Request(`http://mock${DASHBOARD}`, {
          headers: { Authorization: `Bearer ${global.__secureStore.get('fluveny.session')}` },
        }),
      ).data.units[0]!;
    let unit = read();
    expect(unit.stages[0]).toMatchObject({
      state: 'COMPLETED',
      optionalNext: { stageKey: 'stage-1', activityKey: fresh, position: keys.length, total: keys.length },
    });
    // O `next` segue no Estágio seguinte, não na Atividade nova.
    expect(unit.next?.stageKey).toBe(CHOICE_VARIANTS_STAGE_KEY);
    seedMockStudentRecord(student.email, { activityKey: fresh, outcome: 'SKIPPED', xpAwarded: 0, studyTimeMs: 0 });
    unit = read();
    expect(unit.stages[0]).toEqual({ stageKey: 'stage-1', title: 'Meet & Greet', state: 'COMPLETED' });
  });
});

describe('Unidade concluída e Unit 2 (3.9)', () => {
  it('Unit 1 não concluída: a Unit 2 mostra "Finish Unit 1 to unlock", com cadeado, a 60% e sem toque', async () => {
    const student = await signedUp();
    answering(dashboard());
    await openApp('/app', student);
    const soon = await screen.findByTestId('coming-soon-unit-2');
    expect(soon.props.accessibilityLabel).toBe('Unit 2, Finish Unit 1 to unlock');
    expect(soon).toHaveStyle({ opacity: 0.6 });
    expect(within(soon).getByTestId('icon-lock', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('Finish Unit 1 to unlock')).toBeTruthy();
    expect(screen.queryByText(UNLOCKED_SOON)).toBeNull();
    expect(screen.queryByRole('button', { name: /Unit 2/ })).toBeNull();
  });

  it('Unit 1 concluída com optionalNext: TRY IT no Estágio, Badge no número e a Unit 2 "Unlocked · coming soon"', async () => {
    const student = await signedUp();
    const optionalNext = { stageKey: 'stage-1', activityKey: CHOICES[1]!.activityKey, position: 2, total: 3 };
    const body = dashboard(
      {
        started: true,
        completed: true,
        stagesCompleted: 1,
        stages: [{ stageKey: 'stage-1', title: 'Meet & Greet', state: 'COMPLETED', optionalNext }],
        next: undefined,
      },
      { badgeCount: 1 },
    );
    body.units[1] = { ...body.units[1]!, locked: false };
    answering(body);
    await openApp('/app', student);
    expect(await screen.findByText(UNLOCKED_SOON)).toBeTruthy();
    const soon = screen.getByTestId('coming-soon-unit-2');
    // O "·" fica só no texto visível: o leitor de tela ouve a vírgula.
    expect(soon.props.accessibilityLabel).toBe('Unit 2, Unlocked, coming soon');
    expect(soon).not.toHaveStyle({ opacity: 0.6 });
    expect(within(soon).queryByTestId('icon-lock', { includeHiddenElements: true })).toBeNull();
    expect(within(soon).getByTestId('icon-star', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('Finish Unit 1 to unlock')).toBeNull();
    expect(screen.getByLabelText(openBadgesLabel(1))).toBeTruthy();
    expect(screen.getByText(ALL_DONE)).toBeTruthy();
    expect(screen.getByText(OPTIONAL_LINE)).toBeTruthy();
    expect(screen.getByRole('button', { name: optionalLabel(1, 'Meet & Greet') })).toBeTruthy();
  });

  it('mock: os dois Estágios registrados concluem a Unidade, com o Badge, e destravam a Unit 2 no painel', async () => {
    const student = await signedUp();
    for (const stageKey of ['stage-1', CHOICE_VARIANTS_STAGE_KEY]) {
      const { activities } = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(
        new Request(`http://mock/api/v1/units/unit-1/stages/${stageKey}`),
      ).data;
      for (const activity of activities) {
        seedMockStudentRecord(student.email, {
          activityKey: activity.activityKey,
          outcome: 'VIEWED',
          xpAwarded: 0,
          studyTimeMs: 0,
        });
      }
    }
    await openApp('/app', student);
    expect(await screen.findByText(UNLOCKED_SOON)).toBeTruthy();
    expect(screen.getByLabelText(openBadgesLabel(1))).toBeTruthy();
    expect(screen.getByLabelText('Stages: 2 of 2')).toBeTruthy();
  });
});

describe('player no Estágio e na Atividade (2.5)', () => {
  it('Atividade sumiu: `atividade` fora do Estágio começa na Atividade 1', async () => {
    const student = await signedUp();
    await openApp('/player?unidade=unit-1&estagio=stage-1&atividade=nao-existe', student);
    expect(await screen.findByText('1 OF 3')).toBeTruthy();
  });

  it('Estágio fora da Unidade: NOT_FOUND', async () => {
    const student = await signedUp();
    await openApp('/player?unidade=unit-1&estagio=stage-9', student);
    expect(await screen.findByText(messageFor('NOT_FOUND'))).toBeTruthy();
  });

  it('parâmetro mal formado é ignorado: o primeiro Estágio, Atividade 1', async () => {
    const student = await signedUp();
    await openApp('/player?estagio=..%2Fx&atividade=ABC', student);
    expect(await screen.findByText('1 OF 3')).toBeTruthy();
  });

  it('Visitante: ignora os parâmetros (Estágio 1, Atividade 1) e não muda a URL', async () => {
    await openApp(`/player?estagio=stage-2&atividade=${CHOICES[2]!.activityKey}`);
    expect(await screen.findByText('1 OF 3')).toBeTruthy();
    await act(async () => {});
    expect(screen).toHaveSearchParams({ estagio: 'stage-2', atividade: CHOICES[2]!.activityKey });
    expect(sent.some((request) => request.path.startsWith('/api/v1/students/me'))).toBe(false);
  });

  it('401 no meio: Entrar com o volta do player; depois, a mesma Atividade, do início', async () => {
    const student = await signedUp();
    await openApp(`/player?unidade=unit-1&estagio=stage-1&atividade=${CHOICES[1]!.activityKey}`, student);
    expect(await screen.findByText('2 OF 3')).toBeTruthy();
    expireMockSession();
    await act(async () => {
      await client.refetchQueries({ queryKey: STUDENT_QUERY_KEY });
    });
    expect(await screen.findByText(SESSION_ENDED)).toBeTruthy();
    expect(screen).toHaveSearchParams({
      volta: `/player?unidade=unit-1&estagio=stage-1&atividade=${CHOICES[1]!.activityKey}`,
      motivo: 'sessao',
    });
    await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), ADULT.email);
    await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), ADULT.password);
    await fireEvent.press(button(SIGN_IN_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/player'));
    expect(await screen.findByText('2 OF 3')).toBeTruthy();
  });

  it('volta adulterado: só a casa do App ou o player com os parâmetros válidos', () => {
    expect(returnPath('/player?unidade=unit-1&estagio=stage-1&atividade=..%2Fx')).toBe(
      '/player?unidade=unit-1&estagio=stage-1',
    );
    expect(returnPath('/player?atividade=a-1&next=https%3A%2F%2Fmal.test')).toBe('/player?atividade=a-1');
    expect(returnPath('/player?unidade=UNIT')).toBe('/player');
    expect(returnPath('/player?unidade=%E0%A4%A')).toBe('/player');
    expect(returnPath(`/player?atividade=${'a'.repeat(129)}`)).toBe('/player');
    expect(returnPath('/cadastro?unidade=unit-1')).toBe('/app');
    expect(returnPath('//mal.test/player?unidade=unit-1')).toBe('/app');
    expect(returnPath('/?atividade=a-1')).toBe('/app');
  });
});

describe('Estágio travado (2.5)', () => {
  it('409 na Tentativa: a mensagem e VOLTAR AO INÍCIO; o painel é relido; sem Sentry nem repetição', async () => {
    const student = await signedUp();
    await openApp('/app', student);
    await fireEvent.press(await screen.findByRole('button', { name: DASHBOARD_START }));
    expect(await screen.findByText('1 OF 3')).toBeTruthy();
    forceMockStageLocked(true);
    const before = ofRoute('GET', DASHBOARD).length;
    await answerChoice();
    expect(await screen.findByText(messageFor(STAGE_LOCKED))).toBeTruthy();
    await waitFor(() => expect(ofRoute('GET', DASHBOARD).length).toBeGreaterThan(before));
    expect(ofRoute('POST', ATTEMPTS)).toHaveLength(1);
    expect(captureError).not.toHaveBeenCalled();
    await fireEvent.press(button(BACK_HOME_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/app'));
    expect(await screen.findByLabelText('Total XP: 0')).toBeTruthy();
  });

  it('409 no reveal: a tela do Estágio travado, sem Sentry', async () => {
    const student = await signedUp();
    await openApp('/player', student);
    expect(await screen.findByText('1 OF 3')).toBeTruthy();
    for (const [item, letter] of ['B', 'B', 'B'].entries()) {
      await fireEvent.press(screen.getByTestId(`choice-${CHOICE.items[item]!.itemKey}-${letter}`));
    }
    await fireEvent.press(button(CHECK_LABEL));
    expect(await screen.findByText(FEEDBACK_TITLES.wrong)).toBeTruthy();
    forceMockStageLocked(true);
    await fireEvent.press(button(REVEAL_LABEL));
    expect(await screen.findByText(messageFor(STAGE_LOCKED))).toBeTruthy();
    expect(button(BACK_HOME_LABEL)).toBeTruthy();
    expect(captureError).not.toHaveBeenCalled();
  });

  it('409 na conclusão: a mesma tela, sem mensagem no rodapé nem Sentry; sem rede, VOLTAR AO INÍCIO fica', async () => {
    servedStage = { ...MOCK_STAGE, activities: [DIALOGUE, CHOICE] };
    const types = registry as ActivityRegistry;
    const previous = types.dialogue;
    types.dialogue = function Viewed({ setFooter, advance }: ActivityProps) {
      useEffect(() => {
        setFooter({ label: 'PULAR', onPress: () => void advance({ outcome: 'viewed', xp: 0 }) });
      }, [setFooter, advance]);
      return null;
    };
    try {
      const student = await signedUp();
      await openApp('/player', student);
      expect(await screen.findByText('1 OF 2')).toBeTruthy();
      forceMockStageLocked(true);
      await fireEvent.press(button('PULAR'));
      expect(await screen.findByText(messageFor(STAGE_LOCKED))).toBeTruthy();
      expect(ofRoute('POST', COMPLETIONS)).toHaveLength(1);
      expect(captureError).not.toHaveBeenCalled();
      await act(async () => global.__setNetwork({ isConnected: false, isInternetReachable: false }));
      expect(button(BACK_HOME_LABEL)).toBeTruthy();
    } finally {
      types.dialogue = previous!;
    }
  });

  it('Visitante: o mock não trava as rotas dele', async () => {
    forceMockStageLocked(true);
    await openApp('/app');
    expect(await screen.findByRole('button', { name: TRY_NOW })).toBeTruthy();
    await fireEvent.press(button(TRY_NOW));
    expect(await screen.findByText('1 OF 3')).toBeTruthy();
    await answerChoice();
    expect(await screen.findByText(FEEDBACK_TITLES.correct)).toBeTruthy();
  });
});

describe('migração do Visitante (2.6)', () => {
  it('do convite ao painel: s1 concluído, o XP do Visitante e a loja só com o deviceId', async () => {
    const deviceId = await visitorStore.deviceId();
    await visitorStore.setVariable('name', 'Ana');
    await visitorStore.setVariable('country', 'Brazil');
    let xp = 0;
    for (const activity of MOCK_STAGE.activities) {
      const receipt = seedMockVisitorRecord(deviceId, activity.activityKey, 10);
      await visitorStore.recordReceipt(activity.activityKey, receipt);
      await visitorStore.recordProgress({ activityKey: activity.activityKey, outcome: 'completed', xp: 10 });
      xp += 10;
    }
    await openApp('/cadastro?de=convite');
    await waitFor(() => expect(screen.getByLabelText(NAME_FIELD).props.value).toBe('Ana'));
    await fireEvent.changeText(screen.getByLabelText(SIGNUP_EMAIL_FIELD), 'ana@exemplo.test');
    await fireEvent.changeText(screen.getByLabelText(BIRTH_FIELD), '20051990');
    await fireEvent.changeText(screen.getByLabelText(SIGNUP_PASSWORD_FIELD), 'segredo123');
    await fireEvent.press(screen.getByRole('checkbox', { name: ACCEPT_LABEL }));
    await fireEvent.press(button(CREATE_LABEL));
    await fireEvent.press(await screen.findByRole('button', { name: PRONOUNS_LATER }));
    expect(await screen.findByLabelText('Stage 1, Meet & Greet, completed')).toBeTruthy();
    expect(screen.getByLabelText(`Total XP: ${xp}`)).toBeTruthy();
    expect(await visitorStore.receipts()).toEqual([]);
    expect(await visitorStore.progress()).toEqual([]);
    expect(await visitorStore.variables()).toEqual({});
    expect(await visitorStore.deviceId()).toBe(deviceId);
  });
});

describe('entrada da pesquisa no painel (3.10)', () => {
  const SURVEY = '/api/v1/students/me/survey';
  const completedUnit = () =>
    dashboard({
      started: true,
      completed: true,
      stagesCompleted: 1,
      stages: [{ stageKey: 'stage-1', title: 'Meet & Greet', state: 'COMPLETED' }],
      next: undefined,
    });

  it('Unidade concluída e pesquisa não respondida: TAKE THE QUICK SURVEY abre a pesquisa', async () => {
    const student = await signedUp();
    answering(completedUnit());
    await openApp('/app', student);
    await fireEvent.press(await screen.findByRole('button', { name: TAKE_SURVEY }));
    await waitFor(() => expect(screen).toHavePathname('/pesquisa'));
    expect(await screen.findByText(SURVEY_EYEBROW)).toBeTruthy();
  });

  it('pesquisa respondida: sem o botão', async () => {
    const student = await signedUp();
    answering(completedUnit());
    override[`GET ${SURVEY}`] = () => json({ data: { answered: true, answeredAt: '2026-12-03T10:00:00Z' } });
    await openApp('/app', student);
    expect(await screen.findByText(ALL_DONE)).toBeTruthy();
    // A leitura assentou (com `answered: true`) antes de conferir a ausência.
    await waitFor(() => expect(client.getQueryState(SURVEY_QUERY_KEY)?.status).toBe('success'));
    expect(screen.queryByRole('button', { name: TAKE_SURVEY })).toBeNull();
  });

  it('falha da leitura: sem o botão', async () => {
    const student = await signedUp();
    answering(completedUnit());
    override[`GET ${SURVEY}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await openApp('/app', student);
    expect(await screen.findByText(ALL_DONE)).toBeTruthy();
    // A leitura falhou de fato antes de conferir a ausência.
    await waitFor(() => expect(client.getQueryState(SURVEY_QUERY_KEY)?.status).toBe('error'));
    expect(screen.queryByRole('button', { name: TAKE_SURVEY })).toBeNull();
  });

  it('Unidade não concluída: sem o botão e sem a consulta', async () => {
    const student = await signedUp();
    answering(dashboard());
    await openApp('/app', student);
    expect(await screen.findByTestId('coming-soon-unit-2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: TAKE_SURVEY })).toBeNull();
    expect(sent.filter((request) => request.path === SURVEY)).toHaveLength(0);
  });
});
