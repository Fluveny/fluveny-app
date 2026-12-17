// Matriz da 8.7b no App: as Expressões Úteis e os Badges da Unidade no Painel
// web, num formulário só montado pelo motor do editor de Atividade a partir das
// partes `unitEditor` do `unit.schema.json` (o fixture do mock): abrir pela tela
// da Unidade, Badge novo com Estágio (`stageRef`), troca de tipo da regra
// (`ruleByType`), dois Badges de concluir a Unidade (pendência), arte só de
// imagem (`mediaKinds`), conflito, esvaziar, tolerância, e a ida e volta das
// Expressões e dos Badges reais da unit-1 (`unit-1-unit-content.json`, copiado
// de `content/units/unit-1/unit.json` da API no sha da 8.7a).
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
/* eslint-disable import/no-duplicates */
import PanelRoot from '../../app/(panel)/painel.web';
import Conteudo from '../../app/(panel)/painel/conteudo.web';
import ConteudoUnit from '../../app/(panel)/painel/conteudo/[unitKey].web';
import ConteudoActivity from '../../app/(panel)/painel/conteudo/[unitKey]/[activityKey].web';
import ConteudoUnidadeStub from '../../app/(panel)/painel/conteudo/[unitKey]/unidade';
import ConteudoUnidade from '../../app/(panel)/painel/conteudo/[unitKey]/unidade.web';
/* eslint-enable import/no-duplicates */
import PanelSignIn from '../../app/(panel)/painel/entrar.web';
import Root from '../../app/(public)/app';
import { mockResponse } from '../api/mocks/handlers';
import editorSchema from '../api/mocks/editor-schema.json';
import {
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_STAFF_PASSWORD,
  mockDraftUnitContent,
  mockRoutes,
  queueMockDraftKeys,
  resetMockDrafts,
  resetMockStudents,
  seedMockDraftActivities,
  seedMockDraftUnitContent,
  touchMockDraft,
} from '../api/mocks/routes';
import unit1Content from '../api/mocks/unit-1-unit-content.json';
import { AppProviders, createQueryClient } from '../AppProviders';
import { forgetCachedSession } from '../auth/session';
import { captureWarning } from '../observability/sentry';
import { editorFocus } from '../staff/editor/ActivityForm';
import { MEDIA_SEND_LABEL, mediaKindError } from '../staff/editor/fields/Media';
import {
  RULE_SWITCH_CANCEL,
  RULE_SWITCH_CONFIRM,
  RULE_SWITCH_TITLE,
  ruleSwitchBody,
  ruleTypeUnknown,
} from '../staff/editor/fields/RuleByType';
import { STAGE_NOT_FOUND, stageRefMissing } from '../staff/editor/fields/StageRef';
import {
  pointerLabel,
  resolveNode,
  ruleBranches,
  unitContentProblems,
  unitEditorNode,
  unitEditorRoot,
  type SchemaFiles,
} from '../staff/editor/schema';
import { forgetAnnotationWarnings } from '../staff/editor/tolerance';
import { forgetLoadedScreens, screensImport } from '../staff/lazy';
import { PANEL_ERRORS } from '../staff/errors';
import { SAVE_LABEL } from '../staff/PanelContentDrafts';
import {
  EDIT_UNIT_CONTENT_LABEL,
  NO_PROBLEMS,
  problemsCount,
  RELOAD_LABEL,
  unitContentProblemLabel,
  unitContentSummary,
} from '../staff/PanelContentUnit';
import {
  BACK_TO_UNIT_LABEL,
  EXPRESSION_USES_TITLE,
  expressionUseLinkLabel,
  UNIT_CONTENT_CONFLICT_TEXT,
  UNIT_CONTENT_RELOAD_FAILED,
  UNIT_CONTENT_SAVED,
  UNIT_CONTENT_TITLE,
  UNIT_CONTENT_UNAVAILABLE,
} from '../staff/PanelContentUnitContent';
import { RETRY_LABEL, UNSAVED_STAY_LABEL, UNSAVED_TITLE } from '../staff/PanelShell';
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
const DRAFT_GET = 'GET /api/v1/admin/content/drafts/unit-1';
const MEDIA_UPLOAD_PATH = '/api/v1/admin/content/drafts/unit-1/media';
const SAVE_PATH = '/api/v1/admin/content/drafts/unit-1/unit-content';
const UNIT_CONTENT_URL = '/painel/conteudo/unit-1/unidade';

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
      '(panel)/painel/conteudo': Conteudo,
      '(panel)/painel/conteudo/[unitKey]': ConteudoUnit,
      '(panel)/painel/conteudo/[unitKey]/[activityKey]': ConteudoActivity,
      '(panel)/painel/conteudo/[unitKey]/unidade': ConteudoUnidade,
    },
    { initialUrl },
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const disabled = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.disabled === true;
const field = (testID: string) => screen.getByTestId(testID);
const selected = (testID: string) => field(testID).props.accessibilityState?.selected === true;

async function signIn() {
  await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
  await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), CREATOR);
  await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), MOCK_STAFF_PASSWORD);
  await fireEvent.press(button(SIGN_IN_LABEL));
}

/** Entra, abre a unit-1 e as Expressões e Badges pelo botão da tela da Unidade. */
async function openUnitContent() {
  await openApp('/painel/entrar');
  await signIn();
  await screen.findByTestId('content-drafts-table');
  await fireEvent.press(button('ABRIR First day of University!'));
  await screen.findByTestId('content-unit');
  await fireEvent.press(button(EDIT_UNIT_CONTENT_LABEL));
  await screen.findByTestId('editor-form');
}

