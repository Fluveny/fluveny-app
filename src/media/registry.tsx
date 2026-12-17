import { useState, type ComponentType } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { BADGE_XML, LOCKED_BADGE_XML } from '../ui/art/badgeSvg';
import { CampusExplorerBadge } from '../ui/art/CampusExplorerBadge';
import { PERSON_XML, TEST_PERSON_XML } from '../ui/art/personSvg';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import { useOnline } from '../network/useOnline';
import { useRemoteMediaUrl } from './remote';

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
 * do App (`source: bundled` no `media.json` da API), nunca de emoji (NFR23). As
 * imagens enviadas pelo Painel (`source: remote`, 8.6) vêm pela URL da visão
 * (`src/media/remote.tsx`), fora deste registro. A chave é a do `media.json`
 * da API: as personagens do Guess Who e os
 * cartazes do mural chegaram na 3.8, o Badge "Campus Explorer" na 3.9 e os
 * outros Badges do catálogo proposto da Unit 1 na 3.16 (`badge-<badgeKey>`);
 * `test-person` fica para os mocks e testes.
 */
export const MEDIA: Readonly<Record<string, ComponentType<ArtProps>>> = {
  'test-person': svgArt(TEST_PERSON_XML),
  ...Object.fromEntries(Object.entries(PERSON_XML).map(([key, xml]) => [key, svgArt(xml)])),
  'badge-campus-explorer': CampusExplorerBadge,
  ...Object.fromEntries(Object.entries(BADGE_XML).map(([key, xml]) => [`badge-${key}`, svgArt(xml)])),
};

/** A silhueta do Badge ainda não ganho (3.16), em `size` dp; decorativa (o rótulo fica com quem a mostra). */
export const LockedBadgeArt = svgArt(LOCKED_BADGE_XML);

export type MediaImageProps = {
  mediaKey: string;
  /** O texto alternativo do conteúdo, em inglês: o que o leitor de tela anuncia. */
  alt: string;
  /** Lado do quadrado, em dp. */
  size?: number;
  testID?: string;
};

/**
 * A imagem de `mediaKey` com o `alt` como rótulo. Procura primeiro o registro local (`bundled`) e
 * depois a URL da imagem remota (8.6, `RemoteMediaProvider`), desenhada pelo `Image` do React Native
 * no mesmo quadro: enquanto carrega, o quadro vazio; se a carga falha, o `alt`. Uma chave fora do
 * registro e sem URL (App mais velho que o conteúdo) mostra só o `alt` em texto, sem quebrar a tela.
 * O desenho fica num View oculto do leitor (no web, o Svg repassaria as props ao DOM).
 */
export function MediaImage({ mediaKey, alt, size: side = size.choiceImage, testID }: MediaImageProps) {
  const Art = Object.prototype.hasOwnProperty.call(MEDIA, mediaKey) ? MEDIA[mediaKey] : undefined;
  const url = useRemoteMediaUrl(mediaKey);
  // A URL que falhou ao carregar (guardada pela URL: outra URL para a mesma chave tenta de novo).
  const [failed, setFailed] = useState<string | null>(null);
  // A volta da rede tenta de novo a URL que falhou (o "guardar do render anterior" do React).
  const online = useOnline();
  const [wasOnline, setWasOnline] = useState(online);
  if (online !== wasOnline) {
    setWasOnline(online);
    if (online && failed) setFailed(null);
  }
  const id = testID ?? `media-${mediaKey}`;
  if (!Art && (!url || failed === url)) {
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
        {Art ? (
          <Art size={side} />
        ) : (
          <Image
            source={{ uri: url }}
            style={{ width: side, height: side }}
            resizeMode="contain"
            onError={() => setFailed(url ?? null)}
            testID={`${id}-remote`}
          />
        )}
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
