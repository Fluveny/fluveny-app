import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlexWave, Button, SceneSplit, useDesktopLayout } from '../../src/ui';
import { color, layout, spacing, typography } from '../../src/ui/tokens';
import { HOME_PATH } from '../../src/navigation/home';

// [ASSUMPTION] Copy da tela "Em breve" (spec da 1.10): Criar conta e Entrar chegam no Épico 2.
export const SOON_TITLE = 'Coming soon';
export const SOON_BODY = 'Creating an account and signing in come in the next version. Meanwhile, try Stage 1.';
export const SOON_BACK = 'BACK';
/** A fala de Alex na cena do computador (7.4). [ASSUMPTION: copy] */
export const SOON_SCENE_LINE = "This part isn't ready yet. Come back soon!";

const ALEX_SIZE = 180;

/** Destino de CRIAR CONTA e ENTRAR enquanto o cadastro (Épico 2) não chega. */
export default function ComingSoon() {
  const router = useRouter();
  const desktop = useDesktopLayout();
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(HOME_PATH);
  };
  const message = (
    <>
      {/* No computador, o Alex da cena faz o papel (7.4). */}
      {desktop ? null : <AlexWave size={ALEX_SIZE} />}
      <Text style={styles.title} accessibilityRole="header">
        {SOON_TITLE}
      </Text>
      <Text style={styles.body}>{SOON_BODY}</Text>
    </>
  );
  return (
    <SafeAreaView style={[styles.screen, desktop ? styles.screenDesktop : null]}>
      <SceneSplit line={SOON_SCENE_LINE}>
        {/* No computador, o texto rola dentro do painel (janela baixa): o botão do rodapé fica à vista. */}
        {desktop ? (
          <ScrollView style={styles.grow} contentContainerStyle={styles.contentDesktop}>
            {message}
          </ScrollView>
        ) : (
          <View style={styles.content}>{message}</View>
        )}
        <View style={[styles.footer, desktop ? styles.footerDesktop : null]}>
          <Button label={SOON_BACK} onPress={back} fullWidth />
        </View>
      </SceneSplit>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.canvas, paddingHorizontal: spacing.screenX },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[4] },
  title: { ...typography.h1, color: color.ink, textAlign: 'center' },
  body: { ...typography.body, color: color.mutedStrong, textAlign: 'center' },
  footer: { paddingBottom: spacing[6] },
  // No computador (7.4), o recuo sai da tela e vai para dentro do painel do `SceneSplit`.
  screenDesktop: { paddingHorizontal: 0 },
  grow: { flex: 1 },
  contentDesktop: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[4],
    padding: layout.scenePanelPadding,
  },
  footerDesktop: { paddingHorizontal: layout.scenePanelPadding, paddingBottom: layout.scenePanelPadding - spacing[2] },
});
