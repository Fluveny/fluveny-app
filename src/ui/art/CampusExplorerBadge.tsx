// O Badge "Campus Explorer" (história 3.9, DESIGN.md "Badge"): desenho próprio,
// chapado e sem contorno. Estrela de 16 pontas em ouro, anel branco e disco
// vermelho (Badge de Unidade) com o prédio da universidade em branco. É a arte
// da `mediaKey` `badge-campus-explorer` do `content/media.json` da API.
import { SvgXml } from 'react-native-svg';

import { color } from '../tokens';

export const BADGE_VIEWBOX = 200;

/** Estrela de `points` pontas, com os raios de fora e de dentro, centrada em (cx, cy). */
export function badgeStarPoints(points: number, cx: number, cy: number, outer: number, inner: number): string {
  const corners: string[] = [];
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / points;
    corners.push(`${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return corners.join(' ');
}

/** O prédio da universidade: frontão, friso, quatro colunas e o degrau. */
const BUILDING =
  `<polygon points="62,88 100,62 138,88" fill="${color.surface}"/>` +
  `<rect x="66" y="91" width="68" height="8" fill="${color.surface}"/>` +
  `<rect x="70" y="102" width="9" height="28" fill="${color.surface}"/>` +
  `<rect x="86" y="102" width="9" height="28" fill="${color.surface}"/>` +
  `<rect x="105" y="102" width="9" height="28" fill="${color.surface}"/>` +
  `<rect x="121" y="102" width="9" height="28" fill="${color.surface}"/>` +
  `<rect x="62" y="133" width="76" height="9" fill="${color.surface}"/>`;

export const CAMPUS_EXPLORER_XML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BADGE_VIEWBOX} ${BADGE_VIEWBOX}"><g stroke="none"><polygon points="${badgeStarPoints(16, 100, 100, 99, 82)}" fill="${color.gold}"/><circle cx="100" cy="100" r="74" fill="${color.surface}"/><circle cx="100" cy="100" r="63" fill="${color.red}"/>${BUILDING}</g></svg>`;

/**
 * O Badge "Campus Explorer" desenhado em `size` dp (quadrado). Decorativo: o
 * texto alternativo fica com quem o mostra (o `MediaImage` do registro).
 */
export function CampusExplorerBadge({ size }: { size: number }) {
  return <SvgXml xml={CAMPUS_EXPLORER_XML} width={size} height={size} />;
}
