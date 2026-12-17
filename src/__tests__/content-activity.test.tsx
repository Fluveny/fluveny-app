// Matriz da 8.4b no App: o formulário de Atividade do Painel web, guiado pelo
// schema (`GET /admin/content/schema`, o fixture do mock): abrir a Escolha,
// formas de pronome, placeholder fora da gramática, ADICIONAR com chaves novas,
// campo escondido pelo `visibleWhen`, SALVAR (revisão, 409, 422), pendência que
// leva ao campo, alteração não salva, Tipo sem formulário, ida e volta, e o
// registro de componentes × `editor-widgets.json`. Uma linha por teste. Desde a
// 8.5b, no fim, os Tipos ricos e a ida e volta dos 14 Tipos.
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
/* eslint-disable import/no-duplicates */
import PanelRoot from '../../app/(panel)/painel.web';
import Conteudo from '../../app/(panel)/painel/conteudo.web';
import ConteudoUnit from '../../app/(panel)/painel/conteudo/[unitKey].web';
import ConteudoActivityStub from '../../app/(panel)/painel/conteudo/[unitKey]/[activityKey]';
import ConteudoActivity from '../../app/(panel)/painel/conteudo/[unitKey]/[activityKey].web';
/* eslint-enable import/no-duplicates */
import PanelSignIn from '../../app/(panel)/painel/entrar.web';
import Previa from '../../app/(panel)/painel/previa.web';
import PreviaRascunho from '../../app/(panel)/painel/previa/rascunho/[unitKey].web';
import Root from '../../app/(public)/app';
import editorWidgets from '../api/editor-widgets.json';
import { mockResponse } from '../api/mocks/handlers';
import editorSchema from '../api/mocks/editor-schema.json';
import {
  forceMockMediaStorage,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_STAFF_PASSWORD,
  mockDraftActivityJson,
  mockDraftChoice,
  mockDraftGaps,
  mockDraftSwipe,
  mockRoutes,
  queueMockDraftKeys,
  resetMockStudents,
  seedMockDraftActivities,
  touchMockDraft,
  touchMockDraftActivity,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { forgetCachedSession } from '../auth/session';
import { captureError, captureWarning } from '../observability/sentry';
import unit1Activities from '../staff/editor/__tests__/fixtures/unit-1-activities.json';
import { editorFocus, focusField } from '../staff/editor/ActivityForm';
import { fieldTestId } from '../staff/editor/context';
import {
  placeholderError,
  PRONOUN_EMPTY,
  PRONOUNS_LABEL,
  SINGLE_FORM_CONFIRM,
  SINGLE_FORM_LABEL,
} from '../staff/editor/fields/ContentText';
import { INTEGER_INVALID, integerBelow } from '../staff/editor/fields/Integer';
import { missingKeyLabel } from '../staff/editor/fields/KeyRef';
import { ADD_LABEL, ITEM_REMOVE_LABEL, ITEM_UP_LABEL } from '../staff/editor/fields/ListField';
import {
  MEDIA_ALT_TOO_LONG,
  MEDIA_CONFLICT,
  MEDIA_EMPTY,
  MEDIA_RELOAD_FAILED,
  MEDIA_RELOAD_LABEL,
  MEDIA_SEND_LABEL,
  mediaUploaded,
} from '../staff/editor/fields/Media';
import {
  SHAPE_SWITCH_CANCEL,
  SHAPE_SWITCH_CONFIRM,
  SHAPE_SWITCH_TITLE,
  shapePointer,
  shapeSwitchBody,
} from '../staff/editor/fields/ObjectField';
import { booleanInvalid } from '../staff/editor/fields/BooleanField';
import { EMOJI_EMPTY } from '../staff/editor/fields/Emoji';
import { SWIPE_ITEMS_EMPTY, swipeItemMissing, swipeItemUsed } from '../staff/editor/fields/SwipeItemRef';
import {
  VARIABLE_NAME_DUPLICATE,
  VARIABLE_NAME_INVALID,
  VARIABLE_NAME_NOT_TEXT,
  VARIABLE_NAME_NOTE,
  variableNameTooLong,
} from '../staff/editor/fields/VariableName';
import {
  activityNode,
  childPointer,
  exclusiveGroups,
  isObject,
  isObjectWidget,
  itemNodeOf,
  keyPrefix,
  presentShape,
  propertiesOf,
  widgetOf,
  type SchemaFiles,
  type SchemaNode,
} from '../staff/editor/schema';
import { forgetAnnotationWarnings } from '../staff/editor/tolerance';
import { DEDUCED_FIELDS, EDITOR_WIDGETS } from '../staff/editor/widgets';
import { PANEL_ERRORS, panelErrorFor } from '../staff/errors';
import { forgetLoadedScreens, screensImport } from '../staff/lazy';
import { historyGuard, unloadGuard } from '../staff/leaveGuard';
import {
  ACTIVITY_CONFLICT_TEXT,
  BACK_TO_UNIT_LABEL,
  READ_ONLY_NOTICE,
  RELOAD_FAILED,
  SAVE_INVALID,
  SAVED_TEXT,
  SCHEMA_FAILED,
  swipeItemsOf,
} from '../staff/PanelContentActivity';
import { SAVE_LABEL } from '../staff/PanelContentDrafts';
import { NO_PROBLEMS, OPEN_ACTIVITY_LABEL, problemsCount, RELOAD_LABEL } from '../staff/PanelContentUnit';
import { SIGN_OUT_LABEL, UNSAVED_LEAVE_LABEL, UNSAVED_STAY_LABEL, UNSAVED_TITLE } from '../staff/PanelShell';
import { EMAIL_FIELD, PANEL_SIGN_IN_TITLE, PASSWORD_FIELD, SIGN_IN_LABEL } from '../staff/PanelSignIn';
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
const SCHEMA_GET = 'GET /api/v1/admin/content/schema';
const SAVE_PATH = (activityKey: string) => `/api/v1/admin/content/drafts/unit-1/activities/${activityKey}`;
const KEYS_PATH = '/api/v1/admin/content/drafts/unit-1/keys';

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
  sent.filter((request) => request.method === method && request.path === path);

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
const disabled = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.disabled === true;
const field = (testID: string) => screen.getByTestId(testID);

async function signIn() {
  await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
  await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), CREATOR);
  await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), MOCK_STAFF_PASSWORD);
  await fireEvent.press(button(SIGN_IN_LABEL));
}

/** Entra, abre a unit-1 e a Atividade pela linha da árvore. */
async function openActivity(activityName: string) {
  await openApp('/painel/entrar');
  await signIn();
  await screen.findByTestId('content-drafts-table');
  await fireEvent.press(button('ABRIR First day of University!'));
  await screen.findByTestId('content-unit');
  await fireEvent.press(screen.getByRole('link', { name: `${OPEN_ACTIVITY_LABEL} ${activityName}` }));
  await screen.findByTestId('content-activity');
}

const DRAFT_GET = 'GET /api/v1/admin/content/drafts/unit-1';

/** O rascunho da unit-1 do mock, mudado por `mutate` antes de chegar ao App. */
function draftWith(
  mutate: (draft: {
    media: Record<string, unknown>;
    catalog: Record<string, unknown>;
    stages: { activities: { activity: Record<string, unknown> }[] }[];
  }) => void,
) {
  override[DRAFT_GET] = async () => {
    const url = 'https://api.exemplo.test/api/v1/admin/content/drafts/unit-1';
    const response = await mockResponse(
      routes['/api/v1/admin/content/drafts/{unitKey}']!.get!,
      new Request(url),
      200,
      false,
    );
    const body = await response.json();
    mutate(body.data);
    return json(body);
  };
}

/** A primeira opção do primeiro item da Escolha no rascunho do mock. */
const firstOption = (draft: { stages: { activities: { activity: Record<string, unknown> }[] }[] }) =>
  (
    (draft.stages[0]!.activities[1]!.activity.items as Record<string, unknown>[])[0]!.options as Record<
      string,
      unknown
    >[]
  )[0]!;

/** SALVAR e espera a resposta. */
async function save() {
  await fireEvent.press(button(SAVE_LABEL));
  await waitFor(() => expect(button(SAVE_LABEL).props.accessibilityState?.busy).not.toBe(true));
}

/** O corpo do último PUT da Atividade. */
const lastSave = (activityKey: string) =>
  requests('PUT', SAVE_PATH(activityKey)).at(-1)?.body as { revision: number; activity: Record<string, unknown> };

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

