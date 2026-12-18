// Matriz da 8.8b no App: a prévia do rascunho no Painel web. PRÉVIA na página da
// Unidade (abre no início) e na da Atividade (abre nela), a faixa do rascunho, o
// aviso de pendência no lugar do player (lista, rótulo do campo, EDITAR ATIVIDADE e
// o rodapé que avança), a faixa das pendências da Unidade, o 409 com RECARREGAR,
// o 422, a imagem remota pelo `media`, o editor desligado e o "nada gravado". A
// prévia da Versão (4.4) tem os testes dela (panel-preview). Uma linha por teste.
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
import PanelRoot from '../../app/(panel)/painel.web';
import Conteudo from '../../app/(panel)/painel/conteudo.web';
import ConteudoUnit from '../../app/(panel)/painel/conteudo/[unitKey].web';
import ConteudoActivity from '../../app/(panel)/painel/conteudo/[unitKey]/[activityKey].web';
import PanelSignIn from '../../app/(panel)/painel/entrar.web';
import Previa from '../../app/(panel)/painel/previa.web';
import PreviaRascunho from '../../app/(panel)/painel/previa/rascunho/[unitKey].web';
import Root from '../../app/(public)/app';
import { GENERIC_MESSAGE, messageFor } from '../api/errors';
import { mockResponse } from '../api/mocks/handlers';
import {
  addMockDraftMedia,
  forceMockDraftsDisabled,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_REMOTE_MEDIA_URL,
  MOCK_STAFF_PASSWORD,
  mockDraftChoice,
  mockRoutes,
  resetMockDrafts,
  resetMockStudents,
  seedMockDraftActivities,
  touchMockDraft,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { STUDENT_QUERY_KEY } from '../auth/student';
import { forgetCachedSession } from '../auth/session';
import { forgetLoadedScreens, screensImport } from '../staff/lazy';
import { NEW_STAGE_LABEL, OPEN_ACTIVITY_LABEL } from '../staff/PanelContentUnit';
import {
  DRAFT_BAND,
  DRAFT_CHANGED_TEXT,
  DRAFT_RELOAD_FAILED,
  DRAFT_RELOAD_LABEL,
  EDIT_ACTIVITY_LABEL,
  NEXT_ACTIVITY_LABEL,
  OPEN_UNIT_LABEL,
  PENDING_MARK,
  PENDING_RELOAD_HINT,
  PENDING_TEXT,
  PREVIEW_BAND,
  UNIT_PROBLEMS_TEXT,
} from '../staff/PanelPreview';
import { panelErrorFor } from '../staff/errors';
import { MISSING_REVISION_PROBLEM, problemPointerInActivity } from '../staff/preview';
import { EMAIL_FIELD, PANEL_SIGN_IN_TITLE, PASSWORD_FIELD, SIGN_IN_LABEL } from '../staff/PanelSignIn';
import { visitorStore } from '../visitor/store';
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

const CREATOR = 'criador@fluveny.local';
const DRAFT_PREVIEW = '/api/v1/admin/preview/drafts/unit-1';
const DRAFT_ATTEMPTS = `${DRAFT_PREVIEW}/attempts`;
const RIGHT = 'People who live in the same space, such as an apartment or a house.';

type Sent = { method: string; path: string; body: unknown };
const sent: Sent[] = [];
let override: Partial<Record<string, (request: Request) => Response | Promise<Response>>> = {};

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
    if (forced) return forced(new Request(url, init));
    const template = routeOf(path);
    const resolve = template ? routes[template]?.[method.toLowerCase()] : undefined;
    if (!template || !resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${template}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
}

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
      '(panel)/painel/conteudo/[unitKey]/[activityKey]': ConteudoActivity,
      '(panel)/painel/previa': Previa,
      '(panel)/painel/previa/rascunho/[unitKey]': PreviaRascunho,
    },
    { initialUrl },
  );
}

const button = (name: string) => screen.getByRole('button', { name });

async function signIn() {
  await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
  await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), CREATOR);
  await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), MOCK_STAFF_PASSWORD);
  await fireEvent.press(button(SIGN_IN_LABEL));
}

/** Entra e abre a página da unit-1 no rascunho. */
async function openUnit() {
  await openApp('/painel/entrar');
  await signIn();
  await screen.findByTestId('content-drafts-table');
  await fireEvent.press(button('ABRIR First day of University!'));
  await screen.findByTestId('content-unit');
}

