// Os cenários do campus além do quarto (história 3.8): `office` (Admissions
// Office), `cafe` (cafeteria do campus) e `board` (mural do campus). Desenho
// próprio do time no molde de roomSvg.ts: viewBox 360×320, `slice`, chapado e
// sem contorno (traço só em linhas, com fill="none"). Alex fica embaixo e no
// centro, e o balão em cima: os detalhes que contam ficam nos lados. As cores da
// marca vêm dos tokens; as demais (madeira, piso, plantas) são da ilustração.
import { color } from '../tokens';

const WOOD = '#B5784A';
const WOOD_LT = '#E2A867';
const WOOD_DK = '#C98B4C';
const LEAF = '#2BB39F';
const SKY = '#9AD2FF';
const TILE = '#C9D3E6';
const TILE_LINE = '#B4C0D8';
const FONT = 'font-weight="900" font-family="Montserrat,system-ui,sans-serif"';

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 320" preserveAspectRatio="xMidYMid slice"><g stroke="none" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;

/** Piso de lajotas (office e board). */
const TILES = `<rect x="-4" y="244" width="368" height="80" fill="${TILE}"/><path d="M0 272 H360 M0 298 H360 M45 244 V320 M135 244 V320 M225 244 V320 M315 244 V320" fill="none" stroke="${TILE_LINE}" stroke-width="2"/>`;

/** Vaso com folhas, com a base em (x, y). */
const plant = (x: number, y: number) =>
  `<path d="M${x - 10} ${y - 16} h20 l-3 16 h-14z" fill="#D9744A"/><g fill="${LEAF}"><ellipse cx="${x - 5}" cy="${y - 26}" rx="5" ry="11" transform="rotate(-25 ${x - 5} ${y - 26})"/><ellipse cx="${x + 5}" cy="${y - 26}" rx="5" ry="11" transform="rotate(25 ${x + 5} ${y - 26})"/><ellipse cx="${x}" cy="${y - 30}" rx="4.5" ry="12"/></g>`;

/** Admissions Office: placa (também no balcão, abaixo do balão), relógio, janela, prateleira de pastas e o balcão da recepção. */
export const OFFICE_XML = svg(
  `<rect x="-4" y="-4" width="368" height="328" fill="${color.wall}"/><rect x="-4" y="150" width="368" height="100" fill="${color.blueMd}"/>${TILES}` +
    `<rect x="96" y="14" width="168" height="30" rx="6" fill="${color.blue}"/><text x="180" y="34" text-anchor="middle" font-size="13" ${FONT} letter-spacing="1" fill="${color.surface}">ADMISSIONS</text>` +
    `<circle cx="58" cy="52" r="20" fill="${color.surface}"/><path d="M58 52 V40 M58 52 H67" fill="none" stroke="${color.ink}" stroke-width="3"/><circle cx="58" cy="52" r="2.5" fill="${color.ink}"/>` +
    `<rect x="262" y="40" width="80" height="92" rx="6" fill="${color.surface}"/><rect x="269" y="47" width="66" height="78" rx="3" fill="${SKY}"/><circle cx="318" cy="110" r="15" fill="${LEAF}"/><rect x="300.5" y="47" width="3" height="78" fill="${color.surface}"/><rect x="269" y="84" width="66" height="3" fill="${color.surface}"/>` +
    `<rect x="26" y="88" width="12" height="28" rx="2" fill="${color.blue}"/><rect x="40" y="92" width="12" height="24" rx="2" fill="${color.red}"/><rect x="54" y="86" width="12" height="30" rx="2" fill="${color.gold}"/><rect x="68" y="94" width="12" height="22" rx="2" fill="${color.teal}"/><rect x="82" y="90" width="12" height="26" rx="2" fill="${color.blue}"/><rect x="20" y="116" width="96" height="6" rx="2" fill="${WOOD}"/>` +
    `<rect x="40" y="136" width="54" height="38" rx="4" fill="${color.ink}"/><rect x="45" y="141" width="44" height="28" rx="2" fill="${SKY}"/><rect x="62" y="174" width="10" height="6" fill="${color.ink}"/>` +
    `<rect x="250" y="160" width="14" height="20" rx="3" fill="${color.red}"/><path d="M254 160 l-3 -10 M260 160 l3 -12" fill="none" stroke="${color.ink}" stroke-width="2.5"/>` +
    `<path d="M282 178 a14 14 0 0 1 28 0z" fill="${color.gold}"/><circle cx="296" cy="162" r="3" fill="${color.goldDk}"/>${plant(334, 180)}` +
    `<rect x="-4" y="178" width="368" height="12" rx="4" fill="${color.surface}"/><rect x="2" y="190" width="356" height="60" fill="${color.blue}"/><rect x="18" y="202" width="96" height="36" rx="6" fill="${color.blueDk}"/><text x="66" y="224" text-anchor="middle" font-size="10" ${FONT} letter-spacing=".6" fill="${color.surface}">ADMISSIONS</text><rect x="246" y="202" width="96" height="36" rx="6" fill="${color.blueDk}"/>`,
);

