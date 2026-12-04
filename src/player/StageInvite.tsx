import { StyleSheet, Text, View } from 'react-native';

import { Button, Card } from '../ui';
import { color, spacing, typography } from '../ui/tokens';

// Copy do convite do Visitante (EXPERIENCE.md, Voice and Tone; UX-DR115).
export const INVITE_TITLE = 'Your progress is only on this device';
export const INVITE_BODY = 'Create a free account to save Stage 1 and go on to Stage 2.';
/** Com Badge ganho no Estágio (3.16, UX-DR140), antes do texto. [ASSUMPTION: copy] */
export const INVITE_BADGE = 'Your badge is only saved with an account.';
export const INVITE_BADGES = 'Your badges are only saved with an account.';
/** A linha dos Badges do convite: singular, plural ou nenhuma. */
export const inviteBadgeLine = (count: number) => (count <= 0 ? null : count === 1 ? INVITE_BADGE : INVITE_BADGES);
export const INVITE_SIGN_UP = 'CREATE ACCOUNT';
/** Destino de CRIAR CONTA: o cadastro, com o cartão ouro e o nome do Visitante (2.1, UX-DR98). */
export const SIGN_UP_PATH = { pathname: '/cadastro', params: { de: 'convite' } } as const;

/**
 * O cartão ouro do convite ao cadastro (UX-DR115): no Resumo do Estágio 1, no
 * lugar do CONTINUAR, e ao tentar o Estágio 2. CRIAR CONTA é a ação principal.
 * Com `badgeCount` (3.16), a linha de que o Badge só fica salvo com a conta vem
 * antes do texto.
 */
export function StageInvite({ onSignUp, badgeCount = 0 }: { onSignUp: () => void; badgeCount?: number }) {
  const badgeLine = inviteBadgeLine(badgeCount);
  return (
    <Card tone="reward" testID="stage-invite">
      <View style={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          {INVITE_TITLE}
        </Text>
        {badgeLine ? (
          <Text style={styles.badges} testID="stage-invite-badges">
            {badgeLine}
          </Text>
        ) : null}
        <Text style={styles.body}>{INVITE_BODY}</Text>
        <Button label={INVITE_SIGN_UP} onPress={onSignUp} fullWidth testID="stage-invite-sign-up" />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing[3] },
  title: { ...typography.item, color: color.ink },
  body: { ...typography.body, color: color.ink },
  badges: { ...typography.bodyStrong, color: color.ink },
});
