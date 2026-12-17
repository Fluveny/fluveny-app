// Matriz da 5.1 no App: Indicadores de uso no Painel web (números do período,
// troca de período por atalho e por De/Até, validação das datas, EXPORTAR
// PLANILHA, erro com TENTAR DE NOVO, período sem eventos e só o Administrador).
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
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
  forceMockUsage,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_STAFF_PASSWORD,
  mockRoutes,
  resetMockStudents,
  setMockUsageEmpty,
  forceMockDraftsDisabled,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { forgetCachedSession } from '../auth/session';
import { forgetLoadedScreens, screensImport } from '../staff/lazy';
import {
  APPLY_LABEL,
  DATE_INVALID,
  EXPORT_LABEL,
  FROM_FIELD,
  PERIOD_LABEL,
  PERIOD_REFUSED,
  PERIOD_TOO_LONG,
  periodSummary,
  TO_BEFORE_FROM,
  TO_FIELD,
  TO_IN_FUTURE,
  validatePeriod,
} from '../staff/PanelUsage';
import { EMAIL_FIELD, PANEL_SIGN_IN_TITLE, PASSWORD_FIELD, SIGN_IN_LABEL } from '../staff/PanelSignIn';
import { RETRY_LABEL } from '../staff/PanelShell';
import { clearSessionEnded } from '../staff/staff';
import {
  addDays,
  brDate,
  fileSaver,
  formatUsageValue,
  parseBrDate,
  shortcutPeriod,
  todayInSaoPaulo,
  USAGE_GROUPS,
  usageFilename,
} from '../staff/usage';
import { clearVisitorCache } from '../visitor/useVisitor';

jest.mock('../observability/sentry', () => {
  const actual = jest.requireActual('../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const USAGE = '/api/v1/metrics/usage';
const EXPORT = '/api/v1/metrics/usage/export';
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
const lastQuery = (path: string) => {
  const query = gets(path).at(-1)!.query;
  return { from: query.get('from'), to: query.get('to') };
};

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
/** O cartão de número pelo rótulo, lido como "rótulo: valor". */
const stat = (label: string, value: string) => screen.getByLabelText(`${label}: ${value}`);

async function signIn(email: string) {
  await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
  await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), email);
  await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), MOCK_STAFF_PASSWORD);
  await fireEvent.press(button(SIGN_IN_LABEL));
  await screen.findByRole('header', { name: 'Prévia' });
}

/** Entra como Administrador e abre Indicadores de uso, já com os números. */
async function openUsage() {
  await openApp('/painel/entrar');
  await signIn(ADMIN);
  await act(async () => router.replace('/painel/indicadores-de-uso'));
  await screen.findByTestId('usage-numbers');
}

const today = todayInSaoPaulo();

/**
 * As linhas da planilha, na ordem, escritas à mão: a mesma lista literal do
 * `UsageIndicatorsMongoIT` da API. A tela mostra as linhas 1 a 19 (sem o
 * período e sem a distribuição das notas). Mudou um rótulo, mude os dois testes.
 */
const CSV_LABELS = [
  'Período',
  'SM-1 Concluíram uma Unidade em até 30 dias (aproximação, %)',
  'SM-2 Conversão de Visitante (%)',
  'SM-3 Alcance (Alunos cadastrados)',
  'SM-4 Voltaram em 2 dias na primeira semana (%)',
  'SM-5 Falas respondidas (%)',
  'SM-6 Confiança 4 ou 5 (%)',
  'Alunos cadastrados',
  'Cadastros vindos do Visitante',
  'Sessões de Visitante',
  'Visitantes que concluíram o Estágio 1',
  'Alunos ativos (7 dias até o fim do período)',
  'Estágios concluídos por Alunos',
  'Unidades concluídas',
  'Dias com Atividade concluída por Aluno (média)',
  'Falas respondidas',
  'Falas puladas',
  'Respostas da pesquisa',
  'Confiança (média)',
  'Nota geral (média)',
  'Confiança: respostas com nota 1',
  'Confiança: respostas com nota 2',
  'Confiança: respostas com nota 3',
  'Confiança: respostas com nota 4',
  'Confiança: respostas com nota 5',
  'Nota geral: respostas com nota 1',
  'Nota geral: respostas com nota 2',
  'Nota geral: respostas com nota 3',
  'Nota geral: respostas com nota 4',
  'Nota geral: respostas com nota 5',
];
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

