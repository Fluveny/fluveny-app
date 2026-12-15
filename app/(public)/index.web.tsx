import { Link, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useQueryClient } from '@tanstack/react-query';

import { ensureMeta } from '../../src/api/meta';
import { SIGN_IN_PATH } from '../../src/auth/sessionEnd';
import { PRIVACY_LINK, PRIVACY_PATH, TERMS_LINK, TERMS_PATH } from '../../src/legal/paths';
import { useOnline } from '../../src/network/useOnline';
import { Alex } from '../../src/ui/art/Alex';
import { Room } from '../../src/ui/art/Room';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { focusRingProps } from '../../src/ui/focusRing';
import { useDesktopLayout } from '../../src/ui/layout';
import { Icon } from '../../src/ui/icons';
import { Logo } from '../../src/ui/Logo';
import { SpeechBubble } from '../../src/ui/SpeechBubble';
import { WordChip } from '../../src/ui/WordChip';
import { color, edge, landing, landingType, rounded, size, solid, spacing, typography } from '../../src/ui/tokens';
import { useDocumentLang } from '../../src/ui/useDocumentLang';
import { useTryNow } from '../../src/visitor/useTryNow';

// Imports arquivo por arquivo, e não pelo barrel `src/ui` nem do `app.tsx`: o chunk
// de `/` é uma das primeiras telas (orçamento de 500 KB) e não deve puxar o kit
// inteiro nem a casa do App (com o painel). Por isso os rótulos das ações e o
// caminho do cadastro repetem os da boas-vindas em vez de importá-los.

// Copy da página pública (6.1; EXPERIENCE.md, "Página pública (web)"), em inglês,
// sem números (UX-DR148). [ASSUMPTION: copy]
export const PUBLIC_BADGE = 'FREE · BY UNIFAL-MG';
export const PUBLIC_TITLE = 'Your first day at college. In English.';
export const PUBLIC_BODY =
  'Meet Alex, your new roommate, and learn to introduce yourself by speaking, writing and playing. Start right now, no account needed.';
export const PUBLIC_NOTE = 'Works on your phone and computer.';
export const PLAY_LINK = 'Also on Google Play.';
export const HERO_BUBBLE = "Hi! I'm Alex. Looks like we're roommates. What's your name?";
export const TRY_NOW = 'TRY IT NOW';
export const SIGN_UP = 'CREATE ACCOUNT';
export const SIGN_IN = 'SIGN IN';
export const NAV_HOW = 'How it works';
export const NAV_FAQ = 'FAQ';
export const HOW_EYEBROW = 'HOW IT WORKS';
export const HOW_TITLE = 'You learn by living the day, not by memorizing lists.';
export const HOW_CARDS = [
  { title: 'Talk with Alex', text: 'Real conversations from a real first day. Your choices shape the story.' },
  { title: 'Say it out loud', text: 'Tap the mic and speak. We check the words, not your accent.' },
  { title: 'Write and play', text: 'Fill in the gaps, build sentences and get Grammar Time when you need it.' },
] as const;
export const WHO_EYEBROW = 'WHO MAKES IT';
export const WHO_TITLE = 'An extension project of UNIFAL-MG.';
export const WHO_BODY =
  'Lessons written by the Letras team, built by students and teachers at the university. Free forever: no fees, no subscription, no ads.';
export const WHO_POINTS = ['No fees', 'No ads', 'Made for beginners'] as const;
export const FAQ_TITLE = 'Questions';
const WHERE_ANSWER = 'In the browser on your phone or computer.';
const WHERE_ANSWER_PLAY = 'In the browser on your phone or computer, and on Android.';
/** As perguntas, na ordem; a primeira abre aberta. */
export function faqItems(play: boolean) {
  return [
    {
      question: 'Do I need an account to start?',
      answer: 'No. Try the first stage right away. Create an account when you want to keep your progress.',
    },
    { question: 'Is it really free?', answer: "Yes. It's a university extension project." },
    { question: "I'm a total beginner. Is it for me?", answer: 'Yes. Alex starts with hello and your name.' },
    { question: 'Where can I use it?', answer: play ? WHERE_ANSWER_PLAY : WHERE_ANSWER },
  ];
}
export const BAND_TITLE = 'Alex is waiting for you.';
export const PUBLIC_FOOTER = 'An extension project of UNIFAL-MG.';

