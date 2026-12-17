// Matriz da 8.6b no App do Aluno: a imagem remota (`source: remote`) desenhada
// pela URL que vem no `media` da visão, no mesmo quadro e com o mesmo rótulo da
// `bundled`; enquanto carrega, o quadro vazio; falha de carga ou chave sem URL,
// o `alt` em texto. No player, a opção remota do Guess Who do Estágio
// `choice-variants` do mock e o aviso de um Badge com arte remota (`newBadges[].media`).
import { act, render } from '@testing-library/react-native';
import { fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { AccessibilityInfo, Platform } from 'react-native';

import { RootStack } from '../../app/_layout';
import Root from '../../app/(public)/app';
import Player from '../../app/(student)/player';
import { mockResponse } from '../api/mocks/handlers';
import {
  CHOICE_VARIANTS_STAGE_KEY,
  MOCK_CREATED,
  MOCK_NO_CONTENT,
  MOCK_REMOTE_MEDIA_KEY,
  MOCK_REMOTE_MEDIA_URL,
  mockRoutes,
  resetMockStudentRecords,
  resetMockStudents,
  resetMockVisitorRecords,
} from '../api/mocks/routes';
import { AppProviders, createQueryClient } from '../AppProviders';
import { forgetCachedSession } from '../auth/session';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../auth/student';
import { badgeLabel } from '../badges/badges';
import { PRIVACY_VERSION, TERMS_VERSION } from '../legal/versions';
import { MediaImage } from '../media/registry';
import { RemoteMediaProvider, remoteMediaOf, remoteUrlOk } from '../media/remote';
import { CHECK_LABEL, CONTINUE_LABEL } from '../player/useEvaluation';
import { clearVisitorCache } from '../visitor/useVisitor';

const HIDDEN = { includeHiddenElements: true } as const;
const URL_A = 'https://media.exemplo.test/media/unit-2/image-a-1.png';
const URL_B = 'https://media.exemplo.test/media/unit-2/image-b-1.png';

describe('MediaImage com imagem remota (8.6)', () => {
  it('chave remota: a imagem pela URL, no quadro do tamanho pedido, com o alt como rótulo', async () => {
    await render(
      <RemoteMediaProvider media={[{ 'image-a': { url: URL_A } }]}>
        <MediaImage mediaKey="image-a" alt="A cat." size={72} />
      </RemoteMediaProvider>,
    );
    const frame = screen.getByRole('image', { name: 'A cat.' });
    expect(frame.props.testID).toBe('media-image-a');
    expect(frame.props.style).toEqual(expect.arrayContaining([{ width: 72, height: 72 }]));
    const image = screen.getByTestId('media-image-a-remote', HIDDEN);
    expect(image.props.source).toEqual({ uri: URL_A });
  });

  it('falha de carga: o alt em texto; outra URL para a mesma chave tenta de novo', async () => {
    const view = (url: string) => (
      <RemoteMediaProvider media={[{ 'image-a': { url } }]}>
        <MediaImage mediaKey="image-a" alt="A cat." />
      </RemoteMediaProvider>
    );
    await render(view(URL_A));
    await fireEvent(screen.getByTestId('media-image-a-remote', HIDDEN), 'error');
    expect(screen.getByTestId('media-image-a-missing')).toHaveTextContent('A cat.');
    expect(screen.queryByRole('image')).toBeNull();
    await screen.rerender(view(URL_B));
    expect(screen.getByTestId('media-image-a-remote', HIDDEN).props.source).toEqual({ uri: URL_B });
  });

  it('chave sem URL nem arte local: o alt em texto (como antes)', async () => {
    await render(
      <RemoteMediaProvider media={[{ other: { url: URL_A } }]}>
        <MediaImage mediaKey="image-a" alt="A cat." />
      </RemoteMediaProvider>,
    );
    expect(screen.getByTestId('media-image-a-missing')).toHaveTextContent('A cat.');
  });

  it('a arte local vem antes da URL; provedores se somam e o de dentro vence', async () => {
    await render(
      <RemoteMediaProvider media={[{ 'test-person': { url: URL_A }, 'image-a': { url: URL_A } }]}>
        <RemoteMediaProvider media={[{ 'image-a': { url: URL_B } }]}>
          <MediaImage mediaKey="test-person" alt="Local." />
          <MediaImage mediaKey="image-a" alt="Remote." />
        </RemoteMediaProvider>
      </RemoteMediaProvider>,
    );
    expect(screen.queryByTestId('media-test-person-remote', HIDDEN)).toBeNull();
    expect(screen.getByTestId('media-image-a-remote', HIDDEN).props.source).toEqual({ uri: URL_B });
  });

  it('remoteMediaOf: só URLs aceitas, de campos bem formados; a última vence', () => {
    const map = remoteMediaOf(
      undefined,
      null,
      [],
      { a: { url: URL_A }, b: { url: 'javascript:alert(1)' }, c: {}, d: null, e: { url: 3 } },
      { f: { url: 'data:image/png;base64,AA==' }, a: { url: URL_B }, g: { url: 'data:image/svg+xml;base64,AA==' } },
    );
    expect([...map]).toEqual([
      ['a', URL_B],
      ['f', 'data:image/png;base64,AA=='],
    ]);
  });

  it('remoteUrlOk: https e data:image png/jpeg sempre; http só em desenvolvimento; svg e outros nunca', () => {
    for (const dev of [true, false]) {
      expect(remoteUrlOk(URL_A, dev)).toBe(true);
      expect(remoteUrlOk('data:image/png;base64,AA==', dev)).toBe(true);
      expect(remoteUrlOk('data:image/jpeg;base64,AA==', dev)).toBe(true);
      expect(remoteUrlOk('data:image/svg+xml;base64,AA==', dev)).toBe(false);
      expect(remoteUrlOk('data:image/svg+xml,<svg/>', dev)).toBe(false);
      expect(remoteUrlOk('data:text/html;base64,AA==', dev)).toBe(false);
      expect(remoteUrlOk('javascript:alert(1)', dev)).toBe(false);
      expect(remoteUrlOk('file:///etc/passwd', dev)).toBe(false);
    }
    expect(remoteUrlOk('http://localhost:8080/media-local/a.png', true)).toBe(true);
    expect(remoteUrlOk('http://localhost:8080/media-local/a.png', false)).toBe(false);
  });

  it('a URL que falhou é tentada de novo quando a rede volta', async () => {
    await render(
      <RemoteMediaProvider media={[{ 'image-a': { url: URL_A } }]}>
        <MediaImage mediaKey="image-a" alt="A cat." />
      </RemoteMediaProvider>,
    );
    await act(async () => global.__setNetwork({ isConnected: false, isInternetReachable: false }));
    await fireEvent(screen.getByTestId('media-image-a-remote', HIDDEN), 'error');
    expect(screen.getByTestId('media-image-a-missing')).toHaveTextContent('A cat.');
    await act(async () => global.__setNetwork({ isConnected: true, isInternetReachable: true }));
    expect(screen.getByTestId('media-image-a-remote', HIDDEN).props.source).toEqual({ uri: URL_A });
  });
});

// O player do Aluno no Android, contra as rotas do mock.
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

const VARIANTS = mockRoutes['/api/v1/units/{unitKey}/stages/{stageKey}'].get(
  new Request(`http://mock/api/v1/units/unit-1/stages/${CHOICE_VARIANTS_STAGE_KEY}`),
).data;
type Choice = Extract<(typeof VARIANTS.activities)[number], { type: 'choice' }>;
const GUESS_WHO = VARIANTS.activities.find(
  (activity): activity is Choice => activity.type === 'choice' && activity.variant === 'guesswho',
)!;
const ITEM = GUESS_WHO.items[0]!;
const REMOTE_LETTER = String.fromCharCode(65 + ITEM.options.findIndex((o) => o.mediaKey === MOCK_REMOTE_MEDIA_KEY));
const REMOTE_ALT = ITEM.options.find((o) => o.mediaKey === MOCK_REMOTE_MEDIA_KEY)!.alt as string;
const PLAYER_URL = `/player?unidade=unit-1&estagio=${CHOICE_VARIANTS_STAGE_KEY}&atividade=${GUESS_WHO.activityKey}`;
const ATTEMPTS = '/api/v1/students/me/attempts';

const REMOTE_BADGE = {
  badgeKey: 'panel-badge',
  unitKey: 'unit-1',
  name: 'Panel Badge',
  mediaKey: 'image-badge-1',
  criteria: 'Answer a guess who.',
  media: { 'image-badge-1': { url: URL_A } },
};

let override: Partial<Record<string, (url: string, init?: RequestInit) => Promise<Response>>> = {};

function apiResponds() {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = new URL(url).pathname;
    const forced = override[`${method} ${path}`];
    if (forced) return forced(url, init);
    if (path === '/api/v1/meta') return json({ data: { minAppVersion: '0.0.0', activityTypes: [] } });
    const routes = mockRoutes as unknown as Record<string, Record<string, (request: Request) => unknown>>;
    const route = /^\/api\/v1\/units\/[^/]+\/stages\/[^/]+$/.test(path)
      ? '/api/v1/units/{unitKey}/stages/{stageKey}'
      : /^\/api\/v1\/units\/[^/]+$/.test(path)
        ? '/api/v1/units/{unitKey}'
        : path;
    const resolve = routes[route]?.[method.toLowerCase()];
    if (!resolve) return json({ code: 'NOT_FOUND' }, 404);
    const key = `${method} ${route}`;
    return mockResponse(resolve, new Request(url, init), MOCK_CREATED.has(key) ? 201 : 200, MOCK_NO_CONTENT.has(key));
  }) as jest.Mock;
}

