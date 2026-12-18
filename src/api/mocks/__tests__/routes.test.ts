import openapi from '../../openapi.json';
import { randomUUID } from 'node:crypto';

import {
  CHOICE_VARIANTS_STAGE_KEY,
  deactivateMockAccount,
  forceMockLogin,
  forceMockRecovery,
  forceMockResend,
  markMockConfirmationOverdue,
  MOCK_ACCOUNT_SETUP_TOKEN,
  mockPasswordResetToken,
  MOCK_AVATAR,
  MOCK_FREE_LIKES,
  MOCK_GAPS_PROFILE,
  MOCK_SWIPE,
  MOCK_SPEECH_COFFEE,
  MOCK_VENN,
  MOCK_SPEECH_RECEPTIONIST,
  MOCK_CREATED,
  MOCK_READING_DIARY,
  MOCK_READING_DICTIONARY,
  MOCK_READING_POSTERS,
  MOCK_NO_CONTENT,
  MOCK_METHODS,
  mockConfirmationToken,
  MOCK_STAFF_PASSWORD,
  MockProblem,
  mockRoutes,
  expireMockSession,
  resetMockStudentRecords,
  resetMockStudents,
  resetMockVisitorRecords,
  seedMockAccountSetup,
  seedMockStudentRecord,
  seedMockVisitorRecord,
} from '../routes';

type Schema = {
  $ref?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
  additionalProperties?: Schema | boolean;
  allOf?: Schema[];
  oneOf?: Schema[];
  anyOf?: Schema[];
};

type Components = Record<string, Schema>;

const contractComponents = (openapi as { components?: { schemas?: Components } }).components?.schemas ?? {};

const REF = '#/components/schemas/';

/**
 * As propriedades do próprio objeto, seguindo `$ref`, `allOf`, `oneOf` e `anyOf` (a união de
 * Atividades é `oneOf` das variantes). Não desce em `properties`: cada objeto aninhado é outro
 * componente, com o próprio par `X`/`XStudentView`.
 */
function ownProperties(schema: Schema | undefined, components: Components, seen = new Set<string>()): Set<string> {
  const names = new Set<string>();
  if (!schema) return names;
  if (schema.$ref?.startsWith(REF)) {
    const name = schema.$ref.slice(REF.length);
    if (seen.has(name)) return names;
    seen.add(name);
    return ownProperties(components[name], components, seen);
  }
  for (const key of Object.keys(schema.properties ?? {})) names.add(key);
  for (const sub of [...(schema.allOf ?? []), ...(schema.oneOf ?? []), ...(schema.anyOf ?? [])]) {
    for (const key of ownProperties(sub, components, seen)) names.add(key);
  }
  return names;
}

/**
 * Campos que existem num schema `X` e não no `XStudentView` dele: os segredos da API (os
 * `x-fluveny-secret` do JSON Schema, que a visão do aluno tira).
 */
function secretFields(components: Components = contractComponents): Set<string> {
  const secrets = new Set<string>();
  for (const name of Object.keys(components)) {
    if (!name.endsWith('StudentView')) continue;
    const full = components[name.slice(0, -'StudentView'.length)];
    if (!full) continue;
    const visible = ownProperties(components[name], components);
    for (const key of ownProperties(full, components)) if (!visible.has(key)) secrets.add(key);
  }
  return secrets;
}

function keysOf(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((item) => keysOf(item, keys));
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      keys.add(key);
      keysOf(item, keys);
    }
  }
  return keys;
}

const routes = mockRoutes as unknown as Record<string, Partial<Record<string, (request: Request) => unknown>>>;

describe('segredos do contrato', () => {
  it('detecta o segredo de um par X/XStudentView, também por oneOf, allOf e $ref', () => {
    const components: Components = {
      Activity: { oneOf: [{ $ref: `${REF}QuizActivity` }] },
      ActivityStudentView: { oneOf: [{ $ref: `${REF}QuizActivityStudentView` }] },
      QuizActivity: { allOf: [{ $ref: `${REF}Base` }, { properties: { answerKey: {}, items: {} } }] },
      QuizActivityStudentView: { allOf: [{ $ref: `${REF}Base` }, { properties: { items: {} } }] },
      Base: { properties: { activityKey: {}, type: {} } },
      QuizItem: { properties: { itemKey: {}, justification: {} } },
      QuizItemStudentView: { properties: { itemKey: {} } },
    };
    expect([...secretFields(components)].sort()).toEqual(['answerKey', 'justification']);
  });

  it('acha os segredos reais da Escolha no contrato', () => {
    // Os campos x-fluveny-secret da Escolha (história 1.7): resposta aceita e justificativa.
    expect([...secretFields()]).toEqual(expect.arrayContaining(['correctOptionKey', 'justification']));
  });
});

/** O `versionId` do Estágio do mock. */
const MOCK_VERSION_ID = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data
  .versionId;

describe('mocks da API', () => {
  it('têm uma resposta para cada rota e método do openapi.json', () => {
    const missing: string[] = [];
    for (const [path, item] of Object.entries(openapi.paths as Record<string, Record<string, unknown>>)) {
      for (const method of MOCK_METHODS) {
        if (item[method] && !routes[path]?.[method]) missing.push(`${method.toUpperCase()} ${path}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('não têm rota fora do contrato', () => {
    const paths = openapi.paths as Record<string, Record<string, unknown>>;
    const extra = Object.entries(routes).flatMap(([path, operations]) =>
      Object.keys(operations)
        .filter((method) => !paths[path]?.[method])
        .map((method) => `${method.toUpperCase()} ${path}`),
    );
    expect(extra).toEqual([]);
  });

  it('as rotas só 201 (sem 200) do contrato estão em MOCK_CREATED, e só elas', () => {
    const created = Object.entries(openapi.paths as Record<string, Record<string, { responses?: object }>>).flatMap(
      ([path, item]) =>
        MOCK_METHODS.filter(
          (method) =>
            item[method]?.responses && '201' in item[method].responses! && !('200' in item[method].responses!),
        ).map((method) => `${method.toUpperCase()} ${path}`),
    );
    expect([...MOCK_CREATED].sort()).toEqual(created.sort());
  });

  it('só trazem a visão do aluno, sem campos secretos', async () => {
    const secrets = secretFields();
    const leaked: string[] = [];
    // As rotas do Aluno pedem uma sessão do mock: um cadastro antes.
    resetMockStudents();
    await signupMock({ ...ADULT, email: 'antes@exemplo.test' });
    // O resumo do Estágio (2.7) pede o Estágio concluído (senão, 409).
    resetMockStudentRecords();
    // A varredura troca a sessão (cadastro e login de outras contas): o Estágio fica concluído para as duas.
    seedStage('antes@exemplo.test');
    seedStage(ADULT.email);
    // O resumo da Unidade e os Badges (3.9) pedem a Unidade concluída: o outro Estágio também.
    seedVariants('antes@exemplo.test');
    seedVariants(ADULT.email);
    for (const [path, operations] of Object.entries(routes)) {
      for (const [method, resolve] of Object.entries(operations)) {
        // As Tentativas trazem a exceção da API (`expected` e justificativas): o corretor tem os testes dele.
        if (path.startsWith('/api/v1/visitor/attempts') || path.startsWith('/api/v1/students/me/attempts')) continue;
        // A prévia da equipe (4.4) traz a Versão completa, com o gabarito, de propósito (AD-6): fora de rota do aluno.
        if (path.startsWith('/api/v1/admin/preview/')) continue;
        // O rascunho do editor (8.2) é rota da equipe e traz os campos secretos de propósito (AD-4): os testes dele são os do App.
        if (path.startsWith('/api/v1/admin/content/drafts')) continue;
        // O schema do editor (8.4) é rota da equipe: os nomes dos campos secretos estão nele, como schema.
        if (path === '/api/v1/admin/content/schema') continue;
        // A redefinição de senha (2.8) responde sem corpo e pede um token emitido: os testes dela estão abaixo.
        if (path === '/api/v1/auth/password-reset') continue;
        // A definição de senha da equipe (4.1) também: os testes dela estão abaixo.
        if (path === '/api/v1/auth/password-setup') continue;
        // Desativar e reativar da equipe (4.3) respondem sem corpo e pedem um `id`: os testes deles são os do App.
        if (path === '/api/v1/team/accounts/{id}/deactivate' || path === '/api/v1/team/accounts/{id}/reactivate')
          continue;
        // A marca de Aprovador de conteúdo (8.9) responde sem corpo e pede um `id`: os testes dela são os do App.
        if (path === '/api/v1/team/accounts/{id}/content-approver') continue;
        // A exportação da promoção (8.9) é do job `promote-content.yml`: o App não a chama, e o mock responde 409.
        if (path === '/api/v1/admin/content/units/{unitKey}/versions/{versionId}/export') continue;
        // As rotas da Conta (2.9, 2.10), o avatar (3.2) e o swipe (3.4) respondem sem corpo e pedem senha, token ou escolhas: os testes delas são os do App.
        if (
          [
            '/api/v1/students/me/password',
            '/api/v1/students/me/email',
            '/api/v1/account/email-change/confirm',
            '/api/v1/students/me/dialogue-answers',
            '/api/v1/students/me/deletion',
            '/api/v1/students/me/avatar-choices',
            '/api/v1/students/me/swipe-choices',
          ].includes(path)
        )
          continue;
        const init =
          path === '/api/v1/students/me/completions'
            ? {
                method: 'POST',
                body: JSON.stringify({
                  attemptId: '6f1c2a4e-1b2c-4d3e-8f90-123456789abc',
                  versionId: 'v',
                  activityKey: 'meet-alex-dialogue',
                  outcome: 'VIEWED',
                  studyTimeMs: 0,
                }),
              }
            : path === '/api/v1/students/me/events'
              ? {
                  method: 'POST',
                  body: JSON.stringify({
                    type: 'ACTIVITY_STARTED',
                    versionId: MOCK_VERSION_ID,
                    activityKey: 'meet-alex-dialogue',
                  }),
                }
              : path === '/api/v1/visitor/completions'
                ? {
                    method: 'POST',
                    body: JSON.stringify({
                      attemptId: '6f1c2a4e-1b2c-4d3e-8f90-123456789abc',
                      deviceId: '0b6a3f0e-4c1d-4e2a-9b3c-5d6e7f809a1b',
                      versionId: 'v',
                      activityKey: 'meet-alex-dialogue',
                      outcome: 'VIEWED',
                      studyTimeMs: 0,
                    }),
                  }
                : path === '/api/v1/visitor/events'
                  ? {
                      method: 'POST',
                      body: JSON.stringify({
                        type: 'VISITOR_SESSION_STARTED',
                        deviceId: '0b6a3f0e-4c1d-4e2a-9b3c-5d6e7f809a1b',
                      }),
                    }
                  : path === '/api/v1/students/me/survey' && method === 'post'
                    ? { method: 'POST', body: JSON.stringify({ confidence: 4, overall: 5 }) }
                    : path === '/api/v1/auth/signup'
                      ? { method: 'POST', headers: { 'X-Fluveny-Client': 'web' }, body: JSON.stringify(ADULT) }
                      : path === '/api/v1/students/me' && method === 'patch'
                        ? { method: 'PATCH', body: JSON.stringify({ pronounSet: 'SHE' }) }
                        : path === '/api/v1/students/me/email-confirmation'
                          ? { method: 'POST', headers: { 'X-Fluveny-Client': 'web' } }
                          : path === '/api/v1/account/email-confirmation'
                            ? { method: 'POST', body: JSON.stringify({ token: mockConfirmationToken() }) }
                            : path === '/api/v1/auth/login'
                              ? {
                                  method: 'POST',
                                  headers: { 'X-Fluveny-Client': 'web' },
                                  body: JSON.stringify({ email: 'antes@exemplo.test', password: ADULT.password }),
                                }
                              : path === '/api/v1/auth/staff/login'
                                ? {
                                    method: 'POST',
                                    headers: { 'X-Fluveny-Client': 'web' },
                                    body: JSON.stringify({
                                      email: 'admin@fluveny.local',
                                      password: MOCK_STAFF_PASSWORD,
                                    }),
                                  }
                                : path === '/api/v1/team/accounts' && method === 'post'
                                  ? {
                                      method: 'POST',
                                      headers: { 'X-Fluveny-Client': 'web' },
                                      body: JSON.stringify({
                                        name: 'Equipe',
                                        email: 'equipe@fluveny.local',
                                        role: 'CONTENT_CREATOR',
                                      }),
                                    }
                                  : path === '/api/v1/auth/logout'
                                    ? { method: 'POST', headers: { 'X-Fluveny-Client': 'web' } }
                                    : path === '/api/v1/auth/password-recovery'
                                      ? { method: 'POST', body: JSON.stringify({ email: 'antes@exemplo.test' }) }
                                      : undefined;
        const url =
          path === UNIT_SUMMARY_ROUTE
            ? UNIT_SUMMARY_URL
            : path.endsWith('/summary')
              ? SUMMARY_URL
              : path.startsWith('/api/v1/metrics/usage')
                ? `http://mock${path}?from=2026-11-01&to=2026-11-30`
                : path === '/api/v1/metrics/content'
                  ? `http://mock${path}?unitKey=unit-1`
                  : `http://mock${path}`;
        for (const key of keysOf(await resolve?.(new Request(url, init)))) {
          if (secrets.has(key)) leaked.push(`${method.toUpperCase()} ${path}: ${key}`);
        }
      }
    }
    expect(leaked).toEqual([]);
  });
});

const SUMMARY_ROUTE = '/api/v1/students/me/units/{unitKey}/stages/{stageKey}/summary';
const UNIT_SUMMARY_ROUTE = '/api/v1/students/me/units/{unitKey}/summary';
const UNIT_SUMMARY_URL = 'http://mock/api/v1/students/me/units/unit-1/summary';

/** Registra todas as Atividades do Estágio `choice-variants` (o último da Unidade do mock) como vistas. */
function seedVariants(email: string) {
  const { activities } = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(
    new Request(`http://mock/api/v1/units/unit-1/stages/${CHOICE_VARIANTS_STAGE_KEY}`),
  ).data;
  for (const activity of activities) {
    seedMockStudentRecord(email, {
      activityKey: activity.activityKey,
      outcome: 'VIEWED',
      xpAwarded: 0,
      studyTimeMs: 0,
    });
  }
}

describe('conclusão da Unidade no mock (3.9)', () => {
  const unitSummary = (url = UNIT_SUMMARY_URL) => mockRoutes[UNIT_SUMMARY_ROUTE].get(new Request(url));
  const dashboard = () =>
    mockRoutes['/api/v1/students/me/dashboard'].get(new Request('http://mock/api/v1/students/me/dashboard')).data;
  const badges = () =>
    mockRoutes['/api/v1/students/me/badges'].get(new Request('http://mock/api/v1/students/me/badges')).data.badges;

  beforeEach(async () => {
    resetMockStudents();
    resetMockStudentRecords();
    await signupMock(ADULT);
  });

  it('antes: 409 UNIT_NOT_COMPLETED, Unit 2 travada, sem Badge; depois: concluída, Badge e Unit 2 destravada', async () => {
    seedStage(ADULT.email);
    expect(await problemOf(Promise.resolve().then(() => unitSummary()))).toBe('409 UNIT_NOT_COMPLETED');
    let data = dashboard();
    expect(data.badgeCount).toBe(0);
    expect(data.units[0]).toMatchObject({ completed: false, locked: false, stagesTotal: 2, stagesCompleted: 1 });
    expect(data.units[0]!.stages.map((stage) => stage.state)).toEqual(['COMPLETED', 'CURRENT']);
    expect(data.units[1]).toMatchObject({ comingSoon: true, completed: false, locked: true });
    expect(badges()).toEqual([]);
    seedVariants(ADULT.email);
    data = dashboard();
    expect(data.badgeCount).toBe(1);
    expect(data.units[0]).toMatchObject({ completed: true, stagesCompleted: 2 });
    expect(data.units[0]!.next).toBeUndefined();
    expect(data.units[1]).toMatchObject({ comingSoon: true, locked: false });
    const summary = unitSummary().data;
    const schema = (
      openapi.components.schemas as unknown as Record<string, { properties: object; required?: string[] }>
    ).StudentUnitSummary!;
    for (const key of Object.keys(summary)) expect(Object.keys(schema.properties)).toContain(key);
    for (const key of schema.required ?? []) expect(summary).toHaveProperty(key);
    expect(summary).toMatchObject({ unitKey: 'unit-1', xpAwarded: 8, averageResultPct: 80, skippedCount: 1 });
    expect(summary.badge).toMatchObject({ badgeKey: 'campus-explorer', mediaKey: 'badge-campus-explorer' });
    expect(badges()).toEqual([summary.badge]);
  });

  it('repetição: reler e registrar de novo não duplica a conclusão nem o Badge', async () => {
    seedStage(ADULT.email);
    seedVariants(ADULT.email);
    const first = unitSummary().data;
    dashboard();
    dashboard();
    expect(unitSummary().data).toEqual(first);
    expect(badges()).toHaveLength(1);
    expect(dashboard().badgeCount).toBe(1);
  });

  it('Unit 2 "em breve" nunca conclui (409); Unidade desconhecida: 404', async () => {
    seedStage(ADULT.email);
    seedVariants(ADULT.email);
    const url = (unitKey: string) => `http://mock/api/v1/students/me/units/${unitKey}/summary`;
    expect(await problemOf(Promise.resolve().then(() => unitSummary(url('unit-2'))))).toBe('409 UNIT_NOT_COMPLETED');
    expect(await problemOf(Promise.resolve().then(() => unitSummary(url('unit-9'))))).toBe('404 NOT_FOUND');
  });

  it('sem sessão: 401 nas duas rotas', async () => {
    expireMockSession();
    expect(await problemOf(Promise.resolve().then(() => unitSummary()))).toBe('401 UNAUTHENTICATED');
    expect(await problemOf(Promise.resolve().then(() => badges()))).toBe('401 UNAUTHENTICATED');
  });
});
const SUMMARY_URL = 'http://mock/api/v1/students/me/units/unit-1/stages/stage-1/summary';

/** Conclui o Estágio 1 do mock para `email`: uma pulada, uma avaliada (80%) e o resto visto, 1 min cada. */
function seedStage(email: string) {
  const { activities } = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data;
  activities.forEach((activity, index) =>
    seedMockStudentRecord(email, {
      activityKey: activity.activityKey,
      ...(index === 0
        ? { outcome: 'SKIPPED' as const, xpAwarded: 0 }
        : index === 1
          ? { outcome: 'GRADED' as const, resultPct: 80, xpAwarded: 8 }
          : { outcome: 'VIEWED' as const, xpAwarded: 0 }),
      studyTimeMs: 60_000,
    }),
  );
  return activities.length;
}

describe('resumo do Estágio do Aluno no mock (2.7)', () => {
  const summary = (url = SUMMARY_URL) => mockRoutes[SUMMARY_ROUTE].get(new Request(url));

  it('Estágio concluído: 200 com os campos do contrato e o cálculo da API', async () => {
    resetMockStudents();
    resetMockStudentRecords();
    await signupMock(ADULT);
    expect(await problemOf(Promise.resolve().then(() => summary()))).toBe('409 STAGE_NOT_COMPLETED');
    const total = seedStage(ADULT.email);
    const { data } = summary();
    const schema = (
      openapi.components.schemas as unknown as Record<string, { properties: object; required?: string[] }>
    ).StudentStageSummary!;
    for (const key of Object.keys(data)) expect(Object.keys(schema.properties)).toContain(key);
    for (const key of schema.required ?? []) expect(data).toHaveProperty(key);
    expect(data).toEqual({
      unitKey: 'unit-1',
      stageKey: 'stage-1',
      xpAwarded: 8,
      averageResultPct: 80,
      skippedCount: 1,
      studyTimeMs: total * 60_000,
    });
  });

  it('Estágio das variantes da Escolha (3.1, só do mock): 409 incompleto e 200 depois de todas', async () => {
    resetMockStudents();
    resetMockStudentRecords();
    await signupMock(ADULT);
    const url = `http://mock/api/v1/students/me/units/unit-1/stages/${CHOICE_VARIANTS_STAGE_KEY}/summary`;
    expect(await problemOf(Promise.resolve().then(() => summary(url)))).toBe('409 STAGE_NOT_COMPLETED');
    const { activities } = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(
      new Request(`http://mock/api/v1/units/unit-1/stages/${CHOICE_VARIANTS_STAGE_KEY}`),
    ).data;
    for (const activity of activities) {
      seedMockStudentRecord(ADULT.email, {
        activityKey: activity.activityKey,
        outcome: 'GRADED',
        resultPct: 100,
        xpAwarded: 10,
        studyTimeMs: 60_000,
      });
    }
    expect(summary(url).data).toEqual({
      unitKey: 'unit-1',
      stageKey: CHOICE_VARIANTS_STAGE_KEY,
      xpAwarded: activities.length * 10,
      averageResultPct: 100,
      skippedCount: 0,
      studyTimeMs: activities.length * 60_000,
    });
  });

  it('Unidade ou Estágio desconhecido: 404', async () => {
    resetMockStudents();
    await signupMock(ADULT);
    const url = (unit: string, stage: string) => `http://mock/api/v1/students/me/units/${unit}/stages/${stage}/summary`;
    expect(await problemOf(Promise.resolve().then(() => summary(url('unit-9', 'stage-1'))))).toBe('404 NOT_FOUND');
    expect(await problemOf(Promise.resolve().then(() => summary(url('unit-1', 'stage-9'))))).toBe('404 NOT_FOUND');
  });
});

/** Um cadastro de adulto válido para o mock (2.1). */
const ADULT = {
  email: 'ana@exemplo.test',
  password: 'segredo123',
  birthDate: '1990-05-20',
  name: 'Ana',
  acceptedTermsVersion: '0.2',
  acceptedPrivacyVersion: '0.3',
};

function signupMock(body: unknown, client: string | null = 'web') {
  const headers: Record<string, string> = client ? { 'X-Fluveny-Client': client } : {};
  return Promise.resolve(
    mockRoutes['/api/v1/auth/signup'].post(
      new Request('http://mock/api/v1/auth/signup', { method: 'POST', headers, body: JSON.stringify(body) }),
    ),
  );
}

async function problemOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof MockProblem) return `${error.status} ${error.code}`;
    throw error;
  }
  return 'sem erro';
}

