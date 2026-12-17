// Matriz da 8.2b no App: a área Conteúdo do Painel web (lista de Unidades em
// rascunho, "Em breve", área escondida em produção, criar Unidade e Estágio,
// editar, SUBIR/DESCER, remover com confirmação, faixa de conflito no 409 e
// pendências). Uma linha por teste.
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
/* eslint-disable import/no-duplicates */
import PanelRoot from '../../app/(panel)/painel.web';
import ConteudoStub from '../../app/(panel)/painel/conteudo';
import Conteudo from '../../app/(panel)/painel/conteudo.web';
import ConteudoUnitStub from '../../app/(panel)/painel/conteudo/[unitKey]';
import ConteudoUnit from '../../app/(panel)/painel/conteudo/[unitKey].web';
/* eslint-enable import/no-duplicates */
import PanelSignIn from '../../app/(panel)/painel/entrar.web';
import ContentMetrics from '../../app/(panel)/painel/indicadores-de-conteudo.web';
import Previa from '../../app/(panel)/painel/previa.web';
import Root from '../../app/(public)/app';
import { mockResponse } from '../api/mocks/handlers';
import {
  dropMockDraftActivity,
  dropMockDraftStage,
  forceMockDraftsDisabled,
  MOCK_CREATED,
  MOCK_META,
  MOCK_NO_CONTENT,
  MOCK_STAFF_PASSWORD,
  mockRoutes,
  resetMockStudents,
  touchMockDraft,
  touchMockDraftActivity,
} from '../api/mocks/routes';
import { ApiError } from '../api/client';
import { AppProviders, createQueryClient } from '../AppProviders';
import { forgetCachedSession } from '../auth/session';
import {
  ACTIVITY_TYPE_LABELS,
  activityTypeLabel,
  contentAreaVisible,
  creatableTypes,
  moved,
  plainText,
  stageCompletion,
  unitTitle,
} from '../staff/contentDrafts';
import { PANEL_ERRORS } from '../staff/errors';
import { forgetLoadedScreens, screensImport } from '../staff/lazy';
import {
  CANCEL_LABEL,
  CREATE_LABEL,
  NEW_UNIT_LABEL,
  ORDER_INVALID,
  parseOrder,
  SAVE_LABEL,
  stagesLabel,
  TITLE_EMPTY,
  UNIT_ORDER_FIELD,
  UNIT_TITLE_FIELD,
} from '../staff/PanelContentDrafts';
import {
  ACTIVITY_REMOVE_BODY,
  BACK_LABEL,
  COMPLETION_FIELD,
  CONFLICT_TEXT,
  DOWN_LABEL,
  EDIT_LABEL,
  EDIT_UNIT_LABEL,
  NEW_ACTIVITY_LABEL,
  NEW_STAGE_LABEL,
  NO_ACTIVITIES,
  NO_PROBLEMS,
  NO_STAGES,
  NO_TYPES,
  problemsCount,
  RELOAD_LABEL,
  REMOVE_LABEL,
  removeActivityTitle,
  removeBody,
  removeTitle,
  STAGE_TITLE_FIELD,
  TYPES_FAILED,
  UP_LABEL,
} from '../staff/PanelContentUnit';
import { NAV_LABEL } from '../staff/PanelShell';
import { EMAIL_FIELD, PANEL_SIGN_IN_TITLE, PASSWORD_FIELD, SIGN_IN_LABEL } from '../staff/PanelSignIn';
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

const ADMIN = 'admin@fluveny.local';
const CREATOR = 'criador@fluveny.local';

type Sent = { method: string; path: string; search: string; body: unknown };
const sent: Sent[] = [];

/** Troca a resposta de uma rota (`MÉTODO caminho`) por um teste. */
let override: Partial<Record<string, () => Response | Promise<Response>>> = {};

type Resolver = (request: Request) => unknown;
const routes = mockRoutes as unknown as Record<string, Record<string, Resolver>>;

/** A rota do mock (com `{param}` do OpenAPI) que casa com o caminho. */
function routeOf(path: string): string | undefined {
  if (routes[path]) return path;
  return Object.keys(routes).find((template) => new RegExp(`^${template.replace(/\{[^}]+\}/g, '[^/]+')}$`).test(path));
}

/** A API respondendo com os mocks de `routes.ts`. */
function apiResponds() {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const { pathname: path, search } = new URL(url);
    sent.push({ method, path, search, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    const forced = override[`${method} ${path}`];
    if (forced) return forced();
    const template = routeOf(path);
    const resolve = template ? routes[template]?.[method.toLowerCase()] : undefined;
    if (!template || !resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${template}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
}

/** As escritas no rascunho, pelo método. */
const writes = (method: string) =>
  sent.filter((request) => request.method === method && request.path.startsWith('/api/v1/admin/content/drafts'));

let client = createQueryClient();

async function openApp(initialUrl: string) {
  client = createQueryClient();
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
      '(panel)/painel/conteudo': Conteudo,
      '(panel)/painel/conteudo/[unitKey]': ConteudoUnit,
      '(panel)/painel/previa': Previa,
      '(panel)/painel/indicadores-de-conteudo': ContentMetrics,
    },
    { initialUrl },
  );
}

const button = (name: string) => screen.getByRole('button', { name });

async function signIn(email = CREATOR) {
  await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
  await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), email);
  await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), MOCK_STAFF_PASSWORD);
  await fireEvent.press(button(SIGN_IN_LABEL));
}

/** Os itens da navegação lateral, na ordem. */
function navItems(): string[] {
  return within(screen.getByLabelText(NAV_LABEL))
    .getAllByRole('link')
    .map((item) => item.props.accessibilityLabel as string);
}

