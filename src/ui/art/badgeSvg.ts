// As artes dos Badges do catálogo proposto da Unit 1 (história 3.16, DESIGN.md
// "Badge"): a mesma forma do "Campus Explorer" da 3.9, chapada e sem contorno.
// Estrela de 16 pontas em ouro, anel branco e disco com um ícone branco: azul
// nos Badges de Estágio, turquesa nos de feitos (o vermelho fica com o de
// Unidade). [ASSUMPTION: artes a confirmar com Letras/design] A chave de cada
// uma é a `mediaKey` `badge-<badgeKey>` do `content/media.json` da API.
//
// A silhueta travada (`LOCKED_BADGE_XML`) é a tela Badges: a estrela e o disco
// em `line`, com o cadeado em `muted`. O estado nunca é só a cor: o cadeado e o
// rótulo "Locked: <critério>" dizem que falta ganhar.
import { color } from '../tokens';
import { BADGE_VIEWBOX, badgeStarPoints } from './CampusExplorerBadge';

const W = color.surface;

/** O Badge com o disco em `disc` e o ícone (`icon`, já em SVG) por cima. */
export function badgeXml(disc: string, icon: string, star: string = color.gold, ring: string = color.surface): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BADGE_VIEWBOX} ${BADGE_VIEWBOX}"><g stroke="none">` +
    `<polygon points="${badgeStarPoints(16, 100, 100, 99, 82)}" fill="${star}"/>` +
    `<circle cx="100" cy="100" r="74" fill="${ring}"/>` +
    `<circle cx="100" cy="100" r="63" fill="${disc}"/>${icon}</g></svg>`
  );
}

/** Dois balões de conversa: o da frente com uma folga na cor do disco. */
const balloons = (disc: string) =>
  `<rect x="58" y="66" width="56" height="38" rx="12" fill="${W}"/>` +
  `<polygon points="70,102 66,118 84,103" fill="${W}"/>` +
  `<rect x="84" y="90" width="62" height="42" rx="14" fill="${disc}"/>` +
  `<rect x="88" y="94" width="54" height="34" rx="11" fill="${W}"/>` +
  `<polygon points="128,126 134,142 116,127" fill="${W}"/>`;

/** Uma pessoa: cabeça e ombros. */
const PERSON =
  `<circle cx="100" cy="80" r="17" fill="${W}"/>` +
  `<path d="M68,138 Q68,104 100,104 Q132,104 132,138 Z" fill="${W}"/>`;

/** Uma xícara com vapor, alça e pires. */
const cup = (disc: string) =>
  `<rect x="78" y="62" width="6" height="18" rx="3" fill="${W}"/>` +
  `<rect x="92" y="56" width="6" height="24" rx="3" fill="${W}"/>` +
  `<rect x="106" y="62" width="6" height="18" rx="3" fill="${W}"/>` +
  `<circle cx="124" cy="106" r="13" fill="${W}"/>` +
  `<circle cx="124" cy="106" r="6" fill="${disc}"/>` +
  `<rect x="66" y="88" width="58" height="42" rx="8" fill="${W}"/>` +
  `<rect x="58" y="134" width="84" height="7" rx="3.5" fill="${W}"/>`;

/** O quadro de avisos com três papéis e os alfinetes em ouro. */
const board = (disc: string) =>
  `<rect x="74" y="124" width="7" height="18" fill="${W}"/>` +
  `<rect x="119" y="124" width="7" height="18" fill="${W}"/>` +
  `<rect x="60" y="64" width="80" height="62" rx="7" fill="${W}"/>` +
  `<rect x="68" y="74" width="28" height="20" rx="2" fill="${disc}"/>` +
  `<rect x="104" y="74" width="28" height="42" rx="2" fill="${disc}"/>` +
  `<rect x="68" y="100" width="28" height="16" rx="2" fill="${disc}"/>` +
  `<circle cx="82" cy="76" r="3.5" fill="${color.gold}"/>` +
  `<circle cx="118" cy="76" r="3.5" fill="${color.gold}"/>`;

/** Um balão com três pontos (a primeira fala). */
const balloon = (disc: string) =>
  `<rect x="60" y="66" width="80" height="52" rx="16" fill="${W}"/>` +
  `<polygon points="78,116 74,136 96,118" fill="${W}"/>` +
  `<circle cx="82" cy="92" r="6" fill="${disc}"/>` +
  `<circle cx="100" cy="92" r="6" fill="${disc}"/>` +
  `<circle cx="118" cy="92" r="6" fill="${disc}"/>`;

/** Um alvo. */
const target = (disc: string) =>
  `<circle cx="100" cy="100" r="36" fill="${W}"/>` +
  `<circle cx="100" cy="100" r="26" fill="${disc}"/>` +
  `<circle cx="100" cy="100" r="16" fill="${W}"/>` +
  `<circle cx="100" cy="100" r="7" fill="${disc}"/>`;

/** Um visto. */
const CHECK = `<path d="M68,102 L90,124 L134,78" fill="none" stroke="${W}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Um microfone com o suporte. */
const MIC =
  `<rect x="87" y="58" width="26" height="50" rx="13" fill="${W}"/>` +
  `<path d="M74,96 Q74,126 100,126 Q126,126 126,96" fill="none" stroke="${W}" stroke-width="7" stroke-linecap="round"/>` +
  `<rect x="96.5" y="126" width="7" height="12" fill="${W}"/>` +
  `<rect x="82" y="136" width="36" height="7" rx="3.5" fill="${W}"/>`;

/** Uma boia com quatro faixas na cor do disco. */
const buoy = (disc: string) =>
  `<circle cx="100" cy="100" r="36" fill="${W}"/>` +
  `<circle cx="100" cy="100" r="17" fill="${disc}"/>` +
  `<path d="M111.5,111.5 L125.5,125.5 M88.5,111.5 L74.5,125.5 M88.5,88.5 L74.5,74.5 M111.5,88.5 L125.5,74.5" stroke="${disc}" stroke-width="8"/>`;

const STAGE = color.blue;
const FEAT = color.teal;

/**
 * As artes das nove chaves novas da tabela da 3.15, por `badgeKey` (o
 * `campus-explorer` é a da 3.9). Disco azul nos de Estágio, turquesa nos de feitos.
 */
export const BADGE_XML: Readonly<Record<string, string>> = {
  'meet-and-greet': badgeXml(STAGE, balloons(STAGE)),
  'who-are-you': badgeXml(STAGE, PERSON),
  'coffee-break': badgeXml(STAGE, cup(STAGE)),
  'bulletin-board': badgeXml(STAGE, board(STAGE)),
  'first-words': badgeXml(FEAT, balloon(FEAT)),
  'sharp-mind': badgeXml(FEAT, target(FEAT)),
  flawless: badgeXml(FEAT, CHECK),
  speaker: badgeXml(FEAT, MIC),
  'help-seeker': badgeXml(FEAT, buoy(FEAT)),
};

/** O cadeado em `muted`, com o buraco da chave em `line`. */
const LOCK =
  `<path d="M84,100 V86 A16,16 0 0 1 116,86 V100" fill="none" stroke="${color.muted}" stroke-width="9"/>` +
  `<rect x="74" y="96" width="52" height="42" rx="7" fill="${color.muted}"/>` +
  `<circle cx="100" cy="112" r="6" fill="${color.line}"/>` +
  `<rect x="97" y="114" width="6" height="13" rx="3" fill="${color.line}"/>`;

/** A silhueta do Badge ainda não ganho: estrela e disco em `line`, anel branco e o cadeado. */
export const LOCKED_BADGE_XML = badgeXml(color.line, LOCK, color.line);