describe('mock do cadastro e da sessão (2.1)', () => {
  beforeEach(() => resetMockStudents());
  const me = (headers: Record<string, string> = {}) =>
    Promise.resolve().then(() => mockRoutes['/api/v1/students/me'].get(new Request('http://mock', { headers })));

  it('web: 201 sem token, e o perfil da sessão; e-mail repetido (em outra caixa) é 409', async () => {
    const created = await signupMock(ADULT);
    expect(created.data).toEqual({
      student: {
        email: ADULT.email,
        name: 'Ana',
        pronounSet: null,
        emailConfirmed: false,
        emailConfirmationOverdue: false,
      },
    });
    expect((await me()).data.email).toBe(ADULT.email);
    expect(await problemOf(signupMock({ ...ADULT, email: 'ANA@exemplo.test' }))).toBe('409 EMAIL_ALREADY_REGISTERED');
  });

  it('Android: token de 43 caracteres, e o perfil só com o Bearer dele', async () => {
    const { data } = await signupMock(ADULT, 'android');
    expect(data.sessionToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await problemOf(me())).toBe('401 UNAUTHENTICATED');
    expect((await me({ Authorization: `Bearer ${data.sessionToken}` })).data.name).toBe('Ana');
  });

  it('as regras da API: cabeçalho, campo desconhecido, senha, data, 18 anos', async () => {
    const today = new Date();
    const yearsAgo = (years: number, days = 0) => {
      const date = new Date(today.getFullYear() - years, today.getMonth(), today.getDate() + days);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    };
    expect(await problemOf(signupMock(ADULT, null))).toBe('400 CLIENT_HEADER_REQUIRED');
    expect(await problemOf(signupMock({ ...ADULT, extra: 1 }))).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(signupMock({ ...ADULT, password: 'semnumero' }))).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(signupMock({ ...ADULT, password: 'a1'.repeat(33) }))).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(signupMock({ ...ADULT, birthDate: '2001-02-30' }))).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(signupMock({ ...ADULT, birthDate: yearsAgo(15) }))).toBe('422 AGE_BELOW_MINIMUM');
    expect(await problemOf(signupMock({ ...ADULT, birthDate: yearsAgo(18, 1) }))).toBe('422 AGE_BELOW_MINIMUM');
    expect((await signupMock({ ...ADULT, birthDate: yearsAgo(18) })).data.student.email).toBe(ADULT.email);
  });

  it('PATCH /students/me grava os pronomes; sem sessão, 401; valor de fora, 400', async () => {
    const patchMe = (body: unknown) =>
      Promise.resolve(
        mockRoutes['/api/v1/students/me'].patch(
          new Request('http://mock', { method: 'PATCH', body: JSON.stringify(body) }),
        ),
      );
    expect(await problemOf(patchMe({ pronounSet: 'SHE' }))).toBe('401 UNAUTHENTICATED');
    await signupMock(ADULT);
    expect(await problemOf(patchMe({ pronounSet: 'IT' }))).toBe('400 VALIDATION_FAILED');
    expect((await patchMe({ pronounSet: 'SHE' })).data.pronounSet).toBe('SHE');
    expect((await me()).data.pronounSet).toBe('SHE');
  });
});

describe('mock das escolhas do avatar (3.2)', () => {
  beforeEach(() => resetMockStudents());
  const ALL = { skinTone: 'brown', height: 'tall', hair: 'curly', eyes: 'green' };
  const choose = (body: unknown) =>
    Promise.resolve().then(() =>
      mockRoutes['/api/v1/students/me/avatar-choices'].put(
        new Request('http://mock', { method: 'PUT', body: JSON.stringify(body) }),
      ),
    );
  const me = () => Promise.resolve().then(() => mockRoutes['/api/v1/students/me'].get(new Request('http://mock')));

  it('204 (MOCK_NO_CONTENT) grava as quatro escolhas no perfil; sem sessão, 401', async () => {
    const body = { versionId: MOCK_VERSION_ID, activityKey: MOCK_AVATAR.activityKey, ...ALL };
    expect(MOCK_NO_CONTENT.has('PUT /api/v1/students/me/avatar-choices')).toBe(true);
    expect(await problemOf(choose(body))).toBe('401 UNAUTHENTICATED');
    await signupMock(ADULT);
    expect(await choose(body)).toBeUndefined();
    expect((await me()).data.avatar).toEqual(ALL);
  });

  it('como a API: valor fora da lista, campo faltando ou a mais, outra Atividade ou versão dão 400 sem gravar', async () => {
    await signupMock(ADULT);
    const base = { versionId: MOCK_VERSION_ID, activityKey: MOCK_AVATAR.activityKey, ...ALL };
    const { eyes: _eyes, ...missing } = base;
    for (const body of [
      { ...base, hair: 'purple' },
      missing,
      { ...base, nose: 'small' },
      { ...base, activityKey: 'unknown-activity' },
      { ...base, versionId: 'sha256:' + 'f'.repeat(64) },
    ]) {
      expect(await problemOf(choose(body))).toBe('400 VALIDATION_FAILED');
    }
    expect((await me()).data.avatar ?? null).toBeNull();
  });
});