/** O cadastro (2.1); o mesmo `SIGN_UP_PATH` da boas-vindas. */
const SIGN_UP_PATH = '/cadastro';
/** As âncoras das seções (o `id` no web). */
export const HOW_ID = 'how-it-works';
export const FAQ_ID = 'faq';

/**
 * A ficha do App na Google Play, só quando há release Android
 * (`EXPO_PUBLIC_PLAY_LISTING_URL`). Sem ela, a página não mostra o link.
 */
export function playListingUrl(): string | null {
  const configured = process.env.EXPO_PUBLIC_PLAY_LISTING_URL?.trim();
  return configured ? configured : null;
}

/**
 * Props que só o react-native-web entende (`href`, `hrefAttrs`, `aria-level`):
 * viram `<a href>` e `<h2>`/`<h3>` de verdade no DOM. Os tipos do RN não as têm.
 */
function web(props: Record<string, unknown>): object {
  return props;
}

/** Título de seção (`h2`) ou de cartão/pergunta (`h3`); o `h1` é só o do hero. */
function heading(level: 2 | 3): object {
  return { accessibilityRole: 'header', ...web({ 'aria-level': level }) };
}

/** Oculto do leitor de tela (desenhos e amostras: o texto em volta já diz o que mostram). */
const HIDDEN = {
  accessible: false,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
  'aria-hidden': true,
} as const;

/**
 * A página pública (6.1, FR-1), na raiz do web: a landing do modelo A
 * (EXPERIENCE.md, "Página pública (web)"; DESIGN.md, Layout & Spacing), em
 * largura total. TRY IT NOW segue a regra da boas-vindas (`useTryNow`) e troca
 * esta página pelo player ou pelo convite, para que fechá-los leve à casa do App
 * (`/app`). Igual com ou sem sessão: não chama a API nem lê a sessão ao abrir, e
 * abre sem o `/meta`, fora do gate de versão (`_layout`).
 */