async function signedUp(): Promise<StudentProfile> {
  const { data } = await mockRoutes['/api/v1/auth/signup'].post(
    new Request('http://mock/api/v1/auth/signup', {
      method: 'POST',
      headers: { 'X-Fluveny-Client': 'android' },
      body: JSON.stringify({
        email: 'remota@exemplo.test',
        password: 'segredo123',
        birthDate: '1990-05-20',
        name: 'Ana',
        acceptedTermsVersion: TERMS_VERSION,
        acceptedPrivacyVersion: PRIVACY_VERSION,
      }),
    }),
  );
  global.__secureStore.set('fluveny.session', data.sessionToken!);
  forgetCachedSession();
  return { ...data.student, emailConfirmed: true };
}

async function openPlayer() {
  const student = await signedUp();
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  client.setQueryData(STUDENT_QUERY_KEY, student);
  await renderRouter(
    {
      _layout: () => (
        <AppProviders client={client}>
          <RootStack />
        </AppProviders>
      ),
      '(public)/app': Root,
      '(student)/player': Player,
    },
    { initialUrl: PLAYER_URL },
  );
  return screen.findByTestId(`choice-${ITEM.itemKey}-${REMOTE_LETTER}-image`);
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
  apiResponds();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = os;
  jest.restoreAllMocks();
});