/** PRÉVIA na página da Unidade: a prévia abre no início. */
async function openFromUnit() {
  await openUnit();
  await fireEvent.press(screen.getByTestId('content-unit-preview'));
  await screen.findByText(DRAFT_BAND);
}

/** PRÉVIA na página da Atividade: a prévia abre nela. */
async function openFromActivity(activityName: string) {
  await openUnit();
  await fireEvent.press(screen.getByRole('link', { name: `${OPEN_ACTIVITY_LABEL} ${activityName}` }));
  await screen.findByTestId('content-activity');
  await fireEvent.press(screen.getByTestId('content-activity-preview'));
  await screen.findByText(DRAFT_BAND);
}

/** A prévia do rascunho do mock, com `change` aplicado (a leitura passa por `override`). */
async function draftWith(
  request: Request,
  change: (draft: { stages: { activities: Record<string, unknown>[] }[] }) => void,
) {
  const response = await mockResponse(routes['/api/v1/admin/preview/drafts/{unitKey}']!.get!, request, 200, false);
  const body = (await response.json()) as { data: Parameters<typeof change>[0] };
  change(body.data);
  return json(body);
}

/** Abre a rota direto, depois de entrar. */
async function openDirect(path: `/painel/previa/rascunho/${string}`) {
  await openApp('/painel/entrar');
  await signIn();
  await screen.findByTestId('content-drafts-table');
  await act(async () => {
    const { router } = jest.requireActual<typeof import('expo-router')>('expo-router');
    router.push(path);
  });
}

const reads = () => sent.filter((request) => request.method === 'GET' && request.path === DRAFT_PREVIEW).length;

const player = () => within(screen.getByTestId('preview-player'));
const isCurrent = (activityKey: string) =>
  screen.getByTestId(`preview-activity-${activityKey}`).props['aria-current'] === 'step';
const attempts = () => sent.filter((request) => request.method === 'POST' && request.path === DRAFT_ATTEMPTS);

/** Responde a Escolha `s1-greetings` (a certa) e espera a folha. */
async function answerGreetings(text = RIGHT) {
  await fireEvent.press(player().getByText(text));
  await fireEvent.press(player().getByText('CHECK'));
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
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});

afterEach(() => {
  Platform.OS = os;
  if (hadDocument) globals.document = originalDocument;
  else delete globals.document;
  jest.restoreAllMocks();
});