describe('Indicadores de uso (5.1)', () => {
  it('abre nos últimos 30 dias com os números do período, agrupados', async () => {
    await openUsage();
    expect(screen.getByRole('header', { name: 'Indicadores de uso' })).toBeTruthy();
    expect(screen.getByLabelText(PERIOD_LABEL)).toBeTruthy();
    expect(radio('Últimos 30 dias').props.accessibilityState).toMatchObject({ checked: true });
    expect(radio('Últimos 7 dias').props.accessibilityState).toMatchObject({ checked: false });
    const period = { from: addDays(today, -29), to: today };
    expect(lastQuery(USAGE)).toEqual(period);
    expect(screen.getByLabelText(FROM_FIELD).props.value).toBe(brDate(period.from));
    expect(screen.getByLabelText(TO_FIELD).props.value).toBe(brDate(period.to));
    expect(screen.getByText(periodSummary(period))).toBeTruthy();
    for (const group of USAGE_GROUPS) expect(screen.getByRole('header', { name: group.title })).toBeTruthy();
    // O mock dá números fixos por dia: 30 dias.
    expect(stat('Alunos cadastrados', '90')).toBeTruthy();
    expect(stat('SM-3 Alcance (Alunos cadastrados)', '90')).toBeTruthy();
    expect(stat('Cadastros vindos do Visitante', '60')).toBeTruthy();
    expect(stat('Sessões de Visitante', '180')).toBeTruthy();
    expect(stat('SM-1 Concluíram uma Unidade em até 30 dias (aproximação, %)', '33,3%')).toBeTruthy();
    expect(stat('SM-2 Conversão de Visitante (%)', '50,0%')).toBeTruthy();
    expect(stat('SM-5 Falas respondidas (%)', '83,3%')).toBeTruthy();
    expect(stat('SM-6 Confiança 4 ou 5 (%)', '75,0%')).toBeTruthy();
    expect(stat('Dias com Atividade concluída por Aluno (média)', '1,5')).toBeTruthy();
    expect(stat('Alunos ativos (7 dias até o fim do período)', '14')).toBeTruthy();
    expect(stat('Confiança (média)', '4,3')).toBeTruthy();
  });

  it('os rótulos da tela, na ordem, são os da planilha da API (lista literal)', async () => {
    await openUsage();
    const labels = screen
      .getAllByTestId(/^usage-stat-/)
      .map((node) => String(node.props.testID).slice('usage-stat-'.length));
    expect(labels).toEqual(CSV_LABELS.slice(1, 20));
  });

  it('troca de período pelo atalho e por De/Até com APLICAR', async () => {
    await openUsage();
    await fireEvent.press(radio('Últimos 7 dias'));
    expect(await screen.findByLabelText('Alunos cadastrados: 21')).toBeTruthy();
    expect(lastQuery(USAGE)).toEqual({ from: addDays(today, -6), to: today });
    expect(radio('Últimos 7 dias').props.accessibilityState).toMatchObject({ checked: true });

    const from = addDays(today, -1);
    await fireEvent.changeText(screen.getByLabelText(FROM_FIELD), brDate(from));
    await fireEvent.changeText(screen.getByLabelText(TO_FIELD), brDate(today));
    await fireEvent.press(button(APPLY_LABEL));
    expect(await screen.findByLabelText('Alunos cadastrados: 6')).toBeTruthy();
    expect(lastQuery(USAGE)).toEqual({ from, to: today });
    // Período próprio: nenhum atalho marcado.
    for (const label of ['Últimos 7 dias', 'Últimos 30 dias', 'Este semestre', 'Semestre anterior']) {
      expect(radio(label).props.accessibilityState).toMatchObject({ checked: false });
    }

    await fireEvent.press(radio('Semestre anterior'));
    const previous = shortcutPeriod('previousSemester', today);
    await waitFor(() => expect(lastQuery(USAGE)).toEqual(previous));
    expect(screen.getByLabelText(FROM_FIELD).props.value).toBe(brDate(previous.from));
  });

  it('data inválida, fim antes do início, fim no futuro e mais de 366 dias: erro no campo, nada é pedido', async () => {
    await openUsage();
    const before = gets(USAGE).length;
    await fireEvent.changeText(screen.getByLabelText(FROM_FIELD), '31/02/2026');
    await fireEvent.press(button(APPLY_LABEL));
    expect(screen.getByText(DATE_INVALID)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText(FROM_FIELD), brDate(today));
    await fireEvent.changeText(screen.getByLabelText(TO_FIELD), brDate(addDays(today, -1)));
    await fireEvent.press(button(APPLY_LABEL));
    expect(screen.getByText(TO_BEFORE_FROM)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText(TO_FIELD), brDate(addDays(today, 1)));
    await fireEvent.press(button(APPLY_LABEL));
    expect(screen.getByText(TO_IN_FUTURE)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText(FROM_FIELD), brDate(addDays(today, -366)));
    await fireEvent.changeText(screen.getByLabelText(TO_FIELD), brDate(today));
    await fireEvent.press(button(APPLY_LABEL));
    expect(screen.getByText(PERIOD_TOO_LONG)).toBeTruthy();
    expect(gets(USAGE)).toHaveLength(before);
  });

  it('EXPORTAR PLANILHA baixa o CSV do período escolhido, sem identificador', async () => {
    await openUsage();
    await fireEvent.press(radio('Últimos 7 dias'));
    await screen.findByLabelText('Alunos cadastrados: 21');
    await fireEvent.press(button(EXPORT_LABEL));
    await waitFor(() => expect(saved).toHaveLength(1));
    const period = { from: addDays(today, -6), to: today };
    expect(lastQuery(EXPORT)).toEqual(period);
    expect(gets(EXPORT).at(-1)!.headers.get('Accept')).toContain('text/csv');
    expect(saved[0]!.filename).toBe(usageFilename(period));
    expect(saved[0]!.filename).toBe(`indicadores-de-uso-${period.from}-a-${period.to}.csv`);
    const bytes = new Uint8Array(await saved[0]!.blob.arrayBuffer());
    // O BOM do UTF-8 (o `text()` do Blob o tira ao decodificar).
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = await saved[0]!.blob.text();
    expect(csv).toContain(`Período;${brDate(period.from)} a ${brDate(period.to)}\r\n`);
    expect(csv).toContain('Alunos cadastrados;21\r\n');
    expect(csv).toContain('SM-2 Conversão de Visitante (%);50,0\r\n');
    expect(csv).toContain('Confiança: respostas com nota 5;14\r\n');
    // As mesmas linhas da tela, mais a distribuição da pesquisa.
    for (const group of USAGE_GROUPS) for (const row of group.rows) expect(csv).toContain(`${row.label};`);
    expect(csv).not.toMatch(/@|[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(button(EXPORT_LABEL).props.accessibilityState).not.toMatchObject({ busy: true });
  });

  it.each([
    [400, 'VALIDATION_FAILED', PERIOD_REFUSED],
    [500, 'INTERNAL_ERROR', 'Algo deu errado do nosso lado. Tente de novo em instantes.'],
  ])('exportar com %s %s da API: nada é salvo e a mensagem certa', async (status, code, message) => {
    await openUsage();
    override[`GET ${EXPORT}`] = () => json({ code }, status);
    await fireEvent.press(button(EXPORT_LABEL));
    expect(await screen.findByTestId('usage-export-failure')).toHaveTextContent(message);
    expect(saved).toHaveLength(0);
    expect(button(EXPORT_LABEL).props.accessibilityState).not.toMatchObject({ busy: true });
  });

  it('exportar sem rede: a mensagem e o botão volta', async () => {
    await openUsage();
    override[`GET ${EXPORT}`] = () => Promise.reject(new TypeError('Network request failed'));
    await fireEvent.press(button(EXPORT_LABEL));
    expect(await screen.findByTestId('usage-export-failure')).toHaveTextContent(
      'Sem conexão. Confira a internet e tente de novo.',
    );
    expect(saved).toHaveLength(0);
    delete override[`GET ${EXPORT}`];
    await fireEvent.press(button(EXPORT_LABEL));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(screen.queryByTestId('usage-export-failure')).toBeNull();
  });

  it('falha ao carregar: a mensagem e TENTAR DE NOVO, que lê de novo', async () => {
    forceMockUsage({ status: 500, code: 'INTERNAL_ERROR' });
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await act(async () => router.replace('/painel/indicadores-de-uso'));
    await screen.findByTestId('usage-error');
    expect(screen.getByRole('alert')).toHaveTextContent('Algo deu errado do nosso lado. Tente de novo em instantes.');
    forceMockUsage(null);
    await fireEvent.press(button(RETRY_LABEL));
    expect(await screen.findByTestId('usage-numbers')).toBeTruthy();
  });

  it('400 da API no período: a mensagem de período', async () => {
    forceMockUsage({ status: 400, code: 'VALIDATION_FAILED' });
    await openApp('/painel/entrar');
    await signIn(ADMIN);
    await act(async () => router.replace('/painel/indicadores-de-uso'));
    await screen.findByTestId('usage-error');
    expect(screen.getByRole('alert')).toHaveTextContent(PERIOD_REFUSED);
  });

  it('período sem eventos: zeros e "—", não é erro', async () => {
    setMockUsageEmpty(true);
    await openUsage();
    expect(screen.queryByTestId('usage-error')).toBeNull();
    expect(stat('Alunos cadastrados', '0')).toBeTruthy();
    expect(stat('SM-3 Alcance (Alunos cadastrados)', '0')).toBeTruthy();
    expect(stat('SM-2 Conversão de Visitante (%)', '—')).toBeTruthy();
    expect(stat('Confiança (média)', '—')).toBeTruthy();
    expect(stat('Dias com Atividade concluída por Aluno (média)', '—')).toBeTruthy();
  });

  it('só o Administrador: o Criador não vê o item e a rota volta à Prévia, sem pedir os números', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    expect(screen.queryByRole('link', { name: 'Indicadores de uso' })).toBeNull();
    await act(async () => router.replace('/painel/indicadores-de-uso'));
    await waitFor(() => expect(screen).toHavePathname('/painel/previa'));
    expect(gets(USAGE)).toHaveLength(0);
  });

  it('a API do mock barra o Criador (403) como a API', async () => {
    await openApp('/painel/entrar');
    await signIn(CREATOR);
    const response = await fetch(`https://api.exemplo.test${USAGE}?from=${today}&to=${today}`);
    expect(response.status).toBe(403);
  });
});

describe('período e números (5.1)', () => {
  it('atalhos: 7 e 30 dias contando hoje, o semestre até hoje e o semestre anterior inteiro', () => {
    expect(shortcutPeriod('last7', '2026-12-05')).toEqual({ from: '2026-11-29', to: '2026-12-05' });
    expect(shortcutPeriod('last30', '2026-12-05')).toEqual({ from: '2026-11-06', to: '2026-12-05' });
    expect(shortcutPeriod('semester', '2026-12-05')).toEqual({ from: '2026-07-01', to: '2026-12-05' });
    expect(shortcutPeriod('semester', '2026-03-10')).toEqual({ from: '2026-01-01', to: '2026-03-10' });
    expect(shortcutPeriod('previousSemester', '2026-12-05')).toEqual({ from: '2026-01-01', to: '2026-06-30' });
    expect(shortcutPeriod('previousSemester', '2026-03-10')).toEqual({ from: '2025-07-01', to: '2025-12-31' });
    expect(shortcutPeriod('last7', '2026-03-02')).toEqual({ from: '2026-02-24', to: '2026-03-02' });
  });

  it('datas DD/MM/AAAA: válidas, inexistentes e fora do formato', () => {
    expect(parseBrDate('05/12/2026')).toBe('2026-12-05');
    expect(parseBrDate('5/1/2026')).toBe('2026-01-05');
    expect(parseBrDate('29/02/2028')).toBe('2028-02-29');
    expect(parseBrDate('29/02/2026')).toBeNull();
    expect(parseBrDate('2026-12-05')).toBeNull();
    expect(parseBrDate('')).toBeNull();
  });

  it('validatePeriod: 366 dias valem, 367 não', () => {
    expect(validatePeriod('01/11/2025', '01/11/2026', '2026-12-05')).toEqual({
      period: { from: '2025-11-01', to: '2026-11-01' },
    });
    expect(validatePeriod('01/11/2025', '02/11/2026', '2026-12-05')).toEqual({ fromError: PERIOD_TOO_LONG });
    expect(validatePeriod('x', 'y', '2026-12-05')).toEqual({ fromError: DATE_INVALID, toError: DATE_INVALID });
  });

  it('formato: milhar, uma casa com vírgula, % e "—"', () => {
    expect(formatUsageValue({ kind: 'count', value: 1234 })).toBe('1.234');
    expect(formatUsageValue({ kind: 'pct', value: 66.7 })).toBe('66,7%');
    expect(formatUsageValue({ kind: 'pct', value: 50 })).toBe('50,0%');
    expect(formatUsageValue({ kind: 'decimal', value: 1.5 })).toBe('1,5');
    expect(formatUsageValue({ kind: 'pct', value: null })).toBe('—');
  });
});