describe('mock das escolhas do swipe (3.4)', () => {
  beforeEach(() => resetMockStudents());
  const ALL = { coffee: 'like', tea: 'dislike', cake: 'like', orangeJuice: 'dislike', sandwich: 'like' };
  const choose = (body: unknown) =>
    Promise.resolve().then(() =>
      mockRoutes['/api/v1/students/me/swipe-choices'].put(
        new Request('http://mock', { method: 'PUT', body: JSON.stringify(body) }),
      ),
    );
  const me = () => Promise.resolve().then(() => mockRoutes['/api/v1/students/me'].get(new Request('http://mock')));
  const valid = { versionId: MOCK_VERSION_ID, activityKey: MOCK_SWIPE.activityKey, choices: ALL };

  it('204 (MOCK_NO_CONTENT) grava os cinco gostos no perfil; sem sessão, 401', async () => {
    expect(MOCK_NO_CONTENT.has('PUT /api/v1/students/me/swipe-choices')).toBe(true);
    expect(await problemOf(choose(valid))).toBe('401 UNAUTHENTICATED');
    await signupMock(ADULT);
    expect(await choose(valid)).toBeUndefined();
    expect((await me()).data.likes).toEqual(ALL);
  });

  it('merge por item: o que o Swipe não tem fica; a escolha nova vale', async () => {
    await signupMock(ADULT);
    await choose(valid);
    await choose({ ...valid, choices: { ...ALL, coffee: 'dislike' } });
    expect((await me()).data.likes).toEqual({ ...ALL, coffee: 'dislike' });
  });

  it('como a API: valor inválido, item a mais ou faltando, outra Atividade, versão ou campo dão 400 sem gravar', async () => {
    await signupMock(ADULT);
    const { sandwich: _sandwich, ...four } = ALL;
    for (const body of [
      { ...valid, choices: { ...ALL, coffee: 'love' } },
      { ...valid, choices: { ...ALL, juice: 'like' } },
      { ...valid, choices: four },
      { ...valid, choices: [] },
      { ...valid, activityKey: MOCK_AVATAR.activityKey },
      { ...valid, activityKey: 'unknown-activity' },
      { ...valid, versionId: 'sha256:' + 'f'.repeat(64) },
      { ...valid, deviceId: 'x' },
    ]) {
      expect(await problemOf(choose(body))).toBe('400 VALIDATION_FAILED');
    }
    expect((await me()).data.likes ?? null).toBeNull();
  });
});

describe('mock do entrar e do sair (2.3)', () => {
  beforeEach(() => resetMockStudents());
  const me = (headers: Record<string, string> = {}) =>
    Promise.resolve().then(() => mockRoutes['/api/v1/students/me'].get(new Request('http://mock', { headers })));
  const login = (body: unknown, client: string | null = 'web') =>
    Promise.resolve(
      mockRoutes['/api/v1/auth/login'].post(
        new Request('http://mock/api/v1/auth/login', {
          method: 'POST',
          headers: client ? { 'X-Fluveny-Client': client } : {},
          body: JSON.stringify(body),
        }),
      ),
    );
  const logout = (headers: Record<string, string> = { 'X-Fluveny-Client': 'web' }) =>
    Promise.resolve().then(() =>
      mockRoutes['/api/v1/auth/logout'].post(new Request('http://mock', { method: 'POST', headers })),
    );

  it('login certo abre a sessão; e-mail desconhecido e senha errada dão o mesmo 401', async () => {
    await signupMock(ADULT);
    await logout();
    expect(await problemOf(me())).toBe('401 UNAUTHENTICATED');
    expect(await problemOf(login({ email: ADULT.email, password: 'outra123' }))).toBe('401 INVALID_CREDENTIALS');
    expect(await problemOf(login({ email: 'nao@exemplo.test', password: ADULT.password }))).toBe(
      '401 INVALID_CREDENTIALS',
    );
    const { data } = await login({ email: 'ANA@exemplo.test ', password: ADULT.password });
    expect(data).toEqual({ student: expect.objectContaining({ email: ADULT.email, name: 'Ana' }) });
    expect((await me()).data.email).toBe(ADULT.email);
  });

  it('Android: token novo no corpo e conferido no Bearer', async () => {
    await signupMock(ADULT, 'android');
    const { data } = await login({ email: ADULT.email, password: ADULT.password }, 'android');
    expect(data.sessionToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await me({ Authorization: `Bearer ${data.sessionToken}` })).data.email).toBe(ADULT.email);
    expect(await problemOf(me({ Authorization: 'Bearer outro' }))).toBe('401 UNAUTHENTICATED');
    await logout({ 'X-Fluveny-Client': 'android', Authorization: `Bearer ${data.sessionToken}` });
    expect(await problemOf(me({ Authorization: `Bearer ${data.sessionToken}` }))).toBe('401 UNAUTHENTICATED');
  });

  it('desativada só com a senha certa (403); forçado, 429; corpo e cabeçalho como a API', async () => {
    await signupMock(ADULT);
    deactivateMockAccount(ADULT.email);
    expect(await problemOf(login({ email: ADULT.email, password: 'outra123' }))).toBe('401 INVALID_CREDENTIALS');
    expect(await problemOf(login({ email: ADULT.email, password: ADULT.password }))).toBe('403 ACCOUNT_DEACTIVATED');
    forceMockLogin('LOGIN_THROTTLED');
    expect(await problemOf(login({ email: ADULT.email, password: ADULT.password }))).toBe('429 LOGIN_THROTTLED');
    forceMockLogin(null);
    expect(await problemOf(login({ email: ADULT.email, password: ADULT.password }, null))).toBe(
      '400 CLIENT_HEADER_REQUIRED',
    );
    expect(await problemOf(login({ email: ADULT.email, password: '' }))).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(login({ email: ADULT.email, password: 'x', extra: 1 }))).toBe('400 VALIDATION_FAILED');
  });

  it('sair: sempre sem corpo (204, MOCK_NO_CONTENT), com ou sem sessão', async () => {
    expect(MOCK_NO_CONTENT.has('POST /api/v1/auth/logout')).toBe(true);
    expect(await logout()).toBeUndefined();
    expect(await problemOf(logout({}))).toBe('400 CLIENT_HEADER_REQUIRED');
  });
});

describe('mock da confirmação de e-mail (2.2)', () => {
  beforeEach(() => resetMockStudents());
  const me = () => Promise.resolve().then(() => mockRoutes['/api/v1/students/me'].get(new Request('http://mock')));
  const confirm = (body: unknown) =>
    Promise.resolve(
      mockRoutes['/api/v1/account/email-confirmation'].post(
        new Request('http://mock', { method: 'POST', body: JSON.stringify(body) }),
      ),
    );
  const resend = (client: string | null = 'web') =>
    Promise.resolve().then(() =>
      mockRoutes['/api/v1/students/me/email-confirmation'].post(
        new Request('http://mock', { method: 'POST', headers: client ? { 'X-Fluveny-Client': client } : {} }),
      ),
    );

  it('o cadastro emite o token; confirmar dá 200 e o perfil passa a confirmado; o token é de uso único', async () => {
    await signupMock(ADULT);
    const token = mockConfirmationToken()!;
    expect((await me()).data.emailConfirmed).toBe(false);
    expect(await confirm({ token })).toEqual({ data: null, message: 'E-mail confirmado.' });
    expect((await me()).data.emailConfirmed).toBe(true);
    expect(await problemOf(confirm({ token }))).toBe('410 CONFIRMATION_LINK_INVALID');
  });

  it('token desconhecido dá 410; corpo fora do contrato, 400', async () => {
    expect(await problemOf(confirm({ token: 'nao-existe' }))).toBe('410 CONFIRMATION_LINK_INVALID');
    expect(await problemOf(confirm({ token: 'x', extra: 1 }))).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(confirm({}))).toBe('400 VALIDATION_FAILED');
  });

  it('reenvio: 202 com token novo (o anterior deixa de valer); sem sessão, 401; já confirmado, 409', async () => {
    expect(await problemOf(resend())).toBe('401 UNAUTHENTICATED');
    await signupMock(ADULT);
    const first = mockConfirmationToken()!;
    expect(await problemOf(resend(null))).toBe('403 CLIENT_HEADER_REQUIRED');
    expect(await resend()).toBeUndefined();
    expect(mockConfirmationToken()).not.toBe(first);
    expect(await problemOf(confirm({ token: first }))).toBe('410 CONFIRMATION_LINK_INVALID');
    await confirm({ token: mockConfirmationToken() });
    expect(await problemOf(resend())).toBe('409 EMAIL_ALREADY_CONFIRMED');
  });

  it('forceMockResend força o 409 e o 429', async () => {
    await signupMock(ADULT);
    forceMockResend('TOO_MANY_REQUESTS');
    expect(await problemOf(resend())).toBe('429 TOO_MANY_REQUESTS');
    forceMockResend('EMAIL_ALREADY_CONFIRMED');
    expect(await problemOf(resend())).toBe('409 EMAIL_ALREADY_CONFIRMED');
    forceMockResend(null);
    expect(await resend()).toBeUndefined();
  });
});

describe('mock da recuperação de senha (2.8)', () => {
  beforeEach(() => resetMockStudents());
  const me = () => Promise.resolve().then(() => mockRoutes['/api/v1/students/me'].get(new Request('http://mock')));
  const recover = (body: unknown) =>
    Promise.resolve(
      mockRoutes['/api/v1/auth/password-recovery'].post(
        new Request('http://mock', { method: 'POST', body: JSON.stringify(body) }),
      ),
    );
  const reset = (body: unknown) =>
    Promise.resolve(
      mockRoutes['/api/v1/auth/password-reset'].post(
        new Request('http://mock', { method: 'POST', body: JSON.stringify(body) }),
      ),
    );
  const login = (password: string) =>
    Promise.resolve(
      mockRoutes['/api/v1/auth/login'].post(
        new Request('http://mock', {
          method: 'POST',
          headers: { 'X-Fluveny-Client': 'web' },
          body: JSON.stringify({ email: ADULT.email, password }),
        }),
      ),
    );
  const confirmAccount = () =>
    mockRoutes['/api/v1/account/email-confirmation'].post(
      new Request('http://mock', { method: 'POST', body: JSON.stringify({ token: mockConfirmationToken() }) }),
    );

  it('pedir: 202 para qualquer e-mail; só conta confirmada e ativa recebe o token', async () => {
    expect(await recover({ email: 'nao@exemplo.test' })).toBeUndefined();
    await signupMock(ADULT);
    expect(await recover({ email: ADULT.email })).toBeUndefined();
    expect(mockPasswordResetToken()).toBeNull();
    await confirmAccount();
    deactivateMockAccount(ADULT.email);
    expect(await recover({ email: ADULT.email })).toBeUndefined();
    expect(mockPasswordResetToken()).toBeNull();
  });

  it('pedir: corpo fora do contrato, 400; forçado, 429', async () => {
    expect(await problemOf(recover({ email: 'ana@' }))).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(recover({ email: ADULT.email, extra: 1 }))).toBe('400 VALIDATION_FAILED');
    forceMockRecovery('TOO_MANY_REQUESTS');
    expect(await problemOf(recover({ email: ADULT.email }))).toBe('429 TOO_MANY_REQUESTS');
  });

  it('redefinir: 204 (MOCK_NO_CONTENT), troca a senha, encerra a sessão e gasta todos os tokens da conta', async () => {
    expect(MOCK_NO_CONTENT.has('POST /api/v1/auth/password-reset')).toBe(true);
    await signupMock(ADULT);
    await confirmAccount();
    await recover({ email: ADULT.email });
    const first = mockPasswordResetToken()!;
    await recover({ email: ADULT.email });
    const second = mockPasswordResetToken()!;
    expect(second).not.toBe(first);
    expect(await problemOf(reset({ token: second, password: 'abc' }))).toBe('400 VALIDATION_FAILED');
    expect(await reset({ token: second, password: 'novasenha1' })).toBeUndefined();
    expect(await problemOf(me())).toBe('401 UNAUTHENTICATED');
    expect(await problemOf(login(ADULT.password))).toBe('401 INVALID_CREDENTIALS');
    expect((await login('novasenha1')).data.student.email).toBe(ADULT.email);
    expect(await problemOf(reset({ token: second, password: 'outrasenha1' }))).toBe('410 PASSWORD_RESET_LINK_INVALID');
    expect(await problemOf(reset({ token: first, password: 'outrasenha1' }))).toBe('410 PASSWORD_RESET_LINK_INVALID');
    expect(await problemOf(reset({ token: 'x', password: 'outrasenha1', extra: 1 }))).toBe('400 VALIDATION_FAILED');
  });

  it('perfil: emailConfirmationOverdue só sem confirmar e depois do prazo', async () => {
    await signupMock(ADULT);
    expect((await me()).data.emailConfirmationOverdue).toBe(false);
    markMockConfirmationOverdue(ADULT.email);
    expect((await me()).data.emailConfirmationOverdue).toBe(true);
    await confirmAccount();
    expect((await me()).data).toEqual(
      expect.objectContaining({ emailConfirmed: true, emailConfirmationOverdue: false }),
    );
  });
});

describe('mock da definição de senha da equipe (4.1)', () => {
  beforeEach(() => resetMockStudents());
  const setUp = (body: unknown) =>
    Promise.resolve(
      mockRoutes['/api/v1/auth/password-setup'].post(
        new Request('http://mock', { method: 'POST', body: JSON.stringify(body) }),
      ),
    );

  it('204 (MOCK_NO_CONTENT) uma vez por token; senha fora da regra, 400 sem gastar; corpo fechado', async () => {
    expect(MOCK_NO_CONTENT.has('POST /api/v1/auth/password-setup')).toBe(true);
    const token = seedMockAccountSetup();
    expect(await problemOf(setUp({ token, password: 'abc' }))).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(setUp({ token, password: 'senhaForte9', extra: 1 }))).toBe('400 VALIDATION_FAILED');
    expect(await setUp({ token, password: 'senhaForte9' })).toBeUndefined();
    expect(await problemOf(setUp({ token, password: 'senhaForte9' }))).toBe('410 ACCOUNT_SETUP_LINK_INVALID');
    expect(await problemOf(setUp({ token: 'desconhecido', password: 'senhaForte9' }))).toBe(
      '410 ACCOUNT_SETUP_LINK_INVALID',
    );
  });

  it('o token fixo vale uma vez e volta a cada reset', async () => {
    expect(await setUp({ token: MOCK_ACCOUNT_SETUP_TOKEN, password: 'senhaForte9' })).toBeUndefined();
    expect(await problemOf(setUp({ token: MOCK_ACCOUNT_SETUP_TOKEN, password: 'senhaForte9' }))).toBe(
      '410 ACCOUNT_SETUP_LINK_INVALID',
    );
    resetMockStudents();
    expect(await setUp({ token: MOCK_ACCOUNT_SETUP_TOKEN, password: 'senhaForte9' })).toBeUndefined();
  });
});