describe('Formulário de Atividade (8.4)', () => {
  it('critério de aceite: muda a justificativa do 1º item da Escolha e salva; o PUT leva a Atividade igual exceto a justificativa', async () => {
    await openActivity('Escolha s1-greetings');
    expect(screen).toHavePathname('/painel/conteudo/unit-1/s1-greetings');
    await fireEvent.changeText(field('editor-items-0-justification'), 'Roommates live together.');
    await save();
    const body = lastSave('s1-greetings');
    expect(body.revision).toBe(1);
    const expected = mockDraftChoice();
    (expected.items as Record<string, unknown>[])[0]!.justification = 'Roommates live together.';
    expect(body.activity).toEqual(expected);
    expect(mockDraftActivityJson('unit-1', 's1-greetings')).toEqual(expected);
    expect(await screen.findByText(SAVED_TEXT)).toBeTruthy();
    // A revisão sobe: a próxima gravação manda a nova.
    await fireEvent.changeText(field('editor-items-0-justification'), 'Again.');
    await save();
    expect(lastSave('s1-greetings').revision).toBe(2);
  });

  it('abrir a Escolha: os campos na ordem da anotação; o item com pergunta, opções, a opção certa por seletor e a justificativa', async () => {
    await openActivity('Escolha s1-greetings');
    const order = screen
      .queryAllByTestId(/^editor-(variant|title|prompt|items|xp)$/)
      .map((node) => String(node.props.testID));
    expect(order).toEqual(['editor-variant', 'editor-title', 'editor-prompt', 'editor-items', 'editor-xp']);
    expect(screen.queryByTestId('editor-activityKey')).toBeNull();
    expect(screen.queryByTestId('editor-type')).toBeNull();
    expect(field('editor-title').props.value).toBe('Greetings');
    expect(field('editor-xp').props.value).toBe('10');
    expect(field('editor-items-0-question').props.value).toBe('Roommates');
    expect(within(field('editor-items-0-itemKey')).getByText('Chave do item: s1-vocab-mode-roommates')).toBeTruthy();
    const correct = within(field('editor-items-0-correctOptionKey'));
    const chosen = correct.getByTestId('editor-items-0-correctOptionKey-same-space');
    expect(chosen.props.accessibilityState?.selected).toBe(true);
    expect(correct.getByText('People who live in the same space, such as an apartment or a house.')).toBeTruthy();
    // O variant ausente vale vocab: o personalized aparece.
    expect(screen.getByTestId('editor-items-0-personalized')).toBeTruthy();
    // Trocar a opção certa.
    await fireEvent.press(correct.getByTestId('editor-items-0-correctOptionKey-same-class'));
    await save();
    expect((lastSave('s1-greetings').activity.items as Record<string, unknown>[])[0]!.correctOptionKey).toBe(
      'same-class',
    );
  });

  it('schema falha: a mensagem e TENTAR DE NOVO, que abre o formulário', async () => {
    override[SCHEMA_GET] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await openApp('/painel/entrar');
    await signIn();
    await screen.findByTestId('content-drafts-table');
    await act(async () => {
      router.push('/painel/conteudo/unit-1/s1-greetings');
    });
    const failure = await screen.findByTestId('content-activity-schema-error');
    expect(within(failure).getByText(new RegExp(SCHEMA_FAILED))).toBeTruthy();
    delete override[SCHEMA_GET];
    await fireEvent.press(button('TENTAR DE NOVO'));
    expect(await screen.findByTestId('editor-form')).toBeTruthy();
  });

  it('FORMAS DE PRONOME: três campos he/she/they; placeholder fora da gramática é erro no campo; UMA FORMA SÓ volta à string', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.press(button(`${PRONOUNS_LABEL}: Pergunta`));
    for (const form of ['he', 'she', 'they']) {
      expect(field(`editor-items-0-question-${form}`).props.value).toBe('Roommates');
    }
    expect(screen.queryByTestId('editor-items-0-question')).toBeNull();
    await fireEvent.changeText(field('editor-items-0-question-she'), 'Hi {foo} and {name}');
    expect(screen.getByText(placeholderError(['{foo}']))).toBeTruthy();
    expect(disabled('editor-items-0-question-single')).toBe(true);
    await save();
    expect((lastSave('s1-greetings').activity.items as Record<string, unknown>[])[0]!.question).toEqual({
      he: 'Roommates',
      she: 'Hi {foo} and {name}',
      they: 'Roommates',
    });
    await fireEvent.changeText(field('editor-items-0-question-she'), 'Roommates');
    expect(disabled('editor-items-0-question-single')).toBe(false);
    await fireEvent.press(screen.getByTestId('editor-items-0-question-single'));
    await fireEvent.press(
      within(screen.getByTestId('editor-items-0-question-single-dialog')).getByRole('button', {
        name: SINGLE_FORM_CONFIRM,
      }),
    );
    expect(field('editor-items-0-question').props.value).toBe('Roommates');
    expect(screen.queryByRole('button', { name: `${SINGLE_FORM_LABEL}: Pergunta` })).toBeNull();
  });

  it('placeholder fora da gramática num texto simples: o erro aparece no campo antes de salvar', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.changeText(field('editor-title'), 'Hello {avatar.nose}');
    expect(screen.getByText(placeholderError(['{avatar.nose}']))).toBeTruthy();
    expect(requests('PUT', SAVE_PATH('s1-greetings'))).toHaveLength(0);
    await fireEvent.changeText(field('editor-title'), 'Hello {avatar.hair}');
    expect(screen.queryByText(placeholderError(['{avatar.nose}']))).toBeNull();
  });

  it('ADICIONAR opção: a chave nova vem de /keys; com 4 opções, ADICIONAR fica desabilitado; o item novo manda a chave não salva em avoid', async () => {
    await openActivity('Escolha s1-greetings');
    expect(disabled('editor-items-0-options-add')).toBe(true);
    await fireEvent.press(button(`${ITEM_REMOVE_LABEL} Opções 4`));
    expect(disabled('editor-items-0-options-add')).toBe(false);
    await fireEvent.press(button(`${ADD_LABEL} em Opções`));
    await waitFor(() => expect(requests('POST', KEYS_PATH)).toHaveLength(1));
    expect(requests('POST', KEYS_PATH)[0]!.body).toEqual({ prefix: 'option', count: 1 });
    const optionKey = await waitFor(() => {
      const text = within(field('editor-items-0-options-3-optionKey')).getByText(/^Chave da opção: /);
      return String(text.props.children).replace('Chave da opção: ', '');
    });
    expect(optionKey).toMatch(/^option-[a-z0-9]{4}$/);
    await waitFor(() => expect(disabled('editor-items-0-options-add')).toBe(true));
    // Um item novo: a chave da opção ainda não salva vai em avoid.
    await fireEvent.press(button(`${ADD_LABEL} em Itens`));
    await waitFor(() => expect(requests('POST', KEYS_PATH)).toHaveLength(2));
    expect(requests('POST', KEYS_PATH)[1]!.body).toEqual({ prefix: 'item', count: 1, avoid: [optionKey] });
    await waitFor(() => expect(screen.getByTestId('editor-items-1-itemKey')).toBeTruthy());
    const itemKey = String(
      within(field('editor-items-1-itemKey')).getByText(/^Chave do item: /).props.children,
    ).replace('Chave do item: ', '');
    expect(itemKey).not.toBe(optionKey);
    await save();
    const items = lastSave('s1-greetings').activity.items as Record<string, unknown>[];
    expect((items[0]!.options as Record<string, unknown>[])[3]).toEqual({ optionKey });
    expect(items[1]).toEqual({ itemKey });
  });

  it('SUBIR e DESCER trocam os itens de lugar; REMOVER respeita o minItems', async () => {
    await openActivity('Escolha s1-greetings');
    // Um só item, minItems 1: REMOVER desabilitado.
    expect(disabled('editor-items-remove-0')).toBe(true);
    expect(disabled('editor-items-0-options-up-0')).toBe(true);
    await fireEvent.press(screen.getByTestId('editor-items-0-options-down-0'));
    await save();
    const options = (lastSave('s1-greetings').activity.items as Record<string, unknown>[])[0]!.options as {
      optionKey: string;
    }[];
    expect(options.map((option) => option.optionKey)).toEqual(['same-space', 'same-class', 'same-country', 'related']);
  });

  it('Lacunas no modo digitado: o banco some e sai do JSON', async () => {
    await openActivity('Lacunas s1-complete-gaps');
    expect(screen.getByTestId('editor-bank')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('editor-mode-typed'));
    expect(screen.queryByTestId('editor-bank')).toBeNull();
    await save();
    const activity = lastSave('s1-complete-gaps').activity;
    expect(activity.mode).toBe('typed');
    expect('bank' in activity).toBe(false);
  });

  it('campo opcional esvaziado sai do JSON (sem "")', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.changeText(field('editor-prompt'), '');
    await save();
    expect('prompt' in lastSave('s1-greetings').activity).toBe(false);
  });

  it('409 no SALVAR: a faixa de conflito; RECARREGAR relê a Atividade e descarta a alteração', async () => {
    await openActivity('Escolha s1-greetings');
    touchMockDraftActivity('unit-1', 's1-greetings');
    await fireEvent.changeText(field('editor-title'), 'Mine');
    await save();
    expect(await screen.findByText(ACTIVITY_CONFLICT_TEXT)).toBeTruthy();
    expect(lastSave('s1-greetings').revision).toBe(1);
    await fireEvent.press(button(RELOAD_LABEL));
    await waitFor(() => expect(screen.queryByText(ACTIVITY_CONFLICT_TEXT)).toBeNull());
    expect(field('editor-title').props.value).toBe('Greetings');
    await fireEvent.changeText(field('editor-title'), 'Mine');
    await save();
    expect(lastSave('s1-greetings').revision).toBe(2);
    expect(await screen.findByText(SAVED_TEXT)).toBeTruthy();
  });

  it('422 no SALVAR: a mensagem do catálogo, e o formulário fica', async () => {
    await openActivity('Escolha s1-greetings');
    override[`PUT ${SAVE_PATH('s1-greetings')}`] = () => json({ code: 'ACTIVITY_TYPE_CHANGED' }, 422);
    await fireEvent.changeText(field('editor-title'), 'Mine');
    await save();
    expect(await screen.findByText(PANEL_ERRORS.ACTIVITY_TYPE_CHANGED!)).toBeTruthy();
    expect(field('editor-title').props.value).toBe('Mine');
  });

  it('pendência: a resposta troca as pendências, e a do /items/0/justification leva o foco à justificativa do 1º item', async () => {
    const focus = jest.spyOn(editorFocus, 'focus').mockImplementation(() => {});
    await openActivity('Escolha s1-greetings');
    expect(screen.getByTestId('content-activity-problems-count')).toHaveTextContent(NO_PROBLEMS);
    await fireEvent.changeText(field('editor-items-0-justification'), '');
    await save();
    await waitFor(() =>
      expect(screen.getByTestId('content-activity-problems-count')).toHaveTextContent(problemsCount(1)),
    );
    expect('justification' in (lastSave('s1-greetings').activity.items as Record<string, unknown>[])[0]!).toBe(false);
    expect(screen.getByText('Falta a justificativa do item 1.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('content-activity-problem-0'));
    expect(focus).toHaveBeenLastCalledWith(expect.anything(), '/items/0/justification');
  });

  it('pendência com ponteiro sem campo: o foco vai ao topo do formulário', () => {
    const focus = jest.spyOn(editorFocus, 'focus').mockImplementation(() => {});
    const top = { focus: jest.fn() };
    const items = { focus: jest.fn() };
    const fields = new Map([
      ['', top],
      ['/items', items],
    ]);
    expect(focusField(fields, '/nope/3')).toBe('');
    expect(focus).toHaveBeenLastCalledWith(top, '');
    // Sem o campo exato, o mais próximo acima dele.
    expect(focusField(fields, '/items/7/justification')).toBe('/items');
    expect(focusField(new Map(), '/items')).toBeNull();
  });

  it('alteração não salva: clicar na árvore pergunta; CONTINUAR EDITANDO fica; SAIR SEM SALVAR navega', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.changeText(field('editor-title'), 'Mine');
    await fireEvent.press(screen.getByTestId('content-activity-link-s1-whats-your-name'));
    const dialog = await screen.findByTestId('panel-unsaved-dialog');
    expect(within(dialog).getByText(UNSAVED_TITLE)).toBeTruthy();
    await fireEvent.press(within(dialog).getByRole('button', { name: UNSAVED_STAY_LABEL }));
    expect(screen).toHavePathname('/painel/conteudo/unit-1/s1-greetings');
    expect(field('editor-title').props.value).toBe('Mine');
    // A navegação lateral também pergunta.
    await fireEvent.press(screen.getByRole('link', { name: 'Conteúdo' }));
    await fireEvent.press(
      within(await screen.findByTestId('panel-unsaved-dialog')).getByRole('button', { name: UNSAVED_LEAVE_LABEL }),
    );
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo'));
    expect(requests('PUT', SAVE_PATH('s1-greetings'))).toHaveLength(0);
  });

  it('PRÉVIA com alteração não salva pergunta; SAIR SEM SALVAR abre a prévia do rascunho na Atividade', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.changeText(field('editor-title'), 'Mine');
    await fireEvent.press(screen.getByTestId('content-activity-preview'));
    const dialog = await screen.findByTestId('panel-unsaved-dialog');
    expect(screen).toHavePathname('/painel/conteudo/unit-1/s1-greetings');
    await fireEvent.press(within(dialog).getByRole('button', { name: UNSAVED_LEAVE_LABEL }));
    await waitFor(() => expect(screen).toHavePathname('/painel/previa/rascunho/unit-1'));
    expect(requests('PUT', SAVE_PATH('s1-greetings'))).toHaveLength(0);
  });

  it('sem alteração, a árvore e VOLTAR À UNIDADE navegam sem perguntar', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.press(screen.getByTestId('content-activity-link-s1-complete-gaps'));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1/s1-complete-gaps'));
    expect(screen.queryByTestId('panel-unsaved-dialog')).toBeNull();
    await screen.findByTestId('editor-form');
    await fireEvent.press(button(BACK_TO_UNIT_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1'));
  });

  it('fechar a aba com alteração: o beforeunload pede confirmação; depois de salvar, não', async () => {
    const handlers: ((event: { preventDefault(): void; returnValue?: unknown }) => void)[] = [];
    const removed = jest.fn();
    jest.spyOn(unloadGuard, 'listen').mockImplementation((handler) => {
      handlers.push(handler);
      return removed;
    });
    await openActivity('Escolha s1-greetings');
    expect(handlers).toHaveLength(0);
    await fireEvent.changeText(field('editor-title'), 'Mine');
    expect(handlers).toHaveLength(1);
    const event = { preventDefault: jest.fn(), returnValue: undefined as unknown };
    handlers[0]!(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.returnValue).toBe('');
    await save();
    await waitFor(() => expect(removed).toHaveBeenCalled());
  });

  it('Tipo fora de editorTypes (Cartões, com a API sem ele): JSON só leitura com o aviso, sem SALVAR', async () => {
    override[SCHEMA_GET] = () =>
      json({ data: { ...editorSchema, editorTypes: editorSchema.editorTypes.filter((type) => type !== 'cards') } });
    await openActivity('Cartões s2-places');
    expect(screen.getByText(READ_ONLY_NOTICE)).toBeTruthy();
    expect(JSON.parse(String(field('content-activity-json').props.children))).toEqual({
      activityKey: 's2-places',
      type: 'cards',
      title: 'Places on campus',
    });
    expect(screen.queryByRole('button', { name: SAVE_LABEL })).toBeNull();
    expect(screen.queryByTestId('editor-form')).toBeNull();
  });

  it('ida e volta: abrir e salvar sem mudar a Escolha e as Lacunas da unit-1 gera o mesmo JSON', async () => {
    await openActivity('Escolha s1-greetings');
    await save();
    expect(lastSave('s1-greetings').activity).toEqual(mockDraftChoice());
    await fireEvent.press(screen.getByTestId('content-activity-link-s1-complete-gaps'));
    await screen.findByTestId('editor-bank');
    await save();
    expect(lastSave('s1-complete-gaps').activity).toEqual(mockDraftGaps());
  });

  it('Atividade inexistente: a mensagem e VOLTAR À UNIDADE', async () => {
    await openApp('/painel/entrar');
    await signIn();
    await screen.findByTestId('content-drafts-table');
    await act(async () => {
      router.push('/painel/conteudo/unit-1/nao-existe');
    });
    expect(await screen.findByText(PANEL_ERRORS.ACTIVITY_NOT_FOUND!)).toBeTruthy();
    await fireEvent.press(button(BACK_TO_UNIT_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1'));
  });

  it('no Android, a rota volta à casa do App', async () => {
    Platform.OS = 'android';
    await renderRouter(
      { '(public)/app': () => null, '(panel)/painel/conteudo/[unitKey]/[activityKey]': ConteudoActivityStub },
      { initialUrl: '/painel/conteudo/unit-1/s1-greetings' },
    );
    await waitFor(() => expect(screen).toHavePathname('/app'));
  });
});

describe('Formulário de Atividade (8.4), revisão', () => {
  it('salvar, ir a outra Atividade pela árvore e voltar: o valor salvo aparece e o próximo PUT leva a revisão 2', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.changeText(field('editor-title'), 'Hello there');
    await save();
    await fireEvent.press(screen.getByTestId('content-activity-link-s1-complete-gaps'));
    await screen.findByTestId('editor-bank');
    await fireEvent.press(screen.getByTestId('content-activity-link-s1-greetings'));
    await waitFor(() => expect(field('editor-title').props.value).toBe('Hello there'));
    await fireEvent.changeText(field('editor-title'), 'Hello again');
    await save();
    expect(lastSave('s1-greetings').revision).toBe(2);
    expect(await screen.findByText(SAVED_TEXT)).toBeTruthy();
  });

  it('SAIR com alteração não salva pergunta antes; CONTINUAR EDITANDO fica na página', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.changeText(field('editor-title'), 'Mine');
    await fireEvent.press(button(SIGN_OUT_LABEL));
    const dialog = await screen.findByTestId('panel-unsaved-dialog');
    expect(requests('POST', '/api/v1/auth/staff/logout')).toHaveLength(0);
    await fireEvent.press(within(dialog).getByRole('button', { name: UNSAVED_STAY_LABEL }));
    expect(screen).toHavePathname('/painel/conteudo/unit-1/s1-greetings');
    expect(field('editor-title').props.value).toBe('Mine');
  });

  it('voltar do navegador com alteração pergunta; SAIR SEM SALVAR segue pelo histórico', async () => {
    const leaves: ((leave: () => void) => void)[] = [];
    const released = jest.fn();
    jest.spyOn(historyGuard, 'hold').mockImplementation((onLeave) => {
      leaves.push(onLeave);
      return released;
    });
    await openActivity('Escolha s1-greetings');
    expect(leaves).toHaveLength(0);
    await fireEvent.changeText(field('editor-title'), 'Mine');
    expect(leaves).toHaveLength(1);
    const leave = jest.fn();
    await act(async () => leaves[0]!(leave));
    const dialog = await screen.findByTestId('panel-unsaved-dialog');
    expect(leave).not.toHaveBeenCalled();
    await fireEvent.press(within(dialog).getByRole('button', { name: UNSAVED_LEAVE_LABEL }));
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it('inteiro inválido: erro no campo, a página fica com alteração e SALVAR não envia; vazio tira o xp; 20 vai como número', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.changeText(field('editor-xp'), 'dez');
    expect(screen.getByText(INTEGER_INVALID)).toBeTruthy();
    expect(screen.getByTestId('content-activity-dirty')).toBeTruthy();
    await fireEvent.press(button(SAVE_LABEL));
    expect(await screen.findByText(SAVE_INVALID)).toBeTruthy();
    expect(requests('PUT', SAVE_PATH('s1-greetings'))).toHaveLength(0);
    await fireEvent.changeText(field('editor-xp'), '-5');
    expect(screen.getByText(integerBelow(0))).toBeTruthy();
    await fireEvent.press(button(SAVE_LABEL));
    expect(requests('PUT', SAVE_PATH('s1-greetings'))).toHaveLength(0);
    await fireEvent.changeText(field('editor-xp'), '');
    await save();
    expect('xp' in lastSave('s1-greetings').activity).toBe(false);
    await fireEvent.changeText(field('editor-xp'), '20');
    await save();
    expect(lastSave('s1-greetings').activity.xp).toBe(20);
  });

  it('ADICIONAR com /keys falhando ou devolvendo menos chaves: a falha aparece e nada entra', async () => {
    await openActivity('Escolha s1-greetings');
    override[`POST ${KEYS_PATH}`] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await fireEvent.press(button(`${ADD_LABEL} em Itens`));
    expect(await screen.findByTestId('editor-items-failure')).toHaveTextContent(panelErrorFor('INTERNAL_ERROR'));
    expect(screen.queryByTestId('editor-items-item-1')).toBeNull();
    override[`POST ${KEYS_PATH}`] = () => json({ key: 'item-x', keys: [] });
    await fireEvent.press(button(`${ADD_LABEL} em Itens`));
    await waitFor(() => expect(requests('POST', KEYS_PATH)).toHaveLength(2));
    expect(await screen.findByTestId('editor-items-failure')).toBeTruthy();
    expect(screen.queryByTestId('editor-items-item-1')).toBeNull();
    expect(screen.queryByTestId('content-activity-dirty')).toBeNull();
  });

  it('/keys com a Unidade fora do formato: 400 INVALID_ID do mock', async () => {
    await openActivity('Escolha s1-greetings');
    const response = await mockResponse(
      routes['/api/v1/admin/content/drafts/{unitKey}/keys']!.post!,
      new Request('https://api.exemplo.test/api/v1/admin/content/drafts/Unit_1/keys', {
        method: 'POST',
        body: JSON.stringify({ prefix: 'item' }),
        headers: { 'Content-Type': 'application/json' },
      }),
      200,
      false,
    );
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('INVALID_ID');
  });

  it('Mídia com o catálogo vazio: o aviso e nenhuma opção', async () => {
    draftWith((draft) => {
      draft.catalog = {};
    });
    await openActivity('Escolha s1-greetings');
    expect(within(field('editor-items-0-options-0-mediaKey')).getByText(MEDIA_EMPTY)).toBeTruthy();
  });

  it('Mídia com a chave fora do catálogo: fica escolhida, marcada; trocar grava a do catálogo', async () => {
    draftWith((draft) => {
      firstOption(draft).mediaKey = 'gone';
    });
    await openActivity('Escolha s1-greetings');
    const media = within(field('editor-items-0-options-0-mediaKey'));
    expect(media.getByText(missingKeyLabel('gone'))).toBeTruthy();
    expect(media.getByTestId('editor-items-0-options-0-mediaKey-gone').props.accessibilityState?.selected).toBe(true);
    await fireEvent.press(media.getByTestId('editor-items-0-options-0-mediaKey-test-person'));
    await save();
    const options = (lastSave('s1-greetings').activity.items as Record<string, unknown>[])[0]!.options as Record<
      string,
      unknown
    >[];
    expect(options[0]!.mediaKey).toBe('test-person');
  });

  it('opção certa obrigatória: tocar na escolhida não a desfaz', async () => {
    await openActivity('Escolha s1-greetings');
    const chosen = screen.getByTestId('editor-items-0-correctOptionKey-same-space');
    await fireEvent.press(chosen);
    expect(screen.getByTestId('editor-items-0-correctOptionKey-same-space').props.accessibilityState?.selected).toBe(
      true,
    );
    expect(screen.queryByTestId('content-activity-dirty')).toBeNull();
  });

  it('caixa de seleção (Ficha do perfil): marcar grava true; desmarcar tira do JSON', async () => {
    await openActivity('Lacunas s1-complete-gaps');
    const box = screen.getByRole('checkbox', { name: 'Ficha do perfil' });
    expect(box.props.accessibilityState?.checked).toBe(false);
    await fireEvent.press(box);
    await save();
    expect(lastSave('s1-complete-gaps').activity.profile).toBe(true);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Ficha do perfil' }));
    await save();
    expect('profile' in lastSave('s1-complete-gaps').activity).toBe(false);
  });

  it('SUBIR troca com o de cima; REMOVER acima do minItems tira a opção e leva o foco a ADICIONAR', async () => {
    const focus = jest.spyOn(editorFocus, 'focus').mockImplementation(() => {});
    await openActivity('Escolha s1-greetings');
    await fireEvent.press(button(`${ITEM_UP_LABEL} Opções 2`));
    await fireEvent.press(button(`${ITEM_REMOVE_LABEL} Opções 4`));
    await waitFor(() => expect(focus).toHaveBeenLastCalledWith(expect.anything(), '/items/0/options'));
    await save();
    const options = (lastSave('s1-greetings').activity.items as Record<string, unknown>[])[0]!.options as {
      optionKey: string;
    }[];
    expect(options.map((option) => option.optionKey)).toEqual(['same-space', 'same-class', 'same-country']);
  });

  it('formas de pronome: a forma vazia é erro no campo; as três vazias tiram o campo do JSON', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.press(button(`${PRONOUNS_LABEL}: Título`));
    await fireEvent.changeText(field('editor-title-she'), '');
    expect(screen.getByText(PRONOUN_EMPTY)).toBeTruthy();
    await fireEvent.changeText(field('editor-title-he'), '');
    await fireEvent.changeText(field('editor-title-they'), '');
    await save();
    expect('title' in lastSave('s1-greetings').activity).toBe(false);
  });

  it('pendência: o leitor de tela ouve o rótulo do campo, não o ponteiro', async () => {
    await openActivity('Escolha s1-greetings');
    await fireEvent.changeText(field('editor-items-0-justification'), '');
    await save();
    const link = await screen.findByTestId('content-activity-problem-0');
    expect(link.props.accessibilityLabel).toBe(
      'Falta a justificativa do item 1. Ir para o campo Itens 1 › Justificativa.',
    );
  });

  it('SALVAR com 404 ACTIVITY_NOT_FOUND relê a Unidade', async () => {
    await openActivity('Escolha s1-greetings');
    override[`PUT ${SAVE_PATH('s1-greetings')}`] = () => json({ code: 'ACTIVITY_NOT_FOUND' }, 404);
    const reads = requests('GET', '/api/v1/admin/content/drafts/unit-1').length;
    await fireEvent.changeText(field('editor-title'), 'Mine');
    await save();
    expect(await screen.findByText(PANEL_ERRORS.ACTIVITY_NOT_FOUND!)).toBeTruthy();
    await waitFor(() => expect(requests('GET', '/api/v1/admin/content/drafts/unit-1').length).toBeGreaterThan(reads));
  });

  it('RECARREGAR que falha: a faixa fica e a falha aparece', async () => {
    await openActivity('Escolha s1-greetings');
    touchMockDraftActivity('unit-1', 's1-greetings');
    await fireEvent.changeText(field('editor-title'), 'Mine');
    await save();
    await screen.findByText(ACTIVITY_CONFLICT_TEXT);
    override[DRAFT_GET] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await fireEvent.press(button(RELOAD_LABEL));
    expect(await screen.findByTestId('content-activity-reload-failure')).toHaveTextContent(RELOAD_FAILED, {
      exact: false,
    });
    expect(screen.getByText(ACTIVITY_CONFLICT_TEXT)).toBeTruthy();
  });

  it('schema com $ref que não resolve: o JSON só leitura e a falha do schema, sem SALVAR', async () => {
    const broken = structuredClone(editorSchema) as { files: Record<string, Record<string, unknown>> };
    const choice = broken.files['activities/choice.schema.json']!;
    (choice.properties as Record<string, unknown>).title = { $ref: '../nao-existe.schema.json' };
    override[SCHEMA_GET] = () => json({ data: broken });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await openActivity('Escolha s1-greetings');
    expect(await screen.findByTestId('content-activity-schema-broken')).toHaveTextContent(SCHEMA_FAILED);
    expect(screen.getByTestId('content-activity-json')).toBeTruthy();
    expect(screen.queryByRole('button', { name: SAVE_LABEL })).toBeNull();
  });
});

