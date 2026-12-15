import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '../../src/api/client';
import { messageFor } from '../../src/api/errors';
import { useLeave } from '../../src/auth/FormFrame';
import { useStudent } from '../../src/auth/student';
import { BADGES_BACK, BADGES_LOADING, BADGES_RETRY, BadgesScreen } from '../../src/badges/BadgesScreen';
import { Button, StudentShell, useShellContentStyle } from '../../src/ui';
import { color, layout, spacing, typography } from '../../src/ui/tokens';
import { HOME_PATH } from '../../src/navigation/home';

/**
 * A tela Badges (3.16), logada: sem sessão, volta à casa do App (`/app`). Abre pelo
 * painel e pela Conta. No computador (7.1), tudo, inclusive carregando e erro,
 * fica na casca com a navegação lateral, com o conteúdo até 560.
 */
export default function Badges() {
  const student = useStudent();
  if (student.data === null) return <Redirect href={HOME_PATH} />;
  return (
    <StudentShell current="badges" maxWidth={layout.desktopPageMax}>
      {student.data ? <BadgesScreen /> : <StudentPending student={student} />}
    </StudentShell>
  );
}

/** O Aluno ainda sendo lido, ou a leitura que falhou (TRY AGAIN e Back). */
function StudentPending({ student }: { student: ReturnType<typeof useStudent> }) {
  const { error, isPending, isFetching, refetch } = student;
  const leave = useLeave();
  const shell = useShellContentStyle();
  return (
    <SafeAreaView style={styles.screen} testID="badges-student-loading">
      <View style={[styles.center, shell]}>
        {isPending && !error ? (
          <ActivityIndicator size="large" color={color.blue} accessibilityLabel={BADGES_LOADING} />
        ) : (
          <>
            <Text style={styles.error} accessibilityRole="alert">
              {messageFor(error instanceof ApiError ? error.code : undefined)}
            </Text>
            <Button
              label={BADGES_RETRY}
              onPress={() => void refetch()}
              busy={isFetching}
              fullWidth
              testID="badges-student-retry"
            />
            <Button label={BADGES_BACK} variant="ghost" onPress={leave} fullWidth testID="badges-student-back" />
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