/** Entra e vai direto à página das Expressões e Badges (sem passar pelo botão da Unidade). */
async function openUnitContentDirect() {
  await openApp('/painel/entrar');
  await signIn();
  await screen.findByTestId('content-drafts-table');
  await act(async () => {
    router.push(UNIT_CONTENT_URL);
  });
}

/** Entra e abre a tela da unit-1. */
async function openUnit() {
  await openApp('/painel/entrar');
  await signIn();
  await screen.findByTestId('content-drafts-table');
  await fireEvent.press(button('ABRIR First day of University!'));
  await screen.findByTestId('content-unit');
}

/** O schema do editor com `change` aplicado a uma cópia dos arquivos. */
function schemaWith(change: (files: Record<string, Record<string, unknown>>) => void, rest: object = {}) {
  const files = structuredClone(editorSchema.files) as Record<string, Record<string, unknown>>;
  change(files);
  return { ...editorSchema, files, ...rest };
}

/** Um PNG com o cabeçalho de `width`×`height` (o mock lê as dimensões do IHDR). */
function pngFile(width: number, height: number, name = 'badge.png'): File {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return new File([bytes], name, { type: 'image/png' });
}

/** SALVAR e espera a resposta. */
async function save() {
  await fireEvent.press(button(SAVE_LABEL));
  await waitFor(() => expect(button(SAVE_LABEL).props.accessibilityState?.busy).not.toBe(true));
}

type Body = { revision: number; usefulExpressions: unknown[]; badges: Record<string, unknown>[] };
const lastSave = () => requests('PUT', SAVE_PATH).at(-1)?.body as Body;

