import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { META_QUERY_KEY, versionStatus, type Meta } from '../api/meta';
import { Button, CARD_TONES, Logo, SectionIndex, StatusBanner, useDesktopLayout } from '../ui';
import { color, desktopType, edge, layout, rounded, size, solid, spacing, typography } from '../ui/tokens';
import { PROVISIONAL_NOTICE, type LegalDocument } from './types';
import { HOME_PATH } from '../navigation/home';

export const LEGAL_BACK = 'BACK';
/** A moldura é em inglês; o texto jurídico vale e fica só em pt-BR (decisão de 25/11, 1.23). */
export const LEGAL_LANGUAGE_NOTE = 'This document is in Portuguese (Brazil).';
/** O nome do índice das seções no computador (7.6) [ASSUMPTION: copy]. */
export const LEGAL_SECTIONS_LABEL = 'Sections';
/**
 * A folga da seção atual (7.6): ela é a última cujo título já passou do topo do
 * texto com esta folga, e o toque no índice rola o título até ela.
 */
export const LEGAL_SECTION_SLACK = 24;
/** Depois de um toque no índice, quanto tempo a rolagem animada não muda a seção atual. */
const PINNED_MS = 1000;
/** O relógio do toque fixado (só nos handlers de toque e de rolagem). */
const clock = () => Date.now();

/** `2026-11-17` → `17/11/2026`. */
export function formatLegalDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

/** A linha de versão e data que abre o documento. */
export const versionLine = (doc: LegalDocument) => `Versão ${doc.version}, de ${formatLegalDate(doc.date)}`;

/**
 * A seção atual pela rolagem (7.6): a última cujo título (`tops`, no conteúdo
 * rolável) já passou do topo com a folga; antes da primeira, a primeira.
 */
export function currentSection(tops: readonly (number | undefined)[], scrollY: number): number {
  let current = 0;
  tops.forEach((top, index) => {
    if (top !== undefined && top <= scrollY + LEGAL_SECTION_SLACK) current = index;
  });
  return current;
}

/**
 * O título de seção no web (o `aria-level` e o `tabIndex` só existem no
 * react-native-web): `<h2>` de verdade no DOM, que recebe o foco (sem entrar na
 * ordem do Tab) depois do toque no índice. No nativo, nada.
 */
function webHeading(): object {
  return Platform.OS === 'web' ? { 'aria-level': 2, tabIndex: -1 } : {};
}

/** O que o título de seção do web aceita: o foco do DOM, sem rolar (a rolagem é animada). */
type Focusable = { focus?: (options?: { preventScroll?: boolean }) => void };

/**
 * A seção atual pela rolagem, também no fim da página (7.6): lá, as últimas
 * seções nunca chegam ao topo; vale a última, ou a tocada no índice, se ela é
 * uma das que ficaram abaixo da dobra.
 */
export function resolveSection(
  tops: readonly (number | undefined)[],
  scroll: { y: number; content: number; viewport: number },
  tapped: number | null,
): number {
  const base = currentSection(tops, scroll.y);
  const end = scroll.content > scroll.viewport && scroll.y >= scroll.content - scroll.viewport - 1;
  if (!end) return base;
  if (tapped !== null && tapped >= base) return tapped;
  return Math.max(0, tops.length - 1);
}

/**
 * O índice fica fixo ao rolar (`position: sticky`, que os tipos do RN não têm). Só
 * existe no layout de computador, que é só do web.
 */
const STICKY = { position: 'sticky', top: 0 } as unknown as ViewStyle;

/**
 * Numa janela baixa, o índice fixo não passa da altura visível da rolagem e rola
 * por dentro (`overflowY`, só do web), para os últimos itens seguirem alcançáveis.
 */
const indexScroll = (viewport: number) =>
  ({ maxHeight: Math.max(0, viewport - spacing[1]), overflowY: 'auto' }) as unknown as ViewStyle;

/**
 * Tela de um documento legal (1.21): título como cabeçalho, o aviso de versão
 * provisória, versão e data, as seções e VOLTAR no rodapé (volta à tela
 * anterior, ou à boas-vindas quando a política abriu por link direto). Texto
 * estático, sem rede: abre sem o `/meta` e com o App desatualizado.
 *
 * No computador (7.6; DESIGN.md, "Política e termos"): logo e BACK no topo, o
 * índice das seções (260, fixo ao rolar, a atual em `card-selected`) à esquerda e
 * o texto num cartão de até 760 à direita, corpo em 17/28; sem o rodapé. Os dois
 * layouts são a mesma árvore: trocar de um para o outro não remonta o texto.
 */