describe('Registro de componentes (8.4)', () => {
  it('uma entrada por widget da API (editor-widgets.json do sha do contrato), nem mais nem menos', () => {
    expect(Object.keys(EDITOR_WIDGETS).sort()).toEqual([...editorWidgets].sort());
    expect(editorSchema.widgets).toEqual(editorWidgets);
    for (const deduced of Object.keys(DEDUCED_FIELDS)) expect(editorWidgets).not.toContain(deduced);
  });

  it('todo widget e itemWidget das anotações do schema tem componente', () => {
    const used = new Set<string>();
    const walk = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (isObject(value)) {
        const annotation = value['x-fluveny-editor'];
        if (isObject(annotation)) {
          for (const name of ['widget', 'itemWidget']) {
            if (typeof annotation[name] === 'string') used.add(annotation[name] as string);
          }
        }
        Object.values(value).forEach(walk);
      }
    };
    walk((editorSchema as { files: SchemaFiles }).files);
    expect(used.size).toBeGreaterThan(0);
    for (const widget of used) expect(Object.keys(EDITOR_WIDGETS)).toContain(widget);
  });
});

// 8.5b: os Tipos ricos (Avatar, Swipe, Leitura, Cartões, Venn) no formulário,
// os quatro `widget` novos, o `visibleWhen` de presença, a forma exclusiva da
// Leitura, a tolerância a anotação desconhecida e a ida e volta dos 14 Tipos
// com as Atividades reais da unit-1 (`fixtures/unit-1-activities.json`).
type FixtureActivity = Record<string, unknown> & { activityKey: string; type: string };
const FIXTURE = (unit1Activities as { activities: FixtureActivity[] }).activities;
/** As Leituras em cartazes e em verbetes (as fixtures da API no mesmo sha), além da de texto corrido. */
const READING_SHAPES = (unit1Activities as { readingShapes: FixtureActivity[] }).readingShapes;
const fixtureOf = (type: string) => FIXTURE.find((activity) => activity.type === type)!;
const schemaFiles = editorSchema.files as SchemaFiles;

