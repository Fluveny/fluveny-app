// As bandeiras do seletor de idioma da página pública (6.6; DESIGN.md, "Página
// pública"): Estados Unidos e Brasil, desenhos simplificados de 20 × 14 com
// cantos de 2, sem emoji. São as únicas cores fora da paleta, como as cenas.
// Decorativas: o nome do idioma vem do rótulo da opção.
import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { color } from '../tokens';

/** Tamanho da bandeira na tela e raio dos cantos (DESIGN.md: 20 × 14, raio 2). */
export const FLAG_WIDTH = 20;
export const FLAG_HEIGHT = 14;
const FLAG_RADIUS = 2;

/** O desenho é feito em dobro (40 × 28) para os detalhes caberem. */
const SCALE = 2;
const W = FLAG_WIDTH * SCALE;
const H = FLAG_HEIGHT * SCALE;

/** Estados Unidos: sete listras (no lugar das treze) e o cantão com algumas estrelas em ponto. */
const US_STRIPE = H / 7;
const US_CANTON = W * 0.4;
const US_STARS = [
  [3.5, 4],
  [8, 4],
  [12.5, 4],
  [5.75, 8],
  [10.25, 8],
  [3.5, 12],
  [8, 12],
  [12.5, 12],
]
  .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="1.1" fill="${color.surface}"/>`)
  .join('');
const US_BODY =
  `<rect width="${W}" height="${H}" fill="${color.surface}"/>` +
  [0, 2, 4, 6]
    .map((row) => `<rect y="${row * US_STRIPE}" width="${W}" height="${US_STRIPE}" fill="#B22234"/>`)
    .join('') +
  `<rect width="${US_CANTON}" height="${US_STRIPE * 4}" fill="#3C3B6E"/>` +
  US_STARS;

/** Brasil: o losango, o círculo e a faixa branca, sem as estrelas nem o lema. */
const BR_BODY =
  `<rect width="${W}" height="${H}" fill="#009C3B"/>` +
  `<polygon points="20,3 37,14 20,25 3,14" fill="#FFDF00"/>` +
  `<circle cx="20" cy="14" r="7" fill="#002776"/>` +
  `<path d="M13.2 12.6 Q20 10.4 26.9 15.2" fill="none" stroke="${color.surface}" stroke-width="1.4"/>`;

export type FlagCountry = 'us' | 'br';

const BODY: Record<FlagCountry, string> = { us: US_BODY, br: BR_BODY };

/**
 * O desenho com o recorte dos cantos. O id do recorte é único por instância: no
 * web, a tela de baixo da pilha fica no DOM, e um id repetido pode apagar o desenho.
 */
export function flagXml(country: FlagCountry, clipId: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">` +
    `<defs><clipPath id="${clipId}"><rect width="${W}" height="${H}" rx="${FLAG_RADIUS * SCALE}"/></clipPath></defs>` +
    `<g clip-path="url(#${clipId})" stroke="none">${BODY[country]}</g></svg>`
  );
}

/** A bandeira, oculta do leitor de tela. */
export function Flag({ country, testID }: { country: FlagCountry; testID?: string }) {
  const clipId = `fluveny-flag-${country}-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  return (
    <View
      testID={testID ?? `flag-${country}`}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
      style={styles.flag}
    >
      <SvgXml xml={flagXml(country, clipId)} width={FLAG_WIDTH} height={FLAG_HEIGHT} />
    </View>
  );
}

const styles = StyleSheet.create({
  flag: { width: FLAG_WIDTH, height: FLAG_HEIGHT },
});
