import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';

import { Card } from './Card';
import { motion, useReducedMotion } from './motion';
import { color, spacing, typography } from './tokens';

/** O título do aviso (EXPERIENCE.md, UX-DR160). */
export const BADGE_TOAST_TITLE = 'New badge!';
/** Quanto o aviso fica na tela antes de sumir sozinho (UX-DR160). */
export const BADGE_TOAST_MS = 3000;
/**
 * Espera antes de anunciar: a Atividade seguinte anuncia a própria entrada no
 * mesmo commit, e o leitor de tela cortaria um dos dois. [ASSUMPTION: 500 ms]
 */
export const BADGE_TOAST_ANNOUNCE_DELAY_MS = 500;
/** O lado do Badge no aviso (DESIGN.md, Badge: 44 px no aviso). */
export const BADGE_TOAST_ART = 44;
/** Quanto o aviso sobe ao entrar (dp). [ASSUMPTION: o DESIGN.md não fixa] */
const RISE = 24;

/** O que o leitor de tela ouve: "New badge! Sharp Mind. Get 10 activities right on the first try." */
export const badgeToastAnnouncement = (name: string, criteria: string) =>
  `${BADGE_TOAST_TITLE} ${name}. ${criteria}`.trim();

export type BadgeToastProps = {
  /** O nome do Badge (vem do catálogo, em inglês). */
  name: string;
  /** O critério, só para o anúncio ao leitor de tela. */
  criteria: string;
  /** A arte do Badge em {@link BADGE_TOAST_ART} dp (o `MediaImage` do registro). */
  art: ReactNode;
  /** Chamado quando o aviso termina ({@link BADGE_TOAST_MS} depois de aparecer). */
  onHide: () => void;
  testID?: string;
};

/**
 * Aviso "New badge!" (história 3.16, UX-DR160): o `Card` `reward` com o Badge
 * de 44 dp, o título e o nome. Sobe e aparece, fica {@link BADGE_TOAST_MS} ms e
 * some sozinho. Não bloqueia: o toque passa por ele (`pointerEvents: 'none'`) e
 * o foco não vai para ele; o leitor de tela ouve "New badge! <nome>. <critério>"
 * logo depois de aparecer ({@link BADGE_TOAST_ANNOUNCE_DELAY_MS}) (e o mesmo texto, num elemento só, se o aluno o encontrar). Sem som nem confete. Com "remover animações", aparece direto,
 * sem subir. Quem mostra decide onde (no player, por cima do fim do conteúdo).
 */
export function BadgeToast({ name, criteria, art, onHide, testID = 'badge-toast' }: BadgeToastProps) {
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(0));
  const hide = useRef(onHide);
  useEffect(() => {
    hide.current = onHide;
  }, [onHide]);

  // O anúncio e o relógio, uma vez por aviso (quem mostra outro Badge monta outro aviso).
  useEffect(() => {
    const announce = setTimeout(
      () => AccessibilityInfo.announceForAccessibility(badgeToastAnnouncement(name, criteria)),
      BADGE_TOAST_ANNOUNCE_DELAY_MS,
    );
    const timer = setTimeout(() => hide.current(), BADGE_TOAST_MS);
    return () => {
      clearTimeout(announce);
      clearTimeout(timer);
    };
  }, [name, criteria]);

  useEffect(() => {
    if (reduced) {
      shown.setValue(1);
      return;
    }
    const entry = Animated.timing(shown, {
      toValue: 1,
      duration: motion.activityMs,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    entry.start();
    return () => entry.stop();
  }, [reduced, shown]);

  const style = reduced
    ? styles.through
    : [
        styles.through,
        {
          opacity: shown,
          transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [RISE, 0] }) }],
        },
      ];
  return (
    <Animated.View style={style} testID={testID} accessible accessibilityLabel={badgeToastAnnouncement(name, criteria)}>
      <Card tone="reward">
        <View style={styles.row}>
          <View style={styles.art}>{art}</View>
          <View style={styles.text}>
            <Text style={styles.title}>{BADGE_TOAST_TITLE}</Text>
            <Text style={styles.name}>{name}</Text>
          </View>
        </View>
      </Card>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  through: { pointerEvents: 'none' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  art: { width: BADGE_TOAST_ART, height: BADGE_TOAST_ART },
  text: { flex: 1, gap: spacing[1] },
  title: { ...typography.eyebrow, color: color.goldText, textTransform: 'uppercase' },
  name: { ...typography.item, color: color.ink },
});
