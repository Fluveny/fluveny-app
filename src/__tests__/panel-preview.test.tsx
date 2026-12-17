// Matriz da 4.4 no App: a Prévia do Painel web (seletores, hash e COPIAR, a
// faixa, a lista (listitem com botão), o player em modo prévia, o painel lateral
// com pronome, nome e país, a Versão não encontrada) e o "nada gravado": a
// prévia nunca chama rota do Visitante nem do Aluno e não toca a loja do
// aparelho. O stub do Android fica no `staff-panel.test.tsx`. Uma linha por teste.
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from 'react-native';

import { RootStack } from '../../app/_layout';
import PanelRoot from '../../app/(panel)/painel.web';
import PanelSignIn from '../../app/(panel)/painel/entrar.web';
import Previa from '../../app/(panel)/painel/previa.web';
import Root from '../../app/(public)/app';
import { mockResponse } from '../api/mocks/handlers';
import {
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_PREVIEW_CANDIDATE,
  MOCK_PREVIEW_PUBLISHED,
  MOCK_STAFF_PASSWORD,
  mockRoutes,
  resetMockStudents,
  forceMockDraftsDisabled,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../auth/student';
import { forgetCachedSession } from '../auth/session';
import { forgetLoadedScreens, screensImport } from '../staff/lazy';
import { EMAIL_FIELD, PANEL_SIGN_IN_TITLE, PASSWORD_FIELD, SIGN_IN_LABEL } from '../staff/PanelSignIn';
import { DONE_LABEL as AVATAR_DONE } from '../player/types/AvatarActivity';
import { NAME_LABEL as DIALOGUE_NAME } from '../player/types/DialogueActivity';
import {
  COPIED,
  COPY_LABEL,
  COUNTRY_FIELD,
  NAME_FIELD,
  NO_ANSWERS,
  NO_STAGES,
  nextPosition,
  PREVIEW_BAND,
  RESTART_LABEL,
  UNIT_END,
} from '../staff/PanelPreview';
import { answerItems, previewChoicesOf, shortHash, versionLabel } from '../staff/preview';
import { clearSessionEnded } from '../staff/staff';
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

const CREATOR = 'criador@fluveny.local';
const ATTEMPTS = `/api/v1/admin/preview/versions/${encodeURIComponent(MOCK_PREVIEW_PUBLISHED)}/attempts`;

/** Troca a resposta de uma rota (`MÉTODO caminho`) por um teste. */
let override: Partial<Record<string, () => Response | Promise<Response>>> = {};

type Sent = { method: string; path: string; body: unknown };
const sent: Sent[] = [];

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
    const path = new URL(url).pathname;
    sent.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    const forced = override[`${method} ${path}`];
    if (forced) return forced();
    if (path === '/api/v1/meta') return json({ data: { minAppVersion: '0.0.0', activityTypes: [] } });
    const template = routeOf(path);
    const resolve = template ? routes[template]?.[method.toLowerCase()] : undefined;
    if (!template || !resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${template}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
}

let client = createQueryClient();

async function openPreview(ready = true) {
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
      '(panel)/painel/previa': Previa,
    },
    { initialUrl: '/painel/entrar' },
  );
  await screen.findByRole('header', { name: PANEL_SIGN_IN_TITLE });
  await fireEvent.changeText(screen.getByLabelText(EMAIL_FIELD), CREATOR);
  await fireEvent.changeText(screen.getByLabelText(PASSWORD_FIELD), MOCK_STAFF_PASSWORD);
  await fireEvent.press(screen.getByRole('button', { name: SIGN_IN_LABEL }));
  await screen.findByText(PREVIEW_BAND);
  if (!ready) return;
  await screen.findByTestId('preview-player');
  await screen.findByTestId('player-frame');
}

const player = () => within(screen.getByTestId('preview-player'));
const side = () => within(screen.getByTestId('preview-side'));
const previewPosts = () => sent.filter((request) => request.method === 'POST' && request.path.includes('/preview/'));

