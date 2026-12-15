// Tokens da direção A · Chunky Campus, escritos a partir do frontmatter do
// DESIGN.md (cópia em ./design.yaml). O teste tokens.test.ts compara cada valor
// com o YAML. Este é o único lugar do App com cor em hex ou número de design:
// telas e componentes importam daqui (regra `fluveny/no-hex-color` no eslint).
import type { TextStyle } from 'react-native';

export const color = {
  blue: '#155DFC',
  blueDk: '#0B3FB8',
  blueMd: '#D5E2FF',
  blueLt: '#E8EFFF',
  red: '#E7000B',
  redDk: '#A30008',
  redLt: '#FFE8E9',
  gold: '#FFC83D',
  goldDk: '#D99A00',
  goldLt: '#FFF1CC',
  goldText: '#7A5A00',
  teal: '#00B39A',
  tealDk: '#00806E',
  tealLt: '#E0F7F3',
  ink: '#14213D',
  muted: '#6A7591',
  mutedStrong: '#5B6680',
  faint: '#A2ABBF',
  line: '#E1E7F2',
  lineDk: '#CDD5E3',
  surface: '#FFFFFF',
  canvas: '#F3F6FC',
  wall: '#D9E6FF',
  paper: '#FFFBEF',
  paperLine: '#F3E3B5',
  scrim: 'rgba(20,33,61,0.45)',
} as const;

export type ColorToken = keyof typeof color;

/**
 * Famílias carregadas no layout raiz, uma por peso (no Android, o peso vem do
 * arquivo da fonte, não de `fontWeight`). Só Montserrat, de 500 a 900.
 */
export const fontFamily = {
  500: 'Montserrat_500Medium',
  600: 'Montserrat_600SemiBold',
  700: 'Montserrat_700Bold',
  800: 'Montserrat_800ExtraBold',
  900: 'Montserrat_900Black',
} as const;

export type FontWeight = keyof typeof fontFamily;

type Type = {
  fontFamily: (typeof fontFamily)[FontWeight];
  fontWeight: `${FontWeight}`;
  fontSize: number;
  lineHeight?: number;
  letterSpacing?: number;
};

function type(weight: FontWeight, fontSize: number, lineHeight?: number, letterSpacing?: number): Type {
  return {
    fontFamily: fontFamily[weight],
    fontWeight: `${weight}`,
    fontSize,
    ...(lineHeight === undefined ? {} : { lineHeight }),
    ...(letterSpacing === undefined ? {} : { letterSpacing }),
  };
}

export const typography = {
  display: type(900, 30, 34, -0.5),
  h1: type(900, 28, 32, -0.6),
  wordHero: type(900, 32, 36, -0.5),
  title: type(900, 22, 28, -0.3),
  target: type(800, 21, 28, -0.2),
  bubble: type(700, 17, 25),
  item: type(800, 16, 22),
  body: type(500, 15, 22),
  bodyStrong: type(600, 15, 22),
  reading: type(600, 16.5, 27),
  button: type(900, 15, undefined, 1.3),
  buttonSmall: type(900, 13, undefined, 1.3),
  meta: type(700, 13, 19),
  eyebrow: type(800, 11, undefined, 1.1),
  caption: type(600, 12, 18),
  wordmark: type(900, 34, undefined, 2),
} as const satisfies Record<string, TextStyle>;

export type TypographyToken = keyof typeof typography;

export const rounded = {
  sm: 9,
  chip: 14,
  md: 16,
  lg: 20,
  xl: 26,
  sheet: 28,
  full: 9999,
} as const;

export const spacing = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  half: 10,
  screenX: 20,
  sceneInset: 14,
  edgeButton: 5,
  edgeCard: 4,
  edgeChip: 3,
} as const;

/** Altura da sombra sólida por nível (DESIGN.md, Elevation & Depth; UX-DR15). */
export const edge = {
  button: spacing.edgeButton,
  buttonSmall: 4,
  mic: 8,
  card: spacing.edgeCard,
  chip: spacing.edgeChip,
} as const;