const STAGE = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(new Request('http://mock')).data;
type StageActivity = (typeof STAGE.activities)[number];
type ChoiceView = Extract<StageActivity, { type: 'choice' }>;
const CHOICES = STAGE.activities.filter((activity): activity is ChoiceView => activity.type === 'choice');
const DIALOGUE = STAGE.activities.find((activity) => activity.type === 'dialogue')!;
const THREE_ITEMS = CHOICES[0]!;
const SPEECH = STAGE.activities.find(
  (activity): activity is Extract<StageActivity, { type: 'speech' }> => activity.type === 'speech',
)!;

/** Os itens da resposta esperada da Escolha. */
const expectedItems = (expected: unknown) =>
  (expected as { items?: { itemKey: string; optionKey: string }[] } | undefined)?.items;

/** Uma Tentativa da Atividade de 3 itens, com a opção `pick(item)` em cada um. */
function attempt(
  pick: (item: (typeof THREE_ITEMS)['items'][number]) => string,
  activity = THREE_ITEMS,
  ids: { attemptId?: string; deviceId?: string } = {},
) {
  return {
    attemptId: ids.attemptId ?? randomUUID(),
    deviceId: ids.deviceId ?? DEVICE,
    versionId: STAGE.versionId,
    activityKey: activity.activityKey,
    type: 'choice',
    answer: { type: 'choice', items: activity.items.map((item) => ({ itemKey: item.itemKey, optionKey: pick(item) })) },
    studyTimeMs: 1000,
  };
}

const DEVICE = '0b6a3f0e-4c1d-4e2a-9b3c-5d6e7f809a1b';

type VisitorRoute = '/api/v1/visitor/attempts' | '/api/v1/visitor/attempts/reveal';

const send = (route: VisitorRoute, body: unknown) =>
  Promise.resolve(
    mockRoutes[route].post(new Request(`http://mock${route}`, { method: 'POST', body: JSON.stringify(body) })),
  ).then((response) => response.data);

/** As chaves do Resultado, tirando só a exceção da API: `expected` e o `justification` do `ItemResult`. */
function resultKeys(result: Record<string, unknown>): Set<string> {
  const { expected: _expected, items, ...rest } = result;
  const stripped = (items as Record<string, unknown>[]).map(({ justification: _justification, ...item }) => item);
  return keysOf({ ...rest, items: stripped });
}

const complete = (body: unknown) =>
  Promise.resolve(
    mockRoutes['/api/v1/visitor/completions'].post(
      new Request('http://mock/api/v1/visitor/completions', { method: 'POST', body: JSON.stringify(body) }),
    ),
  ).then((response) => response.data);

beforeEach(() => resetMockVisitorRecords());