/** Põe as Atividades no rascunho do mock, entra e abre a do `activityKey` pela URL. */
async function openSeeded(activityKey: string, activities: FixtureActivity[] = FIXTURE) {
  seedMockDraftActivities('stage-fixture', activities);
  await openApp('/painel/entrar');
  await signIn();
  await screen.findByTestId('content-drafts-table');
  await goTo(activityKey);
}

/** Troca a página para a Atividade (o `replace` da árvore) e espera o formulário dela. */
async function goTo(activityKey: string) {
  await act(async () => {
    router.replace(`/painel/conteudo/unit-1/${activityKey}`);
  });
  await waitFor(() => expect(screen).toHavePathname(`/painel/conteudo/unit-1/${activityKey}`));
  await screen.findByTestId('editor-form');
  await waitFor(() => expect(screen.getByTestId('content-activity-title')).toBeTruthy());
}

/**
 * As chaves geradas da Atividade por prefixo, na ordem em que o formulário as pede ao ADICIONAR: por
 * item, as `generatedKey` dele agrupadas por prefixo na ordem da primeira ocorrência (como o
 * `newItem`), depois as dos itens de dentro.
 */
function keysByPrefix(node: SchemaNode, value: unknown, into: Record<string, string[]> = {}): Record<string, string[]> {
  const widget = widgetOf(node);
  if (widget === 'list' && Array.isArray(value)) {
    const item = itemNodeOf(schemaFiles, node);
    for (const entry of value) {
      if (isObject(entry) && isObjectWidget(widgetOf(item))) {
        for (const property of propertiesOf(schemaFiles, item)) {
          if (widgetOf(property.node) !== 'generatedKey') continue;
          (into[keyPrefix(property.name)] ??= []).push(entry[property.name] as string);
        }
      }
      keysByPrefix(item, entry, into);
    }
  } else if (isObjectWidget(widget) && isObject(value) && !node.text) {
    for (const property of propertiesOf(schemaFiles, node)) keysByPrefix(property.node, value[property.name], into);
  }
  return into;
}