describe('imagem remota no player (8.6)', () => {
  it('critério de aceite: a opção remota do Guess Who mostra a imagem pela URL com o alt como rótulo', async () => {
    const image = await openPlayer();
    expect(image.props.accessibilityRole).toBe('image');
    expect(image.props.accessibilityLabel).toBe(REMOTE_ALT);
    const remote = screen.getByTestId(`choice-${ITEM.itemKey}-${REMOTE_LETTER}-image-remote`, HIDDEN);
    expect(remote.props.source).toEqual({ uri: MOCK_REMOTE_MEDIA_URL });
    // A bundled do mesmo item segue pelo registro local, igual a hoje.
    expect(screen.queryByTestId(`choice-${ITEM.itemKey}-A-image-remote`, HIDDEN)).toBeNull();
    expect(screen.getByTestId(`choice-${ITEM.itemKey}-A-image`).props.accessibilityRole).toBe('image');
  });

  it('a imagem remota que não carrega: o alt em texto, sem quebrar a Escolha', async () => {
    await openPlayer();
    await fireEvent(screen.getByTestId(`choice-${ITEM.itemKey}-${REMOTE_LETTER}-image-remote`, HIDDEN), 'error');
    expect(screen.getByTestId(`choice-${ITEM.itemKey}-${REMOTE_LETTER}-image-missing`)).toHaveTextContent(REMOTE_ALT);
  });

  it('Badge com arte remota nos newBadges: o aviso desenha a imagem pela URL', async () => {
    override[`POST ${ATTEMPTS}`] = async (url, init) => {
      const response = await mockResponse(
        mockRoutes[ATTEMPTS].post as (request: Request) => unknown,
        new Request(url, init),
        200,
        false,
      );
      const body = await response.json();
      return json({ data: { ...body.data, newBadges: [REMOTE_BADGE] } });
    };
    await openPlayer();
    await fireEvent.press(screen.getByTestId(`choice-${ITEM.itemKey}-A`));
    await fireEvent.press(screen.getByRole('button', { name: CHECK_LABEL }));
    await fireEvent.press(await screen.findByRole('button', { name: CONTINUE_LABEL }));
    const toast = await screen.findByTestId('badge-toast', HIDDEN);
    // O quadro da arte é a imagem com o rótulo do Badge; dentro, a imagem pela URL.
    const frame = within(toast).getByTestId(`media-${REMOTE_BADGE.mediaKey}`, HIDDEN);
    expect(frame.props.accessibilityRole).toBe('image');
    expect(frame.props.accessibilityLabel).toBe(badgeLabel(REMOTE_BADGE));
    const art = within(frame).getByTestId(`media-${REMOTE_BADGE.mediaKey}-remote`, HIDDEN);
    expect(art.props.source).toEqual({ uri: URL_A });
  });
});