/** Cafeteria do campus: quadro do menu, luminárias, placa, prateleira de canecas e o balcão. */
export const CAFE_XML = svg(
  `<rect x="-4" y="-4" width="368" height="328" fill="#FFE2BD"/><rect x="-4" y="150" width="368" height="100" fill="#F7CD98"/><rect x="-4" y="244" width="368" height="80" fill="${WOOD}"/><path d="M0 268 H360 M0 294 H360 M80 244 V268 M200 244 V268 M320 244 V268 M140 268 V294 M260 268 V294 M40 294 V320 M180 294 V320" fill="none" stroke="#A0663C" stroke-width="2"/>` +
    `<path d="M180 -4 V26 M296 -4 V32" fill="none" stroke="${color.ink}" stroke-width="2"/><path d="M164 42 a16 16 0 0 1 32 0z" fill="${color.gold}"/><path d="M280 48 a16 16 0 0 1 32 0z" fill="${color.gold}"/>` +
    `<rect x="28" y="28" width="104" height="104" rx="6" fill="${WOOD}"/><rect x="34" y="34" width="92" height="92" rx="3" fill="${color.ink}"/><text x="80" y="54" text-anchor="middle" font-size="13" ${FONT} letter-spacing="1" fill="${color.gold}">MENU</text>` +
    `<g font-size="8.5" ${FONT} fill="${color.surface}"><text x="44" y="74">COFFEE</text><text x="44" y="89">TEA</text><text x="44" y="104">CAKE</text><text x="44" y="119">SANDWICH</text></g>` +
    `<rect x="232" y="62" width="112" height="26" rx="13" fill="${color.red}"/><text x="288" y="79" text-anchor="middle" font-size="10" ${FONT} letter-spacing=".6" fill="${color.surface}">CAMPUS CAFE</text>` +
    `<rect x="244" y="104" width="14" height="16" rx="3" fill="${color.surface}"/><rect x="266" y="104" width="14" height="16" rx="3" fill="${color.blue}"/><rect x="288" y="104" width="14" height="16" rx="3" fill="${color.teal}"/><rect x="310" y="104" width="14" height="16" rx="3" fill="${color.red}"/><rect x="236" y="120" width="104" height="6" rx="2" fill="${WOOD}"/>` +
    `<path d="M44 140 q-5 -7 0 -14 M54 140 q-5 -7 0 -14" fill="none" stroke="${color.surface}" stroke-width="3"/><path d="M38 156 h24 l-3 22 h-18z" fill="${color.surface}"/><rect x="36" y="150" width="28" height="7" rx="3" fill="#5A3A28"/><rect x="39" y="163" width="22" height="6" fill="${color.red}"/>` +
    `<rect x="70" y="164" width="18" height="16" rx="3" fill="${color.surface}"/><rect x="73" y="168" width="12" height="4" fill="${color.teal}"/>` +
    `<path d="M92 164 h28 v-14 a14 6 0 0 0 -28 0z" fill="#F07A86"/><ellipse cx="106" cy="150" rx="14" ry="5" fill="${color.surface}"/><circle cx="106" cy="144" r="3.5" fill="${color.red}"/><rect x="86" y="164" width="40" height="4" rx="2" fill="${color.surface}"/><rect x="102" y="168" width="8" height="12" fill="${color.surface}"/>` +
    `<rect x="262" y="124" width="58" height="10" rx="3" fill="${color.ink}"/><rect x="264" y="134" width="54" height="46" rx="6" fill="${TILE}"/><rect x="282" y="146" width="18" height="8" rx="2" fill="${color.ink}"/><rect x="284" y="164" width="14" height="14" rx="2" fill="${color.surface}"/><circle cx="308" cy="144" r="4" fill="${color.red}"/>` +
    `<rect x="-4" y="180" width="368" height="12" rx="4" fill="${WOOD_LT}"/><rect x="2" y="192" width="356" height="58" fill="${WOOD}"/><rect x="18" y="204" width="96" height="34" rx="6" fill="${WOOD_DK}"/><rect x="246" y="204" width="96" height="34" rx="6" fill="${WOOD_DK}"/>`,
);

