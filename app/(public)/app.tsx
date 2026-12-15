import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ACCOUNT_DELETED_REASON } from '../../src/auth/accountPaths';
import { SIGN_IN_PATH } from '../../src/auth/sessionEnd';
import { mayHaveSession, useCachedStudent, useStudent } from '../../src/auth/student';
import { StudentDashboard } from '../../src/dashboard/StudentDashboard';
import { PRIVACY_LINK, PRIVACY_PATH, TERMS_LINK, TERMS_PATH } from '../../src/legal/paths';
import { useOnline } from '../../src/network/useOnline';
import { OFFLINE_TEXT } from '../../src/network/text';
import {
  AlexWave,
  Button,
  Logo,
  Room,
  SpeechBubble,
  StatusBanner,
  sceneHeight,
  TextLink,
  useDesktopLayout,
} from '../../src/ui';
import { color, landing, landingType, layout, rounded, size, spacing, typography } from '../../src/ui/tokens';
import { useTryNow } from '../../src/visitor/useTryNow';

// Copy da boas-vindas (EXPERIENCE.md, Voice and Tone).
export const WELCOME_TITLE = 'Your first day at college. In English.';
export const WELCOME_BODY =
  'Meet Alex, your roommate, and learn to introduce yourself by speaking, writing and playing. Free.';
/** Objetivo da Unit 1, em inglês, fixo no App [ASSUMPTION: Decisão 2 da 1.10; o conteúdo não tem `goal`]. */
export const WELCOME_GOAL = 'Learn how to introduce yourself, talk about yourself, and meet new people.';
export const TRY_NOW = 'TRY IT NOW';
export const SIGN_UP = 'CREATE ACCOUNT';
export const SIGN_IN = 'SIGN IN';
/** O aviso depois da exclusão da conta (`motivo=conta-excluida`, 2.10). [ASSUMPTION: copy] */
export const ACCOUNT_DELETED = 'Your account was deleted.';
/** O balão de Alex na cena da boas-vindas no computador (7.5). [ASSUMPTION: copy] */
export const WELCOME_BUBBLE = "Hi! I'm Alex, your new roommate. Ready for your first day?";
/** O cadastro (2.1). */
export const SIGN_UP_PATH = '/cadastro';

/**
 * A casa do App em `/app` (2.1; na raiz até a 6.1, que pôs lá a página pública
 * no web): com sessão, o painel do Aluno (2.5); sem sessão (401, ou o
 * Android sem token), a boas-vindas. No web, enquanto pergunta à API, só o fundo
 * azul da boas-vindas (no computador, o `canvas`, 7.5); qualquer falha da
 * pergunta mostra a boas-vindas.
 */
export default function Root() {
  // O cache acorda a casa do App (`/app`) logo depois do cadastro (o token acabou de ser guardado).
  const cached = useCachedStudent();
  return cached || mayHaveSession() ? <SessionRoot /> : <Welcome />;
}

function SessionRoot() {
  const student = useStudent();
  const desktop = useDesktopLayout();
  // No computador, a casa do App é larga (7.5): a espera fica no `canvas` da boas-vindas e do
  // painel, sem o azul na janela inteira.
  if (student.isPending) return <View style={desktop ? styles.screenDesktop : styles.screen} testID="root-checking" />;
  if (student.data) return <StudentDashboard student={student.data} />;
  return <Welcome />;
}

/**
 * Boas-vindas, a casa do App (`/app`) do Visitante (FR-1): o quarto com Alex acenando e a
 * folha branca com o título, o objetivo da Unit 1 e as três ações. Rola com a
 * fonte ampliada.
 *
 * No computador (7.5), o hero em duas colunas da página pública, sem o cabeçalho
 * azul: logo no topo, texto e ações à esquerda, a cena com Alex e o balão à direita
 * (decorativos). Trocar de layout não remonta nada: o TRY IT NOW ocupado, as faixas e o
 * foco ficam onde estavam.
 */