/** Preenche pelo formulário o valor da fixture, campo a campo, como o Criador faria. */
async function fill(node: SchemaNode, value: unknown, pointer: string, required: boolean): Promise<void> {
  if (value === undefined) return;
  const id = fieldTestId(pointer);
  const widget = widgetOf(node);
  if (node.text && isObject(value)) {
    await fireEvent.press(field(`${id}-pronouns`));
    for (const form of ['he', 'she', 'they']) await fireEvent.changeText(field(`${id}-${form}`), String(value[form]));
    return;
  }
  switch (widget) {
    case 'hidden':
    case 'generatedKey':
      return;
    case 'integer':
      await fireEvent.changeText(field(id), String(value));
      return;
    case 'enum':
    case 'keyRef':
    case 'swipeItemRef':
    case 'media':
      await fireEvent.press(field(`${id}-${String(value)}`));
      return;
    case 'boolean':
      if (required) await fireEvent.press(field(`${id}-${String(value)}`));
      else if (value === true) await fireEvent.press(field(id));
      // O booleano opcional desmarcado sai do JSON: o formulário não monta um `false` gravado.
      else throw new Error(`fixture com false opcional em ${pointer}: o formulário não o monta`);
      return;
    case 'list': {
      const item = itemNodeOf(schemaFiles, node);
      const entries = value as unknown[];
      for (let index = 0; index < entries.length; index += 1) {
        await fireEvent.press(field(`${id}-add`));
        const itemPointer = childPointer(pointer, index);
        await screen.findByTestId(fieldTestId(itemPointer));
        await fill(item, entries[index], itemPointer, true);
      }
      return;
    }
    case 'object':
    case 'exclusiveGroup': {
      const groups = exclusiveGroups(schemaFiles, node);
      for (const [index, group] of groups.entries()) {
        const shape = presentShape(group, value);
        if (shape) await fireEvent.press(field(`${fieldTestId(shapePointer(pointer, index))}-${shape}`));
      }
      for (const property of propertiesOf(schemaFiles, node)) {
        await fill(
          property.node,
          (value as Record<string, unknown>)[property.name],
          childPointer(pointer, property.name),
          property.required,
        );
      }
      return;
    }
    default:
      await fireEvent.changeText(field(id), String(value));
  }
}

