import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { AlexPose } from './art/alexSvg';
import { Button } from './Button';
import { useDesktopLayout } from './layout';
import { Logo } from './Logo';
import { SceneFrame } from './SceneFrame';
import { SpeechBubble } from './SpeechBubble';
import { color, edge, layout, rounded, size, solid, spacing } from './tokens';

export type SceneSplitProps = {
  /** O conteúdo da tela (o formulário ou a mensagem), no painel de 480 no computador. */
  children: ReactNode;
  /** A fala de Alex no balão sobre a cena; `null` (carregando) deixa a cena sem balão. */
  line?: string | null;
  /** A pose de Alex na cena. Padrão: `wave`. */
  pose?: AlexPose;
  /** O voltar no topo, ao lado do logo; sem ele, só o logo. */
  back?: { label: string; onPress: () => void; disabled?: boolean };
  testID?: string;
};

/**
 * Formulários e mensagens no computador (7.4; DESIGN.md, Layout & Spacing,
 * "Formulários e mensagens"): logo (e o voltar, quando a tela tem) no topo e, abaixo,
 * até 1100, a cena do quarto com Alex e o balão à esquerda (decorativos, fora do
 * leitor e do foco) e o painel de 480 (`card`, cantos `xl`) à direita, com o
 * conteúdo da tela. O painel não tem recuo: o conteúdo rola até a borda dele e
 * usa `layout.scenePanelPadding` no próprio `ScrollView`.
 *
 * Abaixo de 960 px e no Android, só os filhos, como no celular. Os filhos ficam
 * sempre na mesma posição da árvore: trocar de layout só muda o estilo, e a tela
 * não remonta nem perde o que foi digitado.
 */
export function SceneSplit({ children, line = null, pose = 'wave', back, testID = 'scene-split' }: SceneSplitProps) {
  const desktop = useDesktopLayout();
  return (
    <View style={desktop ? styles.page : styles.grow} testID={testID}>
      {desktop ? (
        <View style={styles.top} testID={`${testID}-top`}>
          <Logo width={layout.topLogo} />
          {back ? (
            // Embrulhado: o `Button` se alinha ao início no eixo cruzado, e a linha centra o embrulho.
            <View>
              <Button
                label={back.label}
                variant="ghost"
                small
                disabled={back.disabled}
                onPress={back.onPress}
                testID={`${testID}-back`}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={desktop ? styles.row : styles.grow}>
        {desktop ? (
          <View
            style={styles.scene}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            aria-hidden
            testID={`${testID}-scene`}
          >
            <SceneFrame fill pose={pose} testID={`${testID}-scene-frame`}>
              {line ? (
                <View style={styles.bubble}>
                  <SpeechBubble testID={`${testID}-bubble`}>{line}</SpeechBubble>
                </View>
              ) : null}
            </SceneFrame>
          </View>
        ) : null}
        <View style={desktop ? styles.panel : styles.grow} testID={`${testID}-panel`}>
          {children}
        </View>
      </View>
    </View>
  );
}

/** A largura do topo e da linha: até 1100, com as margens de 40. */
const DESKTOP_ROW = {
  width: '100%',
  maxWidth: layout.desktopContentMax + 2 * layout.desktopMarginX,
  alignSelf: 'center',
  paddingHorizontal: layout.desktopMarginX,
} as const;

const styles = StyleSheet.create({
  grow: { flex: 1 },
  page: { flex: 1, backgroundColor: color.canvas },
  top: {
    ...DESKTOP_ROW,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing[4],
    minHeight: size.touchMin + 2 * spacing[4],
  },
  row: {
    ...DESKTOP_ROW,
    flex: 1,
    minHeight: 0,
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: layout.desktopGap,
    paddingBottom: layout.desktopMarginTop,
  },
  scene: { flexGrow: 1, flexShrink: 1, flexBasis: layout.scenePanel, minWidth: 0, flexDirection: 'row' },
  bubble: { maxWidth: layout.sceneBubbleMax, alignSelf: 'flex-start', padding: spacing[3] },
  // O painel: cartão de 480, cantos `xl`; o conteúdo rola e o rodapé fica fixo nele.
  panel: {
    width: layout.scenePanel,
    flexShrink: 0,
    backgroundColor: color.surface,
    borderRadius: rounded.xl,
    borderWidth: size.border,
    borderColor: color.line,
    overflow: 'hidden',
    ...solid(color.line, edge.card + size.border),
  },
});