describe('corretor do mock', () => {
  it('uma Escolha mockada tem 3 itens', () => {
    expect(THREE_ITEMS.items).toHaveLength(3);
  });

  it('reveal: devolve expected e as justificativas, sem XP; fora da exceção, nada secreto', async () => {
    await send(
      '/api/v1/visitor/attempts',
      attempt((item) => item.options[0]!.optionKey),
    );
    const first = await send(
      '/api/v1/visitor/attempts/reveal',
      attempt((item) => item.options[0]!.optionKey),
    );
    expect(first.xpAwarded).toBe(0);
    expect(expectedItems(first.expected)).toHaveLength(3);
    expect(first.items.every((item) => item.justification !== undefined)).toBe(true);
    const secrets = secretFields();
    expect([...resultKeys(first)].filter((key) => secrets.has(key))).toEqual([]);
  });

  it('Acerto: 100, xp 10, expected e justificativas; Erro: n de m, xp proporcional, sem gabarito', async () => {
    await send(
      '/api/v1/visitor/attempts',
      attempt((item) => item.options[0]!.optionKey),
    );
    const revealed = await send(
      '/api/v1/visitor/attempts/reveal',
      attempt((item) => item.options[0]!.optionKey),
    );
    const right = new Map(expectedItems(revealed.expected)!.map((item) => [item.itemKey, item.optionKey]));
    const correct = await send(
      '/api/v1/visitor/attempts',
      attempt((item) => right.get(item.itemKey)!),
    );
    expect(correct).toMatchObject({ outcome: 'GRADED', resultPct: 100, xpAwarded: 10 });
    expect(correct.expected).toBeDefined();
    expect(correct.items.every((item) => item.correct && item.justification !== undefined)).toBe(true);
    expect([...resultKeys(correct)].filter((key) => secretFields().has(key))).toEqual([]);

    const wrongOf = (item: (typeof THREE_ITEMS)['items'][number]) =>
      item.options.find((option) => option.optionKey !== right.get(item.itemKey))!.optionKey;
    const [firstItem] = THREE_ITEMS.items;
    const partial = await send(
      '/api/v1/visitor/attempts',
      attempt((item) => (item === firstItem ? wrongOf(item) : right.get(item.itemKey)!)),
    );
    expect(partial).toMatchObject({ resultPct: 67, xpAwarded: 7 });
    expect(partial.expected).toBeUndefined();
    expect(partial.items.some((item) => 'justification' in item)).toBe(false);
    const secrets = secretFields();
    expect([...keysOf(partial)].filter((key) => secrets.has(key))).toEqual([]);
  });

  it('resposta inválida é 400 INVALID_ANSWER; Atividade desconhecida, 404', async () => {
    const valid = attempt((item) => item.options[0]!.optionKey);
    const missing = { ...valid, answer: { ...valid.answer, items: valid.answer.items.slice(1) } };
    await expect(send('/api/v1/visitor/attempts', missing)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_ANSWER',
    });
    await expect(send('/api/v1/visitor/attempts', { ...valid, activityKey: 'nope' })).rejects.toBeInstanceOf(
      MockProblem,
    );
    await expect(send('/api/v1/visitor/attempts', { ...valid, activityKey: 'nope' })).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('recibos do mock (1.12)', () => {
  const firstOption = (item: (typeof THREE_ITEMS)['items'][number]) => item.options[0]!.optionKey;

  it('só a primeira Tentativa do aparelho na Atividade traz receipt; outra Tentativa, não', async () => {
    const first = await send('/api/v1/visitor/attempts', attempt(firstOption));
    expect(first.receipt).toEqual(expect.stringMatching(/^v1\./));
    const second = await send('/api/v1/visitor/attempts', attempt(firstOption));
    expect(second.receipt).toBeUndefined();
    // Outro aparelho, outro recibo.
    const other = await send('/api/v1/visitor/attempts', attempt(firstOption, THREE_ITEMS, { deviceId: randomUUID() }));
    expect(other.receipt).toEqual(expect.any(String));
    expect(other.receipt).not.toBe(first.receipt);
  });

  it('reenvio do mesmo attemptId com o mesmo Resultado devolve o mesmo recibo; com outro Resultado, nenhum', async () => {
    const attemptId = randomUUID();
    const first = await send('/api/v1/visitor/attempts', attempt(firstOption, THREE_ITEMS, { attemptId }));
    const again = await send('/api/v1/visitor/attempts', attempt(firstOption, THREE_ITEMS, { attemptId }));
    expect(again.receipt).toBe(first.receipt);
    const changed = await send(
      '/api/v1/visitor/attempts',
      attempt((item) => item.options[1]!.optionKey, THREE_ITEMS, { attemptId }),
    );
    expect(changed.resultPct).not.toBe(first.resultPct);
    expect(changed.receipt).toBeUndefined();
  });

  it('sem deviceId: corrige sem receipt; deviceId malformado é 400', async () => {
    const { deviceId: _deviceId, ...anonymous } = attempt(firstOption);
    expect((await send('/api/v1/visitor/attempts', anonymous)).receipt).toBeUndefined();
    await expect(
      send('/api/v1/visitor/attempts', attempt(firstOption, THREE_ITEMS, { deviceId: 'nope' })),
    ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
  });

  it('reveal sem Tentativa do aparelho é 409 ATTEMPT_REQUIRED; depois dela, 200 sem receipt', async () => {
    await expect(send('/api/v1/visitor/attempts/reveal', attempt(firstOption))).rejects.toMatchObject({
      status: 409,
      code: 'ATTEMPT_REQUIRED',
    });
    const { deviceId: _deviceId, ...anonymous } = attempt(firstOption);
    await expect(send('/api/v1/visitor/attempts/reveal', anonymous)).rejects.toMatchObject({ status: 409 });
    await send('/api/v1/visitor/attempts', attempt(firstOption));
    const revealed = await send('/api/v1/visitor/attempts/reveal', attempt(firstOption));
    expect(revealed.receipt).toBeUndefined();
  });

  it('completions: VIEWED do Diálogo sem XP, recibo só na primeira, reenvio devolve o mesmo', async () => {
    const attemptId = randomUUID();
    const body = {
      attemptId,
      deviceId: DEVICE,
      versionId: STAGE.versionId,
      activityKey: DIALOGUE.activityKey,
      outcome: 'VIEWED',
      studyTimeMs: 1000,
    };
    const first = await complete(body);
    expect(first).toEqual({ outcome: 'VIEWED', xpAwarded: 0, receipt: expect.any(String) });
    expect(Object.keys(first).sort()).toEqual(['outcome', 'receipt', 'xpAwarded']);
    expect((await complete(body)).receipt).toBe(first.receipt);
    expect((await complete({ ...body, attemptId: randomUUID() })).receipt).toBeUndefined();
  });

  it('completions: cada Tipo aceita a sua conclusão; o resto é 409 COMPLETION_NOT_ALLOWED, sem recibo', async () => {
    const body = {
      attemptId: randomUUID(),
      deviceId: DEVICE,
      versionId: STAGE.versionId,
      activityKey: CHOICES[1]!.activityKey,
      outcome: 'VIEWED',
      studyTimeMs: 0,
    };
    await expect(complete(body)).rejects.toMatchObject({ status: 409, code: 'COMPLETION_NOT_ALLOWED' });
    await expect(complete({ ...body, outcome: 'SKIPPED' })).rejects.toMatchObject({
      status: 409,
      code: 'COMPLETION_NOT_ALLOWED',
    });
    await expect(complete({ ...body, activityKey: DIALOGUE.activityKey, outcome: 'SKIPPED' })).rejects.toMatchObject({
      status: 409,
      code: 'COMPLETION_NOT_ALLOWED',
    });
    // A recusa não ocupa a vaga do recibo: a Tentativa depois dela ainda traz.
    const after = await send(
      '/api/v1/visitor/attempts',
      attempt((item) => item.options[0]!.optionKey, CHOICES[1]!),
    );
    expect(after.receipt).toEqual(expect.any(String));
  });

  it('o Estágio abre com um Diálogo que pergunta o nome e o país', () => {
    expect(STAGE.activities[0]!.type).toBe('dialogue');
    const asks = (DIALOGUE as Extract<StageActivity, { type: 'dialogue' }>).lines.map((line) => line.ask);
    expect(asks).toEqual(expect.arrayContaining(['name', 'country']));
  });

  it('Expressões Úteis (1.14): os Cartões e a Expressão vêm depois do Diálogo e aceitam VIEWED, com recibo', async () => {
    expect(STAGE.activities.slice(0, 3).map((activity) => activity.type)).toEqual(['dialogue', 'cards', 'expression']);
    for (const activity of STAGE.activities.filter((entry) => entry.type === 'cards' || entry.type === 'expression')) {
      const body = {
        attemptId: randomUUID(),
        deviceId: DEVICE,
        versionId: STAGE.versionId,
        activityKey: activity.activityKey,
        outcome: 'VIEWED',
        studyTimeMs: 0,
      };
      await expect(complete({ ...body, outcome: 'SKIPPED' })).rejects.toMatchObject({
        status: 409,
        code: 'COMPLETION_NOT_ALLOWED',
      });
      expect(await complete(body)).toEqual({ outcome: 'VIEWED', xpAwarded: 0, receipt: expect.any(String) });
    }
  });

  it('Grammar Time (1.19): antes da Fala, com {name} e variantes de pronome em used; VIEWED com recibo, SKIPPED 409', async () => {
    const grammar = STAGE.activities.find(
      (activity): activity is Extract<StageActivity, { type: 'grammar' }> => activity.type === 'grammar',
    )!;
    expect(STAGE.activities.indexOf(grammar)).toBe(STAGE.activities.indexOf(SPEECH) - 1);
    expect(JSON.stringify(grammar.used)).toContain('{name}');
    expect(grammar.used.some((entry) => typeof entry.sentence === 'object')).toBe(true);
    expect(grammar.rules.length).toBeGreaterThan(0);
    expect(grammar.examples.length).toBeGreaterThan(0);
    const body = {
      attemptId: randomUUID(),
      deviceId: DEVICE,
      versionId: STAGE.versionId,
      activityKey: grammar.activityKey,
      outcome: 'VIEWED',
      studyTimeMs: 0,
    };
    await expect(complete({ ...body, outcome: 'SKIPPED' })).rejects.toMatchObject({
      status: 409,
      code: 'COMPLETION_NOT_ALLOWED',
    });
    expect(await complete(body)).toEqual({ outcome: 'VIEWED', xpAwarded: 0, receipt: expect.any(String) });
  });

  it('Leitura (3.3): o Estágio choice-variants abre com o diário seguido de uma Escolha; VIEWED com recibo, SKIPPED 409', async () => {
    const variants = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(
      new Request(`http://mock/api/v1/units/unit-1/stages/${CHOICE_VARIANTS_STAGE_KEY}`),
    ).data;
    expect(variants.activities.slice(0, 2).map((activity) => activity.type)).toEqual(['reading', 'choice']);
    expect(variants.activities[0]).toBe(MOCK_READING_DIARY);
    expect(variants.activities).toEqual(expect.arrayContaining([MOCK_READING_POSTERS, MOCK_READING_DICTIONARY]));
    // Exatamente uma forma por Leitura, como a READING_SHAPE_MISMATCH da API.
    for (const reading of [MOCK_READING_DIARY, MOCK_READING_POSTERS, MOCK_READING_DICTIONARY]) {
      expect([reading.paragraphs, reading.posters, reading.entries].filter(Boolean)).toHaveLength(1);
    }
    const unit = mockRoutes['/api/v1/units/{unitKey}'].get(new Request('http://mock')).data;
    const known = new Set(unit.usefulExpressions.map((entry) => entry.expressionKey));
    const used = [...JSON.stringify(MOCK_READING_DIARY).matchAll(/\[\[[^|\]]+\|([^\]]+)\]\]/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((key) => !known.has(key!))).toEqual([]);
    for (const reading of [MOCK_READING_DIARY, MOCK_READING_POSTERS, MOCK_READING_DICTIONARY]) {
      const body = {
        attemptId: randomUUID(),
        deviceId: DEVICE,
        versionId: variants.versionId,
        activityKey: reading.activityKey,
        outcome: 'VIEWED',
        studyTimeMs: 0,
      };
      await expect(complete({ ...body, outcome: 'SKIPPED' })).rejects.toMatchObject({
        status: 409,
        code: 'COMPLETION_NOT_ALLOWED',
      });
      expect(await complete(body)).toEqual({ outcome: 'VIEWED', xpAwarded: 0, receipt: expect.any(String) });
    }
  });

  it('Swipe (3.4): o Estágio choice-variants traz o MOCK_SWIPE; VIEWED com recibo, SKIPPED 409', async () => {
    const variants = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(
      new Request(`http://mock/api/v1/units/unit-1/stages/${CHOICE_VARIANTS_STAGE_KEY}`),
    ).data;
    expect(variants.activities).toContain(MOCK_SWIPE);
    const body = {
      attemptId: randomUUID(),
      deviceId: DEVICE,
      versionId: variants.versionId,
      activityKey: MOCK_SWIPE.activityKey,
      outcome: 'VIEWED',
      studyTimeMs: 0,
    };
    await expect(complete({ ...body, outcome: 'SKIPPED' })).rejects.toMatchObject({
      status: 409,
      code: 'COMPLETION_NOT_ALLOWED',
    });
    expect(await complete(body)).toEqual({ outcome: 'VIEWED', xpAwarded: 0, receipt: expect.any(String) });
  });

  it('Expressões Úteis (1.14): toda chave [[…|chave]] do Estágio está nas usefulExpressions da Unidade', () => {
    const unit = mockRoutes['/api/v1/units/{unitKey}'].get(new Request('http://mock')).data;
    const known = new Set(unit.usefulExpressions.map((entry) => entry.expressionKey));
    const used = [...JSON.stringify(STAGE.activities).matchAll(/\[\[[^|\]]+\|([^\]]+)\]\]/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThanOrEqual(2);
    expect(used.filter((key) => !known.has(key!))).toEqual([]);
    // Uma Atividade que não é a Expressão destacada também tem trecho (a folha abre nela).
    const others = STAGE.activities.filter((activity) => activity.type !== 'expression');
    expect(JSON.stringify(others)).toMatch(/\[\[[^\]]+\|[^\]]+\]\]/);
  });

  it('completions inválida: sem deviceId ou outcome fora de VIEWED/SKIPPED é 400; Atividade desconhecida, 404', async () => {
    const body = {
      attemptId: randomUUID(),
      deviceId: DEVICE,
      versionId: STAGE.versionId,
      activityKey: DIALOGUE.activityKey,
      outcome: 'VIEWED',
      studyTimeMs: 0,
    };
    const { deviceId: _deviceId, ...anonymous } = body;
    await expect(complete(anonymous)).rejects.toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    await expect(complete({ ...body, outcome: 'GRADED' })).rejects.toMatchObject({ status: 400 });
    await expect(complete({ ...body, activityKey: 'nope' })).rejects.toMatchObject({ status: 404 });
  });

  describe('eventos do Visitante (1.20)', () => {
    const send = (body: unknown) =>
      mockRoutes['/api/v1/visitor/events'].post(
        new Request('http://mock/api/v1/visitor/events', { method: 'POST', body: JSON.stringify(body) }),
      );

    it('VISITOR_SESSION_STARTED e ACTIVITY_STARTED de uma Atividade do Estágio: 202 sem corpo', async () => {
      await expect(send({ type: 'VISITOR_SESSION_STARTED', deviceId: DEVICE })).resolves.toBeUndefined();
      await expect(
        send({
          type: 'ACTIVITY_STARTED',
          deviceId: DEVICE,
          versionId: STAGE.versionId,
          activityKey: DIALOGUE.activityKey,
        }),
      ).resolves.toBeUndefined();
    });

    it('corpo fechado, deviceId UUID e Atividade conhecida, como a API', async () => {
      await expect(send({ type: 'VISITOR_SESSION_STARTED', deviceId: DEVICE, name: 'Ana' })).rejects.toMatchObject({
        status: 400,
      });
      await expect(send({ type: 'VISITOR_SESSION_STARTED' })).rejects.toMatchObject({ status: 400 });
      await expect(send({ type: 'VISITOR_SESSION_STARTED', deviceId: 'nope' })).rejects.toMatchObject({ status: 400 });
      await expect(send({ type: 'STAGE_COMPLETED', deviceId: DEVICE })).rejects.toMatchObject({ status: 400 });
      await expect(send({ type: 'ACTIVITY_STARTED', deviceId: DEVICE })).rejects.toMatchObject({ status: 400 });
      await expect(
        send({ type: 'ACTIVITY_STARTED', deviceId: DEVICE, versionId: STAGE.versionId, activityKey: 'nope' }),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    });

    it('o Estágio traz a frase do resumo com {name}', () => {
      expect(STAGE.completion).toContain('{name}');
    });
  });

  describe('Fala (1.15)', () => {
    const speak = (transcript: unknown, ids: { attemptId?: string; deviceId?: string } = {}) => ({
      attemptId: ids.attemptId ?? randomUUID(),
      deviceId: ids.deviceId ?? DEVICE,
      versionId: STAGE.versionId,
      activityKey: SPEECH.activityKey,
      type: 'speech',
      answer: { type: 'speech', transcript },
      studyTimeMs: 1000,
    });

    it('o Estágio fecha com a Fala, com {name} no alvo e sem as alternativas (segredo)', () => {
      expect(STAGE.activities[STAGE.activities.length - 1]).toBe(SPEECH);
      expect(SPEECH.target).toContain('{name}');
      expect(Object.keys(SPEECH)).not.toContain('alternatives');
    });

    it('Acerto com o token no lugar do nome, em qualquer caixa e com a contração expandida; um item; recibo', async () => {
      const right = await send('/api/v1/visitor/attempts', speak("hi alex i'm {name}"));
      expect(right).toMatchObject({ outcome: 'GRADED', resultPct: 100, xpAwarded: 10 });
      expect(right.items).toEqual([{ itemKey: SPEECH.activityKey, correct: true }]);
      expect(right.expected).toEqual({ type: 'speech', transcript: SPEECH.target });
      expect(right.receipt).toEqual(expect.any(String));
      expect((await send('/api/v1/visitor/attempts', speak('Hello Alex my name is {name}'))).resultPct).toBe(100);
      expect((await send('/api/v1/visitor/attempts', speak('alex hi I am'))).resultPct).toBe(100);
    });

    it('Erro com a transcrição curta: 0, sem XP; o reveal pede uma Tentativa e não dá XP', async () => {
      await expect(send('/api/v1/visitor/attempts/reveal', speak('hi'))).rejects.toMatchObject({ status: 409 });
      const wrong = await send('/api/v1/visitor/attempts', speak('hi'));
      expect(wrong).toMatchObject({ resultPct: 0, xpAwarded: 0, items: [{ correct: false }] });
      const revealed = await send('/api/v1/visitor/attempts/reveal', speak('hi'));
      expect(revealed).toMatchObject({ xpAwarded: 0, expected: { transcript: SPEECH.target } });
      expect(revealed.receipt).toBeUndefined();
    });

    it('transcrição em branco, longa demais ou de outro Tipo é 400 INVALID_ANSWER', async () => {
      for (const transcript of ['   ', 'a'.repeat(501), 3]) {
        await expect(send('/api/v1/visitor/attempts', speak(transcript))).rejects.toMatchObject({
          status: 400,
          code: 'INVALID_ANSWER',
        });
      }
      await expect(
        send('/api/v1/visitor/attempts', { ...speak('hi'), answer: { type: 'choice', items: [] } }),
      ).rejects.toMatchObject({ code: 'INVALID_ANSWER' });
    });

    it('completions: a Fala aceita SKIPPED, sem XP e com recibo; VIEWED é 409', async () => {
      const body = {
        attemptId: randomUUID(),
        deviceId: DEVICE,
        versionId: STAGE.versionId,
        activityKey: SPEECH.activityKey,
        outcome: 'VIEWED',
        studyTimeMs: 0,
      };
      await expect(complete(body)).rejects.toMatchObject({ status: 409, code: 'COMPLETION_NOT_ALLOWED' });
      expect(await complete({ ...body, outcome: 'SKIPPED' })).toEqual({
        outcome: 'SKIPPED',
        xpAwarded: 0,
        receipt: expect.any(String),
      });
    });
  });

  describe('Associar (1.16)', () => {
    const MATCH = STAGE.activities.find(
      (activity): activity is Extract<StageActivity, { type: 'match' }> => activity.type === 'match',
    )!;
    /** As respostas certas, na ordem das falas (o mock lista o distrator por último). */
    const RIGHT = MATCH.items.map((item, i) => ({
      itemKey: item.itemKey,
      responseKey: MATCH.responses[i]!.responseKey,
    }));
    const pairUp = (items: unknown, ids: { attemptId?: string } = {}) => ({
      attemptId: ids.attemptId ?? randomUUID(),
      deviceId: DEVICE,
      versionId: STAGE.versionId,
      activityKey: MATCH.activityKey,
      type: 'match',
      answer: { type: 'match', items },
      studyTimeMs: 1000,
    });

    it('o Estágio tem um Associar antes da Fala, com um distrator, {name} numa resposta e sem gabarito', () => {
      // Entre o Associar e a Fala ficam as duas Lacunas (1.17), a Resposta Livre (1.18) e o Grammar Time (1.19).
      expect(STAGE.activities.indexOf(MATCH)).toBe(STAGE.activities.indexOf(SPEECH) - 5);
      expect(MATCH.responses.length - MATCH.items.length).toBe(1);
      expect(MATCH.responses.some((response) => String(response.text).includes('{name}'))).toBe(true);
      expect(Object.keys(MATCH.items[0]!).sort()).toEqual(['itemKey', 'line']);
    });

    it('Acerto: 100, xp 9, um item por fala, expected com os pares e recibo', async () => {
      const right = await send('/api/v1/visitor/attempts', pairUp(RIGHT));
      expect(right).toMatchObject({ outcome: 'GRADED', resultPct: 100, xpAwarded: 9 });
      expect(right.items.map((item) => item.itemKey)).toEqual(MATCH.items.map((item) => item.itemKey));
      expect(right.expected).toEqual({ type: 'match', items: RIGHT });
      // Justificativas no Acerto: as de `hi` e `from`; a de `nice` não existe no conteúdo.
      const justified = (result: { items: { itemKey: string; justification?: unknown }[] }) =>
        result.items.filter((item) => item.justification !== undefined).map((item) => item.itemKey);
      expect(justified(right)).toEqual(['speech-bubbles-hi', 'speech-bubbles-from']);
      expect(right.items.find((item) => item.itemKey === 'speech-bubbles-nice')).not.toHaveProperty('justification');
      expect(right.receipt).toEqual(expect.any(String));
      expect([...resultKeys(right)].filter((key) => secretFields().has(key))).toEqual([]);
    });

    it('Erro (2 de 3, distrator no lugar): 67, xp 6, sem gabarito; o reveal devolve os pares sem XP', async () => {
      const partial = RIGHT.map((pair, i) => (i === 0 ? { ...pair, responseKey: 'goodbye' } : pair));
      const wrong = await send('/api/v1/visitor/attempts', pairUp(partial));
      expect(wrong).toMatchObject({ resultPct: 67, xpAwarded: 6 });
      expect(wrong.items.map((item) => item.correct)).toEqual([false, true, true]);
      expect(wrong.expected).toBeUndefined();
      expect(wrong.items.some((item) => 'justification' in item)).toBe(false);
      const revealed = await send('/api/v1/visitor/attempts/reveal', pairUp(partial));
      expect(revealed).toMatchObject({ xpAwarded: 0, expected: { type: 'match', items: RIGHT } });
      expect(revealed.items.filter((item) => item.justification !== undefined).map((item) => item.itemKey)).toEqual([
        'speech-bubbles-hi',
        'speech-bubbles-from',
      ]);
      expect(revealed.items.find((item) => item.itemKey === 'speech-bubbles-nice')).not.toHaveProperty('justification');
      expect(revealed.receipt).toBeUndefined();
    });

    it.each([
      ['fala faltando', RIGHT.slice(1)],
      ['fala repetida', [...RIGHT, RIGHT[0]]],
      ['resposta repetida', RIGHT.map((pair) => ({ ...pair, responseKey: RIGHT[0]!.responseKey }))],
      ['resposta desconhecida', RIGHT.map((pair, i) => (i === 0 ? { ...pair, responseKey: 'nope' } : pair))],
      ['fala desconhecida', RIGHT.map((pair, i) => (i === 0 ? { ...pair, itemKey: 'nope' } : pair))],
      ['sem lista', undefined],
    ])('%s é 400 INVALID_ANSWER', async (_case, items) => {
      await expect(send('/api/v1/visitor/attempts', pairUp(items))).rejects.toMatchObject({
        status: 400,
        code: 'INVALID_ANSWER',
      });
    });

    it('resposta de outro Tipo é 400; o Associar não aceita conclusão', async () => {
      await expect(
        send('/api/v1/visitor/attempts', { ...pairUp(RIGHT), answer: { type: 'choice', items: [] } }),
      ).rejects.toMatchObject({ code: 'INVALID_ANSWER' });
      const body = {
        attemptId: randomUUID(),
        deviceId: DEVICE,
        versionId: STAGE.versionId,
        activityKey: MATCH.activityKey,
        outcome: 'VIEWED',
        studyTimeMs: 0,
      };
      for (const outcome of ['VIEWED', 'SKIPPED']) {
        await expect(complete({ ...body, outcome })).rejects.toMatchObject({
          status: 409,
          code: 'COMPLETION_NOT_ALLOWED',
        });
      }
    });
  });

  describe('Lacunas (1.17)', () => {
    type Gaps = Extract<StageActivity, { type: 'gaps' }>;
    const ALL = STAGE.activities.filter((activity): activity is Gaps => activity.type === 'gaps');
    const BANK = ALL.find((activity) => activity.mode === 'bank')!;
    const TYPED = ALL.find((activity) => activity.mode === 'typed')!;
    const fill = (activity: Gaps, values: unknown) => ({
      attemptId: randomUUID(),
      deviceId: DEVICE,
      versionId: STAGE.versionId,
      activityKey: activity.activityKey,
      type: 'gaps',
      answer: {
        type: 'gaps',
        items: Array.isArray(values)
          ? values.map((value, i) => ({ itemKey: activity.items[i]?.itemKey ?? 'nope', value }))
          : values,
      },
      studyTimeMs: 1000,
    });

    it('o Estágio tem as Lacunas do banco e as digitadas antes da Fala, sem gabarito', () => {
      expect(STAGE.activities.indexOf(TYPED)).toBe(STAGE.activities.indexOf(SPEECH) - 3);
      expect(STAGE.activities.indexOf(BANK)).toBe(STAGE.activities.indexOf(TYPED) - 1);
      // Um distrator no banco; nada de banco no digitado.
      expect(BANK.bank!.length - BANK.items.length).toBe(1);
      expect(TYPED).not.toHaveProperty('bank');
      expect(Object.keys(BANK.items[0]!)).toEqual(['itemKey']);
      expect(TYPED.lines.some((line) => String(line).includes('{name}'))).toBe(true);
    });

    it('Acerto no banco: 100, xp 6, expected com a primeira aceita e recibo', async () => {
      const right = await send('/api/v1/visitor/attempts', fill(BANK, ['am', 'meet']));
      expect(right).toMatchObject({ outcome: 'GRADED', resultPct: 100, xpAwarded: 6 });
      expect(right.expected).toEqual({
        type: 'gaps',
        items: [
          { itemKey: 'gaps-bank-am', value: 'am' },
          { itemKey: 'gaps-bank-meet', value: 'meet' },
        ],
      });
      expect(right.items.filter((item) => item.justification !== undefined)).toHaveLength(1);
      expect(right.receipt).toEqual(expect.any(String));
      expect([...resultKeys(right)].filter((key) => secretFields().has(key))).toEqual([]);
    });

    it.each([
      ["I'm", true],
      ['i am', true],
      ["I'm.", true],
      ['I’m', true],
      ['Im', false],
      ['I', false],
    ])('digitado: "%s" na primeira lacuna é certo? %s', async (value, correct) => {
      const result = await send('/api/v1/visitor/attempts', fill(TYPED, [value, '{name}']));
      expect(result.items[0]!.correct).toBe(correct);
      expect(result.items[1]!.correct).toBe(true);
    });

    it('o token vale como palavra: {name} é certo, o nome literal não', async () => {
      const wrong = await send('/api/v1/visitor/attempts', fill(TYPED, ["I'm", 'Ana']));
      expect(wrong).toMatchObject({ resultPct: 50, xpAwarded: 3 });
      expect(wrong.expected).toBeUndefined();
      const revealed = await send('/api/v1/visitor/attempts/reveal', fill(TYPED, ["I'm", 'Ana']));
      expect(revealed).toMatchObject({
        xpAwarded: 0,
        expected: {
          type: 'gaps',
          items: [
            { itemKey: 'gaps-typed-im', value: "I'm" },
            { itemKey: 'gaps-typed-name', value: '{name}' },
          ],
        },
      });
    });

    it.each([
      ['item faltando', ['am']],
      [
        'item repetido',
        [
          { itemKey: 'gaps-bank-am', value: 'am' },
          { itemKey: 'gaps-bank-am', value: 'am' },
        ],
      ],
      [
        'item desconhecido',
        [
          { itemKey: 'gaps-bank-am', value: 'am' },
          { itemKey: 'nope', value: 'meet' },
        ],
      ],
      ['valor em branco', ['am', '  ']],
      ['valor longo demais', ['am', 'a'.repeat(101)]],
      ['sem lista', undefined],
    ])('%s é 400 INVALID_ANSWER', async (_case, values) => {
      const body = fill(BANK, values);
      if (Array.isArray(values) && typeof values[0] === 'object') body.answer.items = values;
      await expect(send('/api/v1/visitor/attempts', body)).rejects.toMatchObject({
        status: 400,
        code: 'INVALID_ANSWER',
      });
    });

    it('as Lacunas não aceitam conclusão', async () => {
      for (const outcome of ['VIEWED', 'SKIPPED']) {
        await expect(
          complete({
            attemptId: randomUUID(),
            deviceId: DEVICE,
            versionId: STAGE.versionId,
            activityKey: BANK.activityKey,
            outcome,
            studyTimeMs: 0,
          }),
        ).rejects.toMatchObject({ status: 409, code: 'COMPLETION_NOT_ALLOWED' });
      }
    });
  });
  describe('Resposta Livre (1.18)', () => {
    type Free = Extract<StageActivity, { type: 'free' }>;
    const FREE = STAGE.activities.find((activity): activity is Free => activity.type === 'free')!;
    const viewed = (attemptId: string = randomUUID()) => ({
      attemptId,
      deviceId: DEVICE,
      versionId: STAGE.versionId,
      activityKey: FREE.activityKey,
      outcome: 'VIEWED',
      studyTimeMs: 1000,
    });
    const help = (values: string[]) => ({
      attemptId: randomUUID(),
      deviceId: DEVICE,
      versionId: STAGE.versionId,
      activityKey: FREE.activityKey,
      type: 'free',
      answer: {
        type: 'free',
        items: values.map((value, i) => ({ itemKey: FREE.extraHelp.items[i]?.itemKey ?? 'nope', value })),
      },
      studyTimeMs: 1000,
    });

    it('o Estágio tem a Resposta Livre antes do Grammar Time, sem a resposta-modelo nem o gabarito do Extra Help', () => {
      expect(STAGE.activities.indexOf(FREE)).toBe(STAGE.activities.indexOf(SPEECH) - 2);
      expect(FREE).not.toHaveProperty('modelAnswer');
      expect(Object.keys(FREE.extraHelp.items[0]!)).toEqual(['itemKey']);
      expect(FREE.extraHelp.bank.length - FREE.extraHelp.items.length).toBe(1);
    });

    it('VIEWED devolve a resposta-modelo com {name} e o recibo; a repetição, a resposta-modelo sem recibo', async () => {
      const first = await complete(viewed());
      expect(first).toMatchObject({ outcome: 'VIEWED', xpAwarded: 0, receipt: expect.any(String) });
      expect(String(first.modelAnswer)).toContain('{name}');
      const again = await complete(viewed());
      expect(again.modelAnswer).toEqual(first.modelAnswer);
      expect(again.receipt).toBeUndefined();
    });

    it('SKIPPED é 409 COMPLETION_NOT_ALLOWED; a conclusão de outro Tipo não traz resposta-modelo', async () => {
      await expect(complete({ ...viewed(), outcome: 'SKIPPED' })).rejects.toMatchObject({
        status: 409,
        code: 'COMPLETION_NOT_ALLOWED',
      });
      const dialogue = STAGE.activities.find((activity) => activity.type === 'dialogue')!;
      const other = await complete({ ...viewed(), activityKey: dialogue.activityKey });
      expect(other).not.toHaveProperty('modelAnswer');
    });

    it('Extra Help certo: extraHelp, xp 6, expected do Tipo free e recibo', async () => {
      const right = await send('/api/v1/visitor/attempts', help(["I'm", 'from']));
      expect(right).toMatchObject({ outcome: 'GRADED', resultPct: 100, xpAwarded: 6, extraHelp: true });
      expect(right.expected).toEqual({
        type: 'free',
        items: [
          { itemKey: 'about-you-im', value: "I'm" },
          { itemKey: 'about-you-from', value: 'from' },
        ],
      });
      expect(right.receipt).toEqual(expect.any(String));
    });

    it('Extra Help parcial: 50, xp 3, sem expected', async () => {
      const partial = await send('/api/v1/visitor/attempts', help(["I'm", 'is']));
      expect(partial).toMatchObject({ resultPct: 50, xpAwarded: 3, extraHelp: true });
      expect(partial.expected).toBeUndefined();
    });

    it('depois da conclusão, a Tentativa é corrigida sem recibo', async () => {
      await complete(viewed());
      const later = await send('/api/v1/visitor/attempts', help(["I'm", 'from']));
      expect(later).toMatchObject({ resultPct: 100 });
      expect(later.receipt).toBeUndefined();
    });

    it('o reveal do Extra Help exige uma Tentativa corrigida: depois do VIEWED, 409 ATTEMPT_REQUIRED', async () => {
      await complete(viewed());
      await expect(send('/api/v1/visitor/attempts/reveal', help(['is', 'is']))).rejects.toMatchObject({
        status: 409,
        code: 'ATTEMPT_REQUIRED',
      });
      resetMockVisitorRecords();
      await send('/api/v1/visitor/attempts', help(['is', 'from']));
      const revealed = await send('/api/v1/visitor/attempts/reveal', help(['is', 'from']));
      expect(revealed).toMatchObject({ expected: { type: 'free' } });
    });

    it('a Answer das Lacunas não vale no Extra Help', async () => {
      const body = help(["I'm", 'from']);
      await expect(
        send('/api/v1/visitor/attempts', { ...body, type: 'gaps', answer: { ...body.answer, type: 'gaps' } }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_ANSWER' });
    });
  });
});

describe('mock do Progresso do Aluno (2.4)', () => {
  type StudentRoute =
    '/api/v1/students/me/attempts' | '/api/v1/students/me/attempts/reveal' | '/api/v1/students/me/completions';
  const post = (route: StudentRoute, body: unknown) =>
    Promise.resolve().then(() =>
      mockRoutes[route].post(
        new Request(`http://mock${route}`, {
          method: 'POST',
          headers: { 'X-Fluveny-Client': 'web' },
          body: JSON.stringify(body),
        }),
      ),
    );
  const event = (body: unknown) =>
    Promise.resolve().then(() =>
      mockRoutes['/api/v1/students/me/events'].post(
        new Request('http://mock/api/v1/students/me/events', { method: 'POST', body: JSON.stringify(body) }),
      ),
    );
  const progress = () =>
    Promise.resolve().then(() => mockRoutes['/api/v1/students/me/progress'].get(new Request('http://mock')).data);

  /** Uma Tentativa do Aluno na Escolha de 3 itens: sem `deviceId`. */
  const studentAttempt = (picks: number[], attemptId: string = randomUUID()) => {
    const { deviceId: _deviceId, ...body } = attempt(
      (item) => item.options[picks[THREE_ITEMS.items.indexOf(item)]!]!.optionKey,
    );
    return { ...body, attemptId };
  };
  const RIGHT = [0, 1, 1];
  const PARTIAL = [1, 1, 1];
  const viewed = (attemptId: string = randomUUID()) => ({
    attemptId,
    versionId: STAGE.versionId,
    activityKey: DIALOGUE.activityKey,
    outcome: 'VIEWED',
    studyTimeMs: 2000,
  });

  beforeEach(async () => {
    resetMockStudents();
    resetMockStudentRecords();
    await signupMock(ADULT);
  });

  it('sem sessão: 401 em todas as rotas', async () => {
    expireMockSession();
    expect(await problemOf(post('/api/v1/students/me/attempts', studentAttempt(RIGHT)))).toBe('401 UNAUTHENTICATED');
    expect(await problemOf(post('/api/v1/students/me/completions', viewed()))).toBe('401 UNAUTHENTICATED');
    expect(
      await problemOf(
        event({ type: 'ACTIVITY_STARTED', versionId: STAGE.versionId, activityKey: DIALOGUE.activityKey }),
      ),
    ).toBe('401 UNAUTHENTICATED');
    expect(await problemOf(progress())).toBe('401 UNAUTHENTICATED');
  });

  it('a primeira Tentativa grava o XP; o reenvio do mesmo attemptId devolve o mesmo; outro attemptId, 0', async () => {
    const id = randomUUID();
    const first = await post('/api/v1/students/me/attempts', studentAttempt(PARTIAL, id));
    expect(first.data).toMatchObject({ resultPct: 67, xpAwarded: 7 });
    expect(first.data.receipt).toBeUndefined();
    expect((await post('/api/v1/students/me/attempts', studentAttempt(PARTIAL, id))).data.xpAwarded).toBe(7);
    const again = await post('/api/v1/students/me/attempts', studentAttempt(RIGHT));
    expect(again.data).toMatchObject({ resultPct: 100, xpAwarded: 0 });
    expect(await progress()).toEqual({
      xpTotal: 7,
      results: [
        {
          unitKey: 'unit-1',
          activityKey: THREE_ITEMS.activityKey,
          outcome: 'GRADED',
          resultPct: 67,
          xpAwarded: 7,
          studyTimeMs: 1000,
        },
      ],
    });
  });

  it('corpo fechado: o deviceId é 400, e nada é gravado; studyTimeMs fora de 0 a 24 h também', async () => {
    expect(await problemOf(post('/api/v1/students/me/attempts', { ...studentAttempt(RIGHT), deviceId: DEVICE }))).toBe(
      '400 VALIDATION_FAILED',
    );
    expect(await problemOf(post('/api/v1/students/me/completions', { ...viewed(), deviceId: DEVICE }))).toBe(
      '400 VALIDATION_FAILED',
    );
    expect(
      await problemOf(post('/api/v1/students/me/attempts', { ...studentAttempt(RIGHT), studyTimeMs: 86_400_001 })),
    ).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(post('/api/v1/students/me/completions', { ...viewed(), studyTimeMs: -1 }))).toBe(
      '400 VALIDATION_FAILED',
    );
    expect(await progress()).toEqual({ xpTotal: 0, results: [] });
  });

  it('reveal sem registro: 409 ATTEMPT_REQUIRED; depois da Tentativa, o expected sem XP e sem gravar', async () => {
    expect(await problemOf(post('/api/v1/students/me/attempts/reveal', studentAttempt(PARTIAL)))).toBe(
      '409 ATTEMPT_REQUIRED',
    );
    await post('/api/v1/students/me/attempts', studentAttempt(PARTIAL));
    const revealed = await post('/api/v1/students/me/attempts/reveal', studentAttempt(PARTIAL));
    expect(revealed.data).toMatchObject({ xpAwarded: 0, expected: { type: 'choice' } });
    expect((await progress()).xpTotal).toBe(7);
  });

  it('conclusão: VIEWED grava sem XP e sem recibo; SKIPPED no Diálogo é 409 COMPLETION_NOT_ALLOWED', async () => {
    const done = await post('/api/v1/students/me/completions', viewed());
    expect(done.data).toEqual({ outcome: 'VIEWED', xpAwarded: 0 });
    expect(await problemOf(post('/api/v1/students/me/completions', { ...viewed(), outcome: 'SKIPPED' }))).toBe(
      '409 COMPLETION_NOT_ALLOWED',
    );
    expect((await progress()).results).toEqual([
      { unitKey: 'unit-1', activityKey: DIALOGUE.activityKey, outcome: 'VIEWED', xpAwarded: 0, studyTimeMs: 2000 },
    ]);
  });

  it('o Progresso é de cada conta', async () => {
    await post('/api/v1/students/me/attempts', studentAttempt(RIGHT));
    await signupMock({ ...ADULT, email: 'bia@exemplo.test' });
    expect(await progress()).toEqual({ xpTotal: 0, results: [] });
    expect((await post('/api/v1/students/me/attempts', studentAttempt(RIGHT))).data.xpAwarded).toBe(10);
  });

  it('evento: 202 sem corpo só com type, versionId e activityKey; deviceId é 400; Atividade desconhecida, 404', async () => {
    const body = { type: 'ACTIVITY_STARTED', versionId: STAGE.versionId, activityKey: DIALOGUE.activityKey };
    expect(await event(body)).toBeUndefined();
    expect(await problemOf(event({ ...body, deviceId: DEVICE }))).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(event({ ...body, type: 'VISITOR_SESSION_STARTED' }))).toBe('400 VALIDATION_FAILED');
    expect(await problemOf(event({ ...body, activityKey: 'nenhuma' }))).toBe('404 NOT_FOUND');
  });

  it('as rotas do Visitante não mudam: o recibo e o XP de sempre, também depois do Aluno', async () => {
    await post('/api/v1/students/me/attempts', studentAttempt(RIGHT));
    const visitor = await send(
      '/api/v1/visitor/attempts',
      attempt((item) => item.options[RIGHT[THREE_ITEMS.items.indexOf(item)]!]!.optionKey),
    );
    expect(visitor).toMatchObject({ xpAwarded: 10, receipt: expect.any(String) });
  });
});

describe('mock das Falas com escolhas (3.6)', () => {
  const studentSpeak = (activityKey: string, transcript: string) =>
    Promise.resolve().then(() =>
      mockRoutes['/api/v1/students/me/attempts'].post(
        new Request('http://mock/api/v1/students/me/attempts', {
          method: 'POST',
          headers: { 'X-Fluveny-Client': 'web' },
          body: JSON.stringify({
            attemptId: randomUUID(),
            versionId: MOCK_VERSION_ID,
            activityKey,
            type: 'speech',
            answer: { type: 'speech', transcript },
            studyTimeMs: 1000,
          }),
        }),
      ),
    );
  const visitorSpeak = (activityKey: string, transcript: string) =>
    send('/api/v1/visitor/attempts', {
      attemptId: randomUUID(),
      deviceId: DEVICE,
      versionId: MOCK_VERSION_ID,
      activityKey,
      type: 'speech',
      answer: { type: 'speech', transcript },
      studyTimeMs: 1000,
    });
  const choose = (route: '/api/v1/students/me/avatar-choices' | '/api/v1/students/me/swipe-choices', body: unknown) =>
    Promise.resolve().then(() =>
      mockRoutes[route].put(new Request('http://mock', { method: 'PUT', body: JSON.stringify(body) })),
    );

  beforeEach(async () => {
    resetMockStudents();
    resetMockStudentRecords();
    resetMockVisitorRecords();
  });

  it('o Estágio choice-variants traz as duas Falas, com listener, personalized e expressions conhecidas', () => {
    const variants = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(
      new Request(`http://mock/api/v1/units/unit-1/stages/${CHOICE_VARIANTS_STAGE_KEY}`),
    ).data;
    expect(variants.activities).toEqual(expect.arrayContaining([MOCK_SPEECH_RECEPTIONIST, MOCK_SPEECH_COFFEE]));
    expect(MOCK_SPEECH_RECEPTIONIST).toMatchObject({ listener: 'receptionist' });
    expect(MOCK_SPEECH_COFFEE).toMatchObject({ listener: 'barista' });
    const unit = mockRoutes['/api/v1/units/{unitKey}'].get(new Request('http://mock')).data;
    const known = new Set(unit.usefulExpressions.map((entry) => entry.expressionKey));
    const used = [...JSON.stringify(MOCK_SPEECH_COFFEE.expressions).matchAll(/\[\[[^|\]]+\|([^\]]+)\]\]/g)].map(
      (m) => m[1],
    );
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((key) => !known.has(key!))).toEqual([]);
  });

  it('Aluno com o avatar: "curly" conta, o expected é a personalizada; o cabelo errado erra', async () => {
    await signupMock(ADULT);
    await choose('/api/v1/students/me/avatar-choices', {
      versionId: MOCK_VERSION_ID,
      activityKey: MOCK_AVATAR.activityKey,
      skinTone: 'brown',
      height: 'tall',
      hair: 'curly',
      eyes: 'green',
    });
    const key = MOCK_SPEECH_RECEPTIONIST.activityKey;
    const right = (await studentSpeak(key, 'my hair is curly')).data;
    expect(right.resultPct).toBe(100);
    expect(right.expected).toEqual({ type: 'speech', transcript: 'My hair is {avatar.hair}.' });
    // "curly" conta como palavra: o cabelo errado erra.
    expect((await studentSpeak(key, 'my hair is black')).data.resultPct).toBe(0);
  });

  it('cafeteria: tea dislike e coffee like; "Coffee, please." e "tea please" acertam (todas as formas)', async () => {
    await signupMock(ADULT);
    await choose('/api/v1/students/me/swipe-choices', {
      versionId: MOCK_VERSION_ID,
      activityKey: MOCK_SWIPE.activityKey,
      choices: { coffee: 'like', tea: 'dislike', cake: 'like', orangeJuice: 'dislike', sandwich: 'like' },
    });
    const key = MOCK_SPEECH_COFFEE.activityKey;
    const right = (await studentSpeak(key, 'coffee please')).data;
    expect(right).toMatchObject({ resultPct: 100, expected: { transcript: 'Coffee, please.' } });
    expect((await studentSpeak(key, 'tea please')).data.resultPct).toBe(100);
  });

  it('Visitante: sem Variáveis, o expected é a reserva', async () => {
    const result = await visitorSpeak(MOCK_SPEECH_RECEPTIONIST.activityKey, 'nice to meet you');
    expect(result).toMatchObject({ resultPct: 100, expected: { transcript: MOCK_SPEECH_RECEPTIONIST.target } });
  });
});