describe('Tipos ricos (8.5)', () => {
  beforeEach(() => {
    forgetAnnotationWarnings();
    (captureError as jest.Mock).mockClear();
    (captureWarning as jest.Mock).mockClear();
  });

  it('a fixture tem uma Atividade de cada um dos 14 Tipos do editor', () => {
    expect(FIXTURE.map((activity) => activity.type).sort()).toEqual([...editorSchema.editorTypes].sort());
    expect(editorSchema.editorTypes).toHaveLength(14);
  });

  it('critério de aceite: abrir e salvar sem mudar cada um dos 14 Tipos da fixture (e as Leituras em cartazes e verbetes) gera o mesmo JSON', async () => {
    const all = [...FIXTURE, ...READING_SHAPES];
    await openSeeded(all[0]!.activityKey, all);
    for (const activity of all) {
      if (activity !== all[0]) await goTo(activity.activityKey);
      await save();
      expect([activity.type, lastSave(activity.activityKey)?.activity]).toEqual([activity.type, activity]);
    }
    expect(captureError).not.toHaveBeenCalled();
    expect(captureWarning).not.toHaveBeenCalled();
  }, 60000);

  it.each([
    ...['avatar', 'swipe', 'reading', 'cards', 'venn'].map((type) => [type, fixtureOf(type)] as const),
    ['reading em cartazes', READING_SHAPES[0]!] as const,
    ['reading em verbetes', READING_SHAPES[1]!] as const,
  ])(
    'critério de aceite: montar %s pelo formulário a partir da Atividade vazia gera o JSON da fixture',
    async (_name, expected) => {
      const { type } = expected;
      const root = activityNode(schemaFiles, type);
      queueMockDraftKeys(keysByPrefix(root, expected));
      await openSeeded(expected.activityKey, [{ activityKey: expected.activityKey, type }]);
      await fill(root, expected, '', true);
      await save();
      expect(lastSave(expected.activityKey).activity).toEqual(expected);
    },
    60000,
  );

  it('Leitura de texto corrido: forma "Texto corrido" e a assinatura; trocar para Cartazes pede confirmação e tira paragraphs e signature', async () => {
    await openSeeded('s2-around-campus');
    expect(field('editor-@shape-paragraphs').props.accessibilityState?.selected).toBe(true);
    expect(within(field('editor-@shape')).getByText('Texto corrido')).toBeTruthy();
    expect(field('editor-signature')).toBeTruthy();
    expect(screen.queryByTestId('editor-posters')).toBeNull();
    expect(screen.queryByTestId('editor-entries')).toBeNull();
    // Cancelar não muda nada.
    await fireEvent.press(field('editor-@shape-posters'));
    const dialog = await screen.findByTestId('editor-@shape-dialog');
    expect(within(dialog).getByText(SHAPE_SWITCH_TITLE)).toBeTruthy();
    expect(within(dialog).getByText(shapeSwitchBody('Cartazes', 'Parágrafos'))).toBeTruthy();
    await fireEvent.press(within(dialog).getByRole('button', { name: SHAPE_SWITCH_CANCEL }));
    expect(field('editor-signature')).toBeTruthy();
    expect(screen.queryByTestId('content-activity-dirty')).toBeNull();
    // Aceitar troca a forma e tira as outras listas e a assinatura.
    await fireEvent.press(field('editor-@shape-posters'));
    await fireEvent.press(
      within(await screen.findByTestId('editor-@shape-dialog')).getByRole('button', { name: SHAPE_SWITCH_CONFIRM }),
    );
    await waitFor(() => expect(screen.queryByTestId('editor-paragraphs')).toBeNull());
    expect(screen.queryByTestId('editor-signature')).toBeNull();
    expect(field('editor-posters')).toBeTruthy();
    expect(field('editor-@shape-posters').props.accessibilityState?.selected).toBe(true);
    await save();
    const sentActivity = lastSave('s2-around-campus').activity;
    expect(sentActivity).toEqual({ activityKey: 's2-around-campus', type: 'reading', title: 'Around campus' });
  });

  it('Leitura vazia: escolher a forma sem conteúdo não pergunta nem muda o JSON; a assinatura só aparece com parágrafos', async () => {
    await openSeeded('s9-reading', [{ activityKey: 's9-reading', type: 'reading' }]);
    expect(screen.queryByTestId('editor-paragraphs')).toBeNull();
    await fireEvent.press(field('editor-@shape-paragraphs'));
    expect(screen.queryByTestId('editor-@shape-dialog')).toBeNull();
    expect(field('editor-paragraphs')).toBeTruthy();
    expect(screen.queryByTestId('editor-signature')).toBeNull();
    expect(screen.queryByTestId('content-activity-dirty')).toBeNull();
    await fireEvent.press(field('editor-@shape-entries'));
    expect(screen.queryByTestId('editor-@shape-dialog')).toBeNull();
    expect(field('editor-entries')).toBeTruthy();
    await fireEvent.press(field('editor-@shape-paragraphs'));
    await fireEvent.press(field('editor-paragraphs-add'));
    await fireEvent.changeText(await screen.findByTestId('editor-paragraphs-0'), 'Hello.');
    expect(field('editor-signature')).toBeTruthy();
  });

  it('whenLikes da Escolha personalizada: o seletor com os itens do Swipe do rascunho; chave ausente fica escolhida como "item não encontrado"', async () => {
    draftWith((draft) => {
      const item = (draft.stages[0]!.activities[1]!.activity.items as Record<string, unknown>[])[0]!;
      item.personalized = [
        { whenLikes: 'tea', correctOptionKey: 'same-class' },
        { whenLikes: 'chocolate', correctOptionKey: 'same-space' },
      ];
    });
    await openActivity('Escolha s1-greetings');
    const first = within(field('editor-items-0-personalized-0-whenLikes'));
    for (const item of ['coffee', 'tea', 'cake', 'sandwich']) expect(first.getByText(item)).toBeTruthy();
    expect(field('editor-items-0-personalized-0-whenLikes-tea').props.accessibilityState?.selected).toBe(true);
    const missing = field('editor-items-0-personalized-1-whenLikes-chocolate');
    expect(missing.props.accessibilityState?.selected).toBe(true);
    expect(
      within(field('editor-items-0-personalized-1-whenLikes')).getByText(swipeItemMissing('chocolate')),
    ).toBeTruthy();
    await fireEvent.press(field('editor-items-0-personalized-1-whenLikes-cake'));
    await save();
    const personalized = (lastSave('s1-greetings').activity.items as Record<string, unknown>[])[0]!.personalized;
    expect(personalized).toEqual([
      { whenLikes: 'tea', correctOptionKey: 'same-class' },
      { whenLikes: 'cake', correctOptionKey: 'same-space' },
    ]);
  });

  it('swipeItemRef sem Swipe no rascunho: o aviso, e o valor gravado continua escolhido', async () => {
    draftWith((draft) => {
      for (const stage of draft.stages) {
        stage.activities = stage.activities.filter((activity) => activity.activity.type !== 'swipe');
        for (const activity of stage.activities) {
          if (activity.activity.type === 'venn')
            delete (activity.activity.items as Record<string, unknown>[])[1]!.swipeItemKey;
        }
      }
    });
    await openActivity('Diagrama de Venn s3-compare');
    expect(field('editor-items-0-swipeItemKey-coffee').props.accessibilityState?.selected).toBe(true);
    expect(within(field('editor-items-0-swipeItemKey')).getByText(swipeItemMissing('coffee'))).toBeTruthy();
    // O aviso fica à vista também no item com valor gravado (órfão).
    expect(field('editor-items-0-swipeItemKey-note')).toHaveTextContent(SWIPE_ITEMS_EMPTY);
    expect(field('editor-items-1-swipeItemKey-note')).toHaveTextContent(SWIPE_ITEMS_EMPTY);
  });

  it('Swipe com itemKey "Coffee": erro inline do pattern, e SALVAR ainda envia', async () => {
    await openActivity('Swipe s3-swipe');
    expect(screen.queryByText(VARIABLE_NAME_INVALID)).toBeNull();
    expect(field('editor-items-0-itemKey').props.accessibilityHint).toContain(VARIABLE_NAME_NOTE);
    await fireEvent.changeText(field('editor-items-0-itemKey'), 'Coffee');
    expect(screen.getByText(VARIABLE_NAME_INVALID)).toBeTruthy();
    await save();
    const items = lastSave('s3-swipe').activity.items as Record<string, unknown>[];
    expect(items[0]!.itemKey).toBe('Coffee');
    expect(lastSave('s3-swipe').activity).toEqual({
      ...mockDraftSwipe(),
      items: (mockDraftSwipe().items as Record<string, unknown>[]).map((item, index) =>
        index === 0 ? { ...item, itemKey: 'Coffee' } : item,
      ),
    });
  });

  it('Venn: o alexLikes obrigatório é Sim/Não e grava false; os itens do Swipe no seletor', async () => {
    await openActivity('Diagrama de Venn s3-compare');
    expect(field('editor-items-1-alexLikes-false').props.accessibilityState?.selected).toBe(true);
    await fireEvent.press(field('editor-items-1-alexLikes-true'));
    await fireEvent.press(field('editor-items-0-alexLikes-false'));
    await save();
    const items = lastSave('s3-compare').activity.items as Record<string, unknown>[];
    expect(items.map((item) => item.alexLikes)).toEqual([false, true, true, false]);
  });

  it('Cartões: o ícone é texto curto, sem FORMAS DE PRONOME', async () => {
    await openSeeded('s1-greetings-cards');
    const emoji = field('editor-blocks-0-emoji');
    expect(emoji.props.value).toBe('👋');
    expect(screen.queryByTestId('editor-blocks-0-emoji-pronouns')).toBeNull();
    expect(field('editor-blocks-0-title-pronouns')).toBeTruthy();
  });

  it('widget novo ("futuro") no schema: o campo pela dedução e um aviso só no Sentry', async () => {
    const files = structuredClone(editorSchema.files) as Record<string, Record<string, unknown>>;
    const choice = files['activities/choice.schema.json']!;
    const xp = (choice.properties as Record<string, Record<string, unknown>>).xp!;
    xp['x-fluveny-editor'] = { ...(xp['x-fluveny-editor'] as object), widget: 'futuro' };
    override[SCHEMA_GET] = () => json({ data: { ...editorSchema, files } });
    await openActivity('Escolha s1-greetings');
    expect(field('editor-xp').props.value).toBe('10');
    await fireEvent.changeText(field('editor-xp'), '15');
    await save();
    expect(lastSave('s1-greetings').activity.xp).toBe(15);
    const warnings = (captureWarning as jest.Mock).mock.calls.filter(([message]) => String(message).includes('futuro'));
    expect(warnings).toHaveLength(1);
  });

  it('visibleWhen de forma desconhecida conta como visível, com um aviso só no Sentry', async () => {
    const files = structuredClone(editorSchema.files) as Record<string, Record<string, unknown>>;
    const gaps = files['activities/gaps.schema.json']!;
    const bank = (gaps.properties as Record<string, Record<string, unknown>>).bank!;
    bank['x-fluveny-editor'] = {
      ...(bank['x-fluveny-editor'] as object),
      visibleWhen: { field: 'mode', equals: 'bank' },
    };
    override[SCHEMA_GET] = () => json({ data: { ...editorSchema, files } });
    await openActivity('Lacunas s1-complete-gaps');
    await fireEvent.press(field('editor-mode-typed'));
    expect(field('editor-bank')).toBeTruthy();
    await save();
    expect(lastSave('s1-complete-gaps').activity.bank).toEqual(mockDraftGaps().bank);
    const warnings = (captureWarning as jest.Mock).mock.calls.filter(([message]) =>
      String(message).includes('visibleWhen'),
    );
    expect(warnings).toHaveLength(1);
  });

  it('pendência em /paragraphs numa Leitura sem forma escolhida leva o foco à escolha da forma', async () => {
    const focus = jest.spyOn(editorFocus, 'focus').mockImplementation(() => {});
    seedMockDraftActivities('stage-fixture', [{ activityKey: 's9-reading', type: 'reading', title: 'Reading' }]);
    const base = DRAFT_GET;
    const original = override[base];
    override[base] = async (url, init) => {
      const response = original
        ? await original(url, init)
        : await mockResponse(routes['/api/v1/admin/content/drafts/{unitKey}']!.get!, new Request(url), 200, false);
      const body = await response.json();
      body.data.problems.push({
        file: 'units/unit-1/stages/stage-fixture.json',
        pointer: '/activities/0/paragraphs',
        key: 's9-reading',
        rule: 'READING_SHAPE_MISMATCH',
        message: 'A Leitura precisa de uma forma.',
      });
      return json(body);
    };
    await openApp('/painel/entrar');
    await signIn();
    await screen.findByTestId('content-drafts-table');
    await goTo('s9-reading');
    await fireEvent.press(await screen.findByTestId('content-activity-problem-0'));
    expect(focus).toHaveBeenLastCalledWith(expect.anything(), '/paragraphs');
  });

  it('swipeItemsOf: o label em texto simples (formas de pronome achatadas), sem repetir a chave, na ordem do rascunho', () => {
    const swipe = (activityKey: string, items: unknown[]) => ({
      activityKey,
      type: 'swipe',
      activity: { activityKey, type: 'swipe', items },
      revision: 1,
      updatedBy: 'import',
      updatedAt: '2026-12-17T12:00:00Z',
    });
    const draft = {
      stages: [
        { stageKey: 'a', activities: [swipe('s-a', [{ itemKey: 'orangeJuice', label: 'orange juice' }])] },
        {
          stageKey: 'b',
          activities: [
            { activityKey: 'x', type: 'choice', activity: { items: [{ itemKey: 'nope', label: 'no' }] } },
            swipe('s-b', [
              { itemKey: 'tea', label: { he: 'his tea', she: 'her tea', they: 'their tea' } },
              { itemKey: 'orangeJuice', label: 'juice again' },
              { itemKey: 'cake' },
            ]),
          ],
        },
      ],
    } as unknown as Parameters<typeof swipeItemsOf>[0];
    expect(swipeItemsOf(draft)).toEqual([
      { key: 'orangeJuice', label: 'orange juice' },
      { key: 'tea', label: 'their tea' },
      { key: 'cake', label: 'cake' },
    ]);
  });

  it('swipeItemRef: o chip lê "label (chave)"; o item já escolhido por outro item da lista aparece "já usado" e segue escolhível', async () => {
    draftWith((draft) => {
      for (const stage of draft.stages) {
        for (const activity of stage.activities) {
          if (activity.activity.type === 'swipe') {
            (activity.activity.items as Record<string, unknown>[])[0]!.label = 'hot coffee';
          }
        }
      }
    });
    await openActivity('Diagrama de Venn s3-compare');
    const coffee = field('editor-items-0-swipeItemKey-coffee');
    expect(coffee.props.accessibilityLabel).toBe('hot coffee (coffee)');
    const tea = field('editor-items-0-swipeItemKey-tea');
    expect(within(field('editor-items-0-swipeItemKey')).getByText(swipeItemUsed('tea'))).toBeTruthy();
    expect(tea.props.accessibilityLabel).toBe(swipeItemUsed('tea'));
    await fireEvent.press(tea);
    await save();
    expect((lastSave('s3-compare').activity.items as Record<string, unknown>[])[0]!.swipeItemKey).toBe('tea');
  });

  it('swipeItemRef com valor que não é texto: aparece escolhido como "item não encontrado"', async () => {
    draftWith((draft) => {
      for (const stage of draft.stages) {
        for (const activity of stage.activities) {
          if (activity.activity.type === 'venn')
            (activity.activity.items as Record<string, unknown>[])[0]!.swipeItemKey = 7;
        }
      }
    });
    await openActivity('Diagrama de Venn s3-compare');
    expect(field('editor-items-0-swipeItemKey-7').props.accessibilityState?.selected).toBe(true);
    expect(within(field('editor-items-0-swipeItemKey')).getByText(swipeItemMissing('7'))).toBeTruthy();
  });

  it('Swipe: itemKey repetido no mesmo Swipe é erro no campo; valor gravado que não é texto ou longo demais aparece cru, com erro', async () => {
    draftWith((draft) => {
      for (const stage of draft.stages) {
        for (const activity of stage.activities) {
          if (activity.activity.type !== 'swipe') continue;
          const items = activity.activity.items as Record<string, unknown>[];
          items[2]!.itemKey = 12;
          items[3]!.itemKey = 'a'.repeat(45);
        }
      }
    });
    await openActivity('Swipe s3-swipe');
    expect(field('editor-items-2-itemKey').props.value).toBe('12');
    expect(within(screen.getByTestId('editor-items-item-2')).getByText(VARIABLE_NAME_NOT_TEXT)).toBeTruthy();
    expect(field('editor-items-3-itemKey').props.value).toBe('a'.repeat(45));
    expect(within(screen.getByTestId('editor-items-item-3')).getByText(variableNameTooLong(40))).toBeTruthy();
    await fireEvent.changeText(field('editor-items-1-itemKey'), 'coffee');
    expect(within(screen.getByTestId('editor-items-item-1')).getByText(VARIABLE_NAME_DUPLICATE)).toBeTruthy();
    expect(within(screen.getByTestId('editor-items-item-0')).getByText(VARIABLE_NAME_DUPLICATE)).toBeTruthy();
  });

  it('Cartões: o ícone conta code points (um emoji de 2 unidades UTF-16 é 1); além do máximo não entra; vazio gravado é erro', async () => {
    const cards = structuredClone(fixtureOf('cards'));
    (cards.blocks as Record<string, unknown>[])[1]!.emoji = '';
    await openSeeded('s1-greetings-cards', [cards]);
    const emoji = field('editor-blocks-0-emoji');
    expect(emoji.props.maxLength).toBeUndefined();
    const sixteen = '👋'.repeat(16);
    await fireEvent.changeText(emoji, sixteen);
    expect(field('editor-blocks-0-emoji').props.value).toBe(sixteen);
    await fireEvent.changeText(field('editor-blocks-0-emoji'), `${sixteen}👋`);
    expect(field('editor-blocks-0-emoji').props.value).toBe(sixteen);
    expect(within(screen.getByTestId('editor-blocks-item-1')).getByText(EMOJI_EMPTY)).toBeTruthy();
  });

  it('Venn: alexLikes gravado que não é booleano aparece como erro no campo', async () => {
    draftWith((draft) => {
      for (const stage of draft.stages) {
        for (const activity of stage.activities) {
          if (activity.activity.type === 'venn')
            (activity.activity.items as Record<string, unknown>[])[0]!.alexLikes = 'yes';
        }
      }
    });
    await openActivity('Diagrama de Venn s3-compare');
    expect(field('editor-items-0-alexLikes-error')).toHaveTextContent(booleanInvalid('yes'));
    expect(field('editor-items-0-alexLikes-true').props.accessibilityState?.selected).toBe(false);
  });

  it('Leitura: trocar de forma com a lista atual vazia não pergunta', async () => {
    await openSeeded('s9-reading', [{ activityKey: 's9-reading', type: 'reading', title: 't', posters: [] }]);
    expect(field('editor-@shape-posters').props.accessibilityState?.selected).toBe(true);
    await fireEvent.press(field('editor-@shape-entries'));
    expect(screen.queryByTestId('editor-@shape-dialog')).toBeNull();
    expect(field('editor-entries')).toBeTruthy();
    await save();
    expect(lastSave('s9-reading').activity).toEqual({ activityKey: 's9-reading', type: 'reading', title: 't' });
  });
});

