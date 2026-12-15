import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AlexPose } from '../ui/art/alexSvg';
import { Button } from '../ui/Button';
import { useDesktopLayout } from '../ui/layout';
import { SceneSplit } from '../ui/SceneSplit';
import { color, layout, spacing } from '../ui/tokens';
import { HOME_PATH } from '../navigation/home';

/** Volta à tela anterior; aberta direto, à casa do App (`/app`). */
export function useLeave() {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace(HOME_PATH);
  };
}

/** No nativo, o teclado não encolhe a janela: o conteúdo e o rodapé sobem com ele (UX-DR131). */
const KEYBOARD_AVOIDING = Platform.OS !== 'web';

/** A cena da tela no computador (7.4): a fala de Alex no balão, a pose e o voltar. */
export type FormScene = {
  /** A fala do balão, em inglês (pt-BR só no Definir senha da equipe). */
  line: string;
  /** Padrão: `wave`. */
  pose?: AlexPose;
  /**
   * O voltar da tela: no celular, o botão no alto do conteúdo, como sempre; no
   * computador, no topo, ao lado do logo. Mesmo handler nos dois.
   */
  onBack?: () => void;
  /** O voltar desabilitado (durante o envio). */
  backDisabled?: boolean;
  /** Padrão: "Back". */
  backLabel?: string;
};

export const FORM_BACK_LABEL = 'Back';

/** O `testID` do voltar no alto do conteúdo (celular) e no topo do `SceneSplit` (computador). */
export const FORM_BACK_ID = 'form-back';
export const SCENE_BACK_ID = 'scene-split-back';

/** O documento, só no web (no Android e nos testes sem DOM, nada). */
function webDocument(): Document | null {
  return Platform.OS === 'web' && typeof document !== 'undefined' ? document : null;
}

/** A moldura desta tela no DOM (no web, a tela de baixo da pilha também fica no documento). */
function frameNode(doc: Document, testID: string): Element | null {
  return doc.querySelector(`[data-testid="${testID}"]`);
}

/** O voltar desta tela tem o foco agora (lido antes do commit: o DOM ainda é o do layout anterior). */
function backHasFocus(testID: string): boolean {
  const doc = webDocument();
  const active = doc?.activeElement;
  const frame = doc ? frameNode(doc, testID) : null;
  if (!active || !frame || !frame.contains(active)) return false;
  const id = active.getAttribute('data-testid');
  return id === FORM_BACK_ID || id === SCENE_BACK_ID;
}

/**
 * O voltar muda de lugar ao cruzar os 960 px (alto do conteúdo ↔ topo): o botão
 * velho sai da árvore e o foco cairia no `body`. Se ele tinha o foco, o novo o
 * recebe depois da troca (7.4).
 */
function useBackFocusAcrossLayouts(split: boolean, testID: string) {
  // O ajuste de estado no render (o padrão do React para "derivar da prop anterior"): a nova
  // renderização acontece antes do commit, com o DOM ainda no layout anterior.
  const [previous, setPrevious] = useState(split);
  /** Quantas vezes o foco do voltar teve de mudar de lugar; o efeito age a cada aumento. */
  const [moves, setMoves] = useState(0);
  if (previous !== split) {
    setPrevious(split);
    if (backHasFocus(testID)) setMoves((n) => n + 1);
  }
  useEffect(() => {
    if (moves === 0) return;
    const doc = webDocument();
    const target = doc
      ? frameNode(doc, testID)?.querySelector(`[data-testid="${split ? SCENE_BACK_ID : FORM_BACK_ID}"]`)
      : null;
    (target as HTMLElement | null | undefined)?.focus?.();
    // Só a troca (`moves`) move o foco; `split` e `testID` são lidos dela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moves]);
}

/**
 * A moldura dos formulários da conta (cadastro, 2.1; Entrar, 2.3): conteúdo
 * rolável e o rodapé fixo, acima do teclado. Com `scene` (7.4), no computador,
 * a moldura vai para o painel do `SceneSplit`, com a cena e o balão ao lado e o
 * voltar no topo; fora do computador, nada muda. Sem `scene` (a pesquisa, que
 * fica no `EndCard`), nada muda em lugar nenhum.
 */
export function FormFrame({
  children,
  footer,
  testID,
  scene,
}: {
  children: ReactNode;
  footer: ReactNode;
  testID: string;
  scene?: FormScene;
}) {
  const desktop = useDesktopLayout();
  const split = desktop && scene != null;
  useBackFocusAcrossLayouts(split, testID);
  const back = scene?.onBack
    ? { label: scene.backLabel ?? FORM_BACK_LABEL, onPress: scene.onBack, disabled: scene.backDisabled }
    : undefined;
  const body = (
    <KeyboardAvoidingView style={styles.grow} behavior="padding" enabled={KEYBOARD_AVOIDING}>
      <ScrollView
        style={styles.grow}
        contentContainerStyle={[styles.content, split ? styles.contentDesktop : null]}
        keyboardShouldPersistTaps="handled"
      >
        {/* O voltar do celular; no computador, ele fica no topo do `SceneSplit`. */}
        {back && !split ? (
          <View style={styles.top}>
            <Button
              label={back.label}
              variant="ghost"
              small
              disabled={back.disabled}
              onPress={back.onPress}
              testID={FORM_BACK_ID}
            />
          </View>
        ) : null}
        {children}
      </ScrollView>
      <View style={[styles.footer, split ? styles.footerDesktop : null]}>{footer}</View>
    </KeyboardAvoidingView>
  );
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']} testID={testID}>
      {scene ? (
        <SceneSplit line={scene.line} pose={scene.pose} back={back}>
          {body}
        </SceneSplit>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  grow: { flex: 1 },
  top: { flexDirection: 'row' },
  content: {
    flexGrow: 1,
    gap: spacing[4],
    paddingHorizontal: spacing.screenX,
    paddingTop: spacing[4],
    paddingBottom: spacing[6],
  },
  // No painel do computador: o recuo de 36 do mock, rolando até a borda do painel.
  contentDesktop: {
    paddingHorizontal: layout.scenePanelPadding,
    paddingTop: layout.scenePanelPadding,
    paddingBottom: spacing[4],
  },
  footer: { paddingHorizontal: spacing.screenX, paddingTop: spacing[3], paddingBottom: spacing[3], gap: spacing[2] },
  footerDesktop: {
    paddingHorizontal: layout.scenePanelPadding,
    paddingTop: spacing[3],
    paddingBottom: layout.scenePanelPadding - spacing[2],
  },
});
