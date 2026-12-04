import { useMemo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { avatarXml, type AvatarLook } from './avatarSvg';

/** O rótulo do avatar sem escolha nenhuma (3.9). */
export const DEFAULT_AVATAR_LABEL = 'Default avatar';

/** O valor cru, sem os espaços das pontas; vazio conta como sem escolha. */
const valueOf = (value: string | null | undefined) => (typeof value === 'string' ? value.trim() : '');

/**
 * O texto alternativo do avatar (3.12, EXPERIENCE.md: "Avatar: short black
 * hair, brown eyes"): cabelo, olhos, pele e altura, só os escolhidos, com o
 * valor cru. Sem escolha nenhuma, `Default avatar`.
 * [ASSUMPTION: copy] A ordem e as palavras seguem o exemplo da EXPERIENCE.md.
 */
export function avatarLabel(look: AvatarLook | null | undefined): string {
  const hair = valueOf(look?.hair);
  const eyes = valueOf(look?.eyes);
  const skin = valueOf(look?.skinTone);
  const height = valueOf(look?.height);
  const parts = [hair && `${hair} hair`, eyes && `${eyes} eyes`, skin && `${skin} skin`, height].filter(Boolean);
  return parts.length > 0 ? `Avatar: ${parts.join(', ')}` : DEFAULT_AVATAR_LABEL;
}

export type AvatarPortraitProps = {
  look: AvatarLook | null | undefined;
  /** Lado em dp (o desenho é quadrado). */
  size: number;
  testID?: string;
};

/**
 * O avatar montado das escolhas (3.12): a prévia da Atividade Avatar e a imagem
 * do perfil na Conta, recortado em círculo (UX-DR38, UX-DR120, como o `AlexAvatar`). O View de fora é a imagem, com o rótulo de `avatarLabel`;
 * o desenho fica num View oculto do leitor (no web, o Svg repassaria as props
 * ao DOM). Nada é gravado: a imagem é desenhada no aparelho.
 */
export function AvatarPortrait({ look, size, testID }: AvatarPortraitProps) {
  const xml = useMemo(() => avatarXml(look), [look]);
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={avatarLabel(look)}
      style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}
    >
      <View accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
        <SvgXml xml={xml} width={size} height={size} />
      </View>
    </View>
  );
}