/** Um PNG com o cabeçalho de `width`×`height` (a API e o mock leem as dimensões do IHDR). */
function pngFile(width: number, height: number, name = 'person.png', extra = 0): File {
  const bytes = new Uint8Array(33 + extra);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return new File([bytes], name, { type: 'image/png' });
}

const MEDIA_FIELD = 'editor-items-0-options-0-mediaKey';
/** As miniaturas ficam ocultas do leitor (o rótulo é da opção). */
const HIDDEN = { includeHiddenElements: true } as const;
const UPLOAD = `${MEDIA_FIELD}-upload`;
const MEDIA_UPLOAD_PATH = '/api/v1/admin/content/drafts/unit-1/media';
const REMOTE_URL = 'https://media.exemplo.test/media/unit-1/image-old-abc123.png';

/** Abre a Escolha, ENVIAR IMAGEM no campo da 1ª opção, escolhe o arquivo e escreve o texto alternativo. */
async function fillUpload(file: File | null, alt: string) {
  await openActivity('Escolha s1-greetings');
  await fireEvent.press(field(`${MEDIA_FIELD}-upload-open`));
  if (file) await fireEvent(field(`${UPLOAD}-file`), 'pick', file);
  await fireEvent.changeText(field(`${UPLOAD}-alt`), alt);
}

