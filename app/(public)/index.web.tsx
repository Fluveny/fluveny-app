import { useRouter } from 'expo-router';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PRIVACY_LINK, PRIVACY_PATH, TERMS_LINK, TERMS_PATH } from '../../src/legal/paths';
import { HOME_PATH } from '../../src/navigation/home';
import { AlexWave } from '../../src/ui/art/Alex';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { Logo } from '../../src/ui/Logo';
import { TextLink } from '../../src/ui/TextLink';
import { color, spacing, typography } from '../../src/ui/tokens';
import { useDocumentLang } from '../../src/ui/useDocumentLang';

// Imports diretos, e não pelo barrel `src/ui` nem do `app.tsx`: o chunk de `/` é
// uma das primeiras telas (orçamento de 500 KB) e não deve puxar o kit inteiro nem
// a boas-vindas. Por isso o título repete o `WELCOME_TITLE` em vez de importá-lo.

// Copy da página pública (6.1), em inglês, sem números (UX-DR148). [ASSUMPTION: copy]
export const PUBLIC_TITLE = 'Your first day at college. In English.';
export const PUBLIC_BODY =
  'Fluveny is a free English course from UNIFAL-MG. Meet Alex, your roommate, and learn to introduce yourself by speaking, writing and playing.';
export const OPEN_APP = 'OPEN THE APP';
export const PLAY_LINK = 'Get it on Google Play';
export const PUBLIC_CARDS = [
  { title: 'Speak', text: 'Tap the mic and say it. We check the words, not your accent.' },
  { title: 'Write and play', text: 'Fill in the gaps, build sentences and make choices that shape the story.' },
  { title: 'Free', text: 'No fees, no subscription, no ads.' },
] as const;
export const PUBLIC_FOOTER = 'An extension project of UNIFAL-MG.';

/**
 * A ficha do App na Google Play, só quando há release Android
 * (`EXPO_PUBLIC_PLAY_LISTING_URL`). Sem ela, a página não mostra o link.
 */
export function playListingUrl(): string | null {
  const configured = process.env.EXPO_PUBLIC_PLAY_LISTING_URL?.trim();
  return configured ? configured : null;
}

const LOGO_WIDTH = 160;
const ALEX_SIZE = 160;

/**
 * A página pública (6.1, FR-1), na raiz do web: a proposta, OPEN THE APP para a
 * casa do App (`/app`), o link da Play só com release Android e os links da
 * política e dos termos. Igual com ou sem sessão: não chama a API nem lê a sessão,
 * e abre sem o `/meta`, fora do gate de versão (`_layout`).
 */
export default function PublicPage() {
  const router = useRouter();
  const play = playListingUrl();
  useDocumentLang('en');
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Logo width={LOGO_WIDTH} />
          <AlexWave size={ALEX_SIZE} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {PUBLIC_TITLE}
        </Text>
        <Text style={styles.body}>{PUBLIC_BODY}</Text>
        <View style={styles.actions}>
          <Button label={OPEN_APP} onPress={() => router.navigate(HOME_PATH)} fullWidth />
          {play ? <TextLink label={PLAY_LINK} onPress={() => void Linking.openURL(play)} testID="public-play" /> : null}
        </View>
        <View style={styles.cards}>
          {PUBLIC_CARDS.map((card) => (
            <Card key={card.title}>
              <Text style={styles.cardTitle} accessibilityRole="header">
                {card.title}
              </Text>
              <Text style={styles.cardText}>{card.text}</Text>
            </Card>
          ))}
        </View>
        <View style={styles.footer}>
          <View style={styles.legal}>
            <TextLink
              label={PRIVACY_LINK}
              small
              onPress={() => router.navigate(PRIVACY_PATH)}
              testID="public-privacy"
            />
            <TextLink label={TERMS_LINK} small onPress={() => router.navigate(TERMS_PATH)} testID="public-terms" />
          </View>
          <Text style={styles.footerText}>{PUBLIC_FOOTER}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.canvas },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.screenX, paddingTop: spacing[6], paddingBottom: spacing[6], gap: spacing[4] },
  hero: { alignItems: 'center', gap: spacing[4] },
  title: { ...typography.display, color: color.ink, textAlign: 'center' },
  // `mutedStrong` no fundo `canvas`: o `muted` fica no limite do AA.
  body: { ...typography.body, color: color.mutedStrong, textAlign: 'center' },
  actions: { gap: spacing[2], marginTop: spacing[2] },
  cards: { gap: spacing[3], marginTop: spacing[2] },
  cardTitle: { ...typography.item, color: color.ink },
  cardText: { ...typography.body, color: color.mutedStrong, marginTop: spacing[1] },
  footer: { alignItems: 'center', marginTop: spacing[2] },
  // Os links quebram de linha com a fonte ampliada.
  legal: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  footerText: { ...typography.caption, color: color.mutedStrong, textAlign: 'center' },
});
