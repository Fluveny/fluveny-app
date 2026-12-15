import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '../../src/api/client';
import { messageFor } from '../../src/api/errors';
import { AccountScreen, BACK_LABEL } from '../../src/auth/AccountScreen';
import { useLeave } from '../../src/auth/FormFrame';
import { Button, StudentShell, useShellContentStyle } from '../../src/ui';
import { useStudent } from '../../src/auth/student';
import { color, layout, spacing, typography } from '../../src/ui/tokens';
import { HOME_PATH } from '../../src/navigation/home';

export const ACCOUNT_LOADING = 'Loading your account';
export const ACCOUNT_RETRY = 'TRY AGAIN';

/**
 * A Conta (2.9), logada: sem sessão, volta à raiz. No computador (7.1), tudo,
 * inclusive carregando e erro, fica na casca com a navegação lateral, com o conteúdo até 560.
 */
export default function Account() {
  const student = useStudent();
  if (student.data === null) return <Redirect href={HOME_PATH} />;
  return (
    <StudentShell current="account" maxWidth={layout.desktopPageMax}>
      {student.data ? <AccountScreen student={student.data} /> : <StudentPending student={student} />}
    </StudentShell>
  );
}

/** O Aluno ainda sendo lido, ou a leitura que falhou (TRY AGAIN e Back). */
function StudentPending({ student }: { student: ReturnType<typeof useStudent> }) {
  const { error, isPending, isFetching, refetch } = student;
  const leave = useLeave();
  const shell = useShellContentStyle();
  return (
    <SafeAreaView style={styles.screen} testID="account-loading">
      <View style={[styles.center, shell]}>
        {isPending && !error ? (
          <ActivityIndicator size="large" color={color.blue} accessibilityLabel={ACCOUNT_LOADING} />
        ) : (
          <>
            <Text style={styles.error} accessibilityRole="alert">
              {messageFor(error instanceof ApiError ? error.code : undefined)}
            </Text>
            <Button
              label={ACCOUNT_RETRY}
              onPress={() => void refetch()}
              busy={isFetching}
              fullWidth
              testID="account-retry"
            />
            <Button label={BACK_LABEL} variant="ghost" onPress={leave} fullWidth testID="account-error-back" />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.screenX, gap: spacing[3] },
  error: { ...typography.bodyStrong, color: color.redDk, textAlign: 'center' },
});
