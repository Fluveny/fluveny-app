// Matriz da 3.9 no App (conclusão da Unidade e Badge): a tela `UnitDone` no fim do
// último Estágio, o fallback para o Resumo do Estágio e o perfil com o Badge na
// Conta. O Aluno joga contra as rotas `/students/me/*` do mock, que concluem a
// Unidade com os dois Estágios dela (o 1 e o `choice-variants`) registrados.
import type { QueryClient } from '@tanstack/react-query';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
import Root from '../../app/(public)/app';
import Account from '../../app/(student)/conta';
import Survey from '../../app/(student)/pesquisa';
import Player from '../../app/(student)/player';
import { mockResponse } from '../api/mocks/handlers';
import {
  CHOICE_VARIANTS_STAGE_KEY,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  mockRoutes,
  resetMockStudentRecords,
  resetMockStudents,
  resetMockVisitorRecords,
  seedMockStudentRecord,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { DEFAULT_AVATAR_LABEL, NO_BADGE_YET } from '../auth/AccountScreen';
import { forgetCachedSession } from '../auth/session';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../auth/student';
import { DASHBOARD_QUERY_KEY, type Dashboard } from '../dashboard/dashboard';
import { messageFor } from '../api/errors';
import { PRIVACY_VERSION, TERMS_VERSION } from '../legal/versions';
import { captureError } from '../observability/sentry';
import { TAKE_SURVEY, unitDoneLine, UNIT_DONE_CONTINUE, UNIT_DONE_SOON } from '../player/UnitDone';
import {
  COMMENT_LABEL,
  CONFIDENCE_QUESTION,
  SURVEY_CLOSE_LABEL,
  SURVEY_CONTINUE,
  SURVEY_EYEBROW,
  SURVEY_SEND,
  SURVEY_THANKS,
  SURVEY_THANKS_LINE,
} from '../survey/SurveyScreen';
import { SURVEY_QUERY_KEY } from '../survey/survey';
import { CHECK_LABEL, CONTINUE_LABEL } from '../player/useEvaluation';
import { FEEDBACK_TITLES } from '../ui';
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

const STAGE_PATH = '/api/v1/units/unit-1/stages/stage-1';
const UNIT_PATH = '/api/v1/units/unit-1';
const UNIT_SUMMARY = '/api/v1/students/me/units/unit-1/summary';
const STAGE_SUMMARY = '/api/v1/students/me/units/unit-1/stages/stage-1/summary';
const BADGES = '/api/v1/students/me/badges';
const ATTEMPTS = '/api/v1/students/me/attempts';
const HIDDEN = { includeHiddenElements: true } as const;
const BADGE_LABEL = 'Campus Explorer badge. Finish every stage of Unit 1.';

const MOCK_STAGE = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data;
const VARIANTS = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(
  new Request(`http://mock/api/v1/units/unit-1/stages/${CHOICE_VARIANTS_STAGE_KEY}`),
).data;
type StageActivity = (typeof MOCK_STAGE.activities)[number];
/** A primeira Escolha do mock: três itens, certos com A, B e B (xp 10). */
const CHOICE = MOCK_STAGE.activities.find(
  (activity): activity is Extract<StageActivity, { type: 'choice' }> => activity.type === 'choice',
)!;

/** A Unidade que a API responde: por padrão, só o Estágio 1, que é então o último. */
let unitStages: 'last' | 'both' = 'last';
let override: Partial<Record<string, () => Response | Promise<Response>>> = {};

type Sent = { method: string; path: string; body?: unknown };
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
    if (path === STAGE_PATH) return json({ data: { ...MOCK_STAGE, activities: [CHOICE] } });
    if (path === UNIT_PATH) {
      const unit = mockRoutes['/api/v1/units/{unitKey}'].get(new Request(url)).data;
      return json({ data: { ...unit, stages: unitStages === 'last' ? unit.stages.slice(0, 1) : unit.stages } });
    }
    const routes = mockRoutes as unknown as Record<string, Record<string, (request: Request) => unknown>>;
    const route = /\/students\/me\/units\/[^/]+\/stages\/[^/]+\/summary$/.test(path)
      ? '/api/v1/students/me/units/{unitKey}/stages/{stageKey}/summary'
      : /\/students\/me\/units\/[^/]+\/summary$/.test(path)
        ? '/api/v1/students/me/units/{unitKey}/summary'
        : path;
    const resolve = routes[route]?.[method.toLowerCase()];
    if (!resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${route}`;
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

/**
 * Registra o resto da Unidade do mock (o Estágio 1 sem a Escolha servida, com
 * uma pulada, e todo o `choice-variants`, se `variants`): só falta a Escolha.
 */
function seedRest(variants = true) {
  let skipped = 1;
  for (const activity of MOCK_STAGE.activities) {
    if (activity.activityKey === CHOICE.activityKey) continue;
    seedMockStudentRecord(ADULT.email, {
      activityKey: activity.activityKey,
      outcome: skipped-- > 0 ? 'SKIPPED' : 'VIEWED',
      xpAwarded: 0,
      studyTimeMs: 60_000,
    });
  }
  if (!variants) return;
  for (const activity of VARIANTS.activities) {
    seedMockStudentRecord(ADULT.email, {
      activityKey: activity.activityKey,
      outcome: 'VIEWED',
      xpAwarded: 0,
      studyTimeMs: 0,
    });
  }
}

/** O painel em cache na abertura do player (o Aluno vem do painel). */
function cachedDashboard(name: string | undefined, completed = false): Dashboard {
  return {
    ...(name ? { name } : {}),
    xpTotal: 0,
    badgeCount: 0,
    units: [
      {
        unitKey: 'unit-1',
        order: 1,
        title: 'Unit 1',
        comingSoon: false,
        completed,
        locked: false,
        versionId: MOCK_STAGE.versionId,
        started: true,
        stagesCompleted: 0,
        stagesTotal: 1,
        stages: [{ stageKey: 'stage-1', title: 'Meet & Greet', state: 'CURRENT' }],
      },
    ],
  };
}

let client: QueryClient;

async function open(initialUrl: string, student: StudentProfile, dashboard?: Dashboard) {
  client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  client.setQueryData(STUDENT_QUERY_KEY, student);
  if (dashboard) client.setQueryData(DASHBOARD_QUERY_KEY, dashboard);
  await renderRouter(
    {
      _layout: () => (
        <AppProviders client={client}>
          <RootStack />
        </AppProviders>
      ),
      '(public)/app': Root,
      '(student)/player': Player,
      '(student)/conta': Account,
      '(student)/pesquisa': Survey,
    },
    { initialUrl },
  );
}

const PLAYER_URL = '/player?unidade=unit-1&estagio=stage-1';
const button = (name: string) => screen.getByRole('button', { name });

/** Responde a Escolha com o Acerto e toca CONTINUAR: o fim do Estágio. */
async function finishChoice() {
  expect(await screen.findByText('1 OF 1')).toBeTruthy();
  for (const [item, letter] of ['A', 'B', 'B'].entries()) {
    await fireEvent.press(screen.getByTestId(`choice-${CHOICE.items[item]!.itemKey}-${letter}`));
  }
  await fireEvent.press(button(CHECK_LABEL));
  expect(await screen.findByText(FEEDBACK_TITLES.correct)).toBeTruthy();
  await fireEvent.press(button(CONTINUE_LABEL));
}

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
  unitStages = 'last';
  sent.length = 0;
  (captureError as jest.Mock).mockClear();
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = os;
  jest.restoreAllMocks();
});

describe('conclusão da Unidade no player (3.9)', () => {
  it('fim do último Estágio: a tela azul com o Badge acessível, o nome do painel, XP, média, puladas e tempo', async () => {
    const student = await signedUp();
    seedRest();
    await open(PLAYER_URL, student, cachedDashboard('Rafael'));
    await finishChoice();
    expect(await screen.findByTestId('unit-done')).toBeTruthy();
    expect(ofRoute('GET', UNIT_SUMMARY)).toHaveLength(1);
    expect(ofRoute('GET', STAGE_SUMMARY)).toHaveLength(0);
    expect(screen.getByRole('header', { name: 'Campus Explorer' })).toBeTruthy();
    expect(screen.getByRole('image', { name: BADGE_LABEL })).toBeTruthy();
    expect(screen.getByTestId('unit-done-line')).toHaveTextContent(unitDoneLine('Rafael'));
    expect(unitDoneLine('Rafael')).toBe(
      'Rafael, you introduced yourself, described people, ordered a coffee and created your college profile.',
    );
    expect(screen.getByLabelText('10 XP')).toBeTruthy();
    expect(screen.getByLabelText('Average result: 100%')).toBeTruthy();
    expect(screen.getByLabelText('1 activity skipped')).toBeTruthy();
    expect(screen.getByLabelText(/^Study time: \d+ minutes?$/)).toBeTruthy();
    expect(screen.getByText(UNIT_DONE_SOON)).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Unit 1 complete. Campus Explorer badge.');
    expect(captureError).not.toHaveBeenCalled();
    await fireEvent.press(button(UNIT_DONE_CONTINUE));
    await waitFor(() => expect(screen).toHavePathname('/app'));
  });

  it('artes remotas (8.6): o Badge da Unidade pelo `media` do resumo e o do Estágio pelo `media` dos newBadges', async () => {
    const unitUrl = 'https://media.exemplo.test/media/unit-1/image-unit-remote.png';
    const stageUrl = 'https://media.exemplo.test/media/unit-1/image-stage-remote.png';
    // A requisição em curso (a última do `fetch`), respondida pelo mock com a sessão dela.
    const viaMock = async () => {
      const [input, init] = (global.fetch as jest.Mock).mock.calls.at(-1)! as [string, RequestInit | undefined];
      const url = String(input);
      const routes = mockRoutes as unknown as Record<string, Record<string, (request: Request) => unknown>>;
      const route = url.includes('/summary') ? '/api/v1/students/me/units/{unitKey}/summary' : ATTEMPTS;
      const response = await mockResponse(
        routes[route]!.get ?? routes[route]!.post!,
        new Request(url, init),
        200,
        false,
      );
      return (await response.json()) as { data: Record<string, unknown> };
    };
    override[`GET ${UNIT_SUMMARY}`] = async () => {
      const { data } = await viaMock();
      const badge = data.badge as Record<string, unknown>;
      return json({
        data: {
          ...data,
          badge: { ...badge, mediaKey: 'image-unit-remote' },
          media: { 'image-unit-remote': { url: unitUrl } },
        },
      });
    };
    override[`POST ${ATTEMPTS}`] = async () => {
      const { data } = await viaMock();
      const stageBadge = {
        badgeKey: 'panel-badge',
        unitKey: 'unit-1',
        name: 'Panel Badge',
        mediaKey: 'image-stage-remote',
        criteria: 'Finish the choice.',
        media: { 'image-stage-remote': { url: stageUrl } },
      };
      return json({ data: { ...data, newBadges: [...((data.newBadges as unknown[]) ?? []), stageBadge] } });
    };
    const student = await signedUp();
    seedRest();
    await open(PLAYER_URL, student, cachedDashboard('Rafael'));
    await finishChoice();
    expect(await screen.findByTestId('unit-done')).toBeTruthy();
    expect(screen.getByTestId('unit-done-badge-remote', HIDDEN).props.source).toEqual({ uri: unitUrl });
    expect(screen.getByTestId('unit-done-also-panel-badge-remote', HIDDEN).props.source).toEqual({ uri: stageUrl });
  });

  it('sem nome no painel nem no perfil: a frase sem o prefixo', async () => {
    const student = await signedUp();
    seedRest();
    await open(PLAYER_URL, { ...student, name: null }, cachedDashboard(undefined));
    await finishChoice();
    expect(await screen.findByTestId('unit-done-line')).toHaveTextContent(
      'You introduced yourself, described people, ordered a coffee and created your college profile.',
    );
  });

  it('redução de movimento: o Badge parado e sem confete', async () => {
    const student = await signedUp();
    seedRest();
    await open(PLAYER_URL, student, cachedDashboard('Ana'));
    await finishChoice();
    expect(await screen.findByTestId('unit-done-badge-still')).toBeTruthy();
    expect(screen.queryByTestId('unit-done-badge-spinning')).toBeNull();
    expect(screen.queryByTestId('confetti', { includeHiddenElements: true })).toBeNull();
  });

  it('Unidade não concluída (409, versão sem catálogo): o Resumo do Estágio, sem Sentry', async () => {
    const student = await signedUp();
    seedRest(false);
    await open(PLAYER_URL, student, cachedDashboard('Ana'));
    await finishChoice();
    expect(await screen.findByTestId('stage-summary')).toBeTruthy();
    expect(ofRoute('GET', UNIT_SUMMARY)).toHaveLength(1);
    expect(ofRoute('GET', STAGE_SUMMARY)).toHaveLength(1);
    expect(screen.queryByTestId('unit-done')).toBeNull();
    expect(captureError).not.toHaveBeenCalled();
  });

  it('falha do resumo da Unidade (500): o Resumo do Estágio (fallback da 2.7) e o Sentry', async () => {
    const student = await signedUp();
    seedRest();
    override[`GET ${UNIT_SUMMARY}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await open(PLAYER_URL, student, cachedDashboard('Ana'));
    await finishChoice();
    expect(await screen.findByTestId('stage-summary')).toBeTruthy();
    expect(ofRoute('GET', STAGE_SUMMARY)).toHaveLength(1);
    expect(captureError).toHaveBeenCalled();
  });

  it('Unidade já concluída na abertura (refazer, Atividade opcional): o Resumo do Estágio, sem pedir o da Unidade', async () => {
    const student = await signedUp();
    seedRest();
    await open(PLAYER_URL, student, cachedDashboard('Ana', true));
    await finishChoice();
    expect(await screen.findByTestId('stage-summary')).toBeTruthy();
    expect(ofRoute('GET', UNIT_SUMMARY)).toHaveLength(0);
  });

  it('Unidade já concluída e sem painel em cache (recarregar, volta de Entrar): busca o painel e fica o Resumo do Estágio', async () => {
    const student = await signedUp();
    seedRest();
    seedMockStudentRecord(ADULT.email, {
      activityKey: CHOICE.activityKey,
      outcome: 'GRADED',
      resultPct: 100,
      xpAwarded: 10,
      studyTimeMs: 0,
    });
    await open(PLAYER_URL, student);
    await finishChoice();
    expect(await screen.findByTestId('stage-summary')).toBeTruthy();
    expect(ofRoute('GET', '/api/v1/students/me/dashboard').length).toBeGreaterThan(0);
    expect(ofRoute('GET', STAGE_SUMMARY)).toHaveLength(1);
    expect(ofRoute('GET', UNIT_SUMMARY)).toHaveLength(0);
    expect(screen.queryByTestId('unit-done')).toBeNull();
  });

  it('sem painel em cache e a busca dele falha: conta como concluída, e fica o Resumo do Estágio', async () => {
    const student = await signedUp();
    seedRest();
    override['GET /api/v1/students/me/dashboard'] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await open(PLAYER_URL, student);
    await finishChoice();
    expect(await screen.findByTestId('stage-summary')).toBeTruthy();
    expect(ofRoute('GET', UNIT_SUMMARY)).toHaveLength(0);
  });

  it('Estágio que não é o último: o Resumo do Estágio, sem pedir o da Unidade', async () => {
    unitStages = 'both';
    const student = await signedUp();
    seedRest();
    await open(PLAYER_URL, student, cachedDashboard('Ana'));
    await finishChoice();
    expect(await screen.findByTestId('stage-summary')).toBeTruthy();
    expect(ofRoute('GET', UNIT_SUMMARY)).toHaveLength(0);
  });
});