/** Entra e abre a página da Unidade de exemplo (`unit-1`). */
async function openUnit1(email = CREATOR) {
  await openApp('/painel/entrar');
  await signIn(email);
  await screen.findByTestId('content-drafts-table');
  await fireEvent.press(button(`ABRIR First day of University!`));
  await screen.findByTestId('content-unit');
}

/** Os rótulos dos Estágios na árvore, na ordem. */
function stageNames(): string[] {
  return screen.queryAllByText(/^Estágio \d+ · /).map((node) => String(node.props.children));
}

/** As linhas das Atividades de um Estágio, na ordem ("Escolha · choice-x1y2"). */
function activityLines(stageKey: string): string[] {
  return within(screen.getByTestId(`content-stage-${stageKey}`))
    .queryAllByTestId(/^content-activity-(?!up-|down-|remove-)/)
    .map((row) => String(within(row).getByText(/ · /).props.children));
}

const disabled = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.disabled === true;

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

describe('Área Conteúdo (8.2)', () => {
  it('homologação: Conteúdo é a primeira área do Criador e a raiz abre a lista, pela posição', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo'));
    expect(await screen.findByRole('header', { name: 'Conteúdo' })).toBeTruthy();
    expect(navItems()).toEqual(['Conteúdo', 'Prévia', 'Indicadores de conteúdo']);
    const row = within(await screen.findByTestId('content-unit-unit-1'));
    expect(row.getByText('1')).toBeTruthy();
    expect(row.getByText('First day of University!')).toBeTruthy();
    expect(row.getByText('3')).toBeTruthy();
  });

  it('o Administrador também vê Conteúdo em primeiro', async () => {
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await screen.findByTestId('content-drafts-table');
    expect(navItems()[0]).toBe('Conteúdo');
    expect(navItems()).toHaveLength(5);
  });

  it('produção (404 DRAFTS_DISABLED): a área some e /painel/conteudo volta à raiz, que abre a Prévia', async () => {
    forceMockDraftsDisabled(true);
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    await screen.findByRole('header', { name: 'Prévia' });
    expect(navItems()).toEqual(['Prévia', 'Indicadores de conteúdo']);
    await act(async () => {
      router.replace('/painel/conteudo');
    });
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    expect(screen.queryByTestId('content-drafts')).toBeNull();
  });

  it('a página de uma Unidade em produção também volta à raiz', async () => {
    forceMockDraftsDisabled(true);
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await screen.findByRole('header', { name: 'Prévia' });
    await act(async () => {
      router.replace('/painel/conteudo/unit-1');
    });
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
  });

  it('critério de aceite: cria "Unit 2" na posição 2 e um Estágio; a árvore mostra o Estágio e a pendência dele', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await screen.findByTestId('content-drafts-table');
    await fireEvent.press(button(NEW_UNIT_LABEL));
    // A posição sugerida é a seguinte à maior.
    expect(screen.getByLabelText(UNIT_ORDER_FIELD).props.value).toBe('2');
    await fireEvent.changeText(screen.getByLabelText(UNIT_TITLE_FIELD), 'Unit 2');
    await fireEvent.press(button(CREATE_LABEL));
    await screen.findByTestId('content-unit');
    expect(writes('POST')[0]?.body).toEqual({ title: 'Unit 2', order: 2 });
    expect(await screen.findByText('Unidade 2 · Unit 2')).toBeTruthy();
    expect(screen.getByText(NO_STAGES)).toBeTruthy();
    expect(screen.getByText('A Unidade precisa de pelo menos um Estágio.')).toBeTruthy();

    await fireEvent.press(button(NEW_STAGE_LABEL));
    await fireEvent.changeText(screen.getByLabelText(STAGE_TITLE_FIELD), 'Getting around');
    await fireEvent.changeText(screen.getByLabelText(COMPLETION_FIELD), 'You can now ask for directions.');
    await fireEvent.press(button(CREATE_LABEL));
    expect(await screen.findByText('Estágio 1 · Getting around')).toBeTruthy();
    const post = writes('POST').at(-1)!;
    expect(post.path).toMatch(/^\/api\/v1\/admin\/content\/drafts\/unit-2-[a-z0-9]{4}\/stages$/);
    expect(post.body).toEqual({ title: 'Getting around', completion: 'You can now ask for directions.' });
    await waitFor(() => expect(screen.getByTestId('content-problems-count')).toHaveTextContent(problemsCount(1)));
    expect(screen.getByText('O Estágio precisa de pelo menos uma Atividade.')).toBeTruthy();
    expect(screen.queryByText('A Unidade precisa de pelo menos um Estágio.')).toBeNull();
  });

  it('Unidade sem Estágios aparece "Em breve" na lista', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await screen.findByTestId('content-drafts-table');
    await fireEvent.press(button(NEW_UNIT_LABEL));
    await fireEvent.changeText(screen.getByLabelText(UNIT_TITLE_FIELD), 'Second day');
    await fireEvent.press(button(CREATE_LABEL));
    await screen.findByTestId('content-unit');
    await fireEvent.press(button(BACK_LABEL));
    await screen.findByTestId('content-drafts-table');
    const rows = await screen.findAllByTestId(/^content-unit-second-day-/);
    expect(within(rows[0]!).getByText(stagesLabel(0))).toBeTruthy();
    expect(stagesLabel(0)).toBe('0 · Em breve');
  });

  it('Nova Unidade: título vazio e posição inválida no formulário; posição ocupada (409 UNIT_ORDER_TAKEN) no campo', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await screen.findByTestId('content-drafts-table');
    await fireEvent.press(button(NEW_UNIT_LABEL));
    await fireEvent.changeText(screen.getByLabelText(UNIT_ORDER_FIELD), '0');
    await fireEvent.press(button(CREATE_LABEL));
    expect(await screen.findByText(TITLE_EMPTY)).toBeTruthy();
    expect(screen.getByText(ORDER_INVALID)).toBeTruthy();
    expect(writes('POST')).toHaveLength(0);
    await fireEvent.changeText(screen.getByLabelText(UNIT_TITLE_FIELD), 'Again');
    await fireEvent.changeText(screen.getByLabelText(UNIT_ORDER_FIELD), '1');
    await fireEvent.press(button(CREATE_LABEL));
    expect(await screen.findByText(PANEL_ERRORS.UNIT_ORDER_TAKEN!)).toBeTruthy();
    expect(screen.getByTestId('content-new-unit')).toBeTruthy();
  });

  it('árvore: os Estágios na ordem, com as Atividades (Tipo e chave), só leitura; sem pendências', async () => {
    await openUnit1();
    expect(stageNames()).toEqual(['Estágio 1 · Meet & Greet', 'Estágio 2 · Campus tour', 'Estágio 3 · Coffee break']);
    const activity = within(screen.getByTestId('content-activity-s1-whats-your-name'));
    expect(activity.getByText('Diálogo · Meet Alex · s1-whats-your-name')).toBeTruthy();
    expect(activityLines('stage-2')).toEqual([
      'Cartões · Places on campus · s2-places',
      'Lacunas · Complete the sentences · s1-complete-gaps',
    ]);
    expect(screen.getByTestId('content-problems-count')).toHaveTextContent(NO_PROBLEMS);
  });

  it('editar o Estágio: o formulário vem preenchido, salva com a revisão e o título novo entra na árvore', async () => {
    await openUnit1();
    await fireEvent.press(button(`${EDIT_LABEL} Campus tour`));
    expect(screen.getByLabelText(STAGE_TITLE_FIELD).props.value).toBe('Campus tour');
    await fireEvent.changeText(screen.getByLabelText(STAGE_TITLE_FIELD), 'Around campus');
    await fireEvent.press(button(SAVE_LABEL));
    expect(await screen.findByText('Estágio 2 · Around campus')).toBeTruthy();
    const put = writes('PUT').at(-1)!;
    expect(put.path).toBe('/api/v1/admin/content/drafts/unit-1/stages/stage-2');
    // A frase de conclusão não mudou: vai sem `completion`, e a API a mantém.
    expect(put.body).toEqual({ revision: 1, title: 'Around campus' });
    expect(screen.queryByLabelText(STAGE_TITLE_FIELD)).toBeNull();
  });

  it('editar a Unidade: título e posição com a revisão da Unidade', async () => {
    await openUnit1();
    await fireEvent.press(button(EDIT_UNIT_LABEL));
    await fireEvent.changeText(screen.getByLabelText(UNIT_TITLE_FIELD), 'First day');
    await fireEvent.press(button(SAVE_LABEL));
    expect(await screen.findByText('Unidade 1 · First day')).toBeTruthy();
    expect(writes('PUT').at(-1)).toMatchObject({
      path: '/api/v1/admin/content/drafts/unit-1/unit',
      body: { revision: 1, title: 'First day', order: 1 },
    });
  });

  it('SUBIR no 2º Estágio troca com o 1º; SUBIR desabilitado no 1º e DESCER no último', async () => {
    await openUnit1();
    expect(disabled('content-stage-up-stage-1')).toBe(true);
    expect(disabled('content-stage-down-stage-3')).toBe(true);
    expect(disabled('content-stage-down-stage-1')).toBe(false);
    await fireEvent.press(button(`${UP_LABEL} Campus tour`));
    await waitFor(() =>
      expect(stageNames()).toEqual(['Estágio 1 · Campus tour', 'Estágio 2 · Meet & Greet', 'Estágio 3 · Coffee break']),
    );
    expect(writes('PUT').at(-1)).toMatchObject({
      path: '/api/v1/admin/content/drafts/unit-1/stage-order',
      body: { revision: 1, stages: ['stage-2', 'stage-1', 'stage-3'] },
    });
    expect(disabled('content-stage-up-stage-2')).toBe(true);
    await fireEvent.press(button(`${DOWN_LABEL} Campus tour`));
    await waitFor(() =>
      expect(stageNames()).toEqual(['Estágio 1 · Meet & Greet', 'Estágio 2 · Campus tour', 'Estágio 3 · Coffee break']),
    );
    expect(writes('PUT').at(-1)?.body).toEqual({ revision: 2, stages: ['stage-1', 'stage-2', 'stage-3'] });
  });

  it('remover: pergunta com a contagem de Atividades; cancelar não muda nada; confirmar tira o Estágio', async () => {
    await openUnit1();
    await fireEvent.press(button(`${REMOVE_LABEL} Meet & Greet`));
    const dialog = screen.getByTestId('content-remove-dialog');
    expect(within(dialog).getByText(removeTitle('Meet & Greet'))).toBeTruthy();
    expect(within(dialog).getByText(removeBody(2))).toBeTruthy();
    expect(removeBody(2)).toBe('2 Atividades saem junto. O que já foi publicado não muda.');
    await fireEvent.press(within(dialog).getByRole('button', { name: 'CANCELAR' }));
    expect(screen.queryByTestId('content-remove-dialog')).toBeNull();
    expect(writes('DELETE')).toHaveLength(0);
    expect(stageNames()).toHaveLength(3);

    await fireEvent.press(button(`${REMOVE_LABEL} Meet & Greet`));
    await fireEvent.press(
      within(screen.getByTestId('content-remove-dialog')).getByRole('button', { name: REMOVE_LABEL }),
    );
    await waitFor(() => expect(stageNames()).toEqual(['Estágio 1 · Campus tour', 'Estágio 2 · Coffee break']));
    const remove = writes('DELETE')[0]!;
    expect(remove.path).toBe('/api/v1/admin/content/drafts/unit-1/stages/stage-1');
    expect(remove.search).toBe('?revision=1');
  });

  it('409 DRAFT_CONFLICT: a faixa de conflito; RECARREGAR relê o rascunho e descarta o formulário', async () => {
    await openUnit1();
    touchMockDraft('unit-1', 'stage-2');
    await fireEvent.press(button(`${EDIT_LABEL} Campus tour`));
    await fireEvent.changeText(screen.getByLabelText(STAGE_TITLE_FIELD), 'Mine');
    await fireEvent.press(button(SAVE_LABEL));
    expect(await screen.findByText(CONFLICT_TEXT)).toBeTruthy();
    // O formulário fica com o que foi digitado, sem outro erro.
    expect(screen.getByLabelText(STAGE_TITLE_FIELD).props.value).toBe('Mine');
    const reads = sent.filter((request) => request.method === 'GET' && request.path.endsWith('/drafts/unit-1')).length;
    await fireEvent.press(button(RELOAD_LABEL));
    await waitFor(() => expect(screen.queryByText(CONFLICT_TEXT)).toBeNull());
    expect(screen.queryByLabelText(STAGE_TITLE_FIELD)).toBeNull();
    expect(
      sent.filter((request) => request.method === 'GET' && request.path.endsWith('/drafts/unit-1')).length,
    ).toBeGreaterThan(reads);
    // Agora com a revisão nova, salva.
    await fireEvent.press(button(`${EDIT_LABEL} Campus tour`));
    await fireEvent.changeText(screen.getByLabelText(STAGE_TITLE_FIELD), 'Mine');
    await fireEvent.press(button(SAVE_LABEL));
    expect(await screen.findByText('Estágio 2 · Mine')).toBeTruthy();
    expect(writes('PUT').at(-1)?.body).toMatchObject({ revision: 2 });
  });

  it('409 no SUBIR também mostra a faixa', async () => {
    await openUnit1();
    touchMockDraft('unit-1');
    await fireEvent.press(button(`${UP_LABEL} Campus tour`));
    expect(await screen.findByText(CONFLICT_TEXT)).toBeTruthy();
    expect(stageNames()).toEqual(['Estágio 1 · Meet & Greet', 'Estágio 2 · Campus tour', 'Estágio 3 · Coffee break']);
  });

  it('o Estágio sumiu por fora: SALVAR mostra STAGE_NOT_FOUND e a árvore é relida', async () => {
    await openUnit1();
    await fireEvent.press(button(`${EDIT_LABEL} Campus tour`));
    dropMockDraftStage('unit-1', 'stage-2');
    await fireEvent.press(button(SAVE_LABEL));
    expect(await screen.findByText(PANEL_ERRORS.STAGE_NOT_FOUND!)).toBeTruthy();
    await waitFor(() => expect(stageNames()).toEqual(['Estágio 1 · Meet & Greet', 'Estágio 2 · Coffee break']));
  });

  it('a lista de Estágios mudou por fora: DESCER mostra STAGE_ORDER_MISMATCH e a árvore é relida', async () => {
    await openUnit1();
    dropMockDraftStage('unit-1', 'stage-2');
    await fireEvent.press(button(`${DOWN_LABEL} Meet & Greet`));
    expect(await screen.findByText(PANEL_ERRORS.STAGE_ORDER_MISMATCH!)).toBeTruthy();
    await waitFor(() => expect(stageNames()).toEqual(['Estágio 1 · Meet & Greet', 'Estágio 2 · Coffee break']));
  });

  it('a revisão é a lida ao abrir o formulário: uma releitura por baixo não a troca, e o SALVAR dá 409', async () => {
    await openUnit1();
    await fireEvent.press(button(`${EDIT_LABEL} Campus tour`));
    touchMockDraft('unit-1', 'stage-2');
    await act(async () => {
      await client.refetchQueries({ queryKey: ['staff', 'content', 'drafts', 'unit-1'] });
    });
    await fireEvent.changeText(screen.getByLabelText(STAGE_TITLE_FIELD), 'Mine');
    await fireEvent.press(button(SAVE_LABEL));
    expect(await screen.findByText(CONFLICT_TEXT)).toBeTruthy();
    expect(writes('PUT').at(-1)?.body).toMatchObject({ revision: 1 });
  });

  it('RECARREGAR que falha mantém a faixa e o formulário', async () => {
    await openUnit1();
    touchMockDraft('unit-1', 'stage-2');
    await fireEvent.press(button(`${EDIT_LABEL} Campus tour`));
    await fireEvent.changeText(screen.getByLabelText(STAGE_TITLE_FIELD), 'Mine');
    await fireEvent.press(button(SAVE_LABEL));
    await screen.findByText(CONFLICT_TEXT);
    override['GET /api/v1/admin/content/drafts/unit-1'] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await fireEvent.press(button(RELOAD_LABEL));
    await waitFor(() => expect(button(RELOAD_LABEL).props.accessibilityState?.busy).not.toBe(true));
    expect(screen.getByText(CONFLICT_TEXT)).toBeTruthy();
    expect(screen.getByLabelText(STAGE_TITLE_FIELD).props.value).toBe('Mine');
  });

  it('lista com 500: a área fica, a raiz abre Conteúdo com o erro, e TENTAR DE NOVO mostra a tabela', async () => {
    override['GET /api/v1/admin/content/drafts'] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo'));
    expect(await screen.findByTestId('content-drafts-error')).toBeTruthy();
    expect(navItems()[0]).toBe('Conteúdo');
    delete override['GET /api/v1/admin/content/drafts'];
    await fireEvent.press(button('TENTAR DE NOVO'));
    expect(await screen.findByTestId('content-drafts-table')).toBeTruthy();
  });

  it('NOVA UNIDADE fecha depois de criar: na volta à lista, o formulário não está aberto', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await screen.findByTestId('content-drafts-table');
    await fireEvent.press(button(NEW_UNIT_LABEL));
    await fireEvent.changeText(screen.getByLabelText(UNIT_TITLE_FIELD), 'Second day');
    await fireEvent.press(button(CREATE_LABEL));
    await screen.findByTestId('content-unit');
    await fireEvent.press(button(BACK_LABEL));
    await screen.findByTestId('content-drafts-table');
    expect(screen.queryByTestId('content-new-unit')).toBeNull();
  });

  it('Unidade sem rascunho: a mensagem e VOLTAR ÀS UNIDADES', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await screen.findByTestId('content-drafts-table');
    await act(async () => {
      router.push('/painel/conteudo/nao-existe');
    });
    expect(await screen.findByText(PANEL_ERRORS.DRAFT_NOT_FOUND!)).toBeTruthy();
    expect(button(BACK_LABEL)).toBeTruthy();
  });

  it('no Android, as rotas voltam à casa do App', async () => {
    Platform.OS = 'android';
    await renderRouter(
      { '(public)/app': () => null, '(panel)/painel/conteudo': ConteudoStub },
      { initialUrl: '/painel/conteudo' },
    );
    await waitFor(() => expect(screen).toHavePathname('/app'));
    await renderRouter(
      { '(public)/app': () => null, '(panel)/painel/conteudo/[unitKey]': ConteudoUnitStub },
      { initialUrl: '/painel/conteudo/unit-1' },
    );
    await waitFor(() => expect(screen).toHavePathname('/app'));
  });
});