/** Mural do campus: quadro de cortiça com quatro cartazes e bilhetes, e o rádio na mesinha. */
export const BOARD_XML = svg(
  `<rect x="-4" y="-4" width="368" height="328" fill="${color.wall}"/><rect x="-4" y="204" width="368" height="46" fill="${color.blueMd}"/>${TILES}` +
    `<rect x="22" y="40" width="316" height="160" rx="8" fill="${WOOD}"/><rect x="30" y="48" width="300" height="144" rx="4" fill="${WOOD_LT}"/><rect x="120" y="22" width="120" height="26" rx="6" fill="${color.blue}"/><text x="180" y="40" text-anchor="middle" font-size="11" ${FONT} letter-spacing="1" fill="${color.surface}">CAMPUS NEWS</text>` +
    // Rádio: fone de ouvido.
    `<g transform="rotate(-3 70 100)"><rect x="42" y="62" width="56" height="74" rx="3" fill="${color.blue}"/><path d="M58 102 a12 12 0 0 1 24 0" fill="none" stroke="${color.surface}" stroke-width="5"/><rect x="53" y="98" width="10" height="16" rx="4" fill="${color.surface}"/><rect x="77" y="98" width="10" height="16" rx="4" fill="${color.surface}"/><rect x="50" y="122" width="40" height="4" rx="2" fill="${color.surface}"/></g>` +
    // Futebol: bola.
    `<g transform="rotate(4 132 104)"><rect x="106" y="68" width="52" height="70" rx="3" fill="${color.teal}"/><circle cx="132" cy="98" r="15" fill="${color.surface}"/><path d="M132 92 l6 4 -2 7 h-8 l-2 -7z" fill="${color.ink}"/><rect x="114" y="124" width="36" height="4" rx="2" fill="${color.surface}"/></g>` +
    // Clube do livro: livro aberto.
    `<g transform="rotate(-4 228 102)"><rect x="202" y="66" width="52" height="72" rx="3" fill="${color.red}"/><path d="M212 90 q8 -4 16 0 v20 q-8 -4 -16 0z M228 90 q8 -4 16 0 v20 q-8 -4 -16 0z" fill="${color.surface}"/><rect x="210" y="124" width="36" height="4" rx="2" fill="${color.surface}"/></g>` +
    // Feira de engenharia: engrenagem.
    `<g transform="rotate(3 290 102)"><rect x="264" y="64" width="54" height="74" rx="3" fill="${color.gold}"/><g fill="${color.surface}"><circle cx="291" cy="98" r="11"/><rect x="288" y="83" width="6" height="30" rx="1.5"/><rect x="288" y="83" width="6" height="30" rx="1.5" transform="rotate(60 291 98)"/><rect x="288" y="83" width="6" height="30" rx="1.5" transform="rotate(120 291 98)"/></g><circle cx="291" cy="98" r="4" fill="${color.gold}"/><rect x="273" y="124" width="36" height="4" rx="2" fill="${color.surface}"/></g>` +
    `<g fill="${color.redDk}"><circle cx="70" cy="64" r="4"/><circle cx="132" cy="70" r="4"/><circle cx="228" cy="68" r="4"/><circle cx="291" cy="66" r="4"/></g>` +
    `<rect x="52" y="150" width="40" height="30" rx="2" fill="${color.paper}" transform="rotate(5 72 165)"/><rect x="268" y="150" width="44" height="30" rx="2" fill="${color.surface}" transform="rotate(-5 290 165)"/><path d="M58 160 h26 M58 168 h18 M274 162 h30 M274 170 h20" fill="none" stroke="${color.lineDk}" stroke-width="2.5"/>` +
    // O rádio na mesinha, tocando.
    `<rect x="30" y="236" width="84" height="8" rx="2" fill="${WOOD}"/><rect x="38" y="244" width="6" height="40" fill="${WOOD}"/><rect x="100" y="244" width="6" height="40" fill="${WOOD}"/>` +
    `<path d="M52 204 V194 H92 V204 M92 194 L104 172" fill="none" stroke="${color.ink}" stroke-width="3"/><rect x="42" y="202" width="60" height="34" rx="8" fill="${color.red}"/><circle cx="60" cy="219" r="10" fill="${color.redDk}"/><rect x="76" y="208" width="20" height="8" rx="2" fill="${color.surface}"/><circle cx="80" cy="226" r="3.5" fill="${color.gold}"/><circle cx="92" cy="226" r="3.5" fill="${color.gold}"/>` +
    `<path d="M110 204 q7 10 0 20 M120 198 q12 16 0 32" fill="none" stroke="${color.blue}" stroke-width="3"/>${plant(326, 244)}`,
);
