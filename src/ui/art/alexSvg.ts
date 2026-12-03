// Alex nas poses do Lançamento 1 (DESIGN.md, Brand & Style): `wave` (acena e
// conversa), `listen` (ouve a fala) e `cheer` (comemora o acerto). Desenho
// próprio do time (direção A), extraído de prototipo-fluveny/src/art/symbols.ts.
// Chapado e sem contorno: traço só em linhas (sobrancelha, boca, ondas), com
// fill="none". As cores da marca vêm dos tokens; as demais (pele, cabelo, boca)
// são da ilustração. Alex nunca aparece triste (EXPERIENCE.md, Narrativa).
import { color } from '../tokens';

export type AlexPose = 'wave' | 'listen' | 'cheer';

export const ALEX_POSES: readonly AlexPose[] = ['wave', 'listen', 'cheer'];

export const ALEX_VIEWBOX = { width: 200, height: 222 } as const;

/** `alex-body` e `alex-head` são compartilhados; cada pose soma braços, rosto e boca. */
const SYMBOLS = `<symbol id="alex-body" viewBox="0 0 200 222"><g stroke="none" stroke-width="0" stroke-linejoin="round" stroke-linecap="round"><path d="M84 134 h32 v30 c0 10 -32 10 -32 0z" fill="#94593A"/><path d="M14 224 C16 184 46 164 100 162 C154 164 184 184 186 224 Z" fill="${color.red}"/><path d="M150 172 C172 184 182 202 186 224 L164 224 C162 204 158 186 150 172Z" fill="rgba(0,0,0,.13)" stroke="none"/><path d="M76 165 C86 184 114 184 124 165" fill="none" stroke="${color.surface}" stroke-width="7"/><circle cx="132" cy="198" r="12" fill="${color.surface}"/><text x="132" y="203.5" text-anchor="middle" font-size="15" font-weight="900" font-family="Montserrat,system-ui,sans-serif" fill="${color.red}" stroke="none">U</text></g></symbol><symbol id="alex-head" viewBox="0 0 200 222"><g stroke="none" stroke-width="0" stroke-linejoin="round" stroke-linecap="round"><circle cx="55" cy="100" r="11" fill="#B8744A"/><circle cx="145" cy="100" r="11" fill="#B8744A"/><path d="M56 101 a5 5 0 0 1 5 -2" fill="none" stroke="#94593A" stroke-width="2.5"/><ellipse cx="100" cy="98" rx="46" ry="50" fill="#B8744A"/><g fill="#24160F"><circle cx="60" cy="76" r="15"/><circle cx="66" cy="57" r="18"/><circle cx="84" cy="45" r="20"/><circle cx="106" cy="41" r="21"/><circle cx="128" cy="47" r="19"/><circle cx="143" cy="62" r="17"/><circle cx="147" cy="80" r="12"/><path d="M54 90 C52 60 74 50 100 50 C128 50 148 60 146 90 C140 76 124 70 102 71 C82 71 66 77 54 90Z" stroke="none"/></g><path d="M78 40 q8 -6 16 -2 M116 38 q8 -2 13 4" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="3"/><ellipse cx="82" cy="101" rx="8" ry="10" fill="${color.surface}"/><ellipse cx="118" cy="101" rx="8" ry="10" fill="${color.surface}"/><ellipse cx="68" cy="120" rx="8" ry="5" fill="#FF6F6F" opacity=".35" stroke="none"/><ellipse cx="132" cy="120" rx="8" ry="5" fill="#FF6F6F" opacity=".35" stroke="none"/><path d="M98 108 C95 117 99 120 105 118" fill="none" stroke="#94593A" stroke-width="3.2"/></g></symbol><symbol id="alex-wave" viewBox="0 0 200 222"><use href="#alex-body"/><g stroke="none" stroke-width="0" stroke-linejoin="round" stroke-linecap="round"><path d="M146 174 C160 168 168 158 170 146 L186 152 C184 170 170 186 152 190Z" fill="${color.red}"/><path d="M168 150 L174 112 C175 104 189 105 189 113 L185 154Z" fill="#B8744A"/><rect x="166" y="78" width="7.5" height="22" rx="3.75" fill="#B8744A"/><rect x="174.5" y="72" width="7.5" height="26" rx="3.75" fill="#B8744A"/><rect x="183" y="74" width="7.5" height="24" rx="3.75" fill="#B8744A"/><rect x="191.5" y="81" width="7" height="20" rx="3.5" fill="#B8744A"/><ellipse cx="182" cy="104" rx="16" ry="14" fill="#B8744A"/><rect x="156" y="98" width="18" height="8" rx="4" fill="#B8744A" transform="rotate(-28 165 102)"/></g><path d="M160 66 q-8 -10 -2 -22 M200 62 q6 -10 0 -20" fill="none" stroke="${color.blue}" stroke-width="3.5" stroke-linecap="round"/><use href="#alex-head"/><path d="M71 84 Q82 74 93 81 M107 81 Q118 74 129 84" fill="none" stroke="#24160F" stroke-width="5" stroke-linecap="round"/><circle cx="83.5" cy="103" r="5.2" fill="#1A1220"/><circle cx="119.5" cy="103" r="5.2" fill="#1A1220"/><circle cx="85.5" cy="100.5" r="1.9" fill="${color.surface}"/><circle cx="121.5" cy="100.5" r="1.9" fill="${color.surface}"/><g stroke="none" stroke-width="0" stroke-linejoin="round"><path d="M80 123 Q100 150 120 123 Q100 129 80 123Z" fill="#5A1620"/></g><path d="M85 125 Q100 130 115 125 L114 129 Q100 133 86 129Z" fill="${color.surface}"/><path d="M90 136 Q100 130 110 136 Q100 143 90 136Z" fill="#F07A86"/></symbol><symbol id="alex-listen" viewBox="0 0 200 222"><use href="#alex-body"/><use href="#alex-head"/><path d="M71 80 Q82 72 93 79 M107 84 Q118 82 129 86" fill="none" stroke="#24160F" stroke-width="5" stroke-linecap="round"/><circle cx="80" cy="103" r="5.2" fill="#1A1220"/><circle cx="116" cy="103" r="5.2" fill="#1A1220"/><circle cx="82" cy="100.5" r="1.9" fill="${color.surface}"/><circle cx="118" cy="100.5" r="1.9" fill="${color.surface}"/><g stroke="none" stroke-width="0" stroke-linejoin="round"><path d="M88 124 Q100 136 114 122" fill="none" stroke="#5A1620" stroke-width="4.5" stroke-linecap="round"/><path d="M34 162 L40 120 C41 112 54 112 54 120 L52 164Z" fill="#B8744A"/><path d="M40 120 C30 104 36 86 50 84 C58 84 62 92 58 98 L54 112 Z" fill="#B8744A"/><path d="M20 224 C22 190 28 170 40 160 L56 166 C50 186 46 204 46 224Z" fill="${color.red}"/></g><path d="M26 92 q-7 9 0 18 M15 86 q-11 15 0 30" fill="none" stroke="${color.blue}" stroke-width="3.5" stroke-linecap="round"/></symbol><symbol id="alex-cheer" viewBox="0 0 200 222"><use href="#alex-body"/><use href="#alex-head"/><path d="M71 85 Q82 79 93 84 M107 84 Q118 79 129 85" fill="none" stroke="#24160F" stroke-width="5" stroke-linecap="round"/><path d="M76 104 Q83 97 90 104 M110 104 Q117 97 124 104" fill="none" stroke="#1A1220" stroke-width="4.5" stroke-linecap="round"/><path d="M86 122 Q100 136 114 122" fill="none" stroke="#5A1620" stroke-width="4.8" stroke-linecap="round"/><g stroke="none" stroke-width="0" stroke-linejoin="round"><rect x="140" y="170" width="34" height="30" rx="10" fill="#B8744A"/><rect x="150" y="142" width="12" height="34" rx="6" fill="#B8744A"/><path d="M142 180 h26 M142 190 h26" fill="none" stroke="#94593A" stroke-width="2.5"/></g></symbol>`;