/** Preenche um Badge novo (ADICIONAR já tocado) no índice `index`. */
async function fillBadge(
  index: number,
  badge: { name: string; mediaKey: string; criteria: string; rule: Record<string, unknown> },
) {
  const at = `editor-badges-${index}`;
  await fireEvent.changeText(field(`${at}-name`), badge.name);
  await fireEvent.press(field(`${at}-mediaKey-${badge.mediaKey}`));
  await fireEvent.changeText(field(`${at}-criteria`), badge.criteria);
  await fireEvent.press(field(`${at}-rule-${String(badge.rule.type)}`));
  if (typeof badge.rule.stageKey === 'string') {
    await fireEvent.press(field(`${at}-rule-stageKey-${badge.rule.stageKey}`));
  }
  if (typeof badge.rule.n === 'number') await fireEvent.changeText(field(`${at}-rule-n`), String(badge.rule.n));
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
  forgetAnnotationWarnings();
  (captureWarning as jest.Mock).mockClear();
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

const schemaFiles = editorSchema.files as SchemaFiles;

describe('Expressões Úteis e Badges no Painel (8.7)', () => {
  it('abrir: o botão da Unidade (com o resumo) abre as Expressões e os Badges da unit-1 no formulário', async () => {
    await openApp('/painel/entrar');
    await signIn();
    await screen.findByTestId('content-drafts-table');
    await fireEvent.press(button('ABRIR First day of University!'));
    await screen.findByTestId('content-unit');
    expect(field('content-unit-content-summary')).toHaveTextContent(unitContentSummary(8, 1));
    await fireEvent.press(button(EDIT_UNIT_CONTENT_LABEL));
    await screen.findByTestId('editor-form');
    expect(screen).toHavePathname(UNIT_CONTENT_URL);
    expect(screen.getByRole('header', { name: UNIT_CONTENT_TITLE })).toBeTruthy();
    // As duas listas, na ordem da anotação.
    const order = screen
      .queryAllByTestId(/^editor-(usefulExpressions|badges)$/)
      .map((node) => String(node.props.testID));
    expect(order).toEqual(['editor-usefulExpressions', 'editor-badges']);
    expect(field('editor-usefulExpressions-0-term').props.value).toBe("I'm new here");
    expect(field('editor-usefulExpressions-0-examples-1').props.value).toBe(
      "I'm new here, so I don't know anyone yet.",
    );
    expect(screen.getByTestId('editor-usefulExpressions-item-7')).toBeTruthy();
    expect(field('editor-badges-0-name').props.value).toBe('Campus Explorer');
    expect(field('editor-badges-0-criteria').props.value).toBe('Finish every stage of Unit 1.');
    expect(selected('editor-badges-0-mediaKey-badge-campus-explorer')).toBe(true);
    expect(selected('editor-badges-0-rule-UNIT_COMPLETED')).toBe(true);
    // O `type` da regra é escondido; sem pendência.
    expect(screen.queryByTestId('editor-badges-0-rule-type')).toBeNull();
    expect(field('content-unit-content-problems-count')).toHaveTextContent(NO_PROBLEMS);
  });

  it('ida e volta: abrir e salvar sem mudar manda as Expressões e os Badges da unit-1 iguais, com a revisão da Unidade', async () => {
    await openUnitContent();
    await save();
    const body = lastSave();
    expect(body.revision).toBe(1);
    expect(body.usefulExpressions).toEqual(unit1Content.usefulExpressions);
    expect(body.badges).toEqual(unit1Content.badges);
    expect(mockDraftUnitContent('unit-1')).toEqual(unit1Content);
    expect(await screen.findByText(UNIT_CONTENT_SAVED)).toBeTruthy();
    // A revisão sobe: a próxima gravação manda a nova.
    await fireEvent.changeText(field('editor-badges-0-name'), 'Campus Hero');
    await save();
    expect(lastSave().revision).toBe(2);
  });

  it('ida e volta do vazio: montar pelo formulário as Expressões e o Badge da unit-1 gera o mesmo JSON', async () => {
    seedMockDraftUnitContent('unit-1', { usefulExpressions: [], badges: [] });
    queueMockDraftKeys({
      expression: unit1Content.usefulExpressions.map((expression) => expression.expressionKey),
      badge: unit1Content.badges.map((badge) => badge.badgeKey),
    });
    await openUnitContent();
    for (const [index, expression] of unit1Content.usefulExpressions.entries()) {
      await fireEvent.press(field('editor-usefulExpressions-add'));
      const at = `editor-usefulExpressions-${index}`;
      await screen.findByTestId(`${at}-term`);
      await fireEvent.changeText(field(`${at}-term`), expression.term);
      await fireEvent.changeText(field(`${at}-meaning`), expression.meaning);
      for (const [position, example] of expression.examples.entries()) {
        await fireEvent.press(field(`${at}-examples-add`));
        await screen.findByTestId(`${at}-examples-${position}`);
        await fireEvent.changeText(field(`${at}-examples-${position}`), example);
      }
    }
    for (const [index, badge] of unit1Content.badges.entries()) {
      await fireEvent.press(field('editor-badges-add'));
      await screen.findByTestId(`editor-badges-${index}-name`);
      await fillBadge(index, badge);
    }
    await save();
    expect(lastSave().usefulExpressions).toEqual(unit1Content.usefulExpressions);
    expect(lastSave().badges).toEqual(unit1Content.badges);
  }, 60000);

  it('montar do vazio um Badge de cada tipo de regra', async () => {
    seedMockDraftUnitContent('unit-1', { badges: [] });
    const badges = [
      { type: 'UNIT_COMPLETED' },
      { type: 'STAGE_COMPLETED', stageKey: 'stage-2' },
      { type: 'STAGE_WITHOUT_FIRST_TRY_ERROR' },
      { type: 'STAGE_WITHOUT_FIRST_TRY_ERROR', stageKey: 'stage-1' },
      { type: 'FIRST_TRY_CORRECT_COUNT', n: 5 },
      { type: 'SPEECH_ANSWERED_COUNT', n: 3 },
      { type: 'EXTRA_HELP_COUNT', n: 2 },
    ].map((rule, index) => ({
      badgeKey: `badge-rule-${index}`,
      name: `Badge ${index}`,
      mediaKey: 'test-person',
      criteria: `Do thing ${index}.`,
      rule,
    }));
    queueMockDraftKeys({ badge: badges.map((badge) => badge.badgeKey) });
    await openUnitContent();
    for (const [index, badge] of badges.entries()) {
      await fireEvent.press(field('editor-badges-add'));
      await screen.findByTestId(`editor-badges-${index}-name`);
      await fillBadge(index, badge);
    }
    await save();
    expect(lastSave().badges).toEqual(badges);
    expect(lastSave().usefulExpressions).toEqual(unit1Content.usefulExpressions);
    expect(field('content-unit-content-problems-count')).toHaveTextContent(NO_PROBLEMS);
  }, 60000);

  it('Badge novo: ADICIONAR, "Concluir um Estágio" e o Estágio pelo título; o seletor lê título e chave', async () => {
    queueMockDraftKeys({ badge: ['meet-and-greet'] });
    await openUnitContent();
    await fireEvent.press(field('editor-badges-add'));
    await screen.findByTestId('editor-badges-1-name');
    expect(within(field('editor-badges-1-badgeKey')).getByText('Chave do Badge: meet-and-greet')).toBeTruthy();
    // Sem tipo escolhido, nenhum campo da regra.
    expect(screen.queryByTestId('editor-badges-1-rule-stageKey')).toBeNull();
    await fireEvent.press(field('editor-badges-1-rule-STAGE_COMPLETED'));
    const stage = within(field('editor-badges-1-rule-stageKey'));
    expect(stage.getByText('Meet & Greet')).toBeTruthy();
    expect(stage.getByTestId('editor-badges-1-rule-stageKey-stage-1').props.accessibilityLabel).toBe(
      'Meet & Greet (stage-1)',
    );
    await fireEvent.press(stage.getByTestId('editor-badges-1-rule-stageKey-stage-1'));
    await fireEvent.changeText(field('editor-badges-1-name'), 'Meet & Greet');
    await save();
    expect(lastSave().badges[1]).toEqual({
      badgeKey: 'meet-and-greet',
      name: 'Meet & Greet',
      rule: { type: 'STAGE_COMPLETED', stageKey: 'stage-1' },
    });
    // Sem arte nem critério, o Badge fica com a pendência do schema; preenchidos, ela some.
    await waitFor(() => expect(field('content-unit-content-problems-count')).toHaveTextContent(problemsCount(1)));
    expect(screen.getByText('Falta o campo obrigatório "mediaKey", "criteria".')).toBeTruthy();
    await fireEvent.press(field('editor-badges-1-mediaKey-test-person'));
    await fireEvent.changeText(field('editor-badges-1-criteria'), 'Finish stage 1.');
    await save();
    expect(lastSave().badges[1]).toMatchObject({ mediaKey: 'test-person', criteria: 'Finish stage 1.' });
    await waitFor(() => expect(field('content-unit-content-problems-count')).toHaveTextContent(NO_PROBLEMS));
  });

  it('trocar tipo: contagem com n para outra contagem mantém n; para "Concluir a Unidade" pede confirmação e descarta n; cancelar mantém', async () => {
    seedMockDraftUnitContent('unit-1', {
      badges: [{ ...unit1Content.badges[0], rule: { type: 'FIRST_TRY_CORRECT_COUNT', n: 3 } }],
    });
    await openUnitContent();
    expect(field('editor-badges-0-rule-n').props.value).toBe('3');
    // Mesmo ramo (contagem): troca sem perguntar e o n fica.
    await fireEvent.press(field('editor-badges-0-rule-SPEECH_ANSWERED_COUNT'));
    expect(screen.queryByText(RULE_SWITCH_TITLE)).toBeNull();
    expect(selected('editor-badges-0-rule-SPEECH_ANSWERED_COUNT')).toBe(true);
    expect(field('editor-badges-0-rule-n').props.value).toBe('3');
    // Outro ramo: confirmação; cancelar mantém.
    await fireEvent.press(field('editor-badges-0-rule-UNIT_COMPLETED'));
    const dialog = await screen.findByTestId('editor-badges-0-rule-dialog');
    expect(within(dialog).getByText(ruleSwitchBody('Concluir a Unidade'))).toBeTruthy();
    await fireEvent.press(within(dialog).getByRole('button', { name: RULE_SWITCH_CANCEL }));
    expect(field('editor-badges-0-rule-n').props.value).toBe('3');
    expect(selected('editor-badges-0-rule-SPEECH_ANSWERED_COUNT')).toBe(true);
    // Aceitar descarta o n.
    await fireEvent.press(field('editor-badges-0-rule-UNIT_COMPLETED'));
    await fireEvent.press(
      within(await screen.findByTestId('editor-badges-0-rule-dialog')).getByRole('button', {
        name: RULE_SWITCH_CONFIRM,
      }),
    );
    await waitFor(() => expect(screen.queryByTestId('editor-badges-0-rule-n')).toBeNull());
    expect(selected('editor-badges-0-rule-UNIT_COMPLETED')).toBe(true);
    await save();
    expect(lastSave().badges[0]!.rule).toEqual({ type: 'UNIT_COMPLETED' });
  });

  it('trocar tipo sem campo preenchido não pergunta (Concluir um Estágio sem Estágio → contagem)', async () => {
    await openUnitContent();
    await fireEvent.press(field('editor-badges-add'));
    await screen.findByTestId('editor-badges-1-name');
    await fireEvent.press(field('editor-badges-1-rule-STAGE_COMPLETED'));
    await fireEvent.press(field('editor-badges-1-rule-EXTRA_HELP_COUNT'));
    expect(screen.queryByText(RULE_SWITCH_TITLE)).toBeNull();
    expect(selected('editor-badges-1-rule-EXTRA_HELP_COUNT')).toBe(true);
    expect(field('editor-badges-1-rule-n')).toBeTruthy();
  });

  it('dois "Concluir a Unidade": salva, e a pendência DUPLICATE_BADGE_RULE leva o foco à regra', async () => {
    const focus = jest.spyOn(editorFocus, 'focus').mockImplementation(() => {});
    await openUnitContent();
    await fireEvent.press(field('editor-badges-add'));
    await screen.findByTestId('editor-badges-1-name');
    await fillBadge(1, {
      name: 'Again',
      mediaKey: 'test-person',
      criteria: 'Finish it again.',
      rule: { type: 'UNIT_COMPLETED' },
    });
    await save();
    expect(lastSave().badges).toHaveLength(2);
    await waitFor(() => expect(field('content-unit-content-problems-count')).toHaveTextContent(problemsCount(2)));
    expect(screen.getAllByText('A Unidade tem 2 Badges UNIT_COMPLETED; ela concede no máximo um.')).toHaveLength(2);
    await fireEvent.press(field('content-unit-content-problem-1'));
    expect(focus).toHaveBeenLastCalledWith(expect.anything(), '/badges/1/rule');
    // O leitor de tela ouve o campo pelo rótulo.
    expect(field('content-unit-content-problem-1').props.accessibilityLabel).toContain('Badges 2 › Regra');
  });

  it('arte: o seletor só oferece imagens; a gravada de outro kind aparece com erro', async () => {
    seedMockDraftUnitContent('unit-1', {
      badges: [
        unit1Content.badges[0],
        {
          ...unit1Content.badges[0],
          badgeKey: 'noisy',
          mediaKey: 'test-audio',
          rule: { type: 'STAGE_COMPLETED', stageKey: 'stage-1' },
        },
      ],
    });
    await openUnitContent();
    const art = within(field('editor-badges-0-mediaKey'));
    expect(art.getByTestId('editor-badges-0-mediaKey-test-person')).toBeTruthy();
    expect(art.queryByTestId('editor-badges-0-mediaKey-test-audio')).toBeNull();
    expect(screen.queryByTestId('editor-badges-0-mediaKey-error')).toBeNull();
    // O áudio gravado continua escolhido, com o erro.
    expect(selected('editor-badges-1-mediaKey-test-audio')).toBe(true);
    expect(field('editor-badges-1-mediaKey-error')).toHaveTextContent(mediaKindError(['image']));
    // A API (e o mock) reprova a arte que não é imagem, e a que não está no catálogo.
    expect(field('content-unit-content-problems-count')).toHaveTextContent(problemsCount(1));
    expect(screen.getByText('A arte do Badge precisa ser kind image.')).toBeTruthy();
    seedMockDraftUnitContent('unit-1', {
      badges: [
        unit1Content.badges[0],
        {
          ...unit1Content.badges[0],
          badgeKey: 'noisy',
          mediaKey: 'nowhere',
          rule: { type: 'STAGE_COMPLETED', stageKey: 'stage-1' },
        },
      ],
    });
    touchMockDraft('unit-1');
    await fireEvent.changeText(field('editor-badges-1-name'), 'Noisy');
    await save();
    await fireEvent.press(await screen.findByRole('button', { name: RELOAD_LABEL }));
    await waitFor(() => expect(field('content-unit-content-problems-count')).toHaveTextContent(problemsCount(1)));
    expect(screen.getByText('O mediaKey nowhere não existe em content/media.json.')).toBeTruthy();
  });

  it('chave repetida: DUPLICATE_KEY em cada Expressão e em cada Badge com a mesma chave', async () => {
    seedMockDraftUnitContent('unit-1', {
      usefulExpressions: [unit1Content.usefulExpressions[0], unit1Content.usefulExpressions[0]],
      badges: [
        unit1Content.badges[0],
        { ...unit1Content.badges[0], rule: { type: 'STAGE_COMPLETED', stageKey: 'stage-1' } },
      ],
    });
    await openUnitContent();
    expect(field('content-unit-content-problems-count')).toHaveTextContent(problemsCount(4));
    expect(
      screen.getAllByText('O expressionKey im-new-here se repete na mesma lista; ele precisa ser único.'),
    ).toHaveLength(2);
    expect(
      screen.getAllByText('O badgeKey campus-explorer se repete na mesma lista; ele precisa ser único.'),
    ).toHaveLength(2);
  });

  it('Estágio gravado que não é da Unidade: "Estágio não encontrado" escolhido, com erro e a pendência', async () => {
    seedMockDraftUnitContent('unit-1', {
      badges: [{ ...unit1Content.badges[0], rule: { type: 'STAGE_COMPLETED', stageKey: 'stage-9' } }],
    });
    await openUnitContent();
    const chip = field('editor-badges-0-rule-stageKey-stage-9');
    expect(chip.props.accessibilityState?.selected).toBe(true);
    expect(within(field('editor-badges-0-rule-stageKey')).getByText(STAGE_NOT_FOUND)).toBeTruthy();
    expect(field('editor-badges-0-rule-stageKey-error')).toHaveTextContent(stageRefMissing('stage-9'));
    expect(field('content-unit-content-problems-count')).toHaveTextContent(problemsCount(1));
    // Escolher um Estágio da Unidade e salvar tira a pendência.
    await fireEvent.press(field('editor-badges-0-rule-stageKey-stage-2'));
    await save();
    expect(lastSave().badges[0]!.rule).toEqual({ type: 'STAGE_COMPLETED', stageKey: 'stage-2' });
    await waitFor(() => expect(field('content-unit-content-problems-count')).toHaveTextContent(NO_PROBLEMS));
  });

  it('tipo gravado que não é de nenhum ramo: erro no campo e escolha vazia; escolher pede confirmação e troca', async () => {
    seedMockDraftUnitContent('unit-1', { badges: [{ ...unit1Content.badges[0], rule: { type: 'FOO', n: 2 } }] });
    await openUnitContent();
    expect(field('editor-badges-0-rule-error')).toHaveTextContent(ruleTypeUnknown('FOO'));
    expect(selected('editor-badges-0-rule-UNIT_COMPLETED')).toBe(false);
    expect(screen.queryByTestId('editor-badges-0-rule-n')).toBeNull();
    expect(field('content-unit-content-problems-count')).toHaveTextContent(problemsCount(1));
    expect(screen.getByText('A regra do Badge tem o tipo desconhecido FOO.')).toBeTruthy();
    // Abrir e salvar sem mudar não perde o valor gravado.
    await save();
    expect(lastSave().badges[0]!.rule).toEqual({ type: 'FOO', n: 2 });
    await fireEvent.press(field('editor-badges-0-rule-UNIT_COMPLETED'));
    await fireEvent.press(
      within(await screen.findByTestId('editor-badges-0-rule-dialog')).getByRole('button', {
        name: RULE_SWITCH_CONFIRM,
      }),
    );
    await waitFor(() => expect(screen.queryByTestId('editor-badges-0-rule-error')).toBeNull());
    await save();
    expect(lastSave().badges[0]!.rule).toEqual({ type: 'UNIT_COMPLETED' });
    await waitFor(() => expect(field('content-unit-content-problems-count')).toHaveTextContent(NO_PROBLEMS));
  });

  it('typeLabels sem um valor: o chip mostra o próprio valor, com um aviso só no Sentry', async () => {
    const files = structuredClone(editorSchema.files) as Record<string, Record<string, unknown>>;
    const badge = (files['unit.schema.json']!.$defs as Record<string, Record<string, unknown>>).badge!;
    const rule = (badge.properties as Record<string, Record<string, unknown>>).rule!;
    const annotation = rule['x-fluveny-editor'] as { typeLabels: Record<string, string> };
    delete annotation.typeLabels.EXTRA_HELP_COUNT;
    override[SCHEMA_GET] = () => json({ data: { ...editorSchema, files } });
    await openUnitContent();
    expect(within(field('editor-badges-0-rule')).getByText('EXTRA_HELP_COUNT')).toBeTruthy();
    expect(within(field('editor-badges-0-rule')).getByText('Concluir a Unidade')).toBeTruthy();
    const warnings = (captureWarning as jest.Mock).mock.calls.filter(([message]) =>
      String(message).includes('EXTRA_HELP_COUNT'),
    );
    expect(warnings).toHaveLength(1);
  });

  it('conflito: outra aba salvou a Unidade; SALVAR mostra a faixa, e RECARREGAR relê e descarta a alteração', async () => {
    await openUnitContent();
    touchMockDraft('unit-1');
    await fireEvent.changeText(field('editor-badges-0-name'), 'Mine');
    await save();
    expect(await screen.findByTestId('content-unit-content-conflict')).toBeTruthy();
    expect(mockDraftUnitContent('unit-1')?.badges).toEqual(unit1Content.badges);
    // Com a faixa, SALVAR fica desabilitado: só RECARREGAR.
    expect(disabled('content-unit-content-save')).toBe(true);
    await fireEvent.press(button(SAVE_LABEL));
    expect(requests('PUT', SAVE_PATH)).toHaveLength(1);
    await fireEvent.press(button(RELOAD_LABEL));
    await waitFor(() => expect(screen.queryByTestId('content-unit-content-conflict')).toBeNull());
    expect(field('editor-badges-0-name').props.value).toBe('Campus Explorer');
    expect(disabled('content-unit-content-save')).toBe(false);
    await fireEvent.changeText(field('editor-badges-0-name'), 'Mine');
    await save();
    expect(lastSave().revision).toBe(2);
    expect(mockDraftUnitContent('unit-1')?.badges[0]).toMatchObject({ name: 'Mine' });
  });

  it('esvaziar: remover a última Expressão e SALVAR grava a lista vazia', async () => {
    await openUnitContent();
    for (let left = unit1Content.usefulExpressions.length; left > 0; left -= 1) {
      await fireEvent.press(field('editor-usefulExpressions-remove-0'));
    }
    expect(screen.queryByTestId('editor-usefulExpressions-item-0')).toBeNull();
    await save();
    expect(lastSave().usefulExpressions).toEqual([]);
    expect(lastSave().badges).toEqual(unit1Content.badges);
    expect(mockDraftUnitContent('unit-1')?.usefulExpressions).toEqual([]);
    expect(screen.queryByTestId('content-unit-content-dirty')).toBeNull();
  });

  it('alteração não salva: VOLTAR À UNIDADE pergunta; sem alteração, volta direto', async () => {
    await openUnitContent();
    await fireEvent.changeText(field('editor-usefulExpressions-0-term'), 'Changed');
    await fireEvent.press(button(BACK_TO_UNIT_LABEL));
    const dialog = await screen.findByTestId('panel-unsaved-dialog');
    expect(within(dialog).getByText(UNSAVED_TITLE)).toBeTruthy();
    await fireEvent.press(within(dialog).getByRole('button', { name: UNSAVED_STAY_LABEL }));
    expect(screen).toHavePathname(UNIT_CONTENT_URL);
    await save();
    await fireEvent.press(button(BACK_TO_UNIT_LABEL));
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1'));
    expect(requests('PUT', SAVE_PATH)).toHaveLength(1);
  });

  it.each([
    ['sem unitEditor', () => ({ ...editorSchema, unitEditor: [] })],
    ['unitEditor só com usefulExpressions', () => ({ ...editorSchema, unitEditor: ['usefulExpressions'] })],
    [
      'unitEditor com uma parte a mais',
      () => ({ ...editorSchema, unitEditor: [...editorSchema.unitEditor, 'stages'] }),
    ],
    ['unitEditor com parte fora do schema', () => ({ ...editorSchema, unitEditor: ['usefulExpressions', 'prizes'] })],
    [
      'sem unit.schema.json',
      () =>
        schemaWith((files) => {
          delete files['unit.schema.json'];
        }),
    ],
    [
      'badges que não resolve no unit.schema.json',
      () =>
        schemaWith((files) => {
          const unit = files['unit.schema.json']!;
          const properties = unit.properties as Record<string, Record<string, unknown>>;
          properties.badges = { ...properties.badges, items: { $ref: '#/$defs/nowhere' } };
        }),
    ],
  ])('%s: a página avisa, sem SALVAR; a Unidade fica sem o botão', async (_name, schema) => {
    override[SCHEMA_GET] = () => json({ data: schema() });
    await openUnitContentDirect();
    expect(await screen.findByText(UNIT_CONTENT_UNAVAILABLE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: SAVE_LABEL })).toBeNull();
    expect(screen.queryByTestId('editor-form')).toBeNull();
    await fireEvent.press(button(BACK_TO_UNIT_LABEL));
    await screen.findByTestId('content-unit');
    expect(screen.queryByRole('button', { name: EDIT_UNIT_CONTENT_LABEL })).toBeNull();
    expect(requests('PUT', SAVE_PATH)).toHaveLength(0);
  });

  it('tela da Unidade: a pendência dos Badges leva às Expressões e Badges', async () => {
    seedMockDraftUnitContent('unit-1', {
      badges: [{ ...unit1Content.badges[0], rule: { type: 'STAGE_COMPLETED', stageKey: 'stage-9' } }],
    });
    await openUnit();
    const message = 'O Estágio stage-9 da regra do Badge não está em stages da Unidade.';
    const link = await screen.findByTestId('content-problem-unit-content-0');
    expect(link.props.accessibilityLabel).toBe(unitContentProblemLabel(message));
    await fireEvent.press(link);
    await screen.findByTestId('editor-form');
    expect(screen).toHavePathname(UNIT_CONTENT_URL);
  });

  it('Expressão removida ainda em uso: a pendência INVALID_MARKUP da Atividade aparece à parte e leva a ela', async () => {
    seedMockDraftActivities('stage-1', [
      { activityKey: 's1-uses', type: 'dialogue', title: "Hi! [[I'm new here|im-new-here]]" },
    ]);
    await openUnitContent();
    expect(screen.queryByText(EXPRESSION_USES_TITLE)).toBeNull();
    await fireEvent.press(field('editor-usefulExpressions-remove-0'));
    await save();
    const message =
      "O expressionKey im-new-here de [[I'm new here|im-new-here]] não existe em usefulExpressions da Unidade.";
    expect(await screen.findByText(EXPRESSION_USES_TITLE)).toBeTruthy();
    const link = field('content-unit-content-uses-problem-0');
    expect(link.props.accessibilityLabel).toBe(expressionUseLinkLabel(message, 's1-uses'));
    // A lista das Expressões e dos Badges segue sem pendência.
    expect(field('content-unit-content-problems-count')).toHaveTextContent(NO_PROBLEMS);
    await fireEvent.press(link);
    await waitFor(() => expect(screen).toHavePathname('/painel/conteudo/unit-1/s1-uses'));
  });

  it('ENVIAR IMAGEM na arte do Badge e SALVAR: grava com a revisão depois do envio, sem conflito, a arte nova', async () => {
    await openUnitContent();
    const art = 'editor-badges-0-mediaKey';
    await fireEvent.press(field(`${art}-upload-open`));
    await fireEvent(field(`${art}-upload-file`), 'pick', pngFile(256, 256));
    await fireEvent.changeText(field(`${art}-upload-alt`), 'A campus map.');
    await fireEvent.press(button(MEDIA_SEND_LABEL));
    const uploaded = await screen.findByTestId(`${art}-uploaded`);
    expect(requests('POST', MEDIA_UPLOAD_PATH)).toHaveLength(1);
    const mediaKey = /Imagem enviada: (\S+)\./.exec(String(uploaded.props.children))![1]!;
    expect(selected(`${art}-${mediaKey}`)).toBe(true);
    await save();
    // O envio subiu a revisão da Unidade (1 → 2); a gravação usa a nova.
    expect(lastSave().revision).toBe(2);
    expect(lastSave().badges[0]!.mediaKey).toBe(mediaKey);
    expect(screen.queryByTestId('content-unit-content-conflict')).toBeNull();
    expect(await screen.findByText(UNIT_CONTENT_SAVED)).toBeTruthy();
    expect((mockDraftUnitContent('unit-1')?.badges[0] as Record<string, unknown>).mediaKey).toBe(mediaKey);
  });

  it.each([
    ['"image"', 'image'],
    ['[]', []],
  ])('mediaKinds malformado (%s): o seletor oferece o catálogo inteiro, com um aviso', async (shown, kinds) => {
    override[SCHEMA_GET] = () =>
      json({
        data: schemaWith((files) => {
          const defs = files['unit.schema.json']!.$defs as Record<string, Record<string, unknown>>;
          const media = (defs.badge!.properties as Record<string, Record<string, unknown>>).mediaKey!;
          (media['x-fluveny-editor'] as Record<string, unknown>).mediaKinds = kinds;
        }),
      });
    await openUnitContent();
    const art = within(field('editor-badges-0-mediaKey'));
    expect(art.getByTestId('editor-badges-0-mediaKey-test-audio')).toBeTruthy();
    expect(art.getByTestId('editor-badges-0-mediaKey-test-person')).toBeTruthy();
    const warnings = (captureWarning as jest.Mock).mock.calls.filter(([message]) =>
      String(message).includes(`mediaKinds malformado (${shown})`),
    );
    expect(warnings).toHaveLength(1);
  });

  it('rascunho que não carrega: a falha e TENTAR DE NOVO, que abre o formulário', async () => {
    override[DRAFT_GET] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await openUnitContentDirect();
    expect(await screen.findByTestId('content-unit-content-error')).toBeTruthy();
    delete override[DRAFT_GET];
    await fireEvent.press(button(RETRY_LABEL));
    expect(await screen.findByTestId('editor-form')).toBeTruthy();
  });

  it('rascunho que não existe (DRAFT_NOT_FOUND): a mensagem, sem TENTAR DE NOVO', async () => {
    override[DRAFT_GET] = () => json({ code: 'DRAFT_NOT_FOUND' }, 404);
    await openUnitContentDirect();
    expect(await screen.findByText(PANEL_ERRORS.DRAFT_NOT_FOUND!)).toBeTruthy();
    expect(screen.queryByTestId('content-unit-content-retry')).toBeNull();
    expect(screen.getByTestId('content-unit-content-back')).toBeTruthy();
  });

  it('editor desligado (DRAFTS_DISABLED): volta à raiz do Painel', async () => {
    override[DRAFT_GET] = () => json({ code: 'DRAFTS_DISABLED' }, 404);
    await openUnitContentDirect();
    await waitFor(() => expect(screen).not.toHavePathname(UNIT_CONTENT_URL));
    expect(screen.queryByTestId('content-unit-content')).toBeNull();
  });

  it('RECARREGAR que falha depois do conflito: a faixa fica, a falha aparece e a alteração fica', async () => {
    await openUnitContent();
    touchMockDraft('unit-1');
    await fireEvent.changeText(field('editor-badges-0-name'), 'Mine');
    await save();
    await screen.findByText(UNIT_CONTENT_CONFLICT_TEXT);
    override[DRAFT_GET] = () => json({ code: 'INTERNAL_ERROR' }, 500);
    await fireEvent.press(button(RELOAD_LABEL));
    expect(await screen.findByTestId('content-unit-content-reload-failure')).toHaveTextContent(
      UNIT_CONTENT_RELOAD_FAILED,
      { exact: false },
    );
    expect(screen.getByText(UNIT_CONTENT_CONFLICT_TEXT)).toBeTruthy();
    expect(field('editor-badges-0-name').props.value).toBe('Mine');
  });

  it('no Android, a rota volta à casa do App', async () => {
    Platform.OS = 'android';
    await renderRouter(
      { '(public)/app': () => null, '(panel)/painel/conteudo/[unitKey]/unidade': ConteudoUnidadeStub },
      { initialUrl: UNIT_CONTENT_URL },
    );
    await waitFor(() => expect(screen).toHavePathname('/app'));
  });
});

