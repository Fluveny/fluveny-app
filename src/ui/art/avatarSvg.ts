// O avatar do Aluno (história 3.12, FR-21, UX-DR87): desenho próprio do time,
// montado no aparelho a partir das Variáveis `avatar.*` (3.2). Chapado, sem
// contorno, no molde do busto do Guess Who (`personSvg.ts`): fundo `wall`,
// busto escalado pela altura, pele, cabelo (estilo × cor) e olhos com íris.
// Os valores do Aluno nunca entram no XML: cada um vira uma peça por
// palavra-chave, e o que não casa com nenhuma cai na peça padrão ou na neutra.
import { color } from '../tokens';
import { ALEX_SKIN, BLACK_HAIR, bg, bust, GREEN, SKIN_DK, SKIN_LT, SKIN_MD } from './personSvg';

/** As escolhas do avatar, como no perfil (`StudentAvatar`) e nas Variáveis do aparelho. */
export type AvatarLook = {
  skinTone?: string | null;
  height?: string | null;
  hair?: string | null;
  eyes?: string | null;
};

export type AvatarSkin = 'neutral' | 'light' | 'lightBrown' | 'brown' | 'dark';
export type AvatarHeight = 'short' | 'medium' | 'tall';
export type AvatarHairStyle = 'none' | 'short' | 'long' | 'curly';
export type AvatarHairColor = 'default' | 'black' | 'blond' | 'brown' | 'red';
export type AvatarEyes = 'ink' | 'brown' | 'blue' | 'green';

/** As peças escolhidas para um avatar. */
export type AvatarParts = {
  skin: AvatarSkin;
  height: AvatarHeight;
  hairStyle: AvatarHairStyle;
  hairColor: AvatarHairColor;
  eyes: AvatarEyes;
};

export const AVATAR_VIEWBOX = 120;

/**
 * [ASSUMPTION] A altura vira a escala da figura, ancorada embaixo: um busto não
 * mostra altura de outro jeito (spec da 3.12, a confirmar com design).
 */
export const AVATAR_HEIGHT_SCALE: Record<AvatarHeight, number> = { short: 0.86, medium: 0.93, tall: 1 };

/** As palavras do valor, sem caixa e sem os espaços das pontas. */
const words = (value: string | null | undefined): string[] =>
  typeof value === 'string'
    ? value
        .toLowerCase()
        .trim()
        .split(/[^a-z]+/)
        .filter(Boolean)
    : [];

const has = (tokens: string[], ...keys: string[]) => keys.some((key) => tokens.includes(key));

/**
 * [ASSUMPTION] Sem tom de pele escolhido (ou com um que não casa), o rosto fica
 * num cinza-claro neutro, para não presumir o tom de ninguém.
 */
function skinOf(value: string | null | undefined): AvatarSkin {
  const tokens = words(value);
  if (has(tokens, 'dark')) return 'dark';
  if (has(tokens, 'medium', 'tan', 'olive') || (has(tokens, 'brown') && has(tokens, 'light'))) return 'lightBrown';
  if (has(tokens, 'brown')) return 'brown';
  if (has(tokens, 'light', 'fair', 'pale')) return 'light';
  return 'neutral';
}

/** Sem altura (ou com uma que não casa), a figura média. */
function heightOf(value: string | null | undefined): AvatarHeight {
  const tokens = words(value);
  if (has(tokens, 'tall')) return 'tall';
  if (has(tokens, 'short')) return 'short';
  return 'medium';
}

/** Sem cabelo escolhido, sem cabelo; valor que não casa com estilo, o curto. */
function hairStyleOf(value: string | null | undefined): AvatarHairStyle {
  const tokens = words(value);
  if (tokens.length === 0 || has(tokens, 'bald')) return 'none';
  if (has(tokens, 'curly', 'curls', 'wavy')) return 'curly';
  if (has(tokens, 'long')) return 'long';
  return 'short';
}

function hairColorOf(value: string | null | undefined): AvatarHairColor {
  const tokens = words(value);
  if (has(tokens, 'black')) return 'black';
  if (has(tokens, 'blond', 'blonde')) return 'blond';
  if (has(tokens, 'red', 'ginger', 'auburn')) return 'red';
  if (has(tokens, 'brown')) return 'brown';
  return 'default';
}

/** Olhos sem cor conhecida (ou sem escolha) ficam em tinta, sem íris. */
function eyesOf(value: string | null | undefined): AvatarEyes {
  const tokens = words(value);
  if (has(tokens, 'blue')) return 'blue';
  if (has(tokens, 'green')) return 'green';
  if (has(tokens, 'brown')) return 'brown';
  return 'ink';
}