/** O conteúdo de `<symbol id="…">`, sem a tag. */
const symbolBody = (id: string): string => {
  const match = new RegExp(`<symbol id="${id}" viewBox="0 0 200 222">([\\s\\S]*?)</symbol>`).exec(SYMBOLS);
  if (!match) throw new Error(`símbolo ${id} ausente`);
  return match[1]!;
};

/** O que vem depois do `<use>` da cabeça numa pose: sobrancelhas, olhos e boca. */
const afterHead = (pose: string): string => {
  const [, face] = pose.split('<use href="#alex-head"/>');
  if (face === undefined) throw new Error('pose sem a cabeça de Alex');
  return face;
};

/**
 * Corpo e cabeça compartilhados, já sem a tag `<symbol>`, e o rosto da pose
 * `wave` (sobrancelhas, olhos e boca), que o retrato `person-alex` reaproveita.
 */
export const ALEX_PARTS = {
  body: symbolBody('alex-body'),
  head: symbolBody('alex-head'),
  face: afterHead(symbolBody('alex-wave')),
} as const;

/**
 * SVG plano da pose: o corpo e a cabeça entram no lugar dos `<use>`. O
 * react-native-svg do Android não desenha um `<use>` dentro de outro
 * `<symbol>` (só os traços da própria pose apareciam), então o XML final não
 * tem `<symbol>` nem `<use>`.
 */
const xml = (pose: AlexPose) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 222"><g>${symbolBody(`alex-${pose}`)
    .replace('<use href="#alex-body"/>', ALEX_PARTS.body)
    .replace('<use href="#alex-head"/>', ALEX_PARTS.head)}</g></svg>`;

export const ALEX_XML: Record<AlexPose, string> = {
  wave: xml('wave'),
  listen: xml('listen'),
  cheer: xml('cheer'),
};