export function LegalScreen({ doc, title }: { doc: LegalDocument; title: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const desktop = useDesktopLayout();
  // Sem tela anterior: a boas-vindas, ou a tela de atualizar com o App desatualizado
  // (a boas-vindas está atrás do guard, e o redirecionamento dele não leva para lá).
  // O /meta é lido no toque: a tela não precisa renderizar de novo quando ele chega.
  const back = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    const outdated = versionStatus(client.getQueryData<Meta>(META_QUERY_KEY), false) === 'outdated';
    router.replace(outdated ? '/atualize' : HOME_PATH);
  };

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [current, setCurrent] = useState(0);
  // Posições, cada uma relativa ao pai (`onLayout`): a linha no conteúdo, o cartão na
  // linha e cada seção no cartão. O topo de uma seção no conteúdo rolável é a soma.
  const rowY = useRef(0);
  const articleY = useRef(0);
  const sectionY = useRef<(number | undefined)[]>([]);
  // O toque no índice fixa a seção até a rolagem chegar lá (ou o prazo vencer): a
  // animação passa pelas seções do meio, e as últimas podem não chegar ao topo.
  const pinned = useRef<{ index: number; y: number; at: number } | null>(null);
  // A seção tocada por último, para o fim da página (`resolveSection`); a rolagem que sai do fim a esquece.
  const tapped = useRef<number | null>(null);
  // Tocada antes de a seção ser medida: rola quando o `onLayout` dela chegar.
  const pending = useRef<number | null>(null);
  // A última rolagem, também fora do computador: ao entrar nele, a seção atual sai daqui.
  const last = useRef({ y: 0, content: 0, viewport: 0 });
  const headings = useRef<(Focusable | null)[]>([]);
  // A altura visível da rolagem: o teto do índice fixo, que rola por dentro numa janela baixa.
  const [viewport, setViewport] = useState<number | null>(null);

  const top = (index: number) => {
    const y = sectionY.current[index];
    return y === undefined ? undefined : rowY.current + articleY.current + y;
  };

  const tops = () => doc.sections.map((_, index) => top(index));

  const select = (index: number) => {
    setCurrent(index);
    tapped.current = index;
    const y = top(index);
    if (y === undefined) {
      pending.current = index;
      return;
    }
    pending.current = null;
    const target = Math.max(0, y - LEGAL_SECTION_SLACK);
    pinned.current = { index, y: target, at: clock() };
    scroll.current?.scrollTo({ y: target, animated: true });
    // O foco vai ao título da seção (leitor de tela e teclado seguem dali), sem rolar de novo.
    headings.current[index]?.focus?.({ preventScroll: true });
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const now = { y: contentOffset.y, content: contentSize.height, viewport: layoutMeasurement.height };
    last.current = now;
    if (!desktop) return;
    const pin = pinned.current;
    if (pin) {
      // Onde a rolagem consegue chegar: o fim do conteúdo pode ficar antes do título.
      const reachable = Math.max(0, Math.min(pin.y, now.content - now.viewport));
      if (Math.abs(now.y - reachable) <= 1) {
        pinned.current = null;
        return;
      }
      if (clock() - pin.at < PINNED_MS) return;
      pinned.current = null;
    }
    const next = resolveSection(tops(), now, tapped.current);
    if (next !== tapped.current) tapped.current = null;
    setCurrent(next);
  };

  // Entrar no layout de computador: a seção atual sai da última rolagem, sem toque fixado.
  useEffect(() => {
    if (!desktop) return;
    pinned.current = null;
    tapped.current = null;
    setCurrent(resolveSection(tops(), last.current, null));
    // `tops` lê só refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop]);

  const at = (index: number) => (event: LayoutChangeEvent) => {
    sectionY.current[index] = event.nativeEvent.layout.y;
    if (pending.current === index) select(index);
  };

  return (
    <SafeAreaView style={styles.screen}>
      {desktop ? (
        <View style={styles.top} testID="legal-top">
          <Logo width={layout.topLogo} />
          {/* Embrulhado: o `Button` se alinha ao início no eixo cruzado, e a linha centra o embrulho. */}
          <View>
            <Button label={LEGAL_BACK} variant="ghost" small onPress={back} testID="legal-top-back" />
          </View>
        </View>
      ) : null}
      <ScrollView
        ref={scroll}
        style={styles.scroll}
        contentContainerStyle={desktop ? styles.desktopContent : styles.content}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onLayout={(event) => setViewport(event.nativeEvent.layout.height)}
        testID="legal-scroll"
      >
        <View
          style={desktop ? styles.row : styles.column}
          onLayout={(event) => (rowY.current = event.nativeEvent.layout.y)}
          testID="legal-row"
        >
          {desktop ? (
            <SectionIndex
              label={LEGAL_SECTIONS_LABEL}
              items={doc.sections.map((section) => section.title)}
              current={current}
              onSelect={select}
              style={[STICKY, styles.index, viewport === null ? null : indexScroll(viewport)]}
              testID="legal-index"
            />
          ) : null}
          <View
            style={desktop ? styles.article : styles.column}
            onLayout={(event) => (articleY.current = event.nativeEvent.layout.y)}
            testID="legal-article"
          >
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Text style={styles.version} testID="legal-language">
              {LEGAL_LANGUAGE_NOTE}
            </Text>
            <Text style={styles.docTitle}>{doc.title}</Text>
            <StatusBanner tone="notice" text={PROVISIONAL_NOTICE} testID="legal-provisional" />
            <Text style={styles.version} testID="legal-version">
              {versionLine(doc)}
            </Text>
            {doc.sections.map((section, sectionIndex) => (
              <View
                key={sectionIndex}
                style={styles.section}
                onLayout={at(sectionIndex)}
                testID={`legal-section-${sectionIndex}`}
              >
                <Text
                  ref={(node) => {
                    headings.current[sectionIndex] = node as Focusable | null;
                  }}
                  style={styles.heading}
                  accessibilityRole="header"
                  {...webHeading()}
                >
                  {section.title}
                </Text>
                {section.paragraphs.map((paragraph, paragraphIndex) => (
                  <Text key={paragraphIndex} style={desktop ? styles.paragraphDesktop : styles.paragraph}>
                    {paragraph}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
      {desktop ? null : (
        <View style={styles.footer}>
          <Button label={LEGAL_BACK} onPress={back} fullWidth />
        </View>
      )}
    </SafeAreaView>
  );
}

/** A largura do topo e do conteúdo no computador: até 1100, com as margens de 40. */
const DESKTOP_ROW = {
  width: '100%',
  maxWidth: layout.desktopContentMax + 2 * layout.desktopMarginX,
  alignSelf: 'center',
  paddingHorizontal: layout.desktopMarginX,
} as const;

const CARD = CARD_TONES.neutral;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.canvas },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.screenX, paddingTop: spacing[6], paddingBottom: spacing[6], gap: spacing[4] },
  column: { gap: spacing[4] },
  top: {
    ...DESKTOP_ROW,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing[4],
    minHeight: size.touchMin + 2 * spacing[4],
  },
  desktopContent: { ...DESKTOP_ROW, paddingBottom: layout.desktopMarginTop },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: layout.desktopGap },
  index: { paddingTop: spacing[1] },
  article: {
    flex: 1,
    minWidth: 0,
    maxWidth: layout.readingMax,
    gap: spacing[4],
    padding: layout.readingPadding,
    backgroundColor: CARD.background,
    borderRadius: rounded.lg,
    borderWidth: size.border,
    borderColor: CARD.border,
    ...solid(CARD.edge, edge.card + size.border),
  },
  title: { ...typography.h1, color: color.ink },
  version: { ...typography.caption, color: color.mutedStrong },
  docTitle: { ...typography.item, color: color.ink },
  section: { gap: spacing[2] },
  heading: { ...typography.item, color: color.ink },
  paragraph: { ...typography.reading, color: color.ink },
  paragraphDesktop: { ...desktopType.reading, color: color.ink },
  footer: { paddingHorizontal: spacing.screenX, paddingTop: spacing[2], paddingBottom: spacing[6] },
});