/** Medidas de componente do DESIGN.md (`components`). As alturas são da face, sem a sombra sólida. */
export const size = {
  buttonHeight: 54,
  buttonSmallHeight: 46,
  buttonPaddingX: 18,
  /** Ícone opcional à esquerda do rótulo (DESIGN.md, Components). */
  buttonIcon: 20,
  /** Borda de cartões, chips e do botão ghost (`2px solid`). */
  border: 2,
  cardPadding: 14,
  xpChipRadius: 12,
  xpChipPaddingTop: 6,
  xpChipPaddingRight: 10,
  xpChipPaddingBottom: 6,
  xpChipPaddingLeft: 8,
  /** Estrela do chip de XP [ASSUMPTION: 16 px, como no protótipo; o DESIGN.md não fixa]. */
  xpChipIcon: 16,
  /** Ícone ✓/✕ de estado no cartão [ASSUMPTION: 20, como o ícone do botão]. */
  stateIcon: 20,
  /** Ícone ✓/✕ de estado no chip de palavra [ASSUMPTION: 16, cabe na face de 44]. */
  stateIconSmall: 16,
  progressHeight: 16,
  progressMinFill: 26,
  wordChipHeight: 44,
  wordChipPaddingX: 14,
  modeTagPaddingY: 6,
  modeTagPaddingX: 10,
  modeTagLetterSpacing: 1.3,
  /** Área de toque mínima (EXPERIENCE.md, Accessibility Floor; UX-DR137). */
  touchMin: 48,
  /** Campo de texto (`text-field.height`); a altura é mínima e cresce com a fonte. */
  textFieldHeight: 54,
  /** [ASSUMPTION: 16; o `text-field` do DESIGN.md não tem `padding`]. */
  textFieldPaddingX: 16,
  /** Anel de foco do campo (`text-field.focusRing`: `0 0 0 4px`). */
  focusRing: 4,
  /** Avatar circular de Alex ao lado do balão (DESIGN.md, Components: 58–64 px). */
  avatar: 60,
  /** Anel branco do avatar [ASSUMPTION: 3, como no protótipo]. */
  avatarRing: 3,
  /** Lado do quadrado girado 45° do rabicho do balão [ASSUMPTION: o DESIGN.md não fixa]. */
  bubbleTail: 14,
  /** Alex em cena, no Diálogo (EXPERIENCE.md, Narrativa e cenas: 205 dp). */
  alexInScene: 205,
  /** Selo da letra A–D da alternativa [ASSUMPTION: 30, como no protótipo]. */
  choiceLetter: 30,
  /** Imagem da opção do Guess Who no `ChoiceCard` [ASSUMPTION: 96; o DESIGN.md não fixa]. */
  choiceImage: 96,
  /** Cantos do topo da folha branca da boas-vindas (DESIGN.md, Shapes: 30–32 px; 32 como no protótipo). */
  welcomeSheetRadius: 32,
  /** Bloco do ícone da folha de feedback (`feedback-sheet.iconTile`). */
  sheetIconTile: 44,
  /** Recuo da folha de feedback (`feedback-sheet.padding`: 20 20 18). */
  sheetPaddingTop: 20,
  sheetPaddingX: 20,
  sheetPaddingBottom: 18,
  /** Alex `cheer` espiando por cima da folha de Acerto [ASSUMPTION: 96; o DESIGN.md não fixa]. */
  sheetAlex: 96,
  /** Microfone (`mic-button.size`) e os halos de fora e de dentro (DESIGN.md, Components: 226 e 176). */
  mic: 132,
  micHaloOuter: 226,
  micHaloInner: 176,
  /** Ícone dentro do microfone [ASSUMPTION: 52; o DESIGN.md não fixa]. */
  micIcon: 52,
  /** Alex `cheer` no Resumo do Estágio (1.20) [ASSUMPTION: 190, como no protótipo; o DESIGN.md não fixa]. */
  stageAlex: 190,
  /** Papel do confete (1.20) [ASSUMPTION: 10 × 16 com cantos de 3, como no protótipo]. */
  confettiWidth: 10,
  confettiHeight: 16,
  confettiRadius: 3,
  /** Quanto o confete cai, do topo da caixa [ASSUMPTION: 420, como no protótipo]. */
  confettiFall: 420,
  /** Caixa de seleção do aceite (2.1) [ASSUMPTION: 28; o DESIGN.md não tem `checkbox`]. */
  checkbox: 28,
  /** ✓ dentro da caixa de seleção [ASSUMPTION: 18]. */
  checkboxIcon: 18,
} as const;