describe('Imagens no formulário de Atividade (8.6)', () => {
  it('o campo lista o catálogo inteiro: a arte local da bundled e a miniatura da remote pela URL', async () => {
    draftWith((draft) => {
      draft.catalog['image-old'] = { kind: 'image', source: 'remote', url: REMOTE_URL, alt: 'An old photo.' };
    });
    await openActivity('Escolha s1-greetings');
    const media = within(field(MEDIA_FIELD));
    expect(media.getByTestId(`${MEDIA_FIELD}-test-person-thumb`, HIDDEN)).toBeTruthy();
    const remote = media.getByTestId(`${MEDIA_FIELD}-image-old-thumb-remote`, HIDDEN);
    expect(remote.props.source).toEqual({ uri: REMOTE_URL });
    expect(media.getByTestId(`${MEDIA_FIELD}-image-old`).props.accessibilityLabel).toBe('image-old, enviada');
    expect(media.getByTestId(`${MEDIA_FIELD}-test-person`).props.accessibilityLabel).toBe('test-person, no App');
  });

  it('envio: PNG 800×600 com texto alternativo; a imagem entra no catálogo, fica escolhida e o alt vazio ao lado é preenchido', async () => {
    await fillUpload(pngFile(800, 600), '  A student waving.  ');
    await fireEvent.press(button(MEDIA_SEND_LABEL));
    const uploaded = await screen.findByTestId(`${MEDIA_FIELD}-uploaded`);
    const posts = requests('POST', MEDIA_UPLOAD_PATH);
    expect(posts).toHaveLength(1);
    // multipart sem Content-Type manual, com o X-Fluveny-Client de toda escrita.
    const init = (global.fetch as jest.Mock).mock.calls.find(([url]) => String(url).endsWith(MEDIA_UPLOAD_PATH))![1];
    const headers = new Headers(init.headers);
    expect(headers.get('Content-Type')).toBeNull();
    expect(headers.get('X-Fluveny-Client')).toBe('web');
    const form = init.body as FormData;
    expect(form.get('alt')).toBe('A student waving.');
    expect(form.get('revision')).toBe('1');
    expect(form.get('prefix')).toBeNull();
    const mediaKey = /Imagem enviada: (\S+)\./.exec(String(uploaded.props.children))![1]!;
    expect(uploaded).toHaveTextContent(mediaUploaded(mediaKey));
    expect(mediaKey).toMatch(/^image-/);
    expect(field(`${MEDIA_FIELD}-${mediaKey}`).props.accessibilityState?.selected).toBe(true);
    expect(screen.getByTestId(`${MEDIA_FIELD}-${mediaKey}-thumb-remote`, HIDDEN).props.source.uri).toMatch(
      /^data:image\/png;base64,/,
    );
    await save();
    const option = (
      (lastSave('s1-greetings').activity.items as Record<string, unknown>[])[0]!.options as Record<string, unknown>[]
    )[0]!;
    expect(option.mediaKey).toBe(mediaKey);
    expect(option.alt).toBe('A student waving.');
  });

  it('envio com prefixo; o alt já escrito ao lado fica como estava', async () => {
    draftWith((draft) => {
      firstOption(draft).alt = 'Already written.';
    });
    await fillUpload(pngFile(64, 64), 'A cup.');
    await fireEvent.changeText(field(`${UPLOAD}-prefix`), 'cup');
    await fireEvent.press(button(MEDIA_SEND_LABEL));
    await screen.findByTestId(`${MEDIA_FIELD}-uploaded`);
    await save();
    const option = (
      (lastSave('s1-greetings').activity.items as Record<string, unknown>[])[0]!.options as Record<string, unknown>[]
    )[0]!;
    expect(option.mediaKey).toMatch(/^cup-/);
    expect(option.alt).toBe('Already written.');
  });

  it('envio sem texto alternativo: ENVIAR desabilitado', async () => {
    await fillUpload(pngFile(800, 600), '   ');
    expect(disabled(`${UPLOAD}-send`)).toBe(true);
    await fireEvent.changeText(field(`${UPLOAD}-alt`), 'x');
    expect(disabled(`${UPLOAD}-send`)).toBe(false);
  });

  it('GIF: o erro aparece no navegador, sem chamar a API; arquivo acima de 1 MB também', async () => {
    await fillUpload(new File([new Uint8Array([71, 73, 70, 56])], 'a.gif', { type: 'image/gif' }), 'A gif.');
    expect(field(`${UPLOAD}-failure`)).toHaveTextContent(panelErrorFor('MEDIA_TYPE_UNSUPPORTED'));
    expect(disabled(`${UPLOAD}-send`)).toBe(true);
    await fireEvent(field(`${UPLOAD}-file`), 'pick', pngFile(800, 600, 'big.png', 1024 * 1024));
    expect(field(`${UPLOAD}-failure`)).toHaveTextContent(panelErrorFor('MEDIA_TOO_LARGE'));
    expect(disabled(`${UPLOAD}-send`)).toBe(true);
    expect(requests('POST', MEDIA_UPLOAD_PATH)).toHaveLength(0);
  });

  it('dimensões fora da faixa: a mensagem do catálogo, vinda da API; nada é escolhido', async () => {
    await fillUpload(pngFile(4000, 100), 'Too wide.');
    await fireEvent.press(button(MEDIA_SEND_LABEL));
    expect(await screen.findByText(panelErrorFor('MEDIA_DIMENSIONS'))).toBeTruthy();
    expect(screen.queryByTestId(`${MEDIA_FIELD}-uploaded`)).toBeNull();
  });

  it.each(['MEDIA_STORAGE_DISABLED', 'MEDIA_STORAGE_UNAVAILABLE'] as const)(
    'sem bucket (503 %s): a mensagem do catálogo',
    async (code) => {
      forceMockMediaStorage(code);
      await fillUpload(pngFile(800, 600), 'A photo.');
      await fireEvent.press(button(MEDIA_SEND_LABEL));
      expect(await screen.findByText(panelErrorFor(code))).toBeTruthy();
      expect(PANEL_ERRORS[code]).toBeTruthy();
    },
  );

  it('409 no envio: a faixa de conflito; RECARREGAR relê a Unidade e o próximo envio leva a revisão nova', async () => {
    await fillUpload(pngFile(800, 600), 'A photo.');
    touchMockDraft('unit-1');
    await fireEvent.press(button(MEDIA_SEND_LABEL));
    expect(await screen.findByText(MEDIA_CONFLICT)).toBeTruthy();
    expect(disabled(`${UPLOAD}-send`)).toBe(true);
    await fireEvent.press(button(MEDIA_RELOAD_LABEL));
    await waitFor(() => expect(screen.queryByText(MEDIA_CONFLICT)).toBeNull());
    await fireEvent.press(button(MEDIA_SEND_LABEL));
    await screen.findByTestId(`${MEDIA_FIELD}-uploaded`);
    const forms = (global.fetch as jest.Mock).mock.calls
      .filter(([url]) => String(url).endsWith(MEDIA_UPLOAD_PATH))
      .map(([, init]) => (init.body as FormData).get('revision'));
    expect(forms).toEqual(['1', '2']);
  });

  /** As revisões mandadas nos envios de imagem, na ordem. */
  const sentRevisions = () =>
    (global.fetch as jest.Mock).mock.calls
      .filter(([url]) => String(url).endsWith(MEDIA_UPLOAD_PATH))
      .map(([, init]) => (init.body as FormData).get('revision'));

  it('dois envios seguidos: o segundo leva a revisão do primeiro, mesmo com a releitura atrasada; sem RECARREGAR', async () => {
    await fillUpload(pngFile(800, 600), 'First.');
    // A releitura da Unidade volta com a revisão antiga (atrasada): vale a do último envio.
    const stale = await (
      await mockResponse(
        routes['/api/v1/admin/content/drafts/{unitKey}']!.get!,
        new Request('https://api.exemplo.test/api/v1/admin/content/drafts/unit-1'),
        200,
        false,
      )
    ).json();
    override[DRAFT_GET] = () => json(stale);
    await fireEvent.press(button(MEDIA_SEND_LABEL));
    await screen.findByTestId(`${MEDIA_FIELD}-uploaded`);
    await fireEvent.press(field(`${MEDIA_FIELD}-upload-open`));
    await fireEvent(field(`${UPLOAD}-file`), 'pick', pngFile(64, 64, 'second.png'));
    await fireEvent.changeText(field(`${UPLOAD}-alt`), 'Second.');
    await fireEvent.press(button(MEDIA_SEND_LABEL));
    await screen.findByTestId(`${MEDIA_FIELD}-uploaded`);
    expect(sentRevisions()).toEqual(['1', '2']);
    expect(screen.queryByText(MEDIA_CONFLICT)).toBeNull();
  });

  it('RECARREGAR que falha: a faixa de conflito fica, com o erro do catálogo, e vai ao Sentry', async () => {
    await fillUpload(pngFile(800, 600), 'A photo.');
    touchMockDraft('unit-1');
    await fireEvent.press(button(MEDIA_SEND_LABEL));
    expect(await screen.findByText(MEDIA_CONFLICT)).toBeTruthy();
    (captureError as jest.Mock).mockClear();
    override[DRAFT_GET] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await fireEvent.press(button(MEDIA_RELOAD_LABEL));
    const failure = await screen.findByTestId(`${UPLOAD}-reload-failure`);
    expect(failure).toHaveTextContent(`${MEDIA_RELOAD_FAILED} ${panelErrorFor('INTERNAL_ERROR')}`);
    expect(screen.getByText(MEDIA_CONFLICT)).toBeTruthy();
    expect(disabled(`${UPLOAD}-send`)).toBe(true);
    expect(captureError).toHaveBeenCalled();
  });

  it('texto alternativo acima de 200 caracteres (contados por caractere): o erro com o limite e ENVIAR desligado', async () => {
    await fillUpload(pngFile(800, 600), '😀'.repeat(200));
    expect(screen.queryByText(MEDIA_ALT_TOO_LONG)).toBeNull();
    expect(disabled(`${UPLOAD}-send`)).toBe(false);
    await fireEvent.changeText(field(`${UPLOAD}-alt`), '😀'.repeat(201));
    expect(screen.getByText(MEDIA_ALT_TOO_LONG)).toBeTruthy();
    expect(disabled(`${UPLOAD}-send`)).toBe(true);
  });
});
