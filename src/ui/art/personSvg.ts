// Retratos das opções do Guess Who (história 3.1), desenho próprio do time no
// molde de Alex: chapado, sem contorno, com as cores da marca dos tokens e as
// demais (pele, cabelo) da ilustração. A 3.1 entregou a arte de teste
// (`test-person`), usada nos mocks e nos testes; a 3.8 traz as sete personagens
// do Guess Who e os quatro cartazes do mural, com os traços que o conteúdo
// pergunta (cabelo, óculos, barba, cachecol...).
import { color } from '../tokens';
import { ALEX_PARTS } from './alexSvg';

export const PERSON_VIEWBOX = { width: 120, height: 120 } as const;

/** Uma pessoa de teste: busto em camiseta turquesa sobre fundo azul-claro. */
export const TEST_PERSON_XML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g stroke="none"><rect width="120" height="120" rx="16" fill="${color.blueLt}"/><path d="M18 120 C20 94 38 84 60 83 C82 84 100 94 102 120 Z" fill="${color.teal}"/><path d="M52 70 h16 v16 c0 6 -16 6 -16 0z" fill="#C98A62"/><ellipse cx="60" cy="52" rx="22" ry="25" fill="#E0A882"/><path d="M37 50 C36 30 48 22 61 22 C76 22 86 32 83 50 C78 40 70 36 60 37 C50 37 42 42 37 50 Z" fill="#3B2A20"/><circle cx="52" cy="54" r="3" fill="${color.ink}"/><circle cx="68" cy="54" r="3" fill="${color.ink}"/><path d="M53 64 C57 68 63 68 67 64" fill="none" stroke="${color.ink}" stroke-width="3" stroke-linecap="round"/></g></svg>`;

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g stroke="none" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;

export const bg = (fill: string) => `<rect width="120" height="120" rx="16" fill="${fill}"/>`;

/** Busto no molde de `test-person`: roupa, pescoço, orelhas e rosto (também o do avatar, 3.12). */
export const bust = (shirt: string, skin: string, neck: string) =>
  `<path d="M18 120 C20 94 38 84 60 83 C82 84 100 94 102 120 Z" fill="${shirt}"/><path d="M52 70 h16 v16 c0 6 -16 6 -16 0z" fill="${neck}"/><circle cx="38" cy="55" r="5" fill="${skin}"/><circle cx="82" cy="55" r="5" fill="${skin}"/><ellipse cx="60" cy="52" rx="22" ry="25" fill="${skin}"/>`;

const EYES = `<circle cx="52" cy="54" r="3" fill="${color.ink}"/><circle cx="68" cy="54" r="3" fill="${color.ink}"/>`;
const SMILE = `<path d="M53 65 C57 69 63 69 67 65" fill="none" stroke="${color.ink}" stroke-width="3"/>`;

// Pele (rosto, pescoço) e cabelo das personagens; o avatar (3.12) usa os mesmos tons.
export const SKIN_LT = ['#F2C4A0', '#D9A27E'] as const;
export const SKIN_MD = ['#E0A882', '#C98A62'] as const;
export const SKIN_DK = ['#7A4A2C', '#5E3720'] as const;
export const ALEX_SKIN = ['#B8744A', '#94593A'] as const;
export const GREEN = '#3FA34D';
export const BLACK_HAIR = '#1A1220';

/** Alex: o mesmo corpo, cabeça e rosto do Alex do quarto, em busto. */
const ALEX = `<g transform="translate(0 8) scale(0.6)">${ALEX_PARTS.body}${ALEX_PARTS.head}${ALEX_PARTS.face}</g>`;

/** Mrs. Wilson: cabelo ruivo cacheado, brincos dourados, blusa verde. */
const WILSON =
  `<g fill="#C8502A"><circle cx="36" cy="44" r="11"/><circle cx="84" cy="44" r="11"/><circle cx="34" cy="64" r="10"/><circle cx="86" cy="64" r="10"/><circle cx="38" cy="80" r="8"/><circle cx="82" cy="80" r="8"/></g>` +
  bust(GREEN, ...SKIN_LT) +
  `<g fill="#C8502A"><circle cx="44" cy="34" r="12"/><circle cx="57" cy="28" r="13"/><circle cx="71" cy="29" r="12"/><circle cx="81" cy="38" r="10"/><circle cx="40" cy="46" r="7"/></g>` +
  `<circle cx="38" cy="60" r="3.5" fill="${color.gold}"/><circle cx="82" cy="60" r="3.5" fill="${color.gold}"/><path d="M50 84 L60 94 L70 84" fill="none" stroke="#2E7D3A" stroke-width="3"/>${EYES}${SMILE}`;

/** Mr. Jones: idoso, careca, bigode branco, gravata-borboleta. */
const JONES =
  bust('#8A6A4F', ...SKIN_MD) +
  `<path d="M48 84 L60 98 L72 84 Z" fill="${color.surface}"/><path d="M50 88 L60 92 L70 88 V98 L60 94 L50 98Z" fill="${color.red}"/><circle cx="60" cy="93" r="2.5" fill="${color.redDk}"/>` +
  `<ellipse cx="39" cy="48" rx="5" ry="9" fill="#E4E4E4"/><ellipse cx="81" cy="48" rx="5" ry="9" fill="#E4E4E4"/>` +
  `<path d="M50 36 q10 -4 20 0 M52 42 q8 -3 16 0" fill="none" stroke="${SKIN_MD[1]}" stroke-width="2"/><path d="M47 49 h9 M64 49 h9" fill="none" stroke="#E4E4E4" stroke-width="3"/>${EYES}` +
  `<path d="M48 63 C52 58 58 59 60 61 C62 59 68 58 72 63 C68 67 63 65 60 64 C57 65 52 67 48 63Z" fill="#F4F4F4"/><path d="M55 70 h10" fill="none" stroke="${color.ink}" stroke-width="2.5"/>`;

/** Lucy: cabelo castanho comprido, rabo de cavalo, uma xícara de chá. */
const LUCY =
  `<ellipse cx="90" cy="66" rx="9" ry="24" fill="#6B3E22" transform="rotate(-18 90 66)"/><circle cx="84" cy="42" r="4" fill="${color.red}"/>` +
  bust(color.gold, ...ALEX_SKIN) +
  `<path d="M37 52 C35 30 47 24 60 24 C75 24 85 32 83 52 C80 40 72 34 60 34 C50 36 42 42 37 52Z" fill="#6B3E22"/>` +
  `${EYES}${SMILE}<ellipse cx="46" cy="62" rx="4" ry="2.5" fill="#FF6F6F" opacity=".4"/><ellipse cx="74" cy="62" rx="4" ry="2.5" fill="#FF6F6F" opacity=".4"/>` +
  `<rect x="78" y="96" width="20" height="18" rx="4" fill="${color.surface}"/><rect x="82" y="92" width="2" height="8" fill="${color.ink}"/><rect x="80" y="99" width="6" height="6" rx="1" fill="${color.teal}"/><path d="M98 100 q6 4 0 8" fill="none" stroke="${color.surface}" stroke-width="3"/>`;

/** Rosto da Professor Miller (retrato e cartaz da feira): cabelo grisalho curto e óculos. */
const MILLER_HEAD =
  `<path d="M36 58 C32 30 46 22 60 22 C76 22 88 30 84 58 C82 46 78 40 72 37 C62 42 48 40 40 42 C38 48 37 52 36 58Z" fill="#A9B0BC"/>` +
  `${EYES}<path d="M45 54 a7 7 0 0 1 14 0 a7 7 0 0 1 -14 0 M61 54 a7 7 0 0 1 14 0 a7 7 0 0 1 -14 0 M59 53 h2" fill="none" stroke="${color.ink}" stroke-width="2.5"/>${SMILE}`;

const MILLER =
  bust(color.blue, ...SKIN_LT) + `<path d="M50 84 L60 98 L70 84 Z" fill="${color.surface}"/>` + MILLER_HEAD;

/** Professor Davis: barba preta, pele escura, suéter azul. */
const DAVIS =
  bust(color.blue, ...SKIN_DK) +
  `<path d="M48 85 C54 90 66 90 72 85 L74 90 C66 96 54 96 46 90Z" fill="${color.blueDk}"/>` +
  `<path d="M38 50 C36 30 48 24 60 24 C72 24 84 30 82 50 C78 40 70 36 60 36 C50 36 42 40 38 50Z" fill="${BLACK_HAIR}"/>` +
  `<path d="M38 52 C38 72 46 80 60 80 C74 80 82 72 82 52 C78 62 72 66 60 66 C48 66 42 62 38 52Z M52 63 C56 59 64 59 68 63 C64 61 56 61 52 63Z" fill="${BLACK_HAIR}"/>` +
  `<path d="M47 47 h9 M64 47 h9" fill="none" stroke="${BLACK_HAIR}" stroke-width="3"/>${EYES}<path d="M54 70 C58 73 62 73 66 70" fill="none" stroke="#E8A0A0" stroke-width="3"/>`;

/** Professor Chen: cabelo preto liso comprido (franja reta), cachecol vermelho. */
const CHEN =
  `<path d="M34 50 C34 26 86 26 86 50 V102 H34Z" fill="${BLACK_HAIR}"/>` +
  bust(color.ink, ...SKIN_LT) +
  `<path d="M37 56 C35 30 47 25 60 25 C73 25 85 30 83 56 C82 48 80 42 79 40 H41 C40 42 38 48 37 56Z" fill="${BLACK_HAIR}"/>` +
  `<path d="M42 82 C50 92 70 92 78 82 L80 92 C70 102 50 102 40 92Z" fill="${color.red}"/><rect x="64" y="94" width="10" height="24" rx="3" fill="${color.redDk}"/>${EYES}${SMILE}`;

/** Fone de ouvido sobre a cabeça (o DJ da rádio). */
const HEADPHONES = `<path d="M36 54 C34 22 86 22 84 54" fill="none" stroke="${color.ink}" stroke-width="5"/><rect x="30" y="46" width="12" height="20" rx="5" fill="${color.red}"/><rect x="78" y="46" width="12" height="20" rx="5" fill="${color.red}"/>`;

/** Sam, DJ da rádio: fone de ouvido e notas musicais. */
const RADIO_DJ =
  bust(color.ink, ...SKIN_MD) +
  `<path d="M38 50 C36 30 48 26 60 26 C72 26 84 30 82 50 C76 40 68 38 60 38 C52 38 44 40 38 50Z" fill="#3B2A20"/>${HEADPHONES}${EYES}${SMILE}` +
  `<g fill="${color.blue}"><circle cx="16" cy="30" r="5"/><rect x="19" y="12" width="3" height="18"/><circle cx="102" cy="22" r="5"/><rect x="105" y="6" width="3" height="16"/></g>`;

/** Coach Rivera: boné, apito no pescoço e bola. */
const SOCCER_COACH =
  bust(color.red, ...SKIN_MD) +
  `<path d="M38 44 C38 24 82 24 82 44Z" fill="${color.blue}"/><path d="M76 40 h22 a4 4 0 0 1 0 6 h-22z" fill="${color.blueDk}"/>${EYES}${SMILE}` +
  `<path d="M50 84 L60 100 L70 84" fill="none" stroke="${color.surface}" stroke-width="2"/><rect x="55" y="98" width="14" height="8" rx="3" fill="${color.gold}"/>` +
  `<circle cx="96" cy="100" r="14" fill="${color.surface}"/><path d="M96 94 l6 4 -2 7 h-8 l-2 -7z" fill="${color.ink}"/>`;

/** Maya, clube do livro: coque e um livro aberto nas mãos. */
const BOOK_CLUB =
  `<circle cx="60" cy="24" r="10" fill="${BLACK_HAIR}"/>` +
  bust(color.teal, ...SKIN_DK) +
  `<path d="M38 52 C36 32 48 28 60 28 C72 28 84 32 82 52 C78 42 70 38 60 38 C50 38 42 42 38 52Z" fill="${BLACK_HAIR}"/>${EYES}${SMILE}` +
  `<path d="M30 96 q15 -6 30 0 v20 q-15 -6 -30 0z" fill="${color.surface}"/><path d="M60 96 q15 -6 30 0 v20 q-15 -6 -30 0z" fill="${color.surface}"/><rect x="58.5" y="96" width="3" height="20" fill="${color.blue}"/>`;

/** Professor Miller na feira de engenharia: a mesma Miller, com a engrenagem. */
const ENGINEERING_FAIR =
  `<g fill="${color.gold}"><circle cx="96" cy="26" r="13"/><rect x="92" y="8" width="8" height="36" rx="2"/><rect x="92" y="8" width="8" height="36" rx="2" transform="rotate(60 96 26)"/><rect x="92" y="8" width="8" height="36" rx="2" transform="rotate(120 96 26)"/></g><circle cx="96" cy="26" r="5" fill="${color.blueLt}"/>` +
  MILLER;

/** As personagens do Guess Who e os cartazes do mural, pela `mediaKey` do conteúdo. */
export const PERSON_XML = {
  'person-alex': svg(bg(color.blueLt) + ALEX),
  'person-mrs-wilson': svg(bg(color.goldLt) + WILSON),
  'person-mr-jones': svg(bg(color.blueLt) + JONES),
  'person-lucy': svg(bg(color.tealLt) + LUCY),
  'person-prof-miller': svg(bg(color.redLt) + MILLER),
  'person-prof-davis': svg(bg(color.goldLt) + DAVIS),
  'person-prof-chen': svg(bg(color.blueLt) + CHEN),
  'poster-radio-dj': svg(bg(color.goldLt) + RADIO_DJ),
  'poster-soccer-coach': svg(bg(color.tealLt) + SOCCER_COACH),
  'poster-book-club': svg(bg(color.redLt) + BOOK_CLUB),
  'poster-engineering-fair': svg(bg(color.blueLt) + ENGINEERING_FAIR),
} as const;