describe('perfil na Conta (3.9)', () => {
  it('com o Badge: o avatar padrão e o Badge, ambos com texto alternativo', async () => {
    const student = await signedUp();
    seedRest();
    // O painel reconcilia a conclusão da Unidade no mock, com o Badge.
    seedMockStudentRecord(ADULT.email, {
      activityKey: CHOICE.activityKey,
      outcome: 'GRADED',
      resultPct: 100,
      xpAwarded: 10,
      studyTimeMs: 0,
    });
    mockRoutes['/api/v1/students/me/dashboard'].get(
      new Request('http://mock/api/v1/students/me/dashboard', {
        headers: { Authorization: `Bearer ${global.__secureStore.get('fluveny.session')}` },
      }),
    );
    await open('/conta', student);
    expect(await screen.findByRole('image', { name: BADGE_LABEL })).toBeTruthy();
    expect(screen.getByRole('image', { name: DEFAULT_AVATAR_LABEL })).toBeTruthy();
    expect(screen.queryByText(NO_BADGE_YET)).toBeNull();
    expect(ofRoute('GET', BADGES)).toHaveLength(1);
  });

  it('sem Badge: o avatar padrão e a linha do primeiro Badge', async () => {
    const student = await signedUp();
    await open('/conta', student);
    expect(await screen.findByText(NO_BADGE_YET)).toBeTruthy();
    expect(screen.getByRole('image', { name: DEFAULT_AVATAR_LABEL })).toBeTruthy();
    expect(screen.queryByRole('image', { name: BADGE_LABEL })).toBeNull();
  });

  it('falha da rota dos Badges: a Conta fica de pé, sem a lista; Sentry', async () => {
    const student = await signedUp();
    override[`GET ${BADGES}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await open('/conta', student);
    expect(await screen.findByRole('image', { name: DEFAULT_AVATAR_LABEL })).toBeTruthy();
    await waitFor(() => expect(captureError).toHaveBeenCalled());
    expect(screen.queryByText(NO_BADGE_YET)).toBeNull();
    expect(screen.getByTestId('account-data')).toBeTruthy();
  });
});

const SURVEY = '/api/v1/students/me/survey';

/** Conclui a Unidade e abre a pesquisa pela `UnitDone`. */
async function openSurveyFromUnitDone() {
  const student = await signedUp();
  seedRest();
  await open(PLAYER_URL, student, cachedDashboard('Ana'));
  await finishChoice();
  expect(await screen.findByTestId('unit-done')).toBeTruthy();
  await fireEvent.press(await screen.findByRole('button', { name: TAKE_SURVEY }));
  await waitFor(() => expect(screen).toHavePathname('/pesquisa'));
  expect(await screen.findByTestId('survey')).toBeTruthy();
}

describe('pesquisa de satisfação (3.10)', () => {
  it('UnitDone: TAKE THE QUICK SURVEY acima do CONTINUE; a pesquisa acessível, SEND só com as duas notas; o agradecimento e o painel', async () => {
    await openSurveyFromUnitDone();
    expect(screen.getByText(SURVEY_EYEBROW)).toBeTruthy();
    expect(screen.getByText(CONFIDENCE_QUESTION)).toBeTruthy();
    expect(screen.getByLabelText(COMMENT_LABEL)).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(10);
    const one = screen.getByRole('radio', { name: 'Confidence: 1 of 5, disagree' });
    expect(one).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Confidence: 5 of 5, agree' })).toBeTruthy();
    expect(button(SURVEY_SEND)).toBeDisabled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Confidence: 4 of 5' }));
    expect(screen.getByRole('radio', { name: 'Confidence: 4 of 5' })).toBeChecked();
    expect(button(SURVEY_SEND)).toBeDisabled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Unit rating: 5 of 5' }));
    expect(button(SURVEY_SEND)).toBeEnabled();
    await fireEvent.changeText(screen.getByLabelText(COMMENT_LABEL), '  <b>Great</b>  ');
    await fireEvent.press(button(SURVEY_SEND));
    expect(await screen.findByText(SURVEY_THANKS)).toBeTruthy();
    expect(screen.getByText(SURVEY_THANKS_LINE)).toBeTruthy();
    expect(ofRoute('POST', SURVEY)).toEqual([
      { method: 'POST', path: SURVEY, body: { confidence: 4, overall: 5, comment: '<b>Great</b>' } },
    ]);
    expect(captureError).not.toHaveBeenCalled();
    await fireEvent.press(button(SURVEY_CONTINUE));
    await waitFor(() => expect(screen).toHavePathname('/app'));
    expect(client.getQueryData(SURVEY_QUERY_KEY)).toMatchObject({ answered: true });
    expect(screen.queryByRole('button', { name: TAKE_SURVEY })).toBeNull();
  });

  it('sem comentário: o corpo só com as notas', async () => {
    await openSurveyFromUnitDone();
    await fireEvent.press(screen.getByRole('radio', { name: 'Confidence: 2 of 5' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Unit rating: 3 of 5' }));
    await fireEvent.changeText(screen.getByLabelText(COMMENT_LABEL), '   ');
    await fireEvent.press(button(SURVEY_SEND));
    expect(await screen.findByText(SURVEY_THANKS)).toBeTruthy();
    expect(ofRoute('POST', SURVEY)[0]!.body).toEqual({ confidence: 2, overall: 3 });
  });

  it('409 SURVEY_ALREADY_ANSWERED conta como respondida', async () => {
    await openSurveyFromUnitDone();
    override[`POST ${SURVEY}`] = () => json({ code: 'SURVEY_ALREADY_ANSWERED' }, 409);
    await fireEvent.press(screen.getByRole('radio', { name: 'Confidence: 3 of 5' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Unit rating: 3 of 5' }));
    await fireEvent.press(button(SURVEY_SEND));
    expect(await screen.findByText(SURVEY_THANKS)).toBeTruthy();
    expect(ofRoute('POST', SURVEY)).toHaveLength(1);
  });

  it('outro erro: a mensagem do código e SEND de novo, que grava', async () => {
    await openSurveyFromUnitDone();
    override[`POST ${SURVEY}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await fireEvent.press(screen.getByRole('radio', { name: 'Confidence: 3 of 5' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Unit rating: 4 of 5' }));
    await fireEvent.press(button(SURVEY_SEND));
    expect(await screen.findByText(messageFor('INTERNAL_ERROR'))).toBeTruthy();
    expect(screen.queryByText(SURVEY_THANKS)).toBeNull();
    delete override[`POST ${SURVEY}`];
    await fireEvent.press(button(SURVEY_SEND));
    expect(await screen.findByText(SURVEY_THANKS)).toBeTruthy();
    expect(ofRoute('POST', SURVEY)).toHaveLength(2);
  });

  it('o ✕ fecha sem gravar e volta ao painel', async () => {
    await openSurveyFromUnitDone();
    await fireEvent.press(screen.getByRole('radio', { name: 'Confidence: 3 of 5' }));
    await fireEvent.press(screen.getByRole('button', { name: SURVEY_CLOSE_LABEL }));
    await waitFor(() => expect(screen).toHavePathname('/app'));
    expect(ofRoute('POST', SURVEY)).toHaveLength(0);
  });

  it('já respondida: a UnitDone sem o botão', async () => {
    const student = await signedUp();
    override[`GET ${SURVEY}`] = () => json({ data: { answered: true, answeredAt: '2026-12-03T10:00:00Z' } });
    seedRest();
    await open(PLAYER_URL, student, cachedDashboard('Ana'));
    await finishChoice();
    expect(await screen.findByTestId('unit-done')).toBeTruthy();
    // A leitura assentou com `answered: true` antes de conferir a ausência.
    await waitFor(() => expect(client.getQueryData(SURVEY_QUERY_KEY)).toMatchObject({ answered: true }));
    await waitFor(() => expect(screen.queryByRole('button', { name: TAKE_SURVEY })).toBeNull());
    expect(button(UNIT_DONE_CONTINUE)).toBeTruthy();
  });

  it('falha da leitura do estado: a UnitDone mostra o botão (o POST decide)', async () => {
    const student = await signedUp();
    override[`GET ${SURVEY}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    seedRest();
    await open(PLAYER_URL, student, cachedDashboard('Ana'));
    await finishChoice();
    expect(await screen.findByTestId('unit-done')).toBeTruthy();
    // A leitura falhou de fato (o botão já aparece enquanto ela corre).
    await waitFor(() => expect(client.getQueryState(SURVEY_QUERY_KEY)?.status).toBe('error'));
    expect(button(TAKE_SURVEY)).toBeTruthy();
  });

  it('aberta já respondida: abre no agradecimento', async () => {
    const student = await signedUp();
    override[`GET ${SURVEY}`] = () => json({ data: { answered: true, answeredAt: '2026-12-03T10:00:00Z' } });
    await open('/pesquisa', student);
    expect(await screen.findByText(SURVEY_THANKS)).toBeTruthy();
    expect(screen.queryByTestId('survey')).toBeNull();
  });
});
