import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Logo } from '../ui';
import { color, layout, rounded, spacing } from '../ui/tokens';
import { useDocumentLang } from '../ui/useDocumentLang';

/**
 * A moldura das páginas do Painel sem sessão (Entrar e Esqueci a senha, 4.2,
 * UX-DR151): coluna de 440 px centrada, com o logo, em pt-BR.
 */
export function PanelFormFrame({ children, testID }: { children: ReactNode; testID: string }) {
  useDocumentLang('pt-BR');
  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.center}
      keyboardShouldPersistTaps="handled"
      testID={testID}
    >
      <View style={styles.column}>
        <View style={styles.logo}>
          <Logo width={160} />
        </View>
        {children}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.canvas },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: layout.panelMargin },
  column: {
    width: '100%',
    maxWidth: layout.columnMax,
    gap: spacing[4],
    padding: spacing[6],
    backgroundColor: color.surface,
    borderRadius: rounded.lg,
  },
  logo: { alignItems: 'center', paddingBottom: spacing[2] },
});
