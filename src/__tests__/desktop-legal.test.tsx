// Matriz da 7.6 (política e termos no computador): no web, a partir de 960 px,
// a `LegalScreen` vira a página de leitura (logo e BACK no topo, o índice das
// seções à esquerda e o texto num cartão de até 760). A janela é trocada pelo
// `Dimensions.set`, como na 7.1; as posições das seções, pelo evento `layout`.
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { useFonts } from 'expo-font';
import { Dimensions, Platform, ScrollView, StyleSheet } from 'react-native';

import { queryClient, RootLayout } from '../../app/_layout';
import Root, { WELCOME_TITLE } from '../../app/(public)/app';
import PrivacyPolicy from '../../app/(public)/privacidade';
import TermsOfUse from '../../app/(public)/termos';
import UpdateRequired, { UPDATE_TITLE } from '../../app/atualize';
import { META_QUERY_KEY } from '../api/meta';
import {
  currentSection,
  LEGAL_BACK,
  LEGAL_SECTION_SLACK,
  LEGAL_SECTIONS_LABEL,
  resolveSection,
  versionLine,
} from '../legal/LegalScreen';
import { PRIVACY_PATH, TERMS_PATH } from '../legal/paths';
import { PRIVACY_POLICY } from '../legal/privacy';
import { TERMS_OF_USE } from '../legal/terms';
import { HOME_PATH } from '../navigation/home';
import { desktopType, layout, typography } from '../ui/tokens';

