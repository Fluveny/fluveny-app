import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { areasFor } from './areas';
import { contentAreaVisible, useDrafts } from './contentDrafts';
import { panelErrorFor } from './errors';
import { LOADING_LABEL, RETRY_LABEL } from './PanelShell';
import { PANEL_SIGN_IN } from './paths';
import { useStaff } from './staff';
import { Button } from '../ui';
import { color, layout, spacing, typography } from '../ui/tokens';
import { useDocumentLang } from '../ui/useDocumentLang';

/**
 * A raiz do Painel (4.2): abre a primeira área visível do papel (Conteúdo, com
 * o editor ligado na API, 8.2; senão a Prévia); sem sessão, Entrar.
 */
export function PanelRoot() {
  useDocumentLang('pt-BR');
  const staff = useStaff();
  const drafts = useDrafts(Boolean(staff.data));
  const content = contentAreaVisible(drafts);
  if (staff.data === null) return <Redirect href={PANEL_SIGN_IN} />;
  if (staff.data && content !== undefined) {
    return <Redirect href={areasFor(staff.data.role, content)[0]?.path ?? PANEL_SIGN_IN} />;
  }
  if (staff.isError) {
    return (
      <View style={styles.status} testID="panel-error">
        <Text style={styles.text} accessibilityRole="alert">
          {panelErrorFor(staff.error instanceof ApiError ? staff.error.code : UNKNOWN_ERROR)}
        </Text>
        <Button label={RETRY_LABEL} onPress={() => void staff.refetch()} small testID="panel-retry" />
      </View>
    );
  }
  return (
    <View style={styles.status} testID="panel-loading">
      <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
    </View>
  );
}

const styles = StyleSheet.create({
  status: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[4],
    padding: layout.panelMargin,
    backgroundColor: color.canvas,
  },
  text: { ...typography.bodyStrong, color: color.ink, textAlign: 'center' },
});
