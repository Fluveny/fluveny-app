// Matriz da 5.2 no App: Indicadores de conteúdo no Painel web (a Unidade, as
// linhas na ordem da Versão publicada, "—" sem eventos, "Removida" no fim, a
// ordenação por coluna, a planilha gerada no navegador, os estados e o Criador
// e o Administrador).
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
import PanelRoot from '../../app/(panel)/painel.web';
import Contas from '../../app/(panel)/painel/contas.web';
import PanelSignIn from '../../app/(panel)/painel/entrar.web';
import ContentMetrics from '../../app/(panel)/painel/indicadores-de-conteudo.web';
import UsageMetrics from '../../app/(panel)/painel/indicadores-de-uso.web';
import Previa from '../../app/(panel)/painel/previa.web';
import Root from '../../app/(public)/app';
import { mockResponse } from '../api/mocks/handlers';
import {
  forceMockContent,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_STAFF_PASSWORD,
  mockRoutes,
  resetMockStudents,
  seedMockAccount,
  setMockContentEmpty,
  forceMockDraftsDisabled,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { forgetCachedSession } from '../auth/session';
import {
  contentCsv,
  contentFilename,
  contentRows,
  METRIC_COLUMNS,
  nextSort,
  publishedVersionId,
  REMOVED_LABEL,
  sortRows,
  type ContentRow,
} from '../staff/content';
import { forgetLoadedScreens, screensImport } from '../staff/lazy';
import { EXPORT_LABEL, NO_EVENTS, sortLabel, UNIT_LABEL } from '../staff/PanelContent';
import type { PreviewUnit, PreviewVersion } from '../staff/preview';
import { EMAIL_FIELD, PANEL_SIGN_IN_TITLE, PASSWORD_FIELD, SIGN_IN_LABEL } from '../staff/PanelSignIn';
import { RETRY_LABEL } from '../staff/PanelShell';
import { clearSessionEnded } from '../staff/staff';
import { fileSaver } from '../staff/usage';
import { clearVisitorCache } from '../visitor/useVisitor';

jest.mock('../observability/sentry', () => {
  const actual = jest.requireActual('../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const CONTENT = '/api/v1/metrics/content';
const ADMIN = 'admin@fluveny.local';
const CREATOR = 'criador@fluveny.local';

/** Troca a resposta de uma rota (`MÉTODO caminho`) por um teste. */
let override: Partial<Record<string, () => Response | Promise<Response>>> = {};

type Sent = { method: string; path: string; query: URLSearchParams; headers: Headers };
const sent: Sent[] = [];

type Resolver = (request: Request) => unknown;
const routes = mockRoutes as unknown as Record<string, Record<string, Resolver>>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

function routeOf(path: string): string | undefined {
  if (routes[path]) return path;
  return Object.keys(routes).find((template) => new RegExp(`^${template.replace(/\{[^}]+\}/g, '[^/]+')}$`).test(path));
}

/** A API respondendo com os mocks de `routes.ts`. */
function apiResponds() {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = (init?.method ?? 'GET').toUpperCase();
    sent.push({ method, path: url.pathname, query: url.searchParams, headers: new Headers(init?.headers) });
    const forced = override[`${method} ${url.pathname}`];
    if (forced) return forced();
    if (url.pathname === '/api/v1/meta') return json({ data: { minAppVersion: '0.0.0', activityTypes: [] } });
    const template = routeOf(url.pathname);
    const resolve = template ? routes[template]?.[method.toLowerCase()] : undefined;
    if (!template || !resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${template}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
}

const gets = (path: string) => sent.filter((request) => request.method === 'GET' && request.path === path);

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
      '(panel)/painel/indicadores-de-conteudo': ContentMetrics,
      '(panel)/painel/indicadores-de-uso': UsageMetrics,
      '(panel)/painel/contas': Contas,
    },
    { initialUrl },
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const radio = (name: string) => screen.getByRole('radio', { name });

async function signIn(email: string) {
  await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
  await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), email);
  await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), MOCK_STAFF_PASSWORD);
  await fireEvent.press(button(SIGN_IN_LABEL));
  await screen.findByRole('header', { name: 'Prévia' });
}

/** Entra e abre Indicadores de conteúdo, já com a tabela. */
async function openContent(email = CREATOR) {
  await openApp('/painel/entrar');
  await signIn(email);
  await act(async () => router.replace('/painel/indicadores-de-conteudo'));
  await screen.findByTestId('content-table');
}