const isCurrent = (activityKey: string) =>
  screen.getByTestId(`preview-activity-${activityKey}`).props['aria-current'] === 'step';

/** Pula para a Atividade pela lista. */
async function jumpTo(activityKey: string) {
  await fireEvent.press(screen.getByTestId(`preview-activity-${activityKey}`));
  await waitFor(() => expect(isCurrent(activityKey)).toBe(true));
}

const lastPost = () => previewPosts().at(-1)?.body as { vars: Record<string, string>; pronounSet: string };

const os = Platform.OS;
const globals = globalThis as unknown as Record<string, unknown>;
const hadDocument = 'document' in globals;
const originalDocument = globals.document;
const fakeDocument = { documentElement: { lang: 'en' }, activeElement: null as unknown };
const loadScreens = async () => jest.requireActual<typeof import('../staff/screens')>('../staff/screens');
const writeText = jest.fn(async (_text: string) => {});

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  Platform.OS = 'web';
  const win = window as unknown as Record<string, unknown>;
  win.addEventListener ??= () => {};
  win.removeEventListener ??= () => {};
  globals.document = fakeDocument;
  Object.defineProperty(globalThis, 'navigator', {
    value: { ...(globalThis.navigator ?? {}), clipboard: { writeText } },
    configurable: true,
    writable: true,
  });
  writeText.mockClear();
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
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  clearSessionEnded();
});

afterEach(() => {
  Platform.OS = os;
  if (hadDocument) globals.document = originalDocument;
  else delete globals.document;
  jest.restoreAllMocks();
});

