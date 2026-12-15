import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { badgeLabel, type NewBadge } from '../badges/badges';
import { MediaImage } from '../media/registry';
import { Button, Card, Confetti, EndCard } from '../ui';
import { color, spacing, typography } from '../ui/tokens';
import { minutesOf } from './stageStats';
import type { StudentUnitSummary } from './studentProgress';
import { TAKE_SURVEY } from '../survey/paths';

// Copy da conclusão da Unidade (3.9, EXPERIENCE.md Voice and Tone, UX-DR105).
/** O que a Unit 1 fez, depois do nome (EXPERIENCE.md, tabela de Voice and Tone). */
export const UNIT_DONE_DEEDS =
  'you introduced yourself, described people, ordered a coffee and created your college profile.';
/** "Ana, you introduced yourself, …"; sem nome, "You introduced yourself, …". */
export const unitDoneLine = (name: string | null | undefined) => {
  const trimmed = name?.trim();
  return trimmed ? `${trimmed}, ${UNIT_DONE_DEEDS}` : `${UNIT_DONE_DEEDS[0]!.toUpperCase()}${UNIT_DONE_DEEDS.slice(1)}`;
};
export const UNIT_DONE_SOON = 'Coming soon: new adventures with Alex.';
/** O título sem o Badge na resposta (a gravação dele falhou). [ASSUMPTION: copy] */
export const UNIT_DONE_FALLBACK_TITLE = 'Unit complete!';
export const UNIT_DONE_CONTINUE = 'CONTINUE';
/** A entrada da pesquisa de satisfação (3.10, EXPERIENCE.md). */
export { TAKE_SURVEY };
export const UNIT_XP_STAT = 'XP';
export const UNIT_RESULT_STAT = 'Average result';
export const UNIT_SKIPPED_STAT = 'Skipped';
export const UNIT_TIME_STAT = 'Study time';
/** O Resultado médio sem nenhuma Atividade corrigida. */
export const UNIT_NO_RESULT = '–';

/** O Badge na conclusão: 200 dp sobre o azul (DESIGN.md, Badge). */
export const UNIT_BADGE_SIZE = 200;
/** O que o leitor de tela ouve ao abrir: "Unit 1 complete. Campus Explorer badge." */
export const unitDoneAnnouncement = (unitOrder: number | undefined, badgeName: string | undefined) =>
  [
    typeof unitOrder === 'number' ? `Unit ${unitOrder} complete.` : 'Unit complete.',
    badgeName ? `${badgeName} badge.` : '',
  ]
    .filter(Boolean)
    .join(' ');
/** Os outros Badges do último Estágio (3.16), além do de Unidade. [ASSUMPTION: copy] */
export const UNIT_ALSO_EARNED = 'You also earned';
/** O Badge da linha "You also earned" [ASSUMPTION: 72, como na tela Badges]. */
export const UNIT_ALSO_BADGE_SIZE = 72;
/** Uma volta do Badge [ASSUMPTION: 4 s; o DESIGN.md não fixa]. */
export const UNIT_BADGE_TURN_MS = 4000;

type Props = {
  summary: StudentUnitSummary;
  /** O nome do Aluno (o do painel em cache); sem ele, a frase sai sem o prefixo. */
  name?: string | null;
  /** O número da Unidade (o `order` do painel), para o anúncio ao leitor de tela. */
  unitOrder?: number;
  /** CONTINUAR, que volta ao painel (a pesquisa fica no painel até ser respondida). */
  onContinue: () => void;
  /**
   * Abre a pesquisa de satisfação (3.10): com ela, o botão `reward` TAKE THE
   * QUICK SURVEY aparece acima do CONTINUAR. Quem chama a omite quando a
   * pesquisa já foi respondida.
   */
  onSurvey?: () => void;
  /**
   * Os Badges ganhos no último Estágio nesta sessão do player (3.16): os que não
   * são o Badge da Unidade aparecem na linha "You also earned".
   */
  alsoEarned?: readonly NewBadge[];
};

/**
 * "Remover animações" lido antes de animar: `null` até a leitura, como o
 * `Confetti` (o `useReducedMotion()` começa em `false` e giraria por um instante).
 */
function useMotionAllowed(): boolean {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    let changed = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (alive && !changed) setReduced(value);
      })
      .catch(() => {
        if (alive && !changed) setReduced(true);
      });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      changed = true;
      setReduced(value);
    });
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);
  return reduced === false;
}

/** O Badge girando como uma moeda, em laço; parado com "remover animações". */
function SpinningBadge({ mediaKey, alt }: { mediaKey: string; alt: string }) {
  const moving = useMotionAllowed();
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!moving) {
      turn.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: UNIT_BADGE_TURN_MS,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [moving, turn]);
  return (
    <Animated.View
      testID={moving ? 'unit-done-badge-spinning' : 'unit-done-badge-still'}
      style={{
        transform: [
          { perspective: 800 },
          { rotateY: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
        ],
      }}
    >
      <MediaImage mediaKey={mediaKey} alt={alt} size={UNIT_BADGE_SIZE} testID="unit-done-badge" />
    </Animated.View>
  );
}

function Stat({ label, value, spoken }: { label: string; value: string; spoken: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={spoken}>
      <Card>
        <View style={styles.statContent}>
          <Text style={styles.statValue}>{value}</Text>
          <Text style={styles.statLabel}>{label}</Text>
        </View>
      </Card>
    </View>
  );
}