/** As `activityKey` das linhas, na ordem da tela. */
const rowKeys = () =>
  screen.getAllByTestId(/^content-row-/).map((node) => String(node.props.testID).slice('content-row-'.length));
const cell = (activityKey: string, key: string) => screen.getByTestId(`content-cell-${activityKey}-${key}`);

/** A Versão publicada da Prévia do mock: as Atividades com números e as sem eventos, na ordem dela. */
const PUBLISHED_WITH_NUMBERS = ['pv-greeting', 'pv-about-you', 'pv-gaps', 'pv-thanks'];

const os = Platform.OS;
const globals = globalThis as unknown as Record<string, unknown>;
const hadDocument = 'document' in globals;
const originalDocument = globals.document;
const fakeDocument = { documentElement: { lang: 'en' }, activeElement: null as unknown };
const loadScreens = async () => jest.requireActual<typeof import('../staff/screens')>('../staff/screens');

let saved: { blob: Blob; filename: string }[] = [];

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
  // Como em produção: sem a área Conteúdo (8.2), a raiz abre a Prévia. A área tem os testes dela (content-drafts).
  forceMockDraftsDisabled(true);
  screensImport.load = loadScreens;
  forgetLoadedScreens();
  override = {};
  sent.length = 0;
  saved = [];
  apiResponds();
  jest.spyOn(fileSaver, 'save').mockImplementation((blob, filename) => {
    saved.push({ blob, filename });
  });
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  clearSessionEnded();
});

afterEach(() => {
  Platform.OS = os;
  if (hadDocument) globals.document = originalDocument;
  else delete globals.document;
  jest.restoreAllMocks();
});