describe('mock do perfil acadêmico final (3.7)', () => {
  const KEYS = MOCK_GAPS_PROFILE.items.map((item) => item.itemKey);
  const answer = (...values: string[]) => ({
    type: 'gaps' as const,
    items: KEYS.map((itemKey, i) => ({ itemKey, value: values[i]! })),
  });
  const studentFill = (...values: string[]) =>
    Promise.resolve()
      .then(() =>
        mockRoutes['/api/v1/students/me/attempts'].post(
          new Request('http://mock/api/v1/students/me/attempts', {
            method: 'POST',
            headers: { 'X-Fluveny-Client': 'web' },
            body: JSON.stringify({
              attemptId: randomUUID(),
              versionId: MOCK_VERSION_ID,
              activityKey: MOCK_GAPS_PROFILE.activityKey,
              type: 'gaps',
              answer: answer(...values),
              studyTimeMs: 1000,
            }),
          }),
        ),
      )
      .then((response) => response.data);
  const studentReveal = (...values: string[]) =>
    Promise.resolve()
      .then(() =>
        mockRoutes['/api/v1/students/me/attempts/reveal'].post(
          new Request('http://mock/api/v1/students/me/attempts/reveal', {
            method: 'POST',
            headers: { 'X-Fluveny-Client': 'web' },
            body: JSON.stringify({
              attemptId: randomUUID(),
              versionId: MOCK_VERSION_ID,
              activityKey: MOCK_GAPS_PROFILE.activityKey,
              type: 'gaps',
              answer: answer(...values),
              studyTimeMs: 1000,
            }),
          }),
        ),
      )
      .then((response) => response.data);
  const visitorFill = (...values: string[]) =>
    send('/api/v1/visitor/attempts', {
      attemptId: randomUUID(),
      deviceId: DEVICE,
      versionId: MOCK_VERSION_ID,
      activityKey: MOCK_GAPS_PROFILE.activityKey,
      type: 'gaps',
      answer: answer(...values),
      studyTimeMs: 1000,
    });
  const choose = (route: '/api/v1/students/me/avatar-choices' | '/api/v1/students/me/swipe-choices', body: unknown) =>
    Promise.resolve().then(() =>
      mockRoutes[route].put(new Request('http://mock', { method: 'PUT', body: JSON.stringify(body) })),
    );
  const avatar = (hair: string, eyes: string) =>
    choose('/api/v1/students/me/avatar-choices', {
      versionId: MOCK_VERSION_ID,
      activityKey: MOCK_AVATAR.activityKey,
      skinTone: 'brown',
      height: 'tall',
      hair,
      eyes,
    });
  const likes = (choices: Record<string, 'like' | 'dislike'>) =>
    choose('/api/v1/students/me/swipe-choices', {
      versionId: MOCK_VERSION_ID,
      activityKey: MOCK_SWIPE.activityKey,
      choices,
    });

  beforeEach(() => {
    resetMockStudents();
    resetMockStudentRecords();
    resetMockVisitorRecords();
  });

  it('o Estágio choice-variants fecha com a ficha profile, sem accepted nem personalized na visão', () => {
    const variants = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(
      new Request(`http://mock/api/v1/units/unit-1/stages/${CHOICE_VARIANTS_STAGE_KEY}`),
    ).data;
    expect(variants.activities.at(-1)).toEqual(MOCK_GAPS_PROFILE);
    expect(MOCK_GAPS_PROFILE).toMatchObject({ type: 'gaps', profile: true, mode: 'bank', title: 'Student profile' });
    expect(JSON.stringify(MOCK_GAPS_PROFILE)).not.toMatch(/accepted|personalized|avatar\.|likes\./);
    // O banco tem todas as opções de cabelo e olhos do Avatar do mock.
    const bank = new Set(MOCK_GAPS_PROFILE.bank!.map((word) => word.text));
    for (const feature of MOCK_AVATAR.features.filter((each) => ['hair', 'eyes'].includes(each.field))) {
      for (const option of feature.options) expect(bank).toContain(option.value);
    }
  });

  it('certo: o cabelo, os olhos e um gosto do Aluno; o expected traz as entradas cruas', async () => {
    await signupMock(ADULT);
    await avatar('curly', 'green');
    await likes({ coffee: 'dislike', tea: 'like', cake: 'like', orangeJuice: 'dislike', sandwich: 'like' });
    const right = await studentFill('{name}', 'curly', 'green', 'cake');
    expect(right.resultPct).toBe(100);
    expect(right.expected).toEqual(answer('{name}', '{avatar.hair}', '{avatar.eyes}', 'tea'));
    // Os dois gostos marcados valem.
    expect((await studentFill('{name}', 'curly', 'green', 'tea')).resultPct).toBe(100);
  });

  it('errado com reserva: com o avatar, outra opção do banco erra (a reserva não vale)', async () => {
    await signupMock(ADULT);
    await avatar('curly', 'green');
    const wrong = await studentFill('Alex', 'long and blond', 'brown', 'coffee');
    expect(wrong.items.map((item) => item.correct)).toEqual([false, false, false, true]);
    expect(wrong.resultPct).toBe(25);
    const revealed = await studentReveal('Alex', 'long and blond', 'brown', 'coffee');
    // Sem gostos, o "I like" fica com a reserva.
    expect(revealed.expected).toEqual(answer('{name}', '{avatar.hair}', '{avatar.eyes}', 'coffee'));
  });

  it('gostos: o que o Aluno não marcou como like erra, mesmo estando na reserva', async () => {
    await signupMock(ADULT);
    await likes({ coffee: 'like', tea: 'dislike', cake: 'dislike', orangeJuice: 'dislike', sandwich: 'like' });
    const result = await studentFill('{name}', 'curly', 'blue', 'tea');
    // Sem avatar, cabelo e olhos acertam pela reserva; o "tea" (dislike) erra.
    expect(result.items.map((item) => item.correct)).toEqual([true, true, true, false]);
  });

  it('sem avatar nem gostos: acerta pela reserva; o expected é a primeira aceita', async () => {
    await signupMock(ADULT);
    const result = await studentFill('{name}', 'long and blond', 'blue', 'tea');
    expect(result.resultPct).toBe(100);
    expect(result.expected).toEqual(answer('{name}', 'short and black', 'brown', 'coffee'));
  });

  it('Visitante: sem Variáveis, a reserva', async () => {
    const result = await visitorFill('{name}', 'curly', 'green', 'cake');
    expect(result).toMatchObject({ resultPct: 100, expected: answer('{name}', 'short and black', 'brown', 'coffee') });
    const alex = await visitorFill('Alex', 'curly', 'green', 'cake');
    expect(alex.items[0]).toMatchObject({ correct: false });
  });

  it('Aluno sem nenhum like (tea: dislike e os outros também): o "I like" acerta pela reserva', async () => {
    await signupMock(ADULT);
    // A rota do Swipe exige todos os itens; sem nenhum `like`, nenhuma entrada de `whenLikes` se aplica.
    await likes({ coffee: 'dislike', tea: 'dislike', cake: 'dislike', orangeJuice: 'dislike', sandwich: 'dislike' });
    const result = await studentFill('{name}', 'curly', 'blue', 'tea');
    expect(result.resultPct).toBe(100);
    expect(result.expected).toEqual(answer('{name}', 'short and black', 'brown', 'coffee'));
  });

  it('Extra Help (free) com personalized: o gosto do Aluno vale e a reserva não; sem gostos, a reserva', async () => {
    const helpKey = MOCK_FREE_LIKES.extraHelp.items[0]!.itemKey;
    const help = (value: string) =>
      Promise.resolve()
        .then(() =>
          mockRoutes['/api/v1/students/me/attempts'].post(
            new Request('http://mock/api/v1/students/me/attempts', {
              method: 'POST',
              headers: { 'X-Fluveny-Client': 'web' },
              body: JSON.stringify({
                attemptId: randomUUID(),
                versionId: MOCK_VERSION_ID,
                activityKey: MOCK_FREE_LIKES.activityKey,
                type: 'free',
                answer: { type: 'free', items: [{ itemKey: helpKey, value }] },
                studyTimeMs: 1000,
              }),
            }),
          ),
        )
        .then((response) => response.data);
    expect(JSON.stringify(MOCK_FREE_LIKES)).not.toMatch(/accepted|personalized/);
    await signupMock(ADULT);
    expect((await help('coffee')).resultPct).toBe(100);
    expect((await help('cake')).resultPct).toBe(0);
    await likes({ coffee: 'dislike', tea: 'like', cake: 'like', orangeJuice: 'dislike', sandwich: 'dislike' });
    const tea = await help('tea');
    expect(tea).toMatchObject({ resultPct: 100, extraHelp: true });
    expect(tea.expected).toEqual({ type: 'free', items: [{ itemKey: helpKey, value: 'tea' }] });
    // "coffee" é a reserva, que não vale com uma entrada aplicável.
    expect((await help('coffee')).resultPct).toBe(0);
  });
});