/** Altura da cena do Diálogo (DESIGN.md, Layout & Spacing): cerca de 46% da tela, entre 300 e 420 dp. */
export const scene = {
  min: 300,
  max: 420,
  ratio: 0.46,
} as const;

/** Cores translúcidas de componente que não são da paleta (`components`). */
export const overlay = {
  progressHighlight: 'rgba(255,255,255,0.4)',
  /** Anel de foco do campo de texto: azul a 14% (`text-field.focusRing`). */
  focusRing: 'rgba(21,93,252,0.14)',
} as const;

/** Coluna do App: retrato, centralizada até 440 dp (UX-DR12). 360 dp é a menor largura suportada, não um piso. */
export const layout = {
  columnMax: 440,
  /** Painel da equipe (4.2, UX-DR151): largura máxima do conteúdo, no desktop. */
  panelMax: 1200,
  /** Painel da equipe: a navegação lateral fixa à esquerda. */
  panelNav: 240,
  /** Painel da equipe: margem do conteúdo. */
  panelMargin: 32,
  /**
   * Layout de computador do App do Aluno (7.1): só no web, com a janela a partir
   * daqui. Abaixo, e sempre no Android, a coluna de 440. A página pública (6.1)
   * usa o mesmo limite para o hero em duas colunas. Leia pelo `useDesktopLayout`.
   */
  desktopMin: 960,
  /** A navegação lateral do Aluno (HOME, BADGES, ACCOUNT). */
  sideNav: 264,
  /** O conteúdo da tela inicial no computador, sem as margens. */
  desktopContentMax: 1100,
  /** Badges e Conta no computador, sem as margens. */
  desktopPageMax: 560,
  /** O logo do topo no computador, fora da casca (`SceneSplit`, boas-vindas) [ASSUMPTION: 140, como no mock]. */
  topLogo: 140,
  /** Margens do conteúdo no computador: 32 no topo (e no cartão central), 40 nas laterais. */
  desktopMarginTop: 32,
  desktopMarginX: 40,
  /** Espaço entre os blocos no computador. */
  desktopGap: 24,
  /** O cabeçalho azul da tela inicial no computador: altura mínima e Alex `wave` no quarto. */
  heroMin: 240,
  heroAlex: 190,
  /** O player no computador (7.2): topo e corpo até 1180, sem as margens. */
  playerContentMax: 1180,
  /** O painel do exercício, à direita da cena, e o recuo dentro dele. */
  playerPanel: 460,
  playerPanelPadding: 32,
  /**
   * A cena à esquerda do painel: base de 520 de largura; a altura é a da linha
   * (sem piso, para o rodapé do painel caber em janelas baixas). Entre 960 e
   * ~1100 px a cena encolhe para o painel manter os 460.
   */
  playerSceneMinWidth: 520,
  /** Alex na cena do player no computador [ASSUMPTION: 330, como no mock]. */
  playerSceneAlex: 330,
  /** As telas de fim no computador: cartão central até 560, com Alex `cheer` de 120 [ASSUMPTION: 120]. */
  endCardMax: 560,
  endCardAlex: 120,
  /** A Expressão Útil no computador: diálogo central até 480. */
  dialogMax: 480,
  /**
   * Formulários e mensagens no computador (7.4, `SceneSplit`): o painel à direita
   * da cena do quarto e o recuo dentro dele.
   */
  scenePanel: 480,
  scenePanelPadding: 36,
  /** O balão de Alex sobre a cena do `SceneSplit` [ASSUMPTION: 380, como no mock]. */
  sceneBubbleMax: 380,
  /**
   * Política e termos no computador (7.6; DESIGN.md, "Política e termos"): o índice
   * das seções à esquerda, fixo ao rolar, e o cartão do texto à direita, até 760.
   */
  legalIndex: 260,
  readingMax: 760,
  /** O recuo dentro do cartão do texto [ASSUMPTION: 40]. */
  readingPadding: 40,
} as const;