describe('Partes da Unidade no schema (8.7)', () => {
  it('unitEditorNode: só as partes do unitEditor, como listas; o rótulo da pendência desce pela regra', () => {
    const root = unitEditorNode(schemaFiles, editorSchema.unitEditor);
    expect(Object.keys(root.schema.properties as object)).toEqual(['usefulExpressions', 'badges']);
    // A regra desce pelo ramo do `type` do valor; sem valor, pelo primeiro ramo (sem `stageKey`).
    const stageBadge = { badges: [{ rule: { type: 'STAGE_COMPLETED', stageKey: 'stage-1' } }] };
    expect(pointerLabel(schemaFiles, root, '/badges/0/rule/stageKey', stageBadge)).toBe('Badges 1 › Regra › Estágio');
    expect(pointerLabel(schemaFiles, root, '/badges/0/rule/stageKey')).toBeNull();
    const countBadge = { badges: [{ rule: { type: 'EXTRA_HELP_COUNT', n: 2 } }] };
    expect(pointerLabel(schemaFiles, root, '/badges/0/rule/n', countBadge)).toMatch(/^Badges 1 › Regra › /);
    expect(pointerLabel(schemaFiles, root, '/badges/0/rule/n', stageBadge)).toBeNull();
    expect(pointerLabel(schemaFiles, root, '/usefulExpressions/2/examples/0')).toBe('Expressões Úteis 3 › Exemplos 1');
    expect(() => unitEditorNode({}, ['badges'])).toThrow();
    // Parte fora do schema não some em silêncio: lança, e a raiz da página fica nula.
    expect(() => unitEditorNode(schemaFiles, ['usefulExpressions', 'prizes'])).toThrow('prizes');
    expect(unitEditorRoot(schemaFiles, ['usefulExpressions', 'prizes'])).toBeNull();
    expect(unitEditorRoot(schemaFiles, ['badges', 'usefulExpressions'])).not.toBeNull();
    expect(unitEditorRoot(schemaFiles, 'badges')).toBeNull();
  });

  it('ruleBranches: um ramo com o `type` que não resolve fica de fora; os outros seguem', () => {
    const files = structuredClone(editorSchema.files) as Record<string, Record<string, unknown>>;
    const defs = files['unit.schema.json']!.$defs as Record<string, Record<string, unknown>>;
    (defs.stageCompletedRule!.properties as Record<string, unknown>).type = { $ref: '#/$defs/nowhere' };
    const rule = resolveNode(files as SchemaFiles, 'unit.schema.json', { $ref: '#/$defs/badgeRule' });
    const types = ruleBranches(files as SchemaFiles, rule).flatMap((branch) => branch.types);
    expect(types).toContain('UNIT_COMPLETED');
    expect(types).toContain('EXTRA_HELP_COUNT');
    expect(types).not.toContain('STAGE_COMPLETED');
  });

  it('unitContentProblems: só as do unit.json da Unidade dentro das partes', () => {
    const problem = (file: string, pointer: string) => ({ file, pointer, message: 'm', rule: 'R' });
    const found = unitContentProblems(
      [
        problem('units/unit-1/unit.json', '/badges/0/rule'),
        problem('units/unit-1/unit.json', '/stages'),
        problem('units/unit-2/unit.json', '/badges/0'),
        problem('units/unit-1/stages/stage-1.json', '/activities/0'),
        problem('content/units/unit-1/unit.json', '/usefulExpressions/1/term'),
      ],
      'unit-1',
      ['usefulExpressions', 'badges'],
    );
    expect(found.map((entry) => entry.pointer)).toEqual(['/badges/0/rule', '/usefulExpressions/1/term']);
  });
});
