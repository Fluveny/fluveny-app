// Matriz da 8.9b no App: a página Versões da Unidade no Painel web (gerar, a
// lista com hash curto, autor, data, aprovação e publicada, aprovar e publicar
// em homologação só para o Aprovador de conteúdo, a PRÉVIA de cada versão pela
// rota da 4.4) e o stub do Android. A marca em Contas da equipe fica no
// `team-accounts.test.tsx`.
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
/* eslint-disable import/no-duplicates */
import PanelRoot from '../../app/(panel)/painel.web';
import Conteudo from '../../app/(panel)/painel/conteudo.web';
import ConteudoUnit from '../../app/(panel)/painel/conteudo/[unitKey].web';
import ConteudoActivity from '../../app/(panel)/painel/conteudo/[unitKey]/[activityKey].web';
import ConteudoUnidade from '../../app/(panel)/painel/conteudo/[unitKey]/unidade.web';
import VersoesStub from '../../app/(panel)/painel/conteudo/[unitKey]/versoes';
import Versoes from '../../app/(panel)/painel/conteudo/[unitKey]/versoes.web';
/* eslint-enable import/no-duplicates */
import PanelSignIn from '../../app/(panel)/painel/entrar.web';
import Previa from '../../app/(panel)/painel/previa.web';
import Root from '../../app/(public)/app';
import { mockResponse } from '../api/mocks/handlers';
import {
  approveMockVersion,
  forceMockPublish,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_PREVIEW_CANDIDATE,
  MOCK_PREVIEW_PUBLISHED,
  MOCK_STAFF_PASSWORD,
  mockPublishedVersion,
  mockRoutes,
  resetMockDrafts,
  resetMockStudents,
  seedMockDraftActivities,
  setMockContentApprover,
  touchMockDraft,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { forgetCachedSession } from '../auth/session';
import { PANEL_ERRORS, PANEL_GENERIC_ERROR, PUBLISH_INVALID_CONTENT, PUBLISH_UNSUPPORTED_TYPE } from '../staff/errors';
import { forgetLoadedScreens, screensImport } from '../staff/lazy';
import { problemsCount, RELOAD_LABEL, VERSIONS_LABEL } from '../staff/PanelContentUnit';
import {
  alreadyExists,
  APPROVE_LABEL,
  BACK_TO_UNIT_LABEL,
  COPY_HASH_LABEL,
  GENERATED_LIST_STALE,
  HASH_COPIED,
  HASH_COPY_FAILED,
  NO_VERSIONS,
  PROBLEMS_UNREADABLE_LINK,
  RELOAD_FAILED,
  approvedBy,
  AWAITING_APPROVAL,
  DRAFT_CHANGED,
  GENERATE_LABEL,
  GENERATED,
  NOT_APPROVER,
  PUBLISH_LABEL,
  PUBLISH_TITLE,
  publishBody,
  PUBLISHED,
  PUBLISHED_TAG,
  REPOSITORY_JOB,
  SHOW_HASH_LABEL,
  shortVersionHash,
  VERSIONS_TITLE,
  VERSION_PREVIEW_LABEL,
} from '../staff/PanelContentVersions';
import { RETRY_LABEL } from '../staff/PanelShell';
import { versionNotFound } from '../staff/PanelPreview';
import { CANCEL_LABEL } from '../staff/PanelContentDrafts';
import { EMAIL_FIELD, PANEL_SIGN_IN_TITLE, PASSWORD_FIELD, SIGN_IN_LABEL } from '../staff/PanelSignIn';
import { createdLabel, shortHash } from '../staff/preview';
import { clearVisitorCache } from '../visitor/useVisitor';

jest.mock('../observability/sentry', () => {
  const actual = jest.requireActual('../observability/sentry');
  return { ...actual, captureError: jest.fn(), captureWarning: jest.fn() };
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

const ADMIN = 'admin@fluveny.local';
const CREATOR = 'criador@fluveny.local';
const VERSIONS_PATH = '/api/v1/admin/content/drafts/unit-1/versions';
const VERSIONS_URL = '/painel/conteudo/unit-1/versoes';
const DRAFT_GET = 'GET /api/v1/admin/content/drafts/unit-1';

type Sent = { method: string; path: string; body: unknown };
const sent: Sent[] = [];
let override: Partial<Record<string, (url: string, init?: RequestInit) => Response | Promise<Response>>> = {};

type Resolver = (request: Request) => unknown;
const routes = mockRoutes as unknown as Record<string, Record<string, Resolver>>;

function routeOf(path: string): string | undefined {
  if (routes[path]) return path;
  return Object.keys(routes).find((template) => new RegExp(`^${template.replace(/\{[^}]+\}/g, '[^/]+')}$`).test(path));
}

function apiResponds() {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const { pathname: path } = new URL(url);
    sent.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    const forced = override[`${method} ${path}`];
    if (forced) return forced(url, init);
    const template = routeOf(path);
    const resolve = template ? routes[template]?.[method.toLowerCase()] : undefined;
    if (!template || !resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${template}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
}

const requests = (method: string, path: string) =>
  sent.filter((request) => request.method === method && decodeURIComponent(request.path) === path);

async function openApp(initialUrl: string) {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  await renderRouter(
    {
      _layout: () => (
        <AppProviders client={client}>
          <RootStack />
        </AppProviders>
      ),
      '(public)/app': Root,
      '(panel)/painel': PanelRoot,
      '(panel)/painel/entrar': PanelSignIn,
      '(panel)/painel/previa': Previa,
      '(panel)/painel/conteudo': Conteudo,
      '(panel)/painel/conteudo/[unitKey]': ConteudoUnit,
      '(panel)/painel/conteudo/[unitKey]/[activityKey]': ConteudoActivity,
      '(panel)/painel/conteudo/[unitKey]/unidade': ConteudoUnidade,
      '(panel)/painel/conteudo/[unitKey]/versoes': Versoes,
    },
    { initialUrl },
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const field = (testID: string) => screen.getByTestId(testID);
const disabled = (testID: string) => field(testID).props.accessibilityState?.disabled === true;

async function signIn(email: string) {
  await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
  await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), email);
  await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), MOCK_STAFF_PASSWORD);
  await fireEvent.press(button(SIGN_IN_LABEL));
}

/** Entra, abre a unit-1 e as Versões pelo botão da tela da Unidade. */
async function openVersions(email = CREATOR) {
  await openApp('/painel/entrar');
  await signIn(email);
  await screen.findByTestId('content-drafts-table');
  await fireEvent.press(button('ABRIR First day of University!'));
  await screen.findByTestId('content-unit');
  await fireEvent.press(button(VERSIONS_LABEL));
  await screen.findByTestId('content-versions-list');
}

/** Entra e vai direto à página das Versões. */
async function openVersionsDirect(email = CREATOR) {
  await openApp('/painel/entrar');
  await signIn(email);
  await screen.findByTestId('content-drafts-table');
  await act(async () => {
    router.push(VERSIONS_URL);
  });
}

/** As linhas da lista, na ordem da tela (o `versionId` de cada uma). */
const rowIds = () =>
  within(field('content-versions-list'))
    .getAllByTestId(/^content-version-sha256:[0-9a-f]+$/)
    .map((node) => String(node.props.testID).replace('content-version-', ''));

const versionRow = (versionId: string) => within(field(`content-version-${versionId}`));

/** GERAR VERSÃO e espera a resposta. */
async function generate() {
  await fireEvent.press(button(GENERATE_LABEL));
  await waitFor(() => expect(field('content-versions-generate').props.accessibilityState?.busy).not.toBe(true));
}

/** PUBLICAR na linha e confirmar no diálogo. */
async function confirmPublish(versionId: string) {
  await fireEvent.press(
    versionRow(versionId).getByRole('button', { name: `${PUBLISH_LABEL} a versão ${shortVersionHash(versionId)}` }),
  );
  await fireEvent.press(within(field('content-versions-publish-dialog')).getByRole('button', { name: PUBLISH_LABEL }));
}

const os = Platform.OS;
const globals = globalThis as unknown as Record<string, unknown>;
const hadDocument = 'document' in globals;
const originalDocument = globals.document;
const fakeDocument = { documentElement: { lang: 'en' }, activeElement: null };

const loadScreens = async () => jest.requireActual<typeof import('../staff/screens')>('../staff/screens');

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  Platform.OS = 'web';
  const win = window as unknown as Record<string, unknown>;
  win.addEventListener ??= () => {};
  win.removeEventListener ??= () => {};
  fakeDocument.documentElement.lang = 'en';
  globals.document = fakeDocument;
  global.__resetSqlite();
  global.__resetSecureStore();
  global.__resetNetwork();
  forgetCachedSession();
  clearVisitorCache();
  resetMockStudents();
  resetMockDrafts();
  screensImport.load = loadScreens;
  forgetLoadedScreens();
  sent.length = 0;
  override = {};
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = os;
  if (hadDocument) globals.document = originalDocument;
  else delete globals.document;
  jest.restoreAllMocks();
});