/** As peças de um avatar: cada valor por palavra-chave; ausente ou desconhecido, a peça neutra ou a padrão. */
export function avatarParts(look: AvatarLook | null | undefined): AvatarParts {
  return {
    skin: skinOf(look?.skinTone),
    height: heightOf(look?.height),
    hairStyle: hairStyleOf(look?.hair),
    hairColor: hairColorOf(look?.hair),
    eyes: eyesOf(look?.eyes),
  };
}

// Pele (rosto, pescoço): os tons das personagens; o neutro é cinza-claro.
const SKIN: Record<AvatarSkin, readonly [string, string]> = {
  neutral: ['#D5DAE3', '#BCC3CF'],
  light: SKIN_LT,
  lightBrown: SKIN_MD,
  brown: ALEX_SKIN,
  dark: SKIN_DK,
};

const HAIR_COLOR: Record<AvatarHairColor, string> = {
  default: '#3B2A20',
  black: BLACK_HAIR,
  blond: '#E3B55B',
  brown: '#6B3E22',
  red: '#C8502A',
};

const IRIS: Record<Exclude<AvatarEyes, 'ink'>, string> = {
  brown: '#7A4A2C',
  blue: color.blue,
  green: GREEN,
};

const SHIRT = color.teal;

/** Cabelo atrás do busto (o comprido e o cacheado caem pelos lados). */
function hairBack(style: AvatarHairStyle, fill: string): string {
  if (style === 'long') return `<path d="M34 50 C34 26 86 26 86 50 V104 H34Z" fill="${fill}"/>`;
  if (style === 'curly')
    return `<g fill="${fill}"><circle cx="36" cy="44" r="11"/><circle cx="84" cy="44" r="11"/><circle cx="35" cy="62" r="9"/><circle cx="85" cy="62" r="9"/></g>`;
  return '';
}

/** Cabelo sobre a testa. */
function hairFront(style: AvatarHairStyle, fill: string): string {
  if (style === 'curly')
    return `<g fill="${fill}"><circle cx="44" cy="34" r="12"/><circle cx="57" cy="28" r="13"/><circle cx="71" cy="29" r="12"/><circle cx="81" cy="38" r="10"/><circle cx="40" cy="46" r="7"/></g>`;
  if (style === 'short' || style === 'long')
    return `<path d="M37 50 C36 30 48 22 61 22 C76 22 86 32 83 50 C78 40 70 36 60 37 C50 37 42 42 37 50 Z" fill="${fill}"/>`;
  return '';
}

function eyesXml(eyes: AvatarEyes): string {
  if (eyes === 'ink')
    return `<circle cx="52" cy="54" r="3" fill="${color.ink}"/><circle cx="68" cy="54" r="3" fill="${color.ink}"/>`;
  const iris = IRIS[eyes];
  // A esclera branca atrás da íris deixa o olho legível em qualquer tom de pele.
  return (
    `<circle cx="52" cy="54" r="5" fill="${color.surface}"/><circle cx="68" cy="54" r="5" fill="${color.surface}"/>` +
    `<circle cx="52" cy="54" r="3.8" fill="${iris}"/><circle cx="68" cy="54" r="3.8" fill="${iris}"/>` +
    `<circle cx="52" cy="54" r="1.7" fill="${color.ink}"/><circle cx="68" cy="54" r="1.7" fill="${color.ink}"/>`
  );
}

const SMILE = `<path d="M53 65 C57 69 63 69 67 65" fill="none" stroke="${color.ink}" stroke-width="3"/>`;

/** O SVG do avatar (120 × 120): fundo `wall` e a figura escalada pela altura, ancorada embaixo. */
export function avatarXml(look: AvatarLook | null | undefined): string {
  const parts = avatarParts(look);
  const [skin, neck] = SKIN[parts.skin];
  const hair = HAIR_COLOR[parts.hairColor];
  const scale = AVATAR_HEIGHT_SCALE[parts.height];
  const figure =
    hairBack(parts.hairStyle, hair) +
    bust(SHIRT, skin, neck) +
    hairFront(parts.hairStyle, hair) +
    eyesXml(parts.eyes) +
    SMILE;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${AVATAR_VIEWBOX} ${AVATAR_VIEWBOX}">` +
    `<g stroke="none" stroke-linecap="round" stroke-linejoin="round">${bg(color.wall)}` +
    `<g transform="translate(60 120) scale(${scale}) translate(-60 -120)">${figure}</g></g></svg>`
  );
}