describe('Indicadores de conteúdo (5.2)', () => {
  it('a Criadora escolhe a Unidade e vê uma linha por Atividade da Versão publicada, na ordem dela, e a removida no fim', async () => {
    await openContent();
    expect(screen.getByRole('header', { name: 'Indicadores de conteúdo' })).toBeTruthy();
    expect(screen.getByLabelText(UNIT_LABEL)).toBeTruthy();
    expect(radio('Unit 1').props.accessibilityState).toMatchObject({ checked: true });
    expect(gets(CONTENT).at(-1)!.query.get('unitKey')).toBe('unit-1');
    const keys = rowKeys();
    // As 10 Atividades da publicada (4 Estágios) e, no fim, a removida.
    expect(keys).toHaveLength(11);
    expect(keys.at(-1)).toBe('pv-old-key');
    expect(keys.filter((key) => PUBLISHED_WITH_NUMBERS.includes(key))).toEqual(PUBLISHED_WITH_NUMBERS);
    expect(keys.indexOf('pv-greeting')).toBeLessThan(keys.indexOf('pv-bye'));
    // A linha: Estágio, posição, Tipo e activityKey.
    const greeting = within(screen.getByTestId('content-row-pv-greeting'));
    expect(greeting.getByText('1')).toBeTruthy();
    expect(greeting.getByText('2')).toBeTruthy();
    expect(greeting.getByText('choice')).toBeTruthy();
    expect(cell('pv-greeting', 'started')).toHaveTextContent('10');
    expect(cell('pv-greeting', 'averageResultPct')).toHaveTextContent('95,0%');
    expect(cell('pv-greeting', 'firstAttemptErrorPct')).toHaveTextContent('10,0%');
    expect(cell('pv-greeting', 'cantSpeakPct')).toHaveTextContent('—');
    expect(cell('pv-gaps', 'abandonmentPct')).toHaveTextContent('28,6%');
    // Publicada sem eventos: tudo "—".
    for (const column of METRIC_COLUMNS) expect(cell('pv-bye', column.key)).toHaveTextContent('—');
    // Só Visitantes: 0 iniciaram, o resto "—".
    expect(cell('pv-thanks', 'started')).toHaveTextContent('0');
    expect(cell('pv-thanks', 'averageResultPct')).toHaveTextContent('—');
    // A removida: "Removida", sem posição, o Tipo das conclusões.
    const removed = within(screen.getByTestId('content-row-pv-old-key'));
    expect(removed.getByText(REMOVED_LABEL)).toBeTruthy();
    expect(removed.getByText('speech')).toBeTruthy();
    expect(cell('pv-old-key', 'cantSpeakPct')).toHaveTextContent('66,7%');
  });

  it('ordenar por "Erro na 1ª tentativa": da maior para a menor com "—" no fim; de novo, inverte', async () => {
    await openContent();
    const error = METRIC_COLUMNS.find((column) => column.key === 'firstAttemptErrorPct')!;
    await fireEvent.press(button(sortLabel(error, null)));
    let keys = rowKeys();
    expect(keys.slice(0, 4)).toEqual(['pv-gaps', 'pv-about-you', 'pv-greeting', 'pv-old-key']);
    for (const key of keys.slice(4)) expect(cell(key, 'firstAttemptErrorPct')).toHaveTextContent('—');
    const desc = { key: 'firstAttemptErrorPct' as const, direction: 'desc' as const };
    await fireEvent.press(button(sortLabel(error, desc)));
    keys = rowKeys();
    expect(keys.slice(0, 4)).toEqual(['pv-old-key', 'pv-greeting', 'pv-about-you', 'pv-gaps']);
    for (const key of keys.slice(4)) expect(cell(key, 'firstAttemptErrorPct')).toHaveTextContent('—');
  });

  it('EXPORTAR PLANILHA gera o CSV no navegador com as linhas na ordem da tela, sem chamar a API', async () => {
    await openContent();
    const error = METRIC_COLUMNS.find((column) => column.key === 'firstAttemptErrorPct')!;
    await fireEvent.press(button(sortLabel(error, null)));
    const shown = rowKeys();
    const before = sent.length;
    await fireEvent.press(button(EXPORT_LABEL));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(sent.slice(before).filter((request) => request.path.startsWith('/api/v1/metrics'))).toHaveLength(0);
    expect(saved[0]!.filename).toBe('indicadores-de-conteudo-unit-1.csv');
    const bytes = new Uint8Array(await saved[0]!.blob.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = (await saved[0]!.blob.text()).split('\r\n');
    expect(lines[0]).toBe(
      'Estágio;Posição;Tipo;activityKey;Iniciaram;Resultado médio;Erro na 1ª tentativa;Abandono;Extra Help;Não posso falar agora',
    );
    expect(lines.slice(1, -1).map((line) => line.split(';')[3])).toEqual(shown);
    expect(lines.at(-1)).toBe('');
    expect(lines[1]).toBe('2;2;gaps;pv-gaps;7;60,0;80,0;28,6;0,0;');
    expect(lines).toContain('Removida;;speech;pv-old-key;3;100,0;0,0;0,0;0,0;66,7');
    expect(lines.find((line) => line.includes(';pv-bye;'))).toBe('3;1;choice;pv-bye;;;;;;');
  });

  it('Unidade sem eventos: o aviso e todas as linhas com "—", não é erro', async () => {
    setMockContentEmpty(true);
    await openContent();
    expect(screen.getByTestId('content-empty')).toHaveTextContent(NO_EVENTS);
    expect(screen.queryByTestId('content-error')).toBeNull();
    expect(rowKeys()).not.toContain('pv-old-key');
    for (const key of rowKeys())
      for (const column of METRIC_COLUMNS) expect(cell(key, column.key)).toHaveTextContent('—');
  });

  it('carregando e falha: o indicador, depois a mensagem e TENTAR DE NOVO, que lê de novo', async () => {
    forceMockContent({ status: 500, code: 'INTERNAL_ERROR' });
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    await act(async () => router.replace('/painel/indicadores-de-conteudo'));
    await screen.findByTestId('content-error');
    expect(screen.getByRole('alert')).toHaveTextContent('Algo deu errado do nosso lado. Tente de novo em instantes.');
    forceMockContent(null);
    await fireEvent.press(button(RETRY_LABEL));
    expect(await screen.findByTestId('content-table')).toBeTruthy();
  });

  it('o Administrador também vê a área e a tabela', async () => {
    await openContent(ADMIN);
    expect(screen.getByRole('link', { name: 'Indicadores de conteúdo' })).toBeTruthy();
    expect(rowKeys().at(-1)).toBe('pv-old-key');
  });

  it('a API do mock barra quem não tem sessão (401) e o Aluno (403), como a API', async () => {
    await openApp('/painel/entrar');
    let response = await fetch(`https://api.exemplo.test${CONTENT}?unitKey=unit-1`);
    expect(response.status).toBe(401);
    seedMockAccount('aluno@exemplo.test', 'senha1234');
    const login = await fetch('https://api.exemplo.test/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Fluveny-Client': 'web' },
      body: JSON.stringify({ email: 'aluno@exemplo.test', password: 'senha1234' }),
    });
    expect(login.status).toBe(200);
    response = await fetch(`https://api.exemplo.test${CONTENT}?unitKey=unit-1`, {
      headers: { 'X-Fluveny-Client': 'web' },
    });
    expect(response.status).toBe(403);
  });

  it('a API do mock recusa unitKey vazio ou só com espaços (400) e devolve a chave sem aparar', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    for (const unitKey of ['', '%20%20']) {
      const response = await fetch(`https://api.exemplo.test${CONTENT}?unitKey=${unitKey}`);
      expect(response.status).toBe(400);
    }
    const response = await fetch(`https://api.exemplo.test${CONTENT}?unitKey=unit-1%20`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { unitKey: 'unit-1 ', activities: [] } });
  });
});