describe('Prévia do rascunho no Painel (8.8)', () => {
  it('abrir: PRÉVIA na Unidade abre a faixa do rascunho no início, com a Atividade pendente marcada na lista', async () => {
    await openFromUnit();
    expect(screen).toHavePathname('/painel/previa/rascunho/unit-1');
    expect(screen.queryByText(PREVIEW_BAND)).toBeNull();
    expect(sent.some((request) => request.method === 'GET' && request.path === DRAFT_PREVIEW)).toBe(true);
    // A primeira Atividade (o Diálogo de exemplo, só com título) tem pendência: o aviso no lugar do player.
    await waitFor(() => expect(isCurrent('s1-whats-your-name')).toBe(true));
    expect(player().getByTestId('preview-pending')).toBeTruthy();
    expect(screen.getByTestId('preview-activity-s1-whats-your-name')).toHaveTextContent(`1. Meet Alex ${PENDING_MARK}`);
    expect(screen.getByTestId('preview-activity-s1-greetings')).toHaveTextContent('2. Greetings');
  });

  it('PRÉVIA e VERSÕES na Unidade ficam desabilitadas com um formulário aberto na árvore', async () => {
    await openUnit();
    expect(screen.getByTestId('content-unit-preview')).not.toBeDisabled();
    expect(screen.getByTestId('content-unit-versions')).not.toBeDisabled();
    await fireEvent.press(button(NEW_STAGE_LABEL));
    expect(screen.getByTestId('content-unit-preview')).toBeDisabled();
    expect(screen.getByTestId('content-unit-versions')).toBeDisabled();
  });

  it('abrir na Atividade: PRÉVIA na página da Atividade abre o player nela', async () => {
    await openFromActivity('Escolha s1-greetings');
    expect(screen).toHavePathname('/painel/previa/rascunho/unit-1');
    await waitFor(() => expect(isCurrent('s1-greetings')).toBe(true));
    expect(await player().findByTestId('player-frame')).toBeTruthy();
    expect(player().getByText(RIGHT)).toBeTruthy();
  });

  it('pendência: o aviso com a lista e o rótulo do campo; o rodapé avança para a próxima', async () => {
    const choice = mockDraftChoice();
    delete (choice.items as Record<string, unknown>[])[0]!.justification;
    seedMockDraftActivities('stage-1', [{ ...choice, activityKey: 's1-greetings', type: 'choice' }]);
    await openFromActivity('Escolha s1-greetings');
    const pending = await player().findByTestId('preview-pending');
    expect(within(pending).getByText(PENDING_TEXT)).toBeTruthy();
    expect(within(pending).getByText('Falta a justificativa do item 1.')).toBeTruthy();
    expect(within(pending).getByText(/^Campo: .*Justificativa/)).toBeTruthy();
    // Na lista: o player não abre e o painel de respostas fica vazio.
    expect(player().queryByTestId('player-frame')).toBeNull();
    await fireEvent.press(within(pending).getByText(NEXT_ACTIVITY_LABEL));
    await waitFor(() => expect(isCurrent('s2-places')).toBe(true));
  });

  it('pendência: EDITAR ATIVIDADE leva ao formulário da Atividade', async () => {
    await openFromUnit();
    await fireEvent.press(await player().findByText(EDIT_ACTIVITY_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1/s1-whats-your-name'));
  });

  it('responder: a Escolha certa vai à rota do rascunho com as duas revisões, mostra o Acerto sem XP', async () => {
    await openFromActivity('Escolha s1-greetings');
    await answerGreetings();
    expect(await player().findByText('Nice job!')).toBeTruthy();
    expect(attempts()).toEqual([
      {
        method: 'POST',
        path: DRAFT_ATTEMPTS,
        body: {
          activityKey: 's1-greetings',
          answer: { type: 'choice', items: [{ itemKey: 's1-vocab-mode-roommates', optionKey: 'same-space' }] },
          vars: { name: 'Taylor', country: 'Brazil' },
          pronounSet: 'THEY',
          draftRevision: 1,
          activityRevision: 1,
        },
      },
    ]);
    expect(player().queryByText(/\+\d+ XP/)).toBeNull();
    await fireEvent.press(player().getByText('CONTINUE'));
    // O Estágio 2 começa pelos Cartões de exemplo, com pendência.
    await waitFor(() => expect(isCurrent('s2-places')).toBe(true));
  });

  it('o rascunho mudou (409): a faixa com RECARREGAR relê a prévia e volta à mesma Atividade', async () => {
    await openFromActivity('Escolha s1-greetings');
    touchMockDraft('unit-1');
    await answerGreetings();
    expect(await screen.findByText(DRAFT_CHANGED_TEXT)).toBeTruthy();
    // A Atividade volta a responder, sem a mensagem de erro no rodapé.
    expect(player().queryByText('Nice job!')).toBeNull();
    expect(screen.queryByText(GENERIC_MESSAGE)).toBeNull();
    const reads = sent.filter((request) => request.method === 'GET' && request.path === DRAFT_PREVIEW).length;
    await fireEvent.press(button(DRAFT_RELOAD_LABEL));
    await waitFor(() => expect(screen.queryByText(DRAFT_CHANGED_TEXT)).toBeNull());
    expect(sent.filter((request) => request.method === 'GET' && request.path === DRAFT_PREVIEW).length).toBe(reads + 1);
    await waitFor(() => expect(isCurrent('s1-greetings')).toBe(true));
    await answerGreetings();
    expect(await player().findByText('Nice job!')).toBeTruthy();
    expect((attempts().at(-1)?.body as { draftRevision: number }).draftRevision).toBe(2);
  });

  it('422 PREVIEW_ACTIVITY_HAS_PROBLEMS: o aviso de pendência daquela Atividade', async () => {
    override[`POST ${DRAFT_ATTEMPTS}`] = () => json({ code: 'PREVIEW_ACTIVITY_HAS_PROBLEMS' }, 422);
    await openFromActivity('Escolha s1-greetings');
    await answerGreetings();
    expect(await player().findByText(PENDING_TEXT)).toBeTruthy();
    expect(player().queryByTestId('player-frame')).toBeNull();
  });

  it('409 no SEE ANSWER: a faixa aparece, sem erro no rodapé', async () => {
    await openFromActivity('Escolha s1-greetings');
    await answerGreetings('People who are in the same class.');
    const see = await player().findByText('SEE ANSWER');
    touchMockDraft('unit-1');
    await fireEvent.press(see);
    expect(await screen.findByText(DRAFT_CHANGED_TEXT)).toBeTruthy();
    expect(screen.queryByText(GENERIC_MESSAGE)).toBeNull();
  });

  it('com a faixa do 409, CHECK não envia; a resposta espera o RECARREGAR', async () => {
    await openFromActivity('Escolha s1-greetings');
    touchMockDraft('unit-1');
    await answerGreetings();
    await screen.findByText(DRAFT_CHANGED_TEXT);
    expect(attempts()).toHaveLength(1);
    await fireEvent.press(player().getByText('CHECK'));
    await act(async () => {});
    expect(attempts()).toHaveLength(1);
    expect(screen.getByText(DRAFT_CHANGED_TEXT)).toBeTruthy();
    expect(screen.queryByText(GENERIC_MESSAGE)).toBeNull();
  });

  it('RECARREGAR volta à Atividade na tela, não à do endereço; o endereço segue a Atividade', async () => {
    await openFromUnit();
    await fireEvent.press(await player().findByText(NEXT_ACTIVITY_LABEL));
    await waitFor(() => expect(isCurrent('s1-greetings')).toBe(true));
    await waitFor(() =>
      expect(screen).toHaveSearchParams({ unitKey: 'unit-1', estagio: 'stage-1', atividade: 's1-greetings' }),
    );
    touchMockDraft('unit-1');
    await answerGreetings();
    await fireEvent.press(await screen.findByRole('button', { name: DRAFT_RELOAD_LABEL }));
    await waitFor(() => expect(screen.queryByText(DRAFT_CHANGED_TEXT)).toBeNull());
    await waitFor(() => expect(isCurrent('s1-greetings')).toBe(true));
  });

  it('RECARREGAR que falha mantém a prévia, a faixa e o aviso da falha', async () => {
    await openFromActivity('Escolha s1-greetings');
    touchMockDraft('unit-1');
    await answerGreetings();
    await screen.findByText(DRAFT_CHANGED_TEXT);
    override[`GET ${DRAFT_PREVIEW}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await fireEvent.press(button(DRAFT_RELOAD_LABEL));
    expect(await screen.findByTestId('preview-draft-reload-failure')).toHaveTextContent(
      new RegExp(DRAFT_RELOAD_FAILED),
    );
    expect(screen.getByText(DRAFT_CHANGED_TEXT)).toBeTruthy();
    expect(player().getByTestId('player-frame')).toBeTruthy();
    expect(screen.queryByTestId('preview-error')).toBeNull();
  });

  it('422: relê a prévia e o aviso lista as pendências que a API achou', async () => {
    await openFromActivity('Escolha s1-greetings');
    const choice = mockDraftChoice();
    delete (choice.items as Record<string, unknown>[])[0]!.justification;
    seedMockDraftActivities('stage-1', [{ ...choice, activityKey: 's1-greetings', type: 'choice' }]);
    override[`POST ${DRAFT_ATTEMPTS}`] = () => json({ code: 'PREVIEW_ACTIVITY_HAS_PROBLEMS' }, 422);
    const before = reads();
    await answerGreetings();
    expect(await player().findByText('Falta a justificativa do item 1.')).toBeTruthy();
    expect(reads()).toBe(before + 1);
    expect(player().queryByText(PENDING_RELOAD_HINT)).toBeNull();
  });

  it('422 sem pendência na releitura: o aviso pede para recarregar; RECARREGAR limpa a recusa', async () => {
    const second = { ...mockDraftChoice(), activityKey: 's1-greetings-2', type: 'choice', title: 'Greetings 2' };
    seedMockDraftActivities('stage-1', [{ ...mockDraftChoice(), activityKey: 's1-greetings', type: 'choice' }, second]);
    await openFromActivity('Escolha s1-greetings');
    let refused = true;
    override[`POST ${DRAFT_ATTEMPTS}`] = () =>
      refused ? json({ code: 'PREVIEW_ACTIVITY_HAS_PROBLEMS' }, 422) : json({ code: 'DRAFT_CONFLICT' }, 409);
    await answerGreetings();
    expect(await player().findByText(PENDING_RELOAD_HINT)).toBeTruthy();
    expect(screen.getByTestId('preview-activity-s1-greetings')).toHaveTextContent(`2. Greetings ${PENDING_MARK}`);
    // Outra Atividade dá 409; RECARREGAR relê e tira a recusa da primeira.
    refused = false;
    await fireEvent.press(screen.getByTestId('preview-activity-s1-greetings-2'));
    await answerGreetings();
    await fireEvent.press(await screen.findByRole('button', { name: DRAFT_RELOAD_LABEL }));
    await waitFor(() => expect(screen.queryByText(DRAFT_CHANGED_TEXT)).toBeNull());
    await waitFor(() => expect(isCurrent('s1-greetings-2')).toBe(true));
    expect(screen.getByTestId('preview-activity-s1-greetings')).toHaveTextContent('2. Greetings');
    await fireEvent.press(screen.getByTestId('preview-activity-s1-greetings'));
    expect(await player().findByTestId('player-frame')).toBeTruthy();
  });

  it('400 VALIDATION_FAILED: a mensagem no rodapé, sem a faixa', async () => {
    override[`POST ${DRAFT_ATTEMPTS}`] = () => json({ code: 'VALIDATION_FAILED' }, 400);
    await openFromActivity('Escolha s1-greetings');
    await answerGreetings();
    expect(await player().findByText(messageFor('VALIDATION_FAILED'))).toBeTruthy();
    expect(screen.queryByText(DRAFT_CHANGED_TEXT)).toBeNull();
  });

  it('Atividade sem draftRevision na resposta: fica pendente, sem enviar', async () => {
    override[`GET ${DRAFT_PREVIEW}`] = (request) =>
      draftWith(request, (draft) => {
        for (const stage of draft.stages)
          for (const activity of stage.activities)
            if (activity.activityKey === 's1-greetings') delete activity.draftRevision;
      });
    await openFromActivity('Escolha s1-greetings');
    expect(await player().findByText(MISSING_REVISION_PROBLEM.message)).toBeTruthy();
    expect(player().queryByTestId('player-frame')).toBeNull();
    expect(attempts()).toHaveLength(0);
  });

  it('DRAFT_NOT_FOUND: sem TENTAR DE NOVO; VOLTAR À UNIDADE leva à página dela', async () => {
    override[`GET ${DRAFT_PREVIEW}`] = () => json({ code: 'DRAFT_NOT_FOUND' }, 404);
    await openDirect('/painel/previa/rascunho/unit-1');
    expect(await screen.findByText(panelErrorFor('DRAFT_NOT_FOUND'))).toBeTruthy();
    expect(screen.queryByTestId('preview-draft-retry')).toBeNull();
    await fireEvent.press(screen.getByTestId('preview-draft-error-back'));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1'));
  });

  it('erro na primeira leitura: TENTAR DE NOVO relê e abre a prévia', async () => {
    override[`GET ${DRAFT_PREVIEW}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await openDirect('/painel/previa/rascunho/unit-1');
    await fireEvent.press(await screen.findByTestId('preview-draft-retry'));
    delete override[`GET ${DRAFT_PREVIEW}`];
    await fireEvent.press(screen.getByTestId('preview-draft-retry'));
    expect(await screen.findByText(DRAFT_BAND)).toBeTruthy();
  });

  it('403: o papel sem acesso ao rascunho volta à raiz do Painel', async () => {
    override[`GET ${DRAFT_PREVIEW}`] = () => json({ code: 'ACCESS_DENIED' }, 403);
    await openDirect('/painel/previa/rascunho/unit-1');
    // A raiz leva o Criador à primeira área dele, Conteúdo.
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo'));
    expect(screen.queryByText(DRAFT_BAND)).toBeNull();
  });

  it('unitKey fora do formato: volta à lista de Conteúdo, sem ler a prévia', async () => {
    await openDirect('/painel/previa/rascunho/Unit_1');
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo'));
    expect(sent.some((request) => request.path.startsWith('/api/v1/admin/preview/drafts/'))).toBe(false);
  });

  it('pendências da Unidade: a faixa com o link para a página da Unidade', async () => {
    seedMockDraftActivities('stage-empty', []);
    await openFromUnit();
    expect(screen.getByText(UNIT_PROBLEMS_TEXT)).toBeTruthy();
    await fireEvent.press(button(OPEN_UNIT_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1'));
  });

  it('sem pendência na Unidade: sem a faixa', async () => {
    await openFromUnit();
    expect(screen.queryByText(UNIT_PROBLEMS_TEXT)).toBeNull();
  });

  it('imagem remota: a opção com imagem enviada mostra a URL do `media`; sem URL, o alt', async () => {
    addMockDraftMedia('unit-1', 'image-sent-0001', {
      kind: 'image',
      source: 'remote',
      url: MOCK_REMOTE_MEDIA_URL,
      alt: 'Sent',
    });
    const choice = mockDraftChoice();
    const options = (choice.items as Record<string, unknown>[])[0]!.options as Record<string, unknown>[];
    options[0] = { optionKey: 'same-class', mediaKey: 'image-sent-0001', alt: 'A classroom.' };
    options[2] = { optionKey: 'same-country', mediaKey: 'image-missing-0002', alt: 'A map.' };
    seedMockDraftActivities('stage-1', [{ ...choice, activityKey: 's1-greetings', type: 'choice' }]);
    await openFromActivity('Escolha s1-greetings');
    const remote = await player().findByTestId('choice-s1-vocab-mode-roommates-A-image-remote', {
      includeHiddenElements: true,
    });
    expect(remote.props.source).toEqual({ uri: MOCK_REMOTE_MEDIA_URL });
    expect(player().getByTestId('choice-s1-vocab-mode-roommates-C-image-missing')).toHaveTextContent('A map.');
  });

  it('editor desligado: a rota direta volta ao Painel', async () => {
    forceMockDraftsDisabled(true);
    await openApp('/painel/entrar');
    await signIn();
    await screen.findByText(PREVIEW_BAND);
    await act(async () => {
      const { router } = jest.requireActual<typeof import('expo-router')>('expo-router');
      router.push('/painel/previa/rascunho/unit-1');
    });
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    expect(screen.queryByText(DRAFT_BAND)).toBeNull();
  });

  it('nada gravado: percorrer com pendência, erro, Ver resposta e Swipe não chama rota do Visitante nem do Aluno', async () => {
    await openFromUnit();
    await fireEvent.press(await player().findByText(NEXT_ACTIVITY_LABEL));
    await waitFor(() => expect(isCurrent('s1-greetings')).toBe(true));
    await answerGreetings('People who are in the same class.');
    await fireEvent.press(await player().findByText('SEE ANSWER'));
    await fireEvent.press(await player().findByText('CONTINUE'));
    await waitFor(() => expect(isCurrent('s2-places')).toBe(true));
    await fireEvent.press(screen.getByTestId('preview-activity-s3-swipe'));
    await waitFor(() => expect(isCurrent('s3-swipe')).toBe(true));
    await fireEvent.press(screen.getByTestId('swipe-like'));
    for (let card = 0; card < 3; card += 1) await fireEvent.press(screen.getByTestId('swipe-dislike'));
    await fireEvent.press(await player().findByRole('button', { name: 'CONTINUE' }));
    await waitFor(() => expect(isCurrent('s3-compare')).toBe(true));

    expect(attempts().length).toBe(2);
    const outside = sent.filter((request) => request.path.includes('/visitor/') || request.path.includes('/students/'));
    expect(outside).toEqual([]);
    expect(sent.filter((request) => request.method === 'PUT')).toEqual([]);
    expect(await visitorStore.variables()).toEqual({});
    expect(await visitorStore.progress()).toEqual([]);
    expect(await visitorStore.receipts()).toEqual([]);
    expect(client.getQueryData(STUDENT_QUERY_KEY) ?? null).toBeNull();
    await act(async () => {});
  });
});

describe('Prévia do rascunho: funções puras (8.8)', () => {
  it('problemPointerInActivity: tira o /activities/<i> do arquivo do Estágio', () => {
    expect(problemPointerInActivity('/activities/1/items/0/justification')).toBe('/items/0/justification');
    expect(problemPointerInActivity('/activities/3')).toBe('');
    expect(problemPointerInActivity('/activitiesX/3')).toBe('/activitiesX/3');
  });
});