describe('Versões da Unidade no Painel (8.9)', () => {
  it('abrir: VERSÕES na tela da Unidade abre a lista com hash curto, autor, data, selos e o completo no detalhe', async () => {
    await openVersions();
    expect(screen).toHavePathname(VERSIONS_URL);
    expect(screen.getByRole('header', { name: VERSIONS_TITLE })).toBeTruthy();
    expect(rowIds()).toEqual([MOCK_PREVIEW_CANDIDATE, MOCK_PREVIEW_PUBLISHED]);
    const published = versionRow(MOCK_PREVIEW_PUBLISHED);
    expect(field(`content-version-hash-${MOCK_PREVIEW_PUBLISHED}`)).toHaveTextContent(
      MOCK_PREVIEW_PUBLISHED.slice('sha256:'.length, 'sha256:'.length + 12),
    );
    expect(shortVersionHash(MOCK_PREVIEW_PUBLISHED)).toHaveLength(12);
    // As versões do job antigo vêm sem autor e sem aprovação.
    expect(published.getByText(REPOSITORY_JOB)).toBeTruthy();
    expect(published.getByText(createdLabel('2026-12-01T12:00:00Z'))).toBeTruthy();
    expect(published.getByText(AWAITING_APPROVAL)).toBeTruthy();
    expect(published.getByText(PUBLISHED_TAG)).toBeTruthy();
    expect(versionRow(MOCK_PREVIEW_CANDIDATE).queryByText(PUBLISHED_TAG)).toBeNull();
    // O hash completo só no detalhe.
    expect(screen.queryByTestId(`content-version-full-${MOCK_PREVIEW_PUBLISHED}`)).toBeNull();
    await fireEvent.press(
      published.getByRole('button', {
        name: `${SHOW_HASH_LABEL} da versão ${shortVersionHash(MOCK_PREVIEW_PUBLISHED)}`,
      }),
    );
    expect(field(`content-version-full-${MOCK_PREVIEW_PUBLISHED}`)).toHaveTextContent(MOCK_PREVIEW_PUBLISHED);
  });

  it('gerar: rascunho sem pendência manda a revisão e o token lidos; a versão nova aparece no topo, aguardando aprovação', async () => {
    await openVersions();
    expect(disabled('content-versions-generate')).toBe(false);
    const draft = (await (await fetch('https://api.exemplo.test/api/v1/admin/content/drafts/unit-1')).json()) as {
      data: { revision: number; draftToken: string };
    };
    await generate();
    expect(requests('POST', VERSIONS_PATH).at(-1)?.body).toEqual({
      draftRevision: draft.data.revision,
      draftToken: draft.data.draftToken,
    });
    expect(await screen.findByText(GENERATED)).toBeTruthy();
    const ids = rowIds();
    expect(ids).toHaveLength(3);
    const created = ids[0]!;
    expect(created).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(field(`content-version-${created}`).props.accessibilityState?.selected).toBe(true);
    expect(versionRow(created).getByText(AWAITING_APPROVAL)).toBeTruthy();
    expect(versionRow(created).getByText('Letras')).toBeTruthy();
  });

  it('repetida: gerar sem mudança diz que a versão já existe e destaca a existente', async () => {
    await openVersions();
    await generate();
    const created = rowIds()[0]!;
    await generate();
    expect(await screen.findByText(alreadyExists(shortVersionHash(created)))).toBeTruthy();
    expect(rowIds()).toHaveLength(3);
    expect(field(`content-version-${created}`).props.accessibilityState?.selected).toBe(true);
  });

  it('com pendência: GERAR desabilitado e o contador leva à tela da Unidade', async () => {
    // Uma Escolha sem título e com um item sem justificativa: 2 pendências.
    seedMockDraftActivities('stage-1', [{ activityKey: 's1-broken', type: 'choice', items: [{ itemKey: 'i1' }] }]);
    await openVersions();
    expect(disabled('content-versions-generate')).toBe(true);
    const counter = screen.getByRole('link', { name: `${problemsCount(2)}. Abrir a Unidade para corrigir.` });
    expect(counter).toHaveTextContent(problemsCount(2));
    await fireEvent.press(counter);
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1'));
    expect(requests('POST', VERSIONS_PATH)).toHaveLength(0);
  });

  it('422 DRAFT_HAS_PROBLEMS: a lista dos problems com links para a Atividade e para a Unidade', async () => {
    override[`POST ${VERSIONS_PATH}`] = () =>
      json(
        {
          code: 'DRAFT_HAS_PROBLEMS',
          problems: [
            {
              file: 'units/unit-1/stages/stage-2.json',
              pointer: '/activities/1/items/0',
              key: 's2-gaps',
              rule: 'UNSUPPORTED_ACTIVITY_TYPE',
              message: 'O Tipo não é aceito pelo App mínimo.',
            },
            {
              file: 'units/unit-1/unit.json',
              pointer: '/stages',
              rule: 'SCHEMA_VIOLATION',
              message: 'A Unidade precisa de pelo menos um Estágio.',
            },
            {
              file: 'units/unit-1/unit.json',
              pointer: '/usefulExpressions/0',
              rule: 'SCHEMA_VIOLATION',
              message: 'A Expressão precisa de um rótulo.',
            },
            {
              // A `key` de uma Atividade vale antes do índice do ponteiro (que apontaria outra).
              file: 'units/unit-1/stages/stage-2.json',
              pointer: '/activities/1',
              key: 's1-greetings',
              rule: 'SCHEMA_VIOLATION',
              message: 'A Atividade precisa de um título.',
            },
          ],
        },
        422,
      );
    await openVersions();
    await generate();
    expect(await screen.findByText(PANEL_ERRORS.DRAFT_HAS_PROBLEMS!)).toBeTruthy();
    expect(field('content-versions-generate-problems-count')).toHaveTextContent(problemsCount(4));
    const activityKey = (
      (await (await fetch('https://api.exemplo.test/api/v1/admin/content/drafts/unit-1')).json()) as {
        data: { stages: { activities: { activityKey: string }[] }[] };
      }
    ).data.stages[1]!.activities[1]!.activityKey;
    expect(activityKey).not.toBe('s1-greetings');
    expect(field('content-versions-generate-problem-1').props.accessibilityLabel).toBe(
      'A Unidade precisa de pelo menos um Estágio. Abrir a Unidade.',
    );
    expect(field('content-versions-generate-problem-2').props.accessibilityLabel).toBe(
      'A Expressão precisa de um rótulo. Abrir as Expressões e Badges.',
    );
    expect(field('content-versions-generate-problem-3').props.accessibilityLabel).toBe(
      'A Atividade precisa de um título. Abrir a Atividade.',
    );
    await fireEvent.press(field('content-versions-generate-problem-2'));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1/unidade'));
    await act(async () => {
      router.back();
    });
    await fireEvent.press(await screen.findByTestId('content-versions-generate-problem-3'));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1/s1-greetings'));
    await act(async () => {
      router.back();
    });
    await fireEvent.press(await screen.findByTestId('content-versions-generate-problem-0'));
    await waitFor(() => expect(screen).toHavePathname(`/painel/conteudo/unit-1/${activityKey}`));
  });

  it('422 sem nenhuma pendência legível: o link para a Unidade e GERAR desabilitado até reler o rascunho', async () => {
    override[`POST ${VERSIONS_PATH}`] = () =>
      json({ code: 'DRAFT_HAS_PROBLEMS', problems: [null, 'x', { file: 1, pointer: '/a' }] }, 422);
    await openVersions();
    await generate();
    expect(await screen.findByText(PANEL_ERRORS.DRAFT_HAS_PROBLEMS!)).toBeTruthy();
    expect(disabled('content-versions-generate')).toBe(true);
    await fireEvent.press(button(PROBLEMS_UNREADABLE_LINK));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1'));
  });

  it('conflito: 409 mostra a faixa com RECARREGAR, que relê o rascunho e libera gerar de novo', async () => {
    await openVersions();
    touchMockDraft('unit-1');
    await generate();
    expect(await screen.findByText(DRAFT_CHANGED)).toBeTruthy();
    expect(disabled('content-versions-generate')).toBe(true);
    const drafts = () => requests('GET', '/api/v1/admin/content/drafts/unit-1').length;
    const before = drafts();
    await fireEvent.press(button(RELOAD_LABEL));
    await waitFor(() => expect(screen.queryByText(DRAFT_CHANGED)).toBeNull());
    expect(drafts()).toBeGreaterThan(before);
    await generate();
    expect(await screen.findByText(GENERATED)).toBeTruthy();
    expect(requests('POST', VERSIONS_PATH).at(-1)?.body).toMatchObject({ draftRevision: 2 });
  });

  it('conflito: RECARREGAR que falha mantém a faixa, mostra a falha e GERAR desabilitado', async () => {
    await openVersions();
    touchMockDraft('unit-1');
    await generate();
    expect(await screen.findByText(DRAFT_CHANGED)).toBeTruthy();
    override[DRAFT_GET] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await fireEvent.press(button(RELOAD_LABEL));
    expect(await screen.findByTestId('content-versions-reload-failure')).toHaveTextContent(
      new RegExp(`^${RELOAD_FAILED}`),
    );
    expect(screen.getByText(DRAFT_CHANGED)).toBeTruthy();
    expect(disabled('content-versions-generate')).toBe(true);
  });

  it('gerar com a lista que não relê: "Versão gerada, mas a lista não atualizou." com TENTAR DE NOVO', async () => {
    await openVersions();
    override[`GET ${VERSIONS_PATH}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await generate();
    const stale = within(await screen.findByTestId('content-versions-list-stale'));
    expect(stale.getByText(GENERATED_LIST_STALE)).toBeTruthy();
    delete override[`GET ${VERSIONS_PATH}`];
    await fireEvent.press(stale.getByRole('button', { name: RETRY_LABEL }));
    await waitFor(() => expect(screen.queryByTestId('content-versions-list-stale')).toBeNull());
    expect(rowIds()).toHaveLength(3);
  });

  it('não aprovador: o Criador sem a marca não vê APROVAR nem PUBLICAR, e lê a linha explicativa', async () => {
    approveMockVersion(MOCK_PREVIEW_CANDIDATE);
    await openVersions(CREATOR);
    expect(screen.getByText(NOT_APPROVER)).toBeTruthy();
    expect(screen.queryByText(APPROVE_LABEL)).toBeNull();
    expect(screen.queryByText(PUBLISH_LABEL)).toBeNull();
  });

  it('aprovar: o Aprovador aprova e o selo vira "Aprovada por …"; sem a marca, 403 e os botões somem', async () => {
    await openVersions(ADMIN);
    expect(screen.queryByText(NOT_APPROVER)).toBeNull();
    const candidate = versionRow(MOCK_PREVIEW_CANDIDATE);
    await fireEvent.press(
      candidate.getByRole('button', { name: `${APPROVE_LABEL} a versão ${shortVersionHash(MOCK_PREVIEW_CANDIDATE)}` }),
    );
    await waitFor(() =>
      expect(field(`content-version-approval-${MOCK_PREVIEW_CANDIDATE}`)).toHaveTextContent(
        /^Aprovada por Coordenação em /,
      ),
    );
    expect(candidate.queryByRole('button', { name: new RegExp(`^${APPROVE_LABEL}`) })).toBeNull();
    // A marca sai por fora: o próximo APROVAR dá 403, a mensagem aparece e `staff/me` relido esconde as ações.
    setMockContentApprover(ADMIN, false);
    await fireEvent.press(
      versionRow(MOCK_PREVIEW_PUBLISHED).getByRole('button', {
        name: `${APPROVE_LABEL} a versão ${shortVersionHash(MOCK_PREVIEW_PUBLISHED)}`,
      }),
    );
    expect(await screen.findByText(PANEL_ERRORS.CONTENT_APPROVER_REQUIRED!)).toBeTruthy();
    expect(await screen.findByText(NOT_APPROVER)).toBeTruthy();
    expect(screen.queryByRole('button', { name: new RegExp(`^${APPROVE_LABEL} `) })).toBeNull();
    expect(screen.queryByRole('button', { name: new RegExp(`^${PUBLISH_LABEL} `) })).toBeNull();
  });

  it('publicar: só versão aprovada, com confirmação; o selo "Publicada" passa a ela', async () => {
    approveMockVersion(MOCK_PREVIEW_CANDIDATE, 'Ana');
    await openVersions(ADMIN);
    const hash = shortVersionHash(MOCK_PREVIEW_CANDIDATE);
    expect(field(`content-version-approval-${MOCK_PREVIEW_CANDIDATE}`)).toHaveTextContent(
      approvedBy('Ana', '2026-12-17T12:00:00Z'),
    );
    // A publicada e a sem aprovação não têm PUBLICAR.
    expect(
      versionRow(MOCK_PREVIEW_PUBLISHED).queryByRole('button', { name: new RegExp(`^${PUBLISH_LABEL}`) }),
    ).toBeNull();
    const publish = versionRow(MOCK_PREVIEW_CANDIDATE).getByRole('button', {
      name: `${PUBLISH_LABEL} a versão ${hash}`,
    });
    // CANCELAR: nada vai à API.
    await fireEvent.press(publish);
    let dialog = within(field('content-versions-publish-dialog'));
    expect(dialog.getByText(PUBLISH_TITLE)).toBeTruthy();
    expect(dialog.getByText(publishBody(hash))).toBeTruthy();
    await fireEvent.press(dialog.getByRole('button', { name: CANCEL_LABEL }));
    expect(screen.queryByTestId('content-versions-publish-dialog')).toBeNull();
    expect(requests('POST', `${VERSIONS_PATH}/${MOCK_PREVIEW_CANDIDATE}/publish`)).toHaveLength(0);
    // Confirmar publica.
    await fireEvent.press(publish);
    dialog = within(field('content-versions-publish-dialog'));
    await fireEvent.press(dialog.getByRole('button', { name: PUBLISH_LABEL }));
    expect(await screen.findByText(PUBLISHED)).toBeTruthy();
    expect(mockPublishedVersion('unit-1')).toBe(MOCK_PREVIEW_CANDIDATE);
    await waitFor(() => expect(versionRow(MOCK_PREVIEW_CANDIDATE).getByText(PUBLISHED_TAG)).toBeTruthy());
    expect(versionRow(MOCK_PREVIEW_PUBLISHED).queryByText(PUBLISHED_TAG)).toBeNull();
  });

  it('publicar com 422 do App mínimo ou 409 sem aprovação: a mensagem, e o ponteiro não se move', async () => {
    approveMockVersion(MOCK_PREVIEW_CANDIDATE);
    forceMockPublish({ status: 422, code: 'UNSUPPORTED_ACTIVITY_TYPE' });
    await openVersions(ADMIN);
    const hash = shortVersionHash(MOCK_PREVIEW_CANDIDATE);
    const confirmPublish = async () => {
      await fireEvent.press(
        versionRow(MOCK_PREVIEW_CANDIDATE).getByRole('button', { name: `${PUBLISH_LABEL} a versão ${hash}` }),
      );
      await fireEvent.press(
        within(field('content-versions-publish-dialog')).getByRole('button', { name: PUBLISH_LABEL }),
      );
    };
    await confirmPublish();
    expect(await screen.findByText(PUBLISH_UNSUPPORTED_TYPE)).toBeTruthy();
    expect(mockPublishedVersion('unit-1')).toBe(MOCK_PREVIEW_PUBLISHED);
    forceMockPublish(null);
    override[`POST ${VERSIONS_PATH}/${encodeURIComponent(MOCK_PREVIEW_CANDIDATE)}/publish`] = () =>
      json({ code: 'VERSION_NOT_APPROVED' }, 409);
    await confirmPublish();
    expect(await screen.findByText(PANEL_ERRORS.VERSION_NOT_APPROVED!)).toBeTruthy();
    expect(mockPublishedVersion('unit-1')).toBe(MOCK_PREVIEW_PUBLISHED);
  });

  it('publicar com 422 INVALID_CONTENT: o texto da publicação (o App mínimo ou o schema subiram)', async () => {
    approveMockVersion(MOCK_PREVIEW_CANDIDATE);
    forceMockPublish({ status: 422, code: 'INVALID_CONTENT' });
    await openVersions(ADMIN);
    await confirmPublish(MOCK_PREVIEW_CANDIDATE);
    expect(await screen.findByText(PUBLISH_INVALID_CONTENT)).toBeTruthy();
    expect(screen.queryByText(PANEL_ERRORS.INVALID_CONTENT!)).toBeNull();
    expect(mockPublishedVersion('unit-1')).toBe(MOCK_PREVIEW_PUBLISHED);
  });

  it('publicar sem a marca: 403, a mensagem e `staff/me` relido esconde as ações', async () => {
    approveMockVersion(MOCK_PREVIEW_CANDIDATE);
    await openVersions(ADMIN);
    setMockContentApprover(ADMIN, false);
    const staffReads = requests('GET', '/api/v1/staff/me').length;
    await confirmPublish(MOCK_PREVIEW_CANDIDATE);
    expect(await screen.findByText(PANEL_ERRORS.CONTENT_APPROVER_REQUIRED!)).toBeTruthy();
    expect(await screen.findByText(NOT_APPROVER)).toBeTruthy();
    expect(requests('GET', '/api/v1/staff/me').length).toBeGreaterThan(staffReads);
    expect(screen.queryByRole('button', { name: new RegExp(`^${PUBLISH_LABEL} `) })).toBeNull();
    expect(mockPublishedVersion('unit-1')).toBe(MOCK_PREVIEW_PUBLISHED);
  });

  it('aprovar com 404 e publicar com 409 VERSION_NOT_APPROVED: a mensagem e a lista relida', async () => {
    approveMockVersion(MOCK_PREVIEW_CANDIDATE);
    await openVersions(ADMIN);
    const listReads = () => requests('GET', VERSIONS_PATH).length;
    override[`POST ${VERSIONS_PATH}/${encodeURIComponent(MOCK_PREVIEW_PUBLISHED)}/approve`] = () =>
      json({ code: 'UNIT_VERSION_NOT_FOUND' }, 404);
    let before = listReads();
    await fireEvent.press(
      versionRow(MOCK_PREVIEW_PUBLISHED).getByRole('button', {
        name: `${APPROVE_LABEL} a versão ${shortVersionHash(MOCK_PREVIEW_PUBLISHED)}`,
      }),
    );
    expect(await screen.findByTestId('content-versions-failure')).toHaveTextContent(
      PANEL_ERRORS.UNIT_VERSION_NOT_FOUND!,
    );
    await waitFor(() => expect(listReads()).toBeGreaterThan(before));
    override[`POST ${VERSIONS_PATH}/${encodeURIComponent(MOCK_PREVIEW_CANDIDATE)}/publish`] = () =>
      json({ code: 'VERSION_NOT_APPROVED' }, 409);
    before = listReads();
    await confirmPublish(MOCK_PREVIEW_CANDIDATE);
    expect(await screen.findByText(PANEL_ERRORS.VERSION_NOT_APPROVED!)).toBeTruthy();
    await waitFor(() => expect(listReads()).toBeGreaterThan(before));
  });

  it('a lista que falha: a mensagem e TENTAR DE NOVO, que relê', async () => {
    override[`GET ${VERSIONS_PATH}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await openVersionsDirect();
    const error = within(await screen.findByTestId('content-versions-error'));
    expect(error.getByText(PANEL_GENERIC_ERROR)).toBeTruthy();
    delete override[`GET ${VERSIONS_PATH}`];
    await fireEvent.press(error.getByRole('button', { name: RETRY_LABEL }));
    expect(await screen.findByTestId('content-versions-list')).toBeTruthy();
  });

  it('DRAFT_NOT_FOUND: a mensagem sem TENTAR DE NOVO, com VOLTAR À UNIDADE', async () => {
    override[DRAFT_GET] = () => json({ code: 'DRAFT_NOT_FOUND' }, 404);
    await openVersionsDirect();
    const error = within(await screen.findByTestId('content-versions-error'));
    expect(error.getByText(PANEL_ERRORS.DRAFT_NOT_FOUND!)).toBeTruthy();
    expect(error.queryByRole('button', { name: RETRY_LABEL })).toBeNull();
    expect(error.getByRole('button', { name: BACK_TO_UNIT_LABEL })).toBeTruthy();
  });

  it('lista vazia: a linha que convida a gerar a primeira versão', async () => {
    override[`GET ${VERSIONS_PATH}`] = () => json({ data: [] });
    await openVersionsDirect();
    expect(await screen.findByText(NO_VERSIONS)).toBeTruthy();
    expect(screen.queryByTestId('content-versions-list')).toBeNull();
  });

  it('VOLTAR À UNIDADE leva à tela da Unidade', async () => {
    await openVersions();
    await fireEvent.press(button(BACK_TO_UNIT_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1'));
  });

  it('COPIAR: copia o hash completo; sem a área de transferência, o aviso para copiar à mão', async () => {
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    const hadClipboard = 'clipboard' in nav;
    const original = nav.clipboard;
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(nav, 'clipboard', { value: { writeText }, configurable: true, writable: true });
    try {
      await openVersions();
      const hash = shortVersionHash(MOCK_PREVIEW_PUBLISHED);
      const row = versionRow(MOCK_PREVIEW_PUBLISHED);
      await fireEvent.press(row.getByRole('button', { name: `${SHOW_HASH_LABEL} da versão ${hash}` }));
      const copy = row.getByRole('button', { name: `${COPY_HASH_LABEL} o hash da versão ${hash}` });
      await fireEvent.press(copy);
      expect(writeText).toHaveBeenCalledWith(MOCK_PREVIEW_PUBLISHED);
      expect(await row.findByText(HASH_COPIED)).toBeTruthy();
      writeText.mockRejectedValueOnce(new Error('negado'));
      await fireEvent.press(copy);
      expect(await row.findByText(HASH_COPY_FAILED)).toBeTruthy();
    } finally {
      if (hadClipboard)
        Object.defineProperty(nav, 'clipboard', { value: original, configurable: true, writable: true });
      else delete nav.clipboard;
    }
  });

  it('PRÉVIA de uma versão abre a Prévia da 4.4 já nela', async () => {
    await openVersions();
    await fireEvent.press(button(`${VERSION_PREVIEW_LABEL} da versão ${shortVersionHash(MOCK_PREVIEW_CANDIDATE)}`));
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    expect(await screen.findByTestId('preview-hash')).toHaveTextContent(MOCK_PREVIEW_CANDIDATE);
    expect(screen.queryByTestId('preview-not-found')).toBeNull();
  });

  it('PRÉVIA de uma versão gerada na sessão: a Prévia já aberta relê as versões e abre a nova', async () => {
    await openVersions();
    // A Prévia lê as versões antes da geração: fica no cache.
    await fireEvent.press(field(`content-version-preview-${MOCK_PREVIEW_CANDIDATE}`));
    expect(await screen.findByTestId('preview-hash')).toHaveTextContent(MOCK_PREVIEW_CANDIDATE);
    await act(async () => {
      router.back();
    });
    await screen.findByTestId('content-versions-list');
    await generate();
    const created = rowIds()[0]!;
    expect(created).not.toBe(MOCK_PREVIEW_CANDIDATE);
    await fireEvent.press(field(`content-version-preview-${created}`));
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    await waitFor(() => expect(screen.getByTestId('preview-hash')).toHaveTextContent(created));
    expect(screen.queryByTestId('preview-not-found')).toBeNull();
  });

  it('Prévia com uma versão que não existe: a faixa avisa e mostra a versão padrão', async () => {
    const missing = `sha256:${'d'.repeat(64)}`;
    await openVersionsDirect();
    await act(async () => {
      router.push({ pathname: '/painel/previa', params: { unidade: 'unit-1', versao: missing } });
    });
    expect(await screen.findByTestId('preview-not-found')).toHaveTextContent(versionNotFound(shortHash(missing)));
    expect(screen.getByTestId('preview-hash')).toHaveTextContent(MOCK_PREVIEW_PUBLISHED);
  });

  it('editor desligado (DRAFTS_DISABLED): a rota direta volta à raiz do Painel', async () => {
    override[DRAFT_GET] = () => json({ code: 'DRAFTS_DISABLED' }, 404);
    await openVersionsDirect();
    await waitFor(() => expect(screen).not.toHavePathname(VERSIONS_URL));
    expect(screen.queryByTestId('content-versions')).toBeNull();
  });

  it('no Android, a rota volta à casa do App', async () => {
    Platform.OS = 'android';
    await renderRouter(
      { '(public)/app': () => null, '(panel)/painel/conteudo/[unitKey]/versoes': VersoesStub },
      { initialUrl: VERSIONS_URL },
    );
    await waitFor(() => expect(screen).toHavePathname('/app'));
  });
});