describe('mock do Diagrama de Venn (3.11)', () => {
  const COFFEE = 's3-cmp-coffee';
  const TEA = 's3-cmp-tea';
  const CAKE = 's3-cmp-cake';
  const SUB = 's3-cmp-sub';
  type Placement = { itemKey: string; area: string };
  const answer = (...placements: Placement[]) => ({ type: 'venn', placements });
  const attemptBody = (placements: Placement[]) => ({
    attemptId: randomUUID(),
    versionId: MOCK_VERSION_ID,
    activityKey: MOCK_VENN.activityKey,
    type: 'venn',
    answer: answer(...placements),
    studyTimeMs: 1000,
  });
  const studentRoute = (route: '/api/v1/students/me/attempts' | '/api/v1/students/me/attempts/reveal', body: unknown) =>
    Promise.resolve()
      .then(() =>
        mockRoutes[route].post(
          new Request(`http://mock${route}`, {
            method: 'POST',
            headers: { 'X-Fluveny-Client': 'web' },
            body: JSON.stringify(body),
          }),
        ),
      )
      .then((response) => response.data);
  const studentCheck = (...placements: Placement[]) =>
    studentRoute('/api/v1/students/me/attempts', attemptBody(placements));
  const studentReveal = (...placements: Placement[]) =>
    studentRoute('/api/v1/students/me/attempts/reveal', attemptBody(placements));
  const likes = (choices: Record<string, 'like' | 'dislike'>) =>
    Promise.resolve().then(() =>
      mockRoutes['/api/v1/students/me/swipe-choices'].put(
        new Request('http://mock', {
          method: 'PUT',
          body: JSON.stringify({ versionId: MOCK_VERSION_ID, activityKey: MOCK_SWIPE.activityKey, choices }),
        }),
      ),
    );
  /** coffee e tea, like; cake, sandwich e o resto, dislike. */
  const MATRIX = { coffee: 'like', tea: 'like', cake: 'dislike', orangeJuice: 'dislike', sandwich: 'dislike' } as const;

  beforeEach(() => {
    resetMockStudents();
    resetMockStudentRecords();
    resetMockVisitorRecords();
  });

  it('o Estágio choice-variants traz o Venn depois do Build, com itens do Swipe e sem alexLikes na visão', async () => {
    const variants = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(
      new Request(`http://mock/api/v1/units/unit-1/stages/${CHOICE_VARIANTS_STAGE_KEY}`),
    ).data;
    const keys = variants.activities.map((activity) => activity.activityKey);
    expect(keys.indexOf(MOCK_VENN.activityKey)).toBe(keys.indexOf('coffee-break-build') + 1);
    expect(JSON.stringify(MOCK_VENN)).not.toMatch(/alexLikes|justification/);
    const swipeKeys = new Set(MOCK_SWIPE.items.map((entry) => entry.itemKey));
    for (const entry of MOCK_VENN.items) expect(swipeKeys).toContain(entry.swipeItemKey);
    // Sem conclusão: o venn só termina corrigido.
    await expect(
      complete({
        attemptId: randomUUID(),
        deviceId: DEVICE,
        versionId: variants.versionId,
        activityKey: MOCK_VENN.activityKey,
        outcome: 'VIEWED',
        studyTimeMs: 0,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'COMPLETION_NOT_ALLOWED' });
  });

  it('acerto: coffee em both, tea em student, cake em alex e sandwich fora; o expected é a resposta', async () => {
    await signupMock(ADULT);
    await likes(MATRIX);
    const given = [
      { itemKey: COFFEE, area: 'both' },
      { itemKey: TEA, area: 'student' },
      { itemKey: CAKE, area: 'alex' },
    ];
    const result = await studentCheck(...given);
    expect(result.resultPct).toBe(100);
    expect(result.xpAwarded).toBe(MOCK_VENN.xp);
    expect(result.items.map((entry) => [entry.itemKey, entry.correct])).toEqual([
      [COFFEE, true],
      [TEA, true],
      [CAKE, true],
      [SUB, true],
    ]);
    expect(result.items[0]!.justification).toBe('Alex said: "I like coffee."');
    expect(result.expected).toEqual(answer(...given));
  });

  it('erro parcial: coffee em student com Alex gostando; o reveal traz coffee em both', async () => {
    await signupMock(ADULT);
    await likes(MATRIX);
    const result = await studentCheck(
      { itemKey: COFFEE, area: 'student' },
      { itemKey: TEA, area: 'student' },
      { itemKey: CAKE, area: 'alex' },
    );
    expect(result.items.map((entry) => entry.correct)).toEqual([false, true, true, true]);
    expect(result.resultPct).toBe(75);
    expect(result.expected).toBeUndefined();
    const revealed = await studentReveal({ itemKey: COFFEE, area: 'student' });
    expect(revealed.expected).toEqual(
      answer({ itemKey: COFFEE, area: 'both' }, { itemKey: TEA, area: 'student' }, { itemKey: CAKE, area: 'alex' }),
    );
  });

  it('sem gosto gravado: tea em student erra (conta como não gosta); o certo é fora', async () => {
    await signupMock(ADULT);
    const result = await studentCheck({ itemKey: TEA, area: 'student' });
    expect(result.items.find((entry) => entry.itemKey === TEA)).toMatchObject({ correct: false });
    const right = await studentCheck({ itemKey: COFFEE, area: 'alex' }, { itemKey: CAKE, area: 'alex' });
    expect(right.resultPct).toBe(100);
    expect(right.expected).toEqual(answer({ itemKey: COFFEE, area: 'alex' }, { itemKey: CAKE, area: 'alex' }));
  });

  it('Visitante: sem gostos, só as áreas de Alex', async () => {
    const result = await send('/api/v1/visitor/attempts', {
      ...attemptBody([
        { itemKey: COFFEE, area: 'alex' },
        { itemKey: CAKE, area: 'alex' },
      ]),
      deviceId: DEVICE,
    });
    expect(result.resultPct).toBe(100);
  });

  it.each([
    ['item desconhecido', [{ itemKey: 'pizza', area: 'both' }]],
    [
      'item repetido',
      [
        { itemKey: COFFEE, area: 'both' },
        { itemKey: COFFEE, area: 'alex' },
      ],
    ],
    ['área fora do enum', [{ itemKey: COFFEE, area: 'neither' }]],
  ])('%s: 400 INVALID_ANSWER', async (_, placements) => {
    await signupMock(ADULT);
    expect(await problemOf(studentCheck(...placements))).toBe('400 INVALID_ANSWER');
  });

  it('lista vazia vale: todos fora', async () => {
    await signupMock(ADULT);
    const result = await studentCheck();
    expect(result.items).toHaveLength(4);
    expect(result.items.map((entry) => entry.correct)).toEqual([false, true, false, true]);
  });
});

describe('Badges no mock (3.15, 3.16)', () => {
  const speak = (ids: { attemptId?: string; deviceId?: string | null } = {}) => ({
    attemptId: ids.attemptId ?? randomUUID(),
    ...(ids.deviceId === null ? {} : { deviceId: ids.deviceId ?? DEVICE }),
    versionId: STAGE.versionId,
    activityKey: SPEECH.activityKey,
    type: 'speech',
    answer: { type: 'speech', transcript: "hi alex i'm {name}" },
    studyTimeMs: 1000,
  });
  const keysOfBadges = (result: { newBadges?: { badgeKey: string }[] }) =>
    result.newBadges?.map((badge) => badge.badgeKey);

  beforeEach(() => {
    resetMockStudents();
    resetMockStudentRecords();
  });

  it('Visitante: a primeira Fala certa dá first-words e sharp-mind, na ordem do catálogo; o reenvio, nada', async () => {
    const body = speak();
    expect(keysOfBadges(await send('/api/v1/visitor/attempts', body))).toEqual(['first-words', 'sharp-mind']);
    expect(await send('/api/v1/visitor/attempts', body)).not.toHaveProperty('newBadges');
    expect(await send('/api/v1/visitor/attempts', speak())).not.toHaveProperty('newBadges');
  });

  it('Visitante sem deviceId: sem newBadges', async () => {
    expect(await send('/api/v1/visitor/attempts', speak({ deviceId: null }))).not.toHaveProperty('newBadges');
  });

  it('Visitante fecha o Estágio 1 pulando a Fala: meet-and-greet, sem first-words e nunca campus-explorer', async () => {
    for (const activity of STAGE.activities) {
      if (activity !== SPEECH) seedMockVisitorRecord(DEVICE, activity.activityKey, 0, 50);
    }
    const done = await complete({
      attemptId: randomUUID(),
      deviceId: DEVICE,
      versionId: STAGE.versionId,
      activityKey: SPEECH.activityKey,
      outcome: 'SKIPPED',
      studyTimeMs: 1000,
    });
    expect(keysOfBadges(done)).toEqual(['meet-and-greet']);
  });

  it('Aluno: catalog com o estado de cada Badge, na ordem do catálogo', async () => {
    await signupMock(ADULT);
    const result = await Promise.resolve(
      mockRoutes['/api/v1/students/me/attempts'].post(
        new Request('http://mock/api/v1/students/me/attempts', {
          method: 'POST',
          headers: { 'X-Fluveny-Client': 'web' },
          body: JSON.stringify((({ deviceId: _deviceId, ...rest }) => rest)(speak())),
        }),
      ),
    );
    expect(keysOfBadges(result.data)).toEqual(['first-words', 'sharp-mind']);
    const { badges, catalog } = mockRoutes['/api/v1/students/me/badges'].get(
      new Request('http://mock/api/v1/students/me/badges'),
    ).data;
    expect(badges.map((badge) => badge.badgeKey)).toEqual(['first-words', 'sharp-mind']);
    expect(catalog.map(({ badgeKey, earned }) => [badgeKey, earned])).toEqual([
      ['campus-explorer', false],
      ['meet-and-greet', false],
      ['first-words', true],
      ['sharp-mind', true],
    ]);
    expect(catalog[2]!.earnedAt).toEqual(expect.any(String));
  });
});