describe('Prévia de uma Versão de Unidade (4.4)', () => {
  it('lista as duas Versões, a publicada marcada e aberta, com o hash completo, COPIAR e a faixa', async () => {
    await openPreview();
    const published = screen.getByTestId(`preview-version-${MOCK_PREVIEW_PUBLISHED}`);
    const candidate = screen.getByTestId(`preview-version-${MOCK_PREVIEW_CANDIDATE}`);
    expect(published.props.accessibilityLabel).toContain('publicada');
    expect(published.props.accessibilityLabel).toContain(shortHash(MOCK_PREVIEW_PUBLISHED));
    expect(candidate.props.accessibilityLabel).not.toContain('publicada');
    // Unidade, Versão e pronome: radio com `checked` (o que o leitor de tela anuncia).
    expect(screen.getByRole('radio', { name: 'Unit 1', checked: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: published.props.accessibilityLabel, checked: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: candidate.props.accessibilityLabel, checked: false })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'they', checked: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'he', checked: false })).toBeTruthy();
    // O `aria-checked` que chega ao DOM do web está no `src/ui/__tests__/Pressable3DAria.test.tsx`.
    expect(screen.getByTestId('preview-hash').props.children).toBe(MOCK_PREVIEW_PUBLISHED);
    expect(screen.getByTestId('preview-hash').props.selectable).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: COPY_LABEL }));
    expect(writeText).toHaveBeenCalledWith(MOCK_PREVIEW_PUBLISHED);
    expect(await screen.findByText(COPIED)).toBeTruthy();
  });

  it('largura: o Painel largo sem o limite de 1200 px e as três colunas numa área que rola na horizontal', async () => {
    await openPreview();
    // O Jest não mede layout; a conta (240 + 24 + 440 + 24 + 320 = 1048 px) foi conferida no navegador.
    expect(StyleSheet.flatten(screen.getByTestId('panel-content').props.contentContainerStyle).maxWidth).toBe('100%');
    const scroll = screen.getByTestId('preview-scroll');
    expect(scroll.props.horizontal).toBe(true);
    expect(within(scroll).getByTestId('preview-side')).toBeTruthy();
  });

  it('computador (7.2): a 1280 px, o player da prévia segue sem o layout de computador (sem cena, sem painel, folha inferior)', async () => {
    const window = Dimensions.get('window');
    const wide = { width: 1280, height: 900, scale: 1, fontScale: 1 };
    Dimensions.set({ window: wide, screen: wide });
    try {
      await openPreview();
      expect(player().queryByTestId('player-scene', { includeHiddenElements: true })).toBeNull();
      expect(StyleSheet.flatten(player().getByTestId('player-top').props.style)?.borderBottomWidth).toBeUndefined();
      expect(StyleSheet.flatten(player().getByTestId('player-panel').props.style).width).toBeUndefined();
      // O Diálogo da prévia desenha a própria cena, como no celular.
      await jumpTo('meet-alex-dialogue');
      expect(player().getByTestId('dialogue-scene')).toBeTruthy();
    } finally {
      Dimensions.set({ window, screen: window });
    }
  });

  it('trocar para a candidata abre a Versão dela, com o hash dela', async () => {
    await openPreview();
    await fireEvent.press(screen.getByTestId(`preview-version-${MOCK_PREVIEW_CANDIDATE}`));
    await waitFor(() => expect(screen.getByTestId('preview-hash').props.children).toBe(MOCK_PREVIEW_CANDIDATE));
    expect(await screen.findByText('2. Say thanks (new)')).toBeTruthy();
    expect(sent.some((request) => request.path.endsWith(encodeURIComponent(MOCK_PREVIEW_CANDIDATE)))).toBe(true);
  });

  it('Versão fora do que a equipe vê: "Versão não encontrada."', async () => {
    override[`GET /api/v1/admin/preview/versions/${encodeURIComponent(MOCK_PREVIEW_PUBLISHED)}`] = () =>
      json({ code: 'UNIT_VERSION_NOT_FOUND' }, 404);
    await openPreview(false);
    expect(await screen.findByText('Versão não encontrada.')).toBeTruthy();
  });

  it('Versão sem Estágios (Unidade "em breve"): o aviso no lugar da lista, do player e das escolhas', async () => {
    const path = `/api/v1/admin/preview/versions/${encodeURIComponent(MOCK_PREVIEW_PUBLISHED)}`;
    override[`GET ${path}`] = async () => {
      const resolve = routes[routeOf(path)!]!.get!;
      const real = (await (await mockResponse(resolve, new Request(`http://api.test${path}`), 200, false)).json()) as {
        data: Record<string, unknown>;
      };
      return json({ data: { ...real.data, stages: [] } });
    };
    await openPreview(false);
    expect(await screen.findByText(NO_STAGES)).toBeTruthy();
    expect(screen.queryByTestId('preview-list')).toBeNull();
    expect(screen.queryByTestId('preview-player')).toBeNull();
    expect(screen.queryByText(UNIT_END)).toBeNull();
    expect(screen.queryByText(RESTART_LABEL)).toBeNull();
  });

  it('pular: o 3º Estágio, 2ª Atividade abre no player e fica marcada na lista', async () => {
    await openPreview();
    await jumpTo('pv-thanks');
    expect(player().getByText('STAGE 3 · See you')).toBeTruthy();
    expect(player().getByText('2 OF 2')).toBeTruthy();
    expect(player().getByText('Say thanks')).toBeTruthy();
    expect(isCurrent('alex-diary')).toBe(false);
  });

  it('a primeira Atividade que existe abre marcada', async () => {
    await openPreview();
    expect(isCurrent('alex-diary')).toBe(true);
    expect(player().getByText('STAGE 1 · Meet & Greet')).toBeTruthy();
  });

  it('teclado na lista: cada Atividade é um botão dentro de um listitem; o Enter do botão pula para ela', async () => {
    await openPreview();
    expect(screen.getByTestId('preview-list').props.role).toBe('list');
    const item = screen.getByTestId('preview-item-pv-gaps');
    expect(item.props.role).toBe('listitem');
    const button = within(item).getByRole('button', { name: 'Estágio 2, Atividade 2: Complete' });
    // Sem `selected` nem `onKeyDown` próprio: o estado é o `aria-current`, e o Enter e o Espaço são do
    // `Pressable` do react-native-web, que chama o `onPress`. O renderizador do Jest não tem esse
    // caminho de teclado; aqui o `press` faz o papel do Enter.
    expect(button.props.accessibilityState?.selected).toBeUndefined();
    expect(button.props.onKeyDown).toBeUndefined();
    await fireEvent.press(button);
    await waitFor(() => expect(player().getByText('STAGE 2 · About you')).toBeTruthy());
    expect(player().getByText('2 OF 2')).toBeTruthy();
    expect(isCurrent('pv-gaps')).toBe(true);
    expect(isCurrent('alex-diary')).toBe(false);
  });

  it('pular depois de errar: a folha e o rodapé da Atividade anterior somem', async () => {
    await openPreview();
    await jumpTo('pv-greeting');
    await fireEvent.press(screen.getByTestId('choice-pv-greeting-1-B'));
    await fireEvent.press(player().getByText('CHECK'));
    expect(await player().findByText('SEE ANSWER')).toBeTruthy();
    await jumpTo('alex-diary');
    expect(player().queryByText('SEE ANSWER')).toBeNull();
    expect(player().queryByText('CHECK')).toBeNull();
    expect(player().getByText('1 OF 2')).toBeTruthy();
    // O rodapé é o da Leitura, e ele avança.
    await fireEvent.press(player().getByText('CONTINUE'));
    await waitFor(() => expect(isCurrent('pv-greeting')).toBe(true));
  });

  it('Atividade sem Item: o painel lateral diz que não há resposta a corrigir', async () => {
    await openPreview();
    expect(side().getByText(NO_ANSWERS)).toBeTruthy();
  });

  it('trocar o pronome (they → he) e o nome re-renderiza a Atividade e o painel na hora', async () => {
    await openPreview();
    await jumpTo('pv-about-you');
    expect(side().getByText('They told Alex they are from Brazil.')).toBeTruthy();
    expect(side().getByText('Taylor is from Brazil.')).toBeTruthy();
    expect(player().getByText('About Taylor')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('preview-pronoun-he'));
    expect(await side().findByText('He told Alex he is from Brazil.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(NAME_FIELD), 'Ana');
    expect(await player().findByText('About Ana')).toBeTruthy();
    expect(side().getByText('Ana is from Brazil.')).toBeTruthy();
    // A Versão não foi buscada de novo.
    const versionGets = sent.filter((request) => request.method === 'GET' && request.path.includes('/versions/'));
    expect(versionGets).toHaveLength(1);
  });

  it('Nome em branco: o player e o envio usam Taylor; o campo segue vazio', async () => {
    await openPreview();
    await jumpTo('pv-about-you');
    await fireEvent.changeText(screen.getByLabelText(NAME_FIELD), 'Ana');
    expect(await player().findByText('About Ana')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(NAME_FIELD), '   ');
    expect(await player().findByText('About Taylor')).toBeTruthy();
    expect(side().getByText('Taylor is from Brazil.')).toBeTruthy();
    expect(screen.getByLabelText(NAME_FIELD).props.value).toBe('   ');
    await fireEvent.press(screen.getByTestId('choice-pv-about-you-1-A'));
    await fireEvent.press(player().getByText('CHECK'));
    await player().findByText('CONTINUE');
    expect(lastPost().vars).toMatchObject({ name: 'Taylor', country: 'Brazil' });
  });

  it('Ver resposta reenvia as escolhas da Tentativa, mesmo com o pronome trocado depois', async () => {
    await openPreview();
    await jumpTo('pv-greeting');
    await fireEvent.press(screen.getByTestId('choice-pv-greeting-1-B'));
    await fireEvent.press(player().getByText('CHECK'));
    const seeAnswer = await player().findByText('SEE ANSWER');
    await fireEvent.press(screen.getByTestId('preview-pronoun-he'));
    await fireEvent.changeText(screen.getByLabelText(NAME_FIELD), 'Ana');
    await fireEvent.press(seeAnswer);
    await player().findByText('CONTINUE');
    const [attempt, reveal] = previewPosts().map((request) => request.body as Record<string, unknown>);
    expect(previewPosts()).toHaveLength(2);
    expect(attempt).toMatchObject({ vars: { name: 'Taylor', country: 'Brazil' }, pronounSet: 'THEY' });
    expect(reveal?.vars).toEqual(attempt?.vars);
    expect(reveal?.pronounSet).toBe('THEY');
  });

  it('com o Aluno no cache (Bia, he): a prévia mostra Taylor e they, e envia as escolhas da prévia', async () => {
    const bia: StudentProfile = {
      email: 'bia@exemplo.test',
      name: 'Bia',
      country: 'Canada',
      pronounSet: 'HE',
      emailConfirmed: true,
      emailConfirmationOverdue: false,
    };
    await openPreview();
    // Depois da entrada (com o perfil no cache, a entrada iria à área do Aluno); a Atividade monta
    // de novo ao pular, já com o perfil no cache.
    await act(async () => {
      client.setQueryData(STUDENT_QUERY_KEY, bia);
    });
    await jumpTo('pv-about-you');
    expect(player().getByText('About Taylor')).toBeTruthy();
    expect(side().getByText('They told Alex they are from Brazil.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'they', checked: true })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('choice-pv-about-you-1-A'));
    await fireEvent.press(player().getByText('CHECK'));
    await player().findByText('CONTINUE');
    expect(lastPost()).toMatchObject({ vars: { name: 'Taylor', country: 'Brazil' }, pronounSet: 'THEY' });
    // O perfil seguiu no cache: a prévia não o usou nem o trocou.
    expect(client.getQueryData(STUDENT_QUERY_KEY)).toEqual(bia);
  });

  it('corrigir: a resposta certa vai à rota da prévia com as escolhas, mostra o Acerto e avança ao próximo Estágio', async () => {
    await openPreview();
    await jumpTo('pv-greeting');
    await fireEvent.press(screen.getByTestId('choice-pv-greeting-1-A'));
    await fireEvent.press(player().getByText('CHECK'));
    expect(await player().findByText('Nice job!')).toBeTruthy();
    expect(previewPosts()).toEqual([
      {
        method: 'POST',
        path: ATTEMPTS,
        body: {
          activityKey: 'pv-greeting',
          answer: { type: 'choice', items: [{ itemKey: 'pv-greeting-1', optionKey: 'hello' }] },
          vars: { name: 'Taylor', country: 'Brazil' },
          pronounSet: 'THEY',
        },
      },
    ]);
    // Sem selo de XP: a prévia não dá XP.
    expect(player().queryByText(/\+\d+ XP/)).toBeNull();
    await fireEvent.press(player().getByText('CONTINUE'));
    // Fim do Estágio 1: o Estágio 2, sem resumo.
    expect(await player().findByText('STAGE 2 · About you')).toBeTruthy();
  });

  it('a lacuna digitada vai com o nome trocado pelo token e o pronome escolhido', async () => {
    await openPreview();
    await fireEvent.press(screen.getByTestId('preview-pronoun-she'));
    await jumpTo('pv-gaps');
    await fireEvent.changeText(screen.getByTestId('gap-fill-gap-0'), 'Taylor');
    await fireEvent.press(player().getByText('CHECK'));
    expect(await player().findByText('Nice job!')).toBeTruthy();
    const body = previewPosts().at(-1)?.body as { answer: unknown; pronounSet: string };
    expect(body.answer).toEqual({ type: 'gaps', items: [{ itemKey: 'pv-gaps-1', value: '{name}' }] });
    expect(body.pronounSet).toBe('SHE');
  });

  it('nada gravado: percorrer a Unidade inteira, com erro, Ver resposta, Diálogo, Avatar e Swipe, não chama rota do Visitante nem do Aluno', async () => {
    // O Diálogo mostra as falas sem esperar a animação.
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await openPreview();
    // Estágio 1: a Leitura (sem correção) e a Escolha errada, com Ver resposta.
    await fireEvent.press(player().getByText('CONTINUE'));
    await waitFor(() => expect(player().getByText('2 OF 2')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('choice-pv-greeting-1-B'));
    await fireEvent.press(player().getByText('CHECK'));
    await fireEvent.press(await player().findByText('SEE ANSWER'));
    await fireEvent.press(await player().findByText('CONTINUE'));
    // Estágio 2.
    await waitFor(() => expect(player().getByText('STAGE 2 · About you')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('choice-pv-about-you-1-A'));
    await fireEvent.press(player().getByText('CHECK'));
    await fireEvent.press(await player().findByText('CONTINUE'));
    await waitFor(() => expect(player().getByText('2 OF 2')).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId('gap-fill-gap-0'), 'Taylor');
    await fireEvent.press(player().getByText('CHECK'));
    await fireEvent.press(await player().findByText('CONTINUE'));
    // Estágio 3.
    await waitFor(() => expect(player().getByText('STAGE 3 · See you')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('choice-pv-bye-1-A'));
    await fireEvent.press(player().getByText('CHECK'));
    await fireEvent.press(await player().findByText('CONTINUE'));
    await waitFor(() => expect(player().getByText('2 OF 2')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('choice-pv-thanks-1-A'));
    await fireEvent.press(player().getByText('CHECK'));
    await fireEvent.press(await player().findByText('CONTINUE'));
    // Estágio 4: o Diálogo troca o nome e o país; a escolha aparece no painel da prévia.
    await waitFor(() => expect(player().getByText('STAGE 4 · Your choices')).toBeTruthy());
    const dialogueName = await player().findByLabelText(DIALOGUE_NAME);
    expect(dialogueName.props.value).toBe('Taylor');
    await fireEvent.changeText(dialogueName, 'Kim');
    await fireEvent.press(player().getByRole('button', { name: 'CONTINUE' }));
    await fireEvent.press(await player().findByTestId('dialogue-country-CA'));
    await fireEvent.press(player().getByRole('button', { name: 'CONTINUE' }));
    await waitFor(() => expect(screen.getByLabelText(NAME_FIELD).props.value).toBe('Kim'));
    expect(screen.getByLabelText(COUNTRY_FIELD).props.value).toBe('Canada');
    await fireEvent.press(await player().findByRole('button', { name: 'CONTINUE' }));
    // O Avatar.
    await waitFor(() => expect(player().getByText('2 OF 4')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('avatar-skinTone-light-brown'));
    await fireEvent.press(screen.getByTestId('avatar-height-tall'));
    await fireEvent.press(screen.getByTestId('avatar-hair-curly'));
    await fireEvent.press(screen.getByTestId('avatar-eyes-green'));
    await fireEvent.press(player().getByRole('button', { name: AVATAR_DONE }));
    await fireEvent.press(await player().findByRole('button', { name: 'CONTINUE' }));
    // O Swipe: gosta de café, do resto não.
    await waitFor(() => expect(player().getByText('3 OF 4')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('swipe-like'));
    for (let card = 0; card < 4; card += 1) await fireEvent.press(screen.getByTestId('swipe-dislike'));
    await fireEvent.press(await player().findByRole('button', { name: 'CONTINUE' }));
    // A Escolha pelo gosto: o painel e a correção seguem o Swipe da prévia.
    await waitFor(() => expect(player().getByText('4 OF 4')).toBeTruthy());
    expect(side().getByText('Coffee, please.')).toBeTruthy();
    expect(side().queryByText('Tea, please.')).toBeNull();
    await fireEvent.press(player().getByText('Coffee, please.'));
    await fireEvent.press(player().getByText('CHECK'));
    expect(await player().findByText('Nice job!')).toBeTruthy();
    expect(lastPost()).toMatchObject({
      vars: { name: 'Kim', country: 'Canada', 'likes.coffee': 'like', 'likes.tea': 'dislike', 'avatar.hair': 'curly' },
      pronounSet: 'THEY',
    });
    await fireEvent.press(player().getByText('CONTINUE'));
    expect(await player().findByText(UNIT_END)).toBeTruthy();

    // A Tentativa errada, o reveal e as certas: tudo pela rota da prévia.
    expect(previewPosts().length).toBe(7);
    const outside = sent.filter((request) => request.path.includes('/visitor/') || request.path.includes('/students/'));
    expect(outside).toEqual([]);
    expect(sent.filter((request) => request.method === 'PUT')).toEqual([]);
    // A loja do aparelho não ganhou Variável, Progresso nem recibo; o cache do Aluno ficou vazio.
    expect(await visitorStore.variables()).toEqual({});
    expect(await visitorStore.progress()).toEqual([]);
    expect(await visitorStore.receipts()).toEqual([]);
    expect(client.getQueryData(STUDENT_QUERY_KEY) ?? null).toBeNull();
    await act(async () => {});
  });
});

describe('Prévia: funções puras (4.4)', () => {
  it('versionLabel: data, "publicada" e o hash abreviado', () => {
    const label = versionLabel({
      versionId: MOCK_PREVIEW_PUBLISHED,
      createdAt: '2026-12-01T12:00:00Z',
      published: true,
    });
    expect(label).toMatch(/^\d{2}\/12\/2026 \d{2}:\d{2} · publicada · sha256:000000000000…$/);
  });

  it('previewChoicesOf: o pronome vira o Conjunto, e chave fora do formato fica de fora', () => {
    expect(previewChoicesOf({ name: 'Ana', pronoun: 'she', 'likes.coffee': 'like', 'x y': 'z' }, 'she')).toEqual({
      vars: { name: 'Ana', country: 'Brazil', 'likes.coffee': 'like' },
      pronounSet: 'SHE',
    });
  });

  it('previewChoicesOf: Nome e País em branco vão como Taylor e Brazil', () => {
    expect(previewChoicesOf({ name: '  ', country: '' }, 'they')).toEqual({
      vars: { name: 'Taylor', country: 'Brazil' },
      pronounSet: 'THEY',
    });
  });

  it('answerItems: a opção certa pelo gosto do Swipe (personalized) e as áreas do Venn', () => {
    const choice = {
      activityKey: 'c',
      type: 'choice' as const,
      title: 't',
      xp: 10,
      items: [
        {
          itemKey: 'c-1',
          question: 'q',
          options: [
            { optionKey: 'a', text: 'Coffee' },
            { optionKey: 'b', text: 'Tea' },
          ],
          correctOptionKey: 'b',
          personalized: [{ whenLikes: 'coffee', correctOptionKey: 'a' }],
          justification: 'j',
        },
      ],
    };
    expect(answerItems(choice, {}, 'they')[0]?.accepted).toEqual(['Tea']);
    expect(answerItems(choice, { 'likes.coffee': 'like' }, 'they')[0]?.accepted).toEqual(['Coffee']);
    const venn = {
      activityKey: 'v',
      type: 'venn' as const,
      title: 't',
      xp: 10,
      items: [{ itemKey: 'i', label: 'Coffee', alexLikes: true, swipeItemKey: 'coffee', sentences: {} as never }],
    };
    expect(answerItems(venn, { 'likes.coffee': 'like' }, 'they')[0]?.accepted).toEqual(['Os dois gostam']);
    expect(answerItems(venn, {}, 'they')[0]?.accepted).toEqual(['Só Alex gosta']);
  });

  it('nextPosition: pula Estágio vazio e termina no fim da Unidade', () => {
    const stage = (n: number) => ({ stageKey: `s${n}`, title: 't', activities: Array(n).fill({}) as never[] });
    const version = { stages: [stage(1), stage(0), stage(2)] } as never;
    expect(nextPosition(version, { stage: 0, activity: 0 })).toEqual({ stage: 2, activity: 0 });
    expect(nextPosition(version, { stage: 2, activity: 0 })).toEqual({ stage: 2, activity: 1 });
    expect(nextPosition(version, { stage: 2, activity: 1 })).toBeNull();
    // O começo: antes do primeiro Estágio, um Estágio vazio fica para trás.
    const emptyFirst = { stages: [stage(0), stage(2)] } as never;
    expect(nextPosition(emptyFirst, { stage: -1, activity: 0 })).toEqual({ stage: 1, activity: 0 });
    expect(nextPosition({ stages: [stage(0)] } as never, { stage: -1, activity: 0 })).toBeNull();
  });
});