export function Welcome() {
  const router = useRouter();
  const online = useOnline();
  const desktop = useDesktopLayout();
  const { height } = useWindowDimensions();
  const { tryNow, busy } = useTryNow(online);
  const { motivo } = useLocalSearchParams<{ motivo?: string }>();
  // O aviso da conta excluída aparece uma vez: é anunciado e o `motivo` sai da URL (recarregar não o mostra de novo).
  const [deleted] = useState(motivo === ACCOUNT_DELETED_REASON);
  useEffect(() => {
    if (motivo !== ACCOUNT_DELETED_REASON) return;
    AccessibilityInfo.announceForAccessibility(ACCOUNT_DELETED);
    router.setParams({ motivo: undefined });
  }, [motivo, router]);

  // Uma árvore só nos dois layouts: cruzar os 960 px só troca estilos, e nada remonta (as faixas não
  // são anunciadas de novo e o foco fica no botão ou link onde estava). No computador, a linha do
  // hero é `row-reverse`: a cena vem antes na árvore, como no celular, e aparece à direita.
  const bannerStyle = desktop ? styles.bannerDesktop : styles.banner;
  const hidden = desktop
    ? ({
        accessible: false,
        importantForAccessibility: 'no-hide-descendants',
        accessibilityElementsHidden: true,
        'aria-hidden': true,
      } as const)
    : null;
  return (
    <SafeAreaView
      style={desktop ? styles.screenDesktop : styles.screen}
      edges={desktop ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']}
      testID={desktop ? 'welcome-desktop' : 'welcome'}
    >
      <View style={desktop ? styles.header : null} testID="welcome-header">
        {desktop ? (
          <View style={styles.top} testID="welcome-top">
            <Logo width={layout.topLogo} />
          </View>
        ) : null}
        {online ? null : (
          <View style={bannerStyle}>
            <StatusBanner tone="offline" text={OFFLINE_TEXT} />
          </View>
        )}
        {deleted ? (
          <View style={bannerStyle}>
            <StatusBanner tone="notice" text={ACCOUNT_DELETED} testID="welcome-account-deleted" />
          </View>
        ) : null}
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={desktop ? styles.desktopContent : styles.scrollContent}
        bounces={false}
        testID="welcome-scroll"
      >
        <View style={desktop ? styles.hero : styles.stack} testID={desktop ? 'welcome-hero' : undefined}>
          <View
            style={
              desktop
                ? [styles.heroScene, { minHeight: Math.min(landing.sceneHeight, sceneHeight(height)) }]
                : [styles.scene, { minHeight: Math.round(sceneHeight(height) * SCENE_SHARE) }]
            }
            {...hidden}
            testID={desktop ? 'welcome-scene' : undefined}
          >
            <Room />
            {desktop ? (
              <View style={styles.heroBubble}>
                <SpeechBubble testID="welcome-bubble">{WELCOME_BUBBLE}</SpeechBubble>
              </View>
            ) : null}
            <View style={desktop ? styles.heroAlex : styles.alex}>
              <AlexWave size={desktop ? landing.heroAlex : ALEX_SIZE} />
            </View>
          </View>
          <SafeAreaView style={desktop ? styles.heroText : styles.sheet} edges={['bottom']}>
            <Text style={desktop ? styles.titleDesktop : styles.title} accessibilityRole="header">
              {WELCOME_TITLE}
            </Text>
            <Text style={desktop ? styles.bodyDesktop : styles.body}>{WELCOME_BODY}</Text>
            <View style={desktop ? styles.goalCard : null}>
              <Text style={desktop ? styles.goalDesktop : styles.goal} lang="en">
                {WELCOME_GOAL}
              </Text>
            </View>
            <View style={desktop ? [styles.actions, styles.actionsDesktop] : styles.actions}>
              <Button label={TRY_NOW} onPress={() => void tryNow()} busy={busy} fullWidth />
              {/* Com o EXPERIMENTAR ocupado, as outras ações esperam: senão, ele arrastaria para o player depois. */}
              <Button
                label={SIGN_UP}
                variant="ghost"
                disabled={busy}
                onPress={() => router.navigate(SIGN_UP_PATH)}
                fullWidth
              />
              <Button
                label={SIGN_IN}
                variant="ghost"
                small
                disabled={busy}
                onPress={() => router.navigate(SIGN_IN_PATH)}
                fullWidth
              />
            </View>
            <View style={desktop ? styles.legalDesktop : styles.legal}>
              <TextLink
                label={PRIVACY_LINK}
                small
                disabled={busy}
                onPress={() => router.navigate(PRIVACY_PATH)}
                testID="welcome-privacy"
              />
              <TextLink
                label={TERMS_LINK}
                small
                disabled={busy}
                onPress={() => router.navigate(TERMS_PATH)}
                testID="welcome-terms"
              />
            </View>
          </SafeAreaView>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * A cena começa em 57% da do Diálogo e cresce com a tela: a folha com as três
 * ações e os links da política e dos termos (1.21) precisa caber sem rolar num
 * celular de 360×740.
 */
const SCENE_SHARE = 0.57;
/** Alex um pouco menor que em cena (205), para caber na cena reduzida [ASSUMPTION]. */
const ALEX_SIZE = 180;
/**
 * A coluna do texto e das ações no computador [ASSUMPTION: ~520, como no mock]. Mais
 * estreita que o `landing.heroTextMax` (560) da landing: aqui a coluna leva também o
 * objetivo e as ações empilhadas, e a cena precisa de espaço para o balão.
 */
const HERO_TEXT_MAX = 520;
/** A base da coluna do texto, que divide a sobra com a cena [ASSUMPTION: 420, como no mock]. */
const HERO_TEXT_BASIS = 420;
/** As ações no computador: no tamanho do celular, empilhadas, até 360. */
const ACTIONS_MAX = 360;
/** A base da cena à direita; ela cresce com a janela [ASSUMPTION: 480, como no mock]. */
const SCENE_BASIS = 480;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.blue },
  banner: { paddingHorizontal: spacing.screenX, paddingVertical: spacing[2] },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  scene: { flexGrow: 1, overflow: 'hidden', justifyContent: 'flex-end', alignItems: 'center' },
  // A folha sobe o raio por cima da cena: atrás dos cantos arredondados aparece o quarto, não o azul da tela.
  // O Alex sobe o mesmo tanto e continua cortado pela folha no mesmo ponto.
  alex: { pointerEvents: 'none', marginBottom: size.welcomeSheetRadius - spacing[6] },
  sheet: {
    marginTop: -size.welcomeSheetRadius,
    backgroundColor: color.surface,
    borderTopLeftRadius: size.welcomeSheetRadius,
    borderTopRightRadius: size.welcomeSheetRadius,
    paddingHorizontal: spacing[6],
    paddingTop: spacing[6],
    paddingBottom: spacing[1],
    gap: spacing[3],
  },
  title: { ...typography.display, color: color.ink },
  body: { ...typography.body, color: color.muted },
  goal: { ...typography.item, color: color.blue },
  actions: { gap: spacing.half, marginTop: spacing[2] },
  // Os links da política e dos termos (1.21), numa linha abaixo das ações; quebram com a fonte ampliada.
  legal: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: -spacing[3] },

  // Computador (7.5): o hero da página pública sobre o `canvas`, até 1100 com as margens de 40.
  screenDesktop: { flex: 1, backgroundColor: color.canvas },
  desktopContent: {
    flexGrow: 1,
    width: '100%',
    maxWidth: layout.desktopContentMax + 2 * layout.desktopMarginX,
    alignSelf: 'center',
    paddingHorizontal: layout.desktopMarginX,
    paddingBottom: layout.desktopMarginTop,
  },
  header: {
    width: '100%',
    maxWidth: layout.desktopContentMax + 2 * layout.desktopMarginX,
    alignSelf: 'center',
    paddingHorizontal: layout.desktopMarginX,
  },
  top: { paddingVertical: spacing[6], alignItems: 'flex-start' },
  stack: { flexGrow: 1 },
  bannerDesktop: { paddingBottom: spacing[2] },
  hero: { flexGrow: 1, flexDirection: 'row-reverse', alignItems: 'stretch', gap: spacing[8] },
  heroText: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: HERO_TEXT_BASIS,
    minWidth: 0,
    maxWidth: HERO_TEXT_MAX,
    justifyContent: 'center',
    gap: spacing[5],
  },
  titleDesktop: { ...landingType.welcome, color: color.ink },
  bodyDesktop: { ...landingType.lead, color: color.muted },
  goalCard: {
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderColor: color.line,
    borderRadius: rounded.lg,
    paddingVertical: spacing[4],
    paddingHorizontal: spacing[4] + 2,
  },
  goalDesktop: { ...typography.item, color: color.ink },
  actionsDesktop: { marginTop: 0, maxWidth: ACTIONS_MAX },
  legalDesktop: { flexDirection: 'row', flexWrap: 'wrap', marginTop: -spacing[3], marginLeft: -spacing[2] },
  heroScene: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: SCENE_BASIS,
    minWidth: 0,
    borderRadius: landing.sceneRadius,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  heroBubble: {
    position: 'absolute',
    top: spacing[8],
    left: spacing[8],
    right: spacing[8],
    maxWidth: landing.heroBubbleMax,
  },
  heroAlex: { pointerEvents: 'none' },
});
