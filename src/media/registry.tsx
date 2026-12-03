import type { ComponentType } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { CampusExplorerBadge } from '../ui/art/CampusExplorerBadge';
import { PERSON_XML, TEST_PERSON_XML } from '../ui/art/personSvg';
import { color, rounded, size, spacing, typography } from '../ui/tokens';

type ArtProps = { size: number };

/** Uma arte SVG própria (`src/ui/art`), quadrada, desenhada em `size` dp. */
function svgArt(xml: string): ComponentType<ArtProps> {
  function Art({ size: side }: ArtProps) {
    return <SvgXml xml={xml} width={side} height={side} />;
  }
  return Art;
}

/**
 * O registro local `mediaKey → arte` (história 3.1): a imagem de uma opção vem
 * do App (`source: bundled` no `media.json` da API), nunca de emoji (NFR23) nem
 * da rede. A chave é a do `media.json` da API: as personagens do Guess Who e os
 * cartazes do mural chegaram na 3.8, e o Badge "Campus Explorer" na 3.9;
 * `test-person` fica para os mocks e testes.
 */
export const MEDIA: Readonly<Record<string, ComponentType<ArtProps>>> = {
  'test-person': svgArt(TEST_PERSON_XML),
  ...Object.fromEntries(Object.entries(PERSON_XML).map(([key, xml]) => [key, svgArt(xml)])),
  'badge-campus-explorer': CampusExplorerBadge,
};

export type MediaImageProps = {
  mediaKey: string;
  /** O texto alternativo do conteúdo, em inglês: o que o leitor de tela anuncia. */
  alt: string;
  /** Lado do quadrado, em dp. */
  size?: number;
  testID?: string;
};

/**
 * A imagem de `mediaKey` com o `alt` como rótulo. Uma chave fora do registro
 * (App mais velho que o conteúdo) mostra só o `alt` em texto, sem quebrar a tela.
 * O desenho fica num View oculto do leitor (no web, o Svg repassaria as props ao DOM).
 */
export function MediaImage({ mediaKey, alt, size: side = size.choiceImage, testID }: MediaImageProps) {
  const Art = Object.prototype.hasOwnProperty.call(MEDIA, mediaKey) ? MEDIA[mediaKey] : undefined;
  const id = testID ?? `media-${mediaKey}`;
  if (!Art) {
    return (
      <View testID={`${id}-missing`} style={[styles.missing, { minHeight: side }]}>
        <Text style={styles.alt}>{alt}</Text>
      </View>
    );
  }
  return (
    <View
      testID={id}
      accessible
      accessibilityRole="image"
      accessibilityLabel={alt}
      style={[styles.frame, { width: side, height: side }]}
    >
      <View accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
        <Art size={side} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: rounded.md, overflow: 'hidden' },
  missing: {
    alignSelf: 'stretch',
    justifyContent: 'center',
    padding: spacing[3],
    borderRadius: rounded.md,
    backgroundColor: color.canvas,
  },
  alt: { ...typography.body, color: color.mutedStrong },
});