export default function PublicPage() {
  const router = useRouter();
  const play = playListingUrl();
  const online = useOnline();
  const client = useQueryClient();
  // A página não busca o /meta ao abrir. Antes de sair para uma rota dentro do gate
  // de versão, espera a resposta (ou a falha): com o /meta pendente, o `_layout`
  // volta à espera e remontaria a pilha, perdendo a rota de destino.
  const before = useCallback(() => ensureMeta(client), [client]);
  const { tryNow, busy: trying } = useTryNow(online, { how: 'replace', before });
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const leave = useCallback(
    async (path: string) => {
      if (leavingRef.current) return;
      leavingRef.current = true;
      setLeaving(true);
      await before();
      router.navigate(path as never);
      // A página fica na pilha embaixo de Entrar e do cadastro: voltar a ela a encontra livre.
      leavingRef.current = false;
      setLeaving(false);
    },
    [before, router],
  );
  const busy = trying || leaving;
  const wide = useDesktopLayout();
  useDocumentLang('en');

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offsets = useRef<Record<string, number>>({});
  const rememberHow = useCallback((event: LayoutChangeEvent) => {
    offsets.current[HOW_ID] = event.nativeEvent.layout.y;
  }, []);
  const rememberFaq = useCallback((event: LayoutChangeEvent) => {
    offsets.current[FAQ_ID] = event.nativeEvent.layout.y;
  }, []);
  const howTitle = useRef<ComponentRef<typeof Text>>(null);
  const faqTitle = useRef<ComponentRef<typeof Text>>(null);
  // Rola até a seção e, no web, leva o foco (teclado e leitor de tela) ao título dela e põe o `#id` na URL.
  const jump = useCallback((id: string) => {
    scroll.current?.scrollTo({ y: offsets.current[id] ?? 0, animated: true });
    if (Platform.OS !== 'web') return;
    const title = (id === HOW_ID ? howTitle : faqTitle).current as unknown as HTMLElement | null;
    title?.focus?.({ preventScroll: true });
    if (typeof history !== 'undefined') history.replaceState(history.state, '', `#${id}`);
  }, []);

  const tryButton = (
    <Button
      label={TRY_NOW}
      variant="reward"
      onPress={() => void tryNow()}
      busy={trying}
      disabled={leaving}
      fullWidth={!wide}
    />
  );

  return (
    <View style={styles.screen}>
      <ScrollView ref={scroll} style={styles.scroll} contentContainerStyle={styles.content}>
        {/* Cabeçalho */}
        <View style={[styles.band, styles.blue, styles.header]} {...web({ role: 'banner' })}>
          <Container style={styles.headerRow}>
            <View style={styles.logoPill}>
              <Logo width={landing.logoWidth} />
            </View>
            <View style={styles.nav} {...web({ role: 'navigation' })}>
              <Anchor label={NAV_HOW} target={HOW_ID} onJump={jump} />
              <Anchor label={NAV_FAQ} target={FAQ_ID} onJump={jump} />
              <View style={styles.shrink}>
                <Button label={SIGN_IN} variant="ghost" disabled={busy} onPress={() => void leave(SIGN_IN_PATH)} />
              </View>
            </View>
          </Container>
        </View>

        {/* Hero: texto, ações e, à direita (ou embaixo), a cena */}
        <View style={[styles.band, styles.blue, styles.heroBand]}>
          <Container style={wide ? styles.heroRow : styles.heroStack} testID="public-hero">
            <View style={[styles.heroText, wide ? styles.heroTextWide : null]}>
              <Text style={styles.badge}>{PUBLIC_BADGE}</Text>
              <Text style={wide ? styles.heroTitleWide : styles.heroTitle} accessibilityRole="header">
                {PUBLIC_TITLE}
              </Text>
              <Text style={styles.lead}>{PUBLIC_BODY}</Text>
              <View style={wide ? styles.actionsRow : styles.actionsStack}>
                {tryButton}
                <Button
                  label={SIGN_UP}
                  variant="ghost"
                  disabled={busy}
                  onPress={() => void leave(SIGN_UP_PATH)}
                  fullWidth={!wide}
                />
              </View>
              <Text style={styles.note}>
                {PUBLIC_NOTE}
                {play ? (
                  <>
                    {' '}
                    <Text
                      style={styles.noteLink}
                      accessibilityRole="link"
                      testID="public-play"
                      {...web({ href: play, hrefAttrs: { target: 'blank', rel: 'noopener' } })}
                    >
                      {PLAY_LINK}
                    </Text>
                  </>
                ) : null}
              </Text>
            </View>
            {wide ? (
              <View style={[styles.scene, { height: landing.sceneHeight }, styles.sceneWide]}>
                <Room />
                <View style={styles.heroBubble}>
                  <SpeechBubble>{HERO_BUBBLE}</SpeechBubble>
                </View>
                <View style={styles.heroAlex} {...HIDDEN}>
                  <Alex pose="wave" size={landing.heroAlex} />
                </View>
              </View>
            ) : (
              // Empilhado, o balão sai da cena e fica acima dela, no fluxo: cresce com a fonte sem ser coberto.
              <View style={styles.sceneStack}>
                <SpeechBubble>{HERO_BUBBLE}</SpeechBubble>
                <View style={[styles.scene, { height: landing.sceneHeightStacked }]}>
                  <Room />
                  <View style={styles.heroAlex} {...HIDDEN}>
                    <Alex pose="wave" size={landing.heroAlexStacked} />
                  </View>
                </View>
              </View>
            )}
          </Container>
        </View>

        {/* How it works */}
        <View style={[styles.band, styles.section]} nativeID={HOW_ID} onLayout={rememberHow}>
          <Container style={styles.sectionBody}>
            <View style={styles.sectionHead}>
              <Text style={[styles.eyebrow, { color: color.blue }]}>{HOW_EYEBROW}</Text>
              <Text ref={howTitle} style={styles.sectionTitle} {...heading(2)} {...web({ tabIndex: -1 })}>
                {HOW_TITLE}
              </Text>
            </View>
            <View style={wide ? styles.cardsRow : styles.cardsStack}>
              <HowCard sample={<TalkSample />} tint={color.blueLt} card={HOW_CARDS[0]} wide={wide} />
              <HowCard sample={<SpeakSample />} tint={color.redLt} card={HOW_CARDS[1]} wide={wide} />
              <HowCard sample={<WriteSample />} tint={color.goldLt} card={HOW_CARDS[2]} wide={wide} />
            </View>
          </Container>
        </View>

        {/* Who makes it */}
        <View style={[styles.band, styles.sectionTight]}>
          <Container>
            <Card>
              <View style={[styles.who, wide ? styles.whoWide : null]}>
                <View style={[styles.whoText, wide ? styles.whoTextWide : null]}>
                  <Text style={[styles.eyebrow, { color: color.tealDk }]}>{WHO_EYEBROW}</Text>
                  <Text style={styles.sectionTitle} {...heading(2)}>
                    {WHO_TITLE}
                  </Text>
                  <Text style={styles.sectionBodyText}>{WHO_BODY}</Text>
                </View>
                <View style={styles.points} {...web({ role: 'list' })}>
                  {WHO_POINTS.map((point) => (
                    <View key={point} style={styles.point} {...web({ role: 'listitem' })}>
                      <View style={styles.pointTick} {...HIDDEN}>
                        <Icon name="check" size={size.stateIconSmall} color={color.tealDk} />
                      </View>
                      <Text style={styles.pointText}>{point}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </Card>
          </Container>
        </View>

        {/* FAQ */}
        <View style={[styles.band, styles.sectionTight]} nativeID={FAQ_ID} onLayout={rememberFaq}>
          <Container style={styles.faq}>
            <Text
              ref={faqTitle}
              style={[styles.sectionTitle, styles.center]}
              {...heading(2)}
              {...web({ tabIndex: -1 })}
            >
              {FAQ_TITLE}
            </Text>
            {faqItems(!!play).map((item, index) => (
              <FaqItem key={item.question} question={item.question} answer={item.answer} initiallyOpen={index === 0} />
            ))}
          </Container>
        </View>

        {/* Faixa final */}
        <View style={[styles.band, styles.inkBand]}>
          <Container style={[styles.bandRow, wide ? null : styles.bandStack]}>
            <View style={styles.bandTitle}>
              <View {...HIDDEN}>
                <Alex pose="cheer" size={landing.bandAlex} />
              </View>
              <Text style={[styles.sectionTitle, styles.onInk]} {...heading(2)}>
                {BAND_TITLE}
              </Text>
            </View>
            {/* Embrulhado: o Button sem fullWidth tem alignSelf flex-start, que o subiria na linha. */}
            <View>{tryButton}</View>
          </Container>
        </View>

        {/* Rodapé */}
        <View style={[styles.band, styles.footer]} {...web({ role: 'contentinfo' })}>
          <Container style={styles.footerRow}>
            <Text style={styles.footerText} testID="public-footer">
              {PUBLIC_FOOTER}
            </Text>
            <View style={styles.legal}>
              <Link href={PRIVACY_PATH} style={styles.footerLink} {...focusRingProps()} testID="public-privacy">
                {PRIVACY_LINK}
              </Link>
              <Link href={TERMS_PATH} style={styles.footerLink} {...focusRingProps()} testID="public-terms">
                {TERMS_LINK}
              </Link>
            </View>
          </Container>
        </View>
      </ScrollView>
    </View>
  );
}

/** O conteúdo de uma seção: até 1180 px, centralizado, com a margem de 24 px. */
function Container({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View style={[styles.container, style]} testID={testID}>
      {children}
    </View>
  );
}

/**
 * Âncora do cabeçalho: um `<a href="#…">` de verdade no web, que rola a página
 * até a seção (o `id` da seção também serve sem JavaScript).
 */
function Anchor({ label, target, onJump }: { label: string; target: string; onJump: (id: string) => void }) {
  return (
    <Text
      style={styles.navLink}
      accessibilityRole="link"
      {...focusRingProps()}
      {...web({ href: `#${target}` })}
      onPress={(event: GestureResponderEvent) => {
        event.preventDefault?.();
        onJump(target);
      }}
    >
      {label}
    </Text>
  );
}

/** Cartão do How it works: a amostra (oculta do leitor), o título (`h3`) e o texto. */
function HowCard({
  sample,
  tint,
  card,
  wide,
}: {
  sample: ReactNode;
  tint: string;
  card: { title: string; text: string };
  wide: boolean;
}) {
  return (
    <View style={wide ? styles.cardWide : null}>
      <Card>
        <View style={[styles.sample, { backgroundColor: tint }]} {...HIDDEN}>
          {sample}
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.cardTitle} {...heading(3)}>
            {card.title}
          </Text>
          <Text style={styles.cardText}>{card.text}</Text>
        </View>
      </Card>
    </View>
  );
}

/** Amostra do Diálogo: os balões do kit. */
function TalkSample() {
  return (
    <View style={styles.talk}>
      <SpeechBubble tail="left">Where are you from?</SpeechBubble>
      <SpeechBubble tail="left" speaker="You">
        {"I'm from Brazil!"}
      </SpeechBubble>
    </View>
  );
}

/**
 * Amostra da Fala: o microfone desenhado com os tokens (o `MicButton` do kit tem
 * halo de 226 px e é um botão; aqui é só um desenho) e Alex em `listen`.
 */
function SpeakSample() {
  return (
    <View style={styles.speak}>
      <View style={styles.mic}>
        <Icon name="mic" size={landing.sampleMicIcon} color={color.surface} />
      </View>
      <Alex pose="listen" size={landing.sampleAlex} />
    </View>
  );
}

/** Amostra das Lacunas: a frase com a lacuna preenchida e os chips do banco. */
function WriteSample() {
  return (
    <View style={styles.write}>
      <View style={styles.gapLine}>
        <Text style={styles.gapText}>My name</Text>
        <View style={styles.gap}>
          <Text style={styles.gapWord}>is</Text>
        </View>
        <Text style={styles.gapText}>Ana.</Text>
      </View>
      <View style={styles.chips}>
        <WordChip label="am" />
        <WordChip label="are" />
        <WordChip label="is" state="right" />
      </View>
    </View>
  );
}

/**
 * Uma pergunta do FAQ, em acordeão: o botão (dentro do `h3`) anuncia se está
 * aberta e abre com Enter ou espaço no web.
 */
function FaqItem({ question, answer, initiallyOpen }: { question: string; answer: string; initiallyOpen: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <Card>
      <View {...heading(3)}>
        <Pressable
          {...focusRingProps()}
          accessibilityRole="button"
          accessibilityLabel={question}
          accessibilityState={{ expanded: open }}
          aria-expanded={open}
          onPress={() => setOpen((value) => !value)}
          style={styles.question}
        >
          <Text style={styles.questionText}>{question}</Text>
          <Text style={styles.questionSign} {...HIDDEN}>
            {open ? '−' : '+'}
          </Text>
        </Pressable>
      </View>
      {open ? <Text style={styles.answer}>{answer}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.canvas },
  scroll: { flex: 1 },
  content: { flexGrow: 1 },
  band: { width: '100%', paddingHorizontal: landing.marginX },
  blue: { backgroundColor: color.blue },
  container: { width: '100%', maxWidth: landing.contentMax, alignSelf: 'center' },

  header: { paddingVertical: spacing[5] },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[4],
  },
  logoPill: {
    backgroundColor: color.surface,
    borderRadius: rounded.chip,
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[3],
  },
  nav: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[6], flexShrink: 1, minWidth: 0 },
  // Com a fonte ampliada, o botão encolhe e o rótulo quebra em vez de sair da tela.
  shrink: { flexShrink: 1, minWidth: 0, maxWidth: '100%' },
  navLink: {
    ...typography.meta,
    color: color.surface,
    paddingVertical: (size.touchMin - (typography.meta.lineHeight ?? 0)) / 2,
  },

  heroBand: { paddingTop: spacing[8] },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing[8] + spacing[2] },
  heroStack: { gap: spacing[8] },
  heroText: { gap: spacing[5] },
  heroTextWide: { flex: 1, minWidth: 0, paddingBottom: landing.sectionGapMin + spacing[4] },
  badge: {
    ...typography.eyebrow,
    alignSelf: 'flex-start',
    color: color.ink,
    backgroundColor: color.gold,
    borderRadius: rounded.full,
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[3],
    overflow: 'hidden',
  },
  heroTitle: { ...typography.display, color: color.surface },
  heroTitleWide: { ...landingType.hero, color: color.surface },
  lead: { ...landingType.lead, color: color.blueLt, maxWidth: landing.heroTextMax },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing[4] },
  actionsStack: { gap: spacing.half },
  note: { ...typography.caption, color: color.blueMd },
  noteLink: { ...typography.caption, color: color.surface, textDecorationLine: 'underline' },
  scene: {
    overflow: 'hidden',
    borderTopLeftRadius: landing.sceneRadius,
    borderTopRightRadius: landing.sceneRadius,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  sceneWide: { flex: 1, minWidth: 0 },
  sceneStack: { gap: spacing[4] },
  heroBubble: {
    position: 'absolute',
    top: spacing[8],
    left: spacing[6],
    right: spacing[6],
    maxWidth: landing.heroBubbleMax,
  },
  heroAlex: { pointerEvents: 'none' },

  section: { paddingTop: landing.sectionGapMax, paddingBottom: spacing[8] + spacing[2] },
  sectionTight: { paddingVertical: landing.sectionGapMin / 2 + spacing[1] },
  sectionBody: { gap: spacing[8] + spacing[2] },
  sectionHead: { gap: spacing[3], maxWidth: landing.sectionHeadMax },
  eyebrow: { ...typography.eyebrow },
  sectionTitle: { ...landingType.section, color: color.ink },
  sectionBodyText: { ...typography.body, color: color.mutedStrong },
  center: { textAlign: 'center' },
  cardsRow: { flexDirection: 'row', alignItems: 'stretch', gap: spacing[6] },
  cardsStack: { gap: spacing[6] },
  cardWide: { flex: 1, minWidth: 0 },
  sample: {
    borderRadius: rounded.md,
    minHeight: landing.sampleHeight,
    padding: spacing[4],
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cardBody: { gap: spacing[2], paddingTop: spacing[4], paddingHorizontal: spacing[2], paddingBottom: spacing[2] },
  cardTitle: { ...typography.title, color: color.ink },
  cardText: { ...typography.body, color: color.mutedStrong },
  talk: { gap: spacing[2] },
  speak: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: spacing[5] },
  mic: {
    width: landing.sampleMic,
    height: landing.sampleMic + edge.mic,
    borderRadius: rounded.full,
    backgroundColor: color.red,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    ...solid(color.redDk, edge.mic),
  },
  write: { gap: spacing[4] },
  gapLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing[2] },
  gapText: { ...typography.item, color: color.ink },
  gap: {
    minWidth: size.wordChipHeight,
    borderBottomWidth: edge.chip,
    borderBottomColor: color.goldDk,
    alignItems: 'center',
  },
  gapWord: { ...typography.item, color: color.goldText },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },

  who: { gap: spacing[8] },
  whoWide: { flexDirection: 'row', alignItems: 'center', padding: spacing[8] },
  whoText: { gap: spacing[3] },
  whoTextWide: { flex: 2, minWidth: 0 },
  points: { gap: spacing[3], flex: 1 },
  point: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[3] },
  pointTick: {
    width: spacing[8],
    height: spacing[8],
    borderRadius: rounded.sm,
    backgroundColor: color.tealLt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointText: { ...typography.item, color: color.ink, flexGrow: 1, flexShrink: 1 },

  faq: { maxWidth: landing.faqMax, gap: spacing[3] },
  question: {
    minHeight: size.touchMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[3],
    paddingHorizontal: spacing[2],
  },
  questionText: { ...typography.item, color: color.ink, flexShrink: 1 },
  questionSign: { ...typography.title, color: color.blue },
  answer: { ...typography.body, color: color.mutedStrong, paddingHorizontal: spacing[2], paddingBottom: spacing[2] },

  inkBand: { backgroundColor: color.ink, paddingVertical: landing.sectionGapMin + spacing[4] },
  bandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[8] },
  bandStack: { flexDirection: 'column', alignItems: 'stretch' },
  bandTitle: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[6], flexShrink: 1 },
  onInk: { color: color.surface, flexShrink: 1 },

  footer: { paddingVertical: spacing[8] },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[4],
  },
  footerText: { ...typography.caption, color: color.mutedStrong, flexShrink: 1 },
  // Os links quebram de linha com a fonte ampliada.
  legal: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[5], flexShrink: 1, minWidth: 0 },
  footerLink: {
    ...typography.caption,
    color: color.blue,
    textDecorationLine: 'underline',
    paddingVertical: (size.touchMin - (typography.caption.lineHeight ?? 0)) / 2,
  },
});