describe('Atividades (8.3)', () => {
  /** Abre NOVA ATIVIDADE no Estágio, escolhe o Tipo e cria. */
  async function createIn(stageName: string, typeLabel: string) {
    await fireEvent.press(button(`${NEW_ACTIVITY_LABEL} em ${stageName}`));
    await fireEvent.press(await screen.findByRole('button', { name: typeLabel }));
    await fireEvent.press(button(CREATE_LABEL));
  }

  it('critério de aceite: cria uma Escolha no Estágio 1 e sobe ela ao topo; a árvore mostra a Escolha em 1º e a pendência dela', async () => {
    await openUnit1();
    await fireEvent.press(button(`${NEW_ACTIVITY_LABEL} em Meet & Greet`));
    await screen.findByRole('button', { name: 'Escolha' });
    // Sem Tipo, CRIAR fica desabilitado.
    expect(disabled('content-new-activity-stage-1-submit')).toBe(true);
    await fireEvent.press(button('Escolha'));
    expect(screen.getByRole('button', { name: 'Escolha' }).props.accessibilityState?.selected).toBe(true);
    expect(disabled('content-new-activity-stage-1-submit')).toBe(false);
    await fireEvent.press(button(CREATE_LABEL));
    // Entra no fim do Estágio.
    await waitFor(() => expect(activityLines('stage-1')).toHaveLength(3));
    const post = writes('POST').at(-1)!;
    expect(post.path).toBe('/api/v1/admin/content/drafts/unit-1/stages/stage-1/activities');
    expect(post.body).toEqual({ type: 'choice' });
    const created = activityLines('stage-1')[2]!;
    expect(created).toMatch(/^Escolha · choice-[a-z0-9]{4}$/);
    const activityKey = created.split(' · ')[1]!;
    expect(screen.queryByTestId('content-new-activity-stage-1')).toBeNull();
    // A pendência dela, na coluna da direita.
    await waitFor(() => expect(screen.getByTestId('content-problems-count')).toHaveTextContent(problemsCount(1)));
    expect(within(screen.getByTestId('content-problems')).getByText(activityKey)).toBeTruthy();

    await fireEvent.press(button(`${UP_LABEL} Escolha ${activityKey}`));
    await waitFor(() => expect(activityLines('stage-1')[1]).toBe(created));
    // A revisão do Estágio subiu na criação (1 → 2).
    expect(writes('PUT').at(-1)).toMatchObject({
      path: '/api/v1/admin/content/drafts/unit-1/stages/stage-1/activity-order',
      body: { revision: 2, activities: ['s1-whats-your-name', activityKey, 's1-greetings'] },
    });
    await fireEvent.press(button(`${UP_LABEL} Escolha ${activityKey}`));
    await waitFor(() => expect(activityLines('stage-1')[0]).toBe(created));
    expect(writes('PUT').at(-1)?.body).toMatchObject({ revision: 3 });
    expect(disabled(`content-activity-up-${activityKey}`)).toBe(true);
    expect(screen.getByTestId('content-problems-count')).toHaveTextContent(problemsCount(1));
  });

  it('Tipos: os do /meta do mock, sem as variantes, com o nome do Painel', async () => {
    await openUnit1();
    await fireEvent.press(button(`${NEW_ACTIVITY_LABEL} em Campus tour`));
    await screen.findByRole('button', { name: 'Escolha' });
    const offered = within(screen.getByTestId('content-new-activity-stage-2'))
      .getAllByTestId(/^content-new-activity-stage-2-type-/)
      .map((chip) => String(chip.props.testID).replace('content-new-activity-stage-2-type-', ''));
    expect(offered).toEqual(creatableTypes(MOCK_META));
    expect(offered).toHaveLength(14);
    expect(offered.some((type) => type.includes(':'))).toBe(false);
    await fireEvent.press(button(CANCEL_LABEL));
    expect(screen.queryByTestId('content-new-activity-stage-2')).toBeNull();
  });

  it('Tipos: sem sinceAppVersion, acima do minAppVersion e choice:tf ficam de fora; Tipo fora do mapa pelo type', async () => {
    override['GET /api/v1/meta'] = () =>
      json({
        data: {
          minAppVersion: '0.2.0',
          activityTypes: [
            { type: 'choice', sinceAppVersion: '0.1.0' },
            { type: 'venn' },
            { type: 'avatar', sinceAppVersion: '0.3.0' },
            { type: 'choice:tf', sinceAppVersion: '0.1.0' },
            { type: 'novo', sinceAppVersion: '0.2.0' },
          ],
        },
      });
    await openUnit1();
    await fireEvent.press(button(`${NEW_ACTIVITY_LABEL} em Campus tour`));
    await screen.findByRole('button', { name: 'Escolha' });
    expect(screen.getByRole('button', { name: 'novo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Diagrama de Venn' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Avatar' })).toBeNull();
    expect(screen.queryByTestId('content-new-activity-stage-2-type-choice:tf')).toBeNull();
  });

  it('422 UNSUPPORTED_ACTIVITY_TYPE: a mensagem no formulário, que fica aberto', async () => {
    override['POST /api/v1/admin/content/drafts/unit-1/stages/stage-2/activities'] = () =>
      json({ code: 'UNSUPPORTED_ACTIVITY_TYPE' }, 422);
    await openUnit1();
    await createIn('Campus tour', 'Leitura');
    expect(
      await within(screen.getByTestId('content-new-activity-stage-2')).findByText(
        PANEL_ERRORS.UNSUPPORTED_ACTIVITY_TYPE!,
      ),
    ).toBeTruthy();
    expect(activityLines('stage-2')).toHaveLength(2);
  });

  it('SUBIR desabilitado na 1ª, DESCER na última; DESCER na 1ª troca com a 2ª', async () => {
    await openUnit1();
    expect(disabled('content-activity-up-s1-whats-your-name')).toBe(true);
    expect(disabled('content-activity-down-s1-greetings')).toBe(true);
    expect(disabled('content-activity-down-s1-whats-your-name')).toBe(false);
    await fireEvent.press(button(`${DOWN_LABEL} Diálogo s1-whats-your-name`));
    await waitFor(() =>
      expect(activityLines('stage-1')).toEqual([
        'Escolha · Greetings · s1-greetings',
        'Diálogo · Meet Alex · s1-whats-your-name',
      ]),
    );
    expect(writes('PUT').at(-1)?.body).toEqual({ revision: 1, activities: ['s1-greetings', 's1-whats-your-name'] });
  });

  it('409 no SUBIR da Atividade: a faixa de conflito, ordem igual', async () => {
    await openUnit1();
    touchMockDraft('unit-1', 'stage-1');
    await fireEvent.press(button(`${UP_LABEL} Escolha s1-greetings`));
    expect(await screen.findByText(CONFLICT_TEXT)).toBeTruthy();
    expect(activityLines('stage-1')[0]).toBe('Diálogo · Meet Alex · s1-whats-your-name');
  });

  it('remover: a pergunta com o Tipo e a chave; cancelar não muda nada; confirmar tira a Atividade', async () => {
    await openUnit1();
    await fireEvent.press(button(`${REMOVE_LABEL} Escolha s1-greetings`));
    const dialog = screen.getByTestId('content-remove-dialog');
    expect(within(dialog).getByText(removeActivityTitle('choice', 's1-greetings'))).toBeTruthy();
    expect(removeActivityTitle('choice', 's1-greetings')).toBe('Remover a Atividade Escolha (s1-greetings)?');
    expect(within(dialog).getByText(ACTIVITY_REMOVE_BODY)).toBeTruthy();
    expect(ACTIVITY_REMOVE_BODY).toBe('O Progresso e o XP que os alunos já ganharam com ela continuam.');
    await fireEvent.press(within(dialog).getByRole('button', { name: 'CANCELAR' }));
    expect(screen.queryByTestId('content-remove-dialog')).toBeNull();
    expect(writes('DELETE')).toHaveLength(0);
    expect(activityLines('stage-1')).toHaveLength(2);

    await fireEvent.press(button(`${REMOVE_LABEL} Escolha s1-greetings`));
    await fireEvent.press(
      within(screen.getByTestId('content-remove-dialog')).getByRole('button', { name: REMOVE_LABEL }),
    );
    await waitFor(() => expect(activityLines('stage-1')).toEqual(['Diálogo · Meet Alex · s1-whats-your-name']));
    const remove = writes('DELETE')[0]!;
    expect(remove.path).toBe('/api/v1/admin/content/drafts/unit-1/stages/stage-1/activities/s1-greetings');
    expect(remove.search).toBe('?revision=1');
  });

  it('409 no REMOVER (a Atividade mudou): a faixa, e a Atividade fica', async () => {
    await openUnit1();
    touchMockDraftActivity('unit-1', 's1-greetings');
    await fireEvent.press(button(`${REMOVE_LABEL} Escolha s1-greetings`));
    await fireEvent.press(
      within(screen.getByTestId('content-remove-dialog')).getByRole('button', { name: REMOVE_LABEL }),
    );
    expect(await screen.findByText(CONFLICT_TEXT)).toBeTruthy();
    expect(activityLines('stage-1')).toHaveLength(2);
  });

  it('página velha: a Atividade sumiu por fora; REMOVER mostra ACTIVITY_NOT_FOUND e a árvore é relida', async () => {
    await openUnit1();
    dropMockDraftActivity('unit-1', 's1-greetings');
    await fireEvent.press(button(`${REMOVE_LABEL} Escolha s1-greetings`));
    await fireEvent.press(
      within(screen.getByTestId('content-remove-dialog')).getByRole('button', { name: REMOVE_LABEL }),
    );
    expect(await screen.findByText(PANEL_ERRORS.ACTIVITY_NOT_FOUND!)).toBeTruthy();
    await waitFor(() => expect(activityLines('stage-1')).toEqual(['Diálogo · Meet Alex · s1-whats-your-name']));
  });

  it('página velha: as Atividades mudaram por fora; DESCER mostra ACTIVITY_ORDER_MISMATCH e a árvore é relida', async () => {
    await openUnit1();
    dropMockDraftActivity('unit-1', 's1-greetings');
    await fireEvent.press(button(`${DOWN_LABEL} Diálogo s1-whats-your-name`));
    expect(await screen.findByText(PANEL_ERRORS.ACTIVITY_ORDER_MISMATCH!)).toBeTruthy();
    await waitFor(() => expect(activityLines('stage-1')).toHaveLength(1));
  });

  it('422 UNSUPPORTED_ACTIVITY_TYPE relê o /meta; o Tipo que saiu da lista deixa de estar escolhido', async () => {
    override['POST /api/v1/admin/content/drafts/unit-1/stages/stage-2/activities'] = () =>
      json({ code: 'UNSUPPORTED_ACTIVITY_TYPE' }, 422);
    await openUnit1();
    const metaReads = () => sent.filter((request) => request.path === '/api/v1/meta').length;
    const before = metaReads();
    override['GET /api/v1/meta'] = () =>
      json({ data: { ...MOCK_META, activityTypes: MOCK_META.activityTypes.filter((t) => t.type !== 'reading') } });
    await createIn('Campus tour', 'Leitura');
    await screen.findByText(PANEL_ERRORS.UNSUPPORTED_ACTIVITY_TYPE!);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Leitura' })).toBeNull());
    expect(metaReads()).toBeGreaterThan(before);
    expect(disabled('content-new-activity-stage-2-submit')).toBe(true);
  });

  it('/meta com 5xx: TYPES_FAILED e CRIAR desabilitado; TENTAR DE NOVO relê e mostra os Tipos', async () => {
    override['GET /api/v1/meta'] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await openUnit1();
    await fireEvent.press(button(`${NEW_ACTIVITY_LABEL} em Campus tour`));
    expect(await screen.findByText(TYPES_FAILED)).toBeTruthy();
    expect(disabled('content-new-activity-stage-2-submit')).toBe(true);
    delete override['GET /api/v1/meta'];
    await fireEvent.press(screen.getByTestId('content-new-activity-stage-2-retry'));
    expect(await screen.findByRole('button', { name: 'Escolha' })).toBeTruthy();
    expect(screen.queryByText(TYPES_FAILED)).toBeNull();
  });

  it('todos os Tipos acima do minAppVersion: NO_TYPES', async () => {
    override['GET /api/v1/meta'] = () =>
      json({ data: { minAppVersion: '0.0.1', activityTypes: [{ type: 'choice', sinceAppVersion: '0.1.0' }] } });
    await openUnit1();
    await fireEvent.press(button(`${NEW_ACTIVITY_LABEL} em Campus tour`));
    expect(await screen.findByText(NO_TYPES)).toBeTruthy();
    expect(disabled('content-new-activity-stage-2-submit')).toBe(true);
  });

  it('tocar no chip escolhido desfaz a escolha e desabilita CRIAR', async () => {
    await openUnit1();
    await fireEvent.press(button(`${NEW_ACTIVITY_LABEL} em Campus tour`));
    await fireEvent.press(await screen.findByRole('button', { name: 'Escolha' }));
    expect(disabled('content-new-activity-stage-2-submit')).toBe(false);
    await fireEvent.press(button('Escolha'));
    expect(screen.getByRole('button', { name: 'Escolha' }).props.accessibilityState?.selected).toBe(false);
    expect(disabled('content-new-activity-stage-2-submit')).toBe(true);
  });

  it('409 no DESCER da Atividade: a faixa de conflito', async () => {
    await openUnit1();
    touchMockDraft('unit-1', 'stage-1');
    await fireEvent.press(button(`${DOWN_LABEL} Diálogo s1-whats-your-name`));
    expect(await screen.findByText(CONFLICT_TEXT)).toBeTruthy();
    expect(activityLines('stage-1')[0]).toBe('Diálogo · Meet Alex · s1-whats-your-name');
  });

  it('remover a última Atividade do Estágio mostra NO_ACTIVITIES', async () => {
    await openUnit1();
    await fireEvent.press(button(`${REMOVE_LABEL} Cartões s2-places`));
    await fireEvent.press(
      within(screen.getByTestId('content-remove-dialog')).getByRole('button', { name: REMOVE_LABEL }),
    );
    await waitFor(() => expect(activityLines('stage-2')).toHaveLength(1));
    await fireEvent.press(button(`${REMOVE_LABEL} Lacunas s1-complete-gaps`));
    await fireEvent.press(
      within(screen.getByTestId('content-remove-dialog')).getByRole('button', { name: REMOVE_LABEL }),
    );
    await waitFor(() =>
      expect(within(screen.getByTestId('content-stage-stage-2')).getByText(NO_ACTIVITIES)).toBeTruthy(),
    );
    expect(activityLines('stage-2')).toEqual([]);
  });

  it('com uma escrita em curso, SUBIR, DESCER, REMOVER e NOVA ATIVIDADE ficam desabilitados; o formulário fica', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const path = '/api/v1/admin/content/drafts/unit-1/stages/stage-2/activities';
    await openUnit1();
    override[`POST ${path}`] = async () => {
      await gate;
      delete override[`POST ${path}`];
      return json({ code: 'UNSUPPORTED_ACTIVITY_TYPE' }, 422);
    };
    await fireEvent.press(button(`${NEW_ACTIVITY_LABEL} em Campus tour`));
    await fireEvent.press(await screen.findByRole('button', { name: 'Escolha' }));
    await fireEvent.press(button(CREATE_LABEL));
    await waitFor(() => expect(disabled('content-activity-down-s1-whats-your-name')).toBe(true));
    expect(disabled('content-activity-up-s1-greetings')).toBe(true);
    expect(disabled('content-activity-remove-s1-greetings')).toBe(true);
    expect(disabled('content-new-activity-open-stage-1')).toBe(true);
    expect(disabled('content-stage-down-stage-1')).toBe(true);
    expect(disabled('content-stage-remove-stage-2')).toBe(true);
    await act(async () => {
      release();
    });
    expect(
      await within(screen.getByTestId('content-new-activity-stage-2')).findByText(
        PANEL_ERRORS.UNSUPPORTED_ACTIVITY_TYPE!,
      ),
    ).toBeTruthy();
    await waitFor(() => expect(disabled('content-activity-down-s1-whats-your-name')).toBe(false));
    expect(disabled('content-new-activity-open-stage-1')).toBe(false);
  });

  it('o Estágio sumiu por fora: CRIAR mostra STAGE_NOT_FOUND na árvore relida', async () => {
    await openUnit1();
    await fireEvent.press(button(`${NEW_ACTIVITY_LABEL} em Campus tour`));
    await fireEvent.press(await screen.findByRole('button', { name: 'Escolha' }));
    dropMockDraftStage('unit-1', 'stage-2');
    await fireEvent.press(button(CREATE_LABEL));
    expect(await screen.findByText(PANEL_ERRORS.STAGE_NOT_FOUND!)).toBeTruthy();
    await waitFor(() => expect(stageNames()).toEqual(['Estágio 1 · Meet & Greet', 'Estágio 2 · Coffee break']));
  });
});

describe('contentDrafts (8.2)', () => {
  it('creatableTypes: a regra da publicação (sinceAppVersion até o minAppVersion, sem variante, sem repetido)', () => {
    expect(
      creatableTypes({
        minAppVersion: '0.3.0',
        activityTypes: [
          { type: 'choice', sinceAppVersion: '0.1.0' },
          { type: 'choice', sinceAppVersion: '0.1.0' },
          { type: 'build', sinceAppVersion: '0.3.0' },
          { type: 'venn' },
          { type: 'future', sinceAppVersion: '0.10.0' },
          { type: 'choice:truefalse', sinceAppVersion: '0.2.0' },
          { type: 'odd', sinceAppVersion: 'v1' },
        ],
      }),
    ).toEqual(['choice', 'build']);
    expect(creatableTypes(undefined)).toEqual([]);
    expect(
      creatableTypes({ minAppVersion: 'x', activityTypes: [{ type: 'choice', sinceAppVersion: '0.1.0' }] }),
    ).toEqual([]);
  });

  it('o nome do Tipo no Painel: os 14 do mapa e o type como reserva', () => {
    expect(Object.keys(ACTIVITY_TYPE_LABELS)).toHaveLength(14);
    expect(activityTypeLabel('grammar')).toBe('Grammar Time');
    expect(activityTypeLabel('expression')).toBe('Expressão Útil');
    expect(activityTypeLabel('toString')).toBe('toString');
    expect(activityTypeLabel('novo')).toBe('novo');
  });

  it('moved troca com o vizinho e não sai da lista', () => {
    expect(moved(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moved(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moved(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });

  it('textos do conteúdo em texto puro, com a chave de reserva', () => {
    expect(unitTitle('unit-9', { title: 'Hello' })).toBe('Hello');
    expect(unitTitle('unit-9', {})).toBe('unit-9');
    expect(unitTitle('unit-9', null)).toBe('unit-9');
    expect(plainText({ he: 'He is', she: 'She is', they: 'They are' }, 'x')).toBe('They are');
    expect(
      stageCompletion({
        stageKey: 's',
        stage: { completion: 'Done, {name}.' },
        revision: 1,
        updatedBy: 'x',
        updatedAt: '',
        activities: [],
      }),
    ).toEqual({ text: 'Done, {name}.', editable: true });
    expect(
      stageCompletion({
        stageKey: 's',
        stage: { completion: { he: 'He did it.', she: 'She did it.', they: 'They did it.' } },
        revision: 1,
        updatedBy: 'x',
        updatedAt: '',
        activities: [],
      }),
    ).toEqual({ text: 'They did it.', editable: false });
  });

  it('a área some só com o editor desligado (404 DRAFTS_DISABLED)', () => {
    const disabledError = new ApiError(404, 'DRAFTS_DISABLED');
    expect(contentAreaVisible({ data: [], error: null, isError: false, isPending: false })).toBe(true);
    expect(contentAreaVisible({ data: undefined, error: disabledError, isError: true, isPending: false })).toBe(false);
    expect(
      contentAreaVisible({
        data: undefined,
        error: new ApiError(500, 'INTERNAL_ERROR'),
        isError: true,
        isPending: false,
      }),
    ).toBe(true);
    expect(contentAreaVisible({ data: undefined, error: null, isError: false, isPending: true })).toBeUndefined();
  });

  it('a posição digitada: inteiro a partir de 1', () => {
    expect(parseOrder(' 2 ')).toBe(2);
    expect(parseOrder('0')).toBeNull();
    expect(parseOrder('1.5')).toBeNull();
    expect(parseOrder('')).toBeNull();
  });
});
