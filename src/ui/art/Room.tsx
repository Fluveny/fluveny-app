import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { ROOM_XML } from './roomSvg';
import { BOARD_XML, CAFE_XML, OFFICE_XML } from './sceneSvg';

/**
 * Os cenários do Diálogo e da Fala (história 3.8). `room` é o quarto do
 * Estágio 1; o conteúdo escolhe os demais.
 */
export const SCENES = ['room', 'office', 'cafe', 'board'] as const;

export type SceneKey = (typeof SCENES)[number];

const SCENE_XML: Record<SceneKey, string> = { room: ROOM_XML, office: OFFICE_XML, cafe: CAFE_XML, board: BOARD_XML };

/** A cena de `value`; ausente ou desconhecida (conteúdo mais novo que o App) vira o quarto. */
export function sceneOf(value: string | null | undefined): SceneKey {
  return (SCENES as readonly string[]).includes(value ?? '') ? (value as SceneKey) : 'room';
}

/**
 * Um cenário cobrindo a caixa inteira, como `cover`: o desenho corta as sobras
 * (`preserveAspectRatio="xMidYMid slice"`). Decorativo: fica oculto do leitor
 * de tela. Por padrão preenche o pai (`absoluteFill`). O `testID` padrão é o
 * nome da cena.
 */
export function Backdrop({
  scene = 'room',
  style,
  testID = scene,
}: {
  scene?: SceneKey;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View testID={testID} style={[StyleSheet.absoluteFill, styles.inert, style]}>
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        style={StyleSheet.absoluteFill}
      >
        <SvgXml xml={SCENE_XML[scene]} width="100%" height="100%" />
      </View>
    </View>
  );
}

/** O quarto (cena `room`), atalho da tela de boas-vindas. */
export function Room({ style, testID = 'room' }: { style?: StyleProp<ViewStyle>; testID?: string }) {
  return <Backdrop scene="room" style={style} testID={testID} />;
}

const styles = StyleSheet.create({
  inert: { pointerEvents: 'none' },
});