/**
 * Página pública do web (6.1; DESIGN.md, Layout & Spacing, "Página pública"): a
 * única superfície do Aluno em largura total. Seções de ponta a ponta, conteúdo
 * em até 1180 px com margem de 24 px; o hero em duas colunas no layout de computador
 * (`layout.desktopMin`, pelo `useDesktopLayout`).
 */
export const landing = {
  contentMax: 1180,
  marginX: 24,
  /** Espaço entre seções: 56 a 96 px. */
  sectionGapMin: 56,
  sectionGapMax: 96,
  /** Bordas superiores da cena do quarto no hero. */
  sceneRadius: 32,
  /** Altura da cena do hero no desktop e empilhada [ASSUMPTION: 470 como no mock; 360 empilhada]. */
  sceneHeight: 470,
  sceneHeightStacked: 360,
  /** Alex acenando na cena do hero [ASSUMPTION: 300 como no mock; 220 empilhada]. */
  heroAlex: 300,
  heroAlexStacked: 220,
  /** Alex `cheer` na faixa final e `listen` na amostra da Fala [ASSUMPTION: como no mock]. */
  bandAlex: 130,
  sampleAlex: 110,
  /** Microfone desenhado na amostra da Fala [ASSUMPTION: 88 como no mock]. */
  sampleMic: 88,
  sampleMicIcon: 36,
  /** Altura mínima da área da amostra nos cartões [ASSUMPTION: 200 como no mock]. */
  sampleHeight: 200,
  /** Largura do logo na pastilha do cabeçalho. */
  logoWidth: 120,
  /** Largura máxima do texto do hero e da lista de perguntas. */
  heroTextMax: 560,
  sectionHeadMax: 640,
  faqMax: 820,
  /** Largura máxima do balão de Alex na cena do hero [ASSUMPTION: 300]. */
  heroBubbleMax: 300,
} as const;

/** Tipos da página pública que não existem no App (DESIGN.md, Layout & Spacing, "Página pública"). */
export const landingType = {
  /** Título do hero no desktop: 64/68, peso 900, −1,5 px. No celular, `typography.display`. */
  hero: type(900, 64, 68, -1.5),
  /** Título da boas-vindas do Visitante no computador (7.5) [ASSUMPTION: 46/50, peso 900, −1 px, como no mock]. */
  welcome: type(900, 46, 50, -1),
  /** Títulos de seção: 34 a 40 px, peso 900. */
  section: type(900, 36, 42, -0.6),
  /** Texto do hero [ASSUMPTION: 19/30, peso 600, como no mock]. */
  lead: type(600, 19, 30),
} as const satisfies Record<string, TextStyle>;

/**
 * Tipos só do layout de computador que o DESIGN.md dá fora da escala de
 * `typography` (que espelha o `design.yaml`).
 */
export const desktopType = {
  /** O corpo da política e dos termos (7.6): 17/28 [ASSUMPTION: peso 600, o da `typography.reading`]. */
  reading: type(600, 17, 28),
} as const satisfies Record<string, TextStyle>;

export { solid, sunk, type SolidStyle } from './shadow';