jest.mock('expo-font', () => ({
  ...jest.requireActual('expo-font'),
  useFonts: jest.fn(() => [true, null]),
}));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hideAsync: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('../observability/sentry', () => {
  const actual = jest.requireActual('../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

const routes = {
  _layout: RootLayout,
  '(public)/app': Root,
  '(public)/privacidade': PrivacyPolicy,
  '(public)/termos': TermsOfUse,
  atualize: UpdateRequired,
};

const os = Platform.OS;
const original = Dimensions.get('window');
const hidden = { includeHiddenElements: true };

function resize(width: number, height = 768) {
  const metrics = { width, height, scale: 1, fontScale: 1 };
  Dimensions.set({ window: metrics, screen: metrics });
}

function asWeb() {
  Platform.OS = 'web';
  const win = window as unknown as Record<string, unknown>;
  win.addEventListener ??= () => {};
  win.removeEventListener ??= () => {};
}

const open = (initialUrl: string) => renderRouter(routes, { initialUrl });
const columnStyle = () => StyleSheet.flatten(screen.getByTestId('column').props.style);
const items = () => screen.queryAllByTestId(/^legal-index-\d+$/);
const currentItems = () => items().filter((item) => item.props['aria-current'] === 'location');

/** As seções a 200 px uma da outra, depois de uma linha em 0 e um cartão em 40. */
const ROW_Y = 0;
const ARTICLE_Y = 40;
const sectionTop = (index: number) => 300 + 200 * index;

async function layoutSections(count: number) {
  await fireEvent(screen.getByTestId('legal-row'), 'layout', { nativeEvent: { layout: { y: ROW_Y } } });
  await fireEvent(screen.getByTestId('legal-article'), 'layout', { nativeEvent: { layout: { y: ARTICLE_Y } } });
  for (let index = 0; index < count; index++) {
    await fireEvent(screen.getByTestId(`legal-section-${index}`), 'layout', {
      nativeEvent: { layout: { y: sectionTop(index) } },
    });
  }
}

const scrollEvent = (y: number, content = 10_000) => ({
  nativeEvent: {
    contentOffset: { x: 0, y },
    contentSize: { width: 1100, height: content },
    layoutMeasurement: { width: 1100, height: 700 },
  },
});
const scrollBy = (y: number, content?: number) =>
  fireEvent.scroll(screen.getByTestId('legal-scroll'), scrollEvent(y, content));

let scrollTo: jest.SpyInstance;

beforeEach(() => {
  queryClient.clear();
  process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
  asWeb();
  resize(1280);
  (useFonts as jest.Mock).mockReturnValue([true, null]);
  global.__resetNetwork();
  global.fetch = jest.fn().mockResolvedValue(json({ data: { minAppVersion: '0.0.0', activityTypes: [] } }));
  scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
  scrollTo.mockClear();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  Platform.OS = os;
  Dimensions.set({ window: original, screen: original });
  jest.restoreAllMocks();
});

afterAll(() => queryClient.clear());

describe('política e termos no computador (7.6)', () => {
  it.each([
    [PRIVACY_PATH, PRIVACY_POLICY],
    [TERMS_PATH, TERMS_OF_USE],
  ])('%s a 1280: largura total, um h1, seções h2, o índice com todas e a primeira atual', async (path, doc) => {
    await open(path);
    expect(columnStyle().maxWidth).toBe('100%');
    // O topo: logo e BACK; sem o BACK do rodapé.
    const top = screen.getByTestId('legal-top');
    expect(within(top).getByTestId('logo', hidden)).toBeTruthy();
    expect(within(top).getByRole('button', { name: LEGAL_BACK })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: LEGAL_BACK })).toHaveLength(1);
    // Um só h1; as seções em h2.
    const headers = screen.getAllByRole('header');
    expect(headers.filter((header) => header.props['aria-level'] === undefined)).toHaveLength(1);
    const sections = headers.filter((header) => header.props['aria-level'] === 2);
    expect(sections.map((header) => header.props.children)).toEqual(doc.sections.map((section) => section.title));
    // O índice: navegação "Sections", um item por seção, a primeira atual.
    const nav = screen.getByTestId('legal-index');
    expect(nav.props.accessibilityRole).toBe('navigation');
    expect(nav.props.accessibilityLabel).toBe(LEGAL_SECTIONS_LABEL);
    expect(StyleSheet.flatten(nav.props.style).width).toBe(layout.legalIndex);
    expect(StyleSheet.flatten(nav.props.style).position).toBe('sticky');
    expect(items()).toHaveLength(doc.sections.length);
    for (const section of doc.sections) expect(within(nav).getByRole('link', { name: section.title })).toBeTruthy();
    expect(currentItems()).toEqual([items()[0]]);
    // O texto num cartão de até 760, corpo em 17/28; a versão e o aviso como antes.
    const article = StyleSheet.flatten(screen.getByTestId('legal-article').props.style);
    expect(article.maxWidth).toBe(layout.readingMax);
    const paragraph = StyleSheet.flatten(screen.getByText(doc.sections[0]!.paragraphs[0]!).props.style);
    expect(paragraph.fontSize).toBe(desktopType.reading.fontSize);
    expect(paragraph.lineHeight).toBe(desktopType.reading.lineHeight);
    expect(screen.getByTestId('legal-version')).toHaveTextContent(versionLine(doc));
    expect(screen.getByTestId('legal-provisional')).toBeTruthy();
  });

  it('tocar na seção 4 do índice rola até o título dela e a marca como atual', async () => {
    await open(PRIVACY_PATH);
    await layoutSections(PRIVACY_POLICY.sections.length);
    await fireEvent.press(screen.getByTestId('legal-index-3'));
    const y = ROW_Y + ARTICLE_Y + sectionTop(3) - LEGAL_SECTION_SLACK;
    expect(scrollTo).toHaveBeenCalledWith({ y, animated: true });
    expect(currentItems()).toEqual([items()[3]]);
    // A animação passa pela seção 2: o índice não pisca para ela.
    await fireEvent.scroll(screen.getByTestId('legal-scroll'), scrollEvent(sectionTop(2)));
    expect(currentItems()).toEqual([items()[3]]);
    // Chegou: segue na 4; daí em diante, a rolagem manda.
    await fireEvent.scroll(screen.getByTestId('legal-scroll'), scrollEvent(y));
    expect(currentItems()).toEqual([items()[3]]);
    await fireEvent.scroll(screen.getByTestId('legal-scroll'), scrollEvent(0));
    expect(currentItems()).toEqual([items()[0]]);
  });

  it('rolar o texto: passa do título da seção 3, ela fica atual', async () => {
    await open(PRIVACY_PATH);
    await layoutSections(PRIVACY_POLICY.sections.length);
    const title3 = ROW_Y + ARTICLE_Y + sectionTop(2);
    await fireEvent.scroll(screen.getByTestId('legal-scroll'), scrollEvent(title3 - LEGAL_SECTION_SLACK - 1));
    expect(currentItems()).toEqual([items()[1]]);
    await fireEvent.scroll(screen.getByTestId('legal-scroll'), scrollEvent(title3 - LEGAL_SECTION_SLACK));
    expect(currentItems()).toEqual([items()[2]]);
  });

  it('currentSection: a última com o título acima do topo mais a folga; antes da primeira, a primeira', () => {
    const tops = [100, 300, undefined, 700];
    expect(currentSection(tops, 0)).toBe(0);
    expect(currentSection(tops, 300 - LEGAL_SECTION_SLACK)).toBe(1);
    expect(currentSection(tops, 650)).toBe(1);
    expect(currentSection(tops, 5000)).toBe(3);
  });

  it('BACK do topo, aberta direto: vai à casa do App', async () => {
    await open(PRIVACY_PATH);
    await fireEvent.press(screen.getByTestId('legal-top-back'));
    expect(screen).toHavePathname(HOME_PATH);
  });

  it('BACK do topo, vinda da boas-vindas: volta a ela', async () => {
    await open(HOME_PATH);
    expect(await screen.findByText(WELCOME_TITLE)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('welcome-terms'));
    expect(screen).toHavePathname(TERMS_PATH);
    await fireEvent.press(screen.getByTestId('legal-top-back'));
    expect(screen).toHavePathname(HOME_PATH);
    expect(screen.getByText(WELCOME_TITLE)).toBeTruthy();
  });

  it('1280 → 800 → 1280: troca de layout sem remontar o texto; a seção atual sai da rolagem de agora', async () => {
    await open(PRIVACY_PATH);
    await layoutSections(PRIVACY_POLICY.sections.length);
    // Tocada a seção 4 no computador, a tela vai ao celular e lá rola até a seção 6.
    await fireEvent.press(screen.getByTestId('legal-index-3'));
    const paragraph = screen.getByText(PRIVACY_POLICY.sections[1]!.paragraphs[0]!);
    const scroll = screen.getByTestId('legal-scroll');
    await act(async () => resize(800));
    expect(screen.queryByTestId('legal-index')).toBeNull();
    expect(screen.queryByTestId('legal-top')).toBeNull();
    expect(screen.getByText(PRIVACY_POLICY.sections[1]!.paragraphs[0]!)).toBe(paragraph);
    expect(screen.getByTestId('legal-scroll')).toBe(scroll);
    await scrollBy(ROW_Y + ARTICLE_Y + sectionTop(5));
    await act(async () => resize(1280));
    expect(screen.getByTestId('legal-index')).toBeTruthy();
    expect(screen.getByText(PRIVACY_POLICY.sections[1]!.paragraphs[0]!)).toBe(paragraph);
    expect(screen.getByTestId('legal-scroll')).toBe(scroll);
    // O toque fixado de antes não vale mais: a atual é a da rolagem.
    expect(currentItems()).toEqual([items()[5]]);
  });

  it('o toque fixado vence em 1 s: depois, a rolagem do meio manda', async () => {
    await open(PRIVACY_PATH);
    await layoutSections(PRIVACY_POLICY.sections.length);
    const real = Date.now();
    const now = jest.spyOn(Date, 'now').mockReturnValue(real);
    await fireEvent.press(screen.getByTestId('legal-index-3'));
    await scrollBy(ROW_Y + ARTICLE_Y + sectionTop(1));
    expect(currentItems()).toEqual([items()[3]]);
    now.mockReturnValue(real + 1001);
    await scrollBy(ROW_Y + ARTICLE_Y + sectionTop(1));
    now.mockRestore();
    expect(currentItems()).toEqual([items()[1]]);
  });

  it('fim da página: a última seção fica atual; a tocada abaixo da dobra fica', async () => {
    const count = PRIVACY_POLICY.sections.length;
    // O conteúdo acaba antes de as duas últimas seções chegarem ao topo.
    const content = ROW_Y + ARTICLE_Y + sectionTop(count - 3) + LEGAL_SECTION_SLACK + 700;
    const end = content - 700;
    await open(PRIVACY_PATH);
    await layoutSections(count);
    await scrollBy(end, content);
    expect(currentItems()).toEqual([items()[count - 1]]);
    // Toque na penúltima: a rolagem para no fim, e ela segue atual, também numa rolagem de 1 px no fim.
    await fireEvent.press(screen.getByTestId(`legal-index-${count - 2}`));
    expect(currentItems()).toEqual([items()[count - 2]]);
    await scrollBy(end, content);
    await scrollBy(end + 0.5, content);
    expect(currentItems()).toEqual([items()[count - 2]]);
    // Saindo do fim, a rolagem manda de novo.
    await scrollBy(ROW_Y + ARTICLE_Y + sectionTop(1), content);
    expect(currentItems()).toEqual([items()[1]]);
  });

  it('resolveSection: fora do fim, a do topo; no fim, a última ou a tocada abaixo da dobra', () => {
    const tops = [100, 300, 500, 700];
    const at = (y: number) => ({ y, content: 1000, viewport: 600 });
    expect(resolveSection(tops, at(300), 3)).toBe(1);
    expect(resolveSection(tops, at(400), null)).toBe(3);
    expect(resolveSection(tops, at(400), 2)).toBe(2);
    expect(resolveSection(tops, at(400), 0)).toBe(3);
    // Conteúdo menor que a janela: não há fim a rolar.
    expect(resolveSection(tops, { y: 0, content: 500, viewport: 600 }, null)).toBe(0);
  });

  it('tocar antes de a seção ser medida: marca e rola quando o layout dela chega', async () => {
    await open(PRIVACY_PATH);
    await fireEvent.press(screen.getByTestId('legal-index-2'));
    expect(currentItems()).toEqual([items()[2]]);
    expect(scrollTo).not.toHaveBeenCalled();
    await layoutSections(PRIVACY_POLICY.sections.length);
    expect(scrollTo).toHaveBeenCalledWith({
      y: ROW_Y + ARTICLE_Y + sectionTop(2) - LEGAL_SECTION_SLACK,
      animated: true,
    });
  });

  it('janela baixa: o índice fixo tem teto na altura visível e rola por dentro', async () => {
    await open(PRIVACY_PATH);
    await fireEvent(screen.getByTestId('legal-scroll'), 'layout', { nativeEvent: { layout: { height: 640 } } });
    const style = StyleSheet.flatten(screen.getByTestId('legal-index').props.style) as Record<string, unknown>;
    expect(style.maxHeight).toBeLessThanOrEqual(640);
    expect(style.overflowY).toBe('auto');
  });

  it('o título de seção no web: h2 fora da ordem do Tab, para receber o foco do índice', async () => {
    await open(PRIVACY_PATH);
    const heading = screen.getByRole('header', { name: PRIVACY_POLICY.sections[0]!.title });
    expect(heading.props['aria-level']).toBe(2);
    expect(heading.props.tabIndex).toBe(-1);
  });

  it('BACK do topo com o App desatualizado: vai à tela de atualizar', async () => {
    global.fetch = jest.fn().mockResolvedValue(json({ data: { minAppVersion: '99.0.0', activityTypes: [] } }));
    await open(PRIVACY_PATH);
    await waitFor(() => expect(queryClient.getQueryData(META_QUERY_KEY)).toBeDefined());
    await act(async () => {});
    await fireEvent.press(screen.getByTestId('legal-top-back'));
    expect(await screen.findByText(UPDATE_TITLE)).toBeTruthy();
  });

  it.each([
    ['web a 800', () => resize(800)],
    [
      'Android a 1280',
      () => {
        Platform.OS = 'android';
      },
    ],
  ])('%s: igual a hoje (coluna, sem índice, BACK no rodapé, corpo de leitura)', async (_, setup) => {
    setup();
    await open(PRIVACY_PATH);
    expect(columnStyle().maxWidth).not.toBe('100%');
    expect(screen.queryByTestId('legal-index')).toBeNull();
    expect(screen.queryByTestId('legal-top')).toBeNull();
    expect(screen.getByRole('button', { name: LEGAL_BACK })).toBeTruthy();
    const paragraph = StyleSheet.flatten(screen.getByText(PRIVACY_POLICY.sections[0]!.paragraphs[0]!).props.style);
    expect(paragraph.fontSize).toBe(typography.reading.fontSize);
    const article = StyleSheet.flatten(screen.getByTestId('legal-article').props.style);
    expect(article.maxWidth).toBeUndefined();
    expect(article.borderWidth).toBeUndefined();
    // Um só h1; as seções em h2 no web, só `header` no Android.
    const headers = screen.getAllByRole('header');
    expect(headers).toHaveLength(PRIVACY_POLICY.sections.length + 1);
    const level = Platform.OS === 'web' ? 2 : undefined;
    expect(headers.filter((header) => header.props['aria-level'] === level)).toHaveLength(
      level === undefined ? headers.length : PRIVACY_POLICY.sections.length,
    );
  });
});