describe('ordenação e planilha (5.2)', () => {
  const row = (activityKey: string, value: number | null, removed = false): ContentRow => ({
    activityKey,
    stage: removed ? null : 1,
    position: removed ? null : 1,
    type: 'choice',
    removed,
    numbers: {
      activityKey,
      activityType: 'choice',
      started: 1,
      firstCompletions: 1,
      averageResultPct: value,
      firstAttemptErrorPct: value,
      abandonmentPct: null,
      extraHelpPct: null,
      cantSpeakPct: null,
    },
  });

  it('um clique ordena da maior para a menor; outro inverte; outra coluna volta à maior', () => {
    const sort = nextSort(null, 'abandonmentPct');
    expect(sort).toEqual({ key: 'abandonmentPct', direction: 'desc' });
    expect(nextSort(sort, 'abandonmentPct')).toEqual({ key: 'abandonmentPct', direction: 'asc' });
    expect(nextSort(nextSort(sort, 'abandonmentPct'), 'started')).toEqual({ key: 'started', direction: 'desc' });
  });

  it('"—" fica no fim nas duas direções, e empates mantêm a ordem', () => {
    const rows = [row('a', null), row('b', 50), row('c', 0), row('d', 50), row('e', null)];
    const key = 'firstAttemptErrorPct' as const;
    expect(sortRows(rows, { key, direction: 'desc' }).map((r) => r.activityKey)).toEqual(['b', 'd', 'c', 'a', 'e']);
    expect(sortRows(rows, { key, direction: 'asc' }).map((r) => r.activityKey)).toEqual(['c', 'b', 'd', 'a', 'e']);
    expect(sortRows(rows, null).map((r) => r.activityKey)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('a planilha: BOM, ";", vírgula decimal, vazio no lugar de "—" e "Removida"', () => {
    const csv = contentCsv([row('x', 12.5), row('old', null, true)]);
    expect(csv.startsWith('\uFEFFEstágio;')).toBe(true);
    expect(csv).toContain('\r\n1;1;choice;x;1;12,5;12,5;;;\r\n');
    expect(csv).toContain('\r\nRemovida;;choice;old;1;;;;;\r\n');
    expect(contentFilename('unit-1')).toBe('indicadores-de-conteudo-unit-1.csv');
  });

  it('duas Versões: as linhas seguem a publicada, não a candidata mais recente', () => {
    const unit = {
      unitKey: 'unit-1',
      order: 1,
      title: 'Unit 1',
      // A candidata vem primeiro (mais recente).
      versions: [
        { versionId: 'sha256:candidata', createdAt: '2026-12-04T13:00:00Z', published: false },
        { versionId: 'sha256:publicada', createdAt: '2026-12-01T12:00:00Z', published: true },
      ],
    } as PreviewUnit;
    expect(publishedVersionId(unit)).toBe('sha256:publicada');
    // Sem publicada, a mais recente (como a Prévia abre).
    expect(publishedVersionId({ ...unit, versions: [unit.versions[0]!] })).toBe('sha256:candidata');

    const version = (versionId: string, keys: string[]) =>
      ({
        versionId,
        stages: [
          { stageKey: 's1', title: 'S1', activities: keys.map((activityKey) => ({ activityKey, type: 'choice' })) },
        ],
      }) as unknown as PreviewVersion;
    const versions = {
      'sha256:publicada': version('sha256:publicada', ['a', 'b']),
      'sha256:candidata': version('sha256:candidata', ['a', 'nova', 'b']),
    };
    const data = {
      unitKey: 'unit-1',
      activities: [row('a', 10).numbers!, row('nova', 20).numbers!],
    };
    const rows = contentRows(versions[publishedVersionId(unit) as keyof typeof versions], data);
    expect(rows.map((r) => [r.activityKey, r.stage, r.position, r.removed])).toEqual([
      ['a', 1, 1, false],
      ['b', 1, 2, false],
      // Só na candidata: com eventos, mas fora da publicada.
      ['nova', null, null, true],
    ]);
    expect(rows[1]!.numbers).toBeNull();
  });
});