/**
 * A conclusão da Unidade (3.9, UX-DR105, FR-12): fundo azul, o Badge de 200 dp
 * girando (parado com "remover animações"), confete, o nome do Badge, a frase
 * com o nome do Aluno, XP, Resultado médio, puladas e tempo de estudo (todos do
 * `GET /students/me/units/{unitKey}/summary`), "Coming soon: new adventures
 * with Alex." e CONTINUAR. O App não calcula nada: sem Badge na resposta, a
 * tela sai sem ele. Ao abrir, o leitor de tela ouve a Unidade concluída e o
 * Badge ("Unit 1 complete. Campus Explorer badge.").
 */
export function UnitDone({ summary, name, unitOrder, onContinue, onSurvey, alsoEarned = [] }: Props) {
  const badge = summary.badge;
  // Sem o Badge da Unidade na resposta, não se sabe qual dos novos é ele: a linha não aparece.
  const others = badge ? alsoEarned.filter((entry) => entry.badgeKey !== badge.badgeKey) : [];
  const title = badge?.name || UNIT_DONE_FALLBACK_TITLE;
  const announcement = unitDoneAnnouncement(unitOrder, badge?.name);
  const announced = useRef(false);
  useEffect(() => {
    if (announced.current) return;
    announced.current = true;
    AccessibilityInfo.announceForAccessibility(announcement);
  }, [announcement]);
  const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
  const xp = finite(summary.xpAwarded) ? summary.xpAwarded : 0;
  const average = finite(summary.averageResultPct) ? summary.averageResultPct : null;
  const skipped = finite(summary.skippedCount) ? summary.skippedCount : 0;
  const minutes = minutesOf(finite(summary.studyTimeMs) ? summary.studyTimeMs : 0);
  // No computador (7.2), no cartão central de 560, azul, com Alex `cheer` no topo (a tela não tem um).
  return (
    <EndCard alex background={color.blue}>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']} testID="unit-done">
        <View style={styles.body}>
          <ScrollView contentContainerStyle={styles.content}>
            {badge ? (
              <View style={styles.badge}>
                <SpinningBadge mediaKey={badge.mediaKey} alt={badgeLabel(badge)} />
              </View>
            ) : null}
            <View style={styles.heading}>
              <Text style={styles.title} accessibilityRole="header">
                {title}
              </Text>
              <Text style={styles.phrase} testID="unit-done-line">
                {unitDoneLine(name)}
              </Text>
            </View>
            <View style={styles.stats}>
              <Stat label={UNIT_XP_STAT} value={`+${xp}`} spoken={`${xp} XP`} />
              <Stat
                label={UNIT_RESULT_STAT}
                value={average === null ? UNIT_NO_RESULT : `${average}%`}
                spoken={average === null ? `${UNIT_RESULT_STAT}: no result yet` : `${UNIT_RESULT_STAT}: ${average}%`}
              />
              <Stat
                label={UNIT_SKIPPED_STAT}
                value={String(skipped)}
                spoken={`${skipped} ${skipped === 1 ? 'activity' : 'activities'} skipped`}
              />
              <Stat
                label={UNIT_TIME_STAT}
                value={`${minutes} min`}
                spoken={`${UNIT_TIME_STAT}: ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`}
              />
            </View>
            {others.length > 0 ? (
              <View style={styles.also} testID="unit-done-also">
                <Text style={styles.alsoTitle}>{UNIT_ALSO_EARNED}</Text>
                <View style={styles.alsoRow}>
                  {others.map((entry) => (
                    <View key={entry.badgeKey} style={styles.alsoBadge}>
                      <MediaImage
                        mediaKey={entry.mediaKey}
                        alt={badgeLabel(entry)}
                        size={UNIT_ALSO_BADGE_SIZE}
                        testID={`unit-done-also-${entry.badgeKey}`}
                      />
                      <Text
                        style={styles.alsoName}
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                      >
                        {entry.name}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            <Text style={styles.soon}>{UNIT_DONE_SOON}</Text>
            <View style={styles.grow} />
            {onSurvey ? (
              <Button label={TAKE_SURVEY} variant="reward" onPress={onSurvey} fullWidth testID="unit-done-survey" />
            ) : null}
            <Button
              label={UNIT_DONE_CONTINUE}
              variant="ghost"
              onPress={onContinue}
              fullWidth
              testID="unit-done-continue"
            />
          </ScrollView>
          {/* Depois da rolagem: o confete cai por cima dos cartões. */}
          <Confetti />
        </View>
      </SafeAreaView>
    </EndCard>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.blue },
  body: { flex: 1 },
  content: {
    flexGrow: 1,
    gap: spacing[4],
    paddingHorizontal: spacing.screenX,
    paddingTop: spacing[6],
    paddingBottom: spacing[6],
  },
  badge: { alignItems: 'center' },
  heading: { alignItems: 'center', gap: spacing[2] },
  title: { ...typography.display, color: color.surface, textAlign: 'center' },
  phrase: { ...typography.bodyStrong, color: color.surface, textAlign: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.half },
  stat: { flexBasis: '45%', flexGrow: 1 },
  statContent: { alignItems: 'center', gap: spacing[1] },
  statValue: { ...typography.title, color: color.ink },
  statLabel: { ...typography.caption, color: color.mutedStrong },
  soon: { ...typography.bodyStrong, color: color.surface, textAlign: 'center' },
  also: { alignItems: 'center', gap: spacing[2] },
  alsoTitle: { ...typography.eyebrow, color: color.surface, textTransform: 'uppercase', textAlign: 'center' },
  alsoRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing[3] },
  alsoBadge: { width: UNIT_ALSO_BADGE_SIZE + spacing[4], alignItems: 'center', gap: spacing[1] },
  alsoName: { ...typography.caption, color: color.surface, textAlign: 'center' },
  grow: { flexGrow: 1 },
});
