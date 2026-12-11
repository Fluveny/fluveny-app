import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '../../src/api/client';
import { messageFor } from '../../src/api/errors';
import { useLeave } from '../../src/auth/FormFrame';
import { useStudent } from '../../src/auth/student';
import { BADGES_BACK, BADGES_LOADING, BADGES_RETRY, BadgesScreen } from '../../src/badges/BadgesScreen';
import { Button, TextLink } from '../../src/ui';
import { color, spacing, typography } from '../../src/ui/tokens';
import { HOME_PATH } from '../../src/navigation/home';

/** A tela Badges (3.16), logada: sem sessão, volta à casa do App (`/app`). Abre pelo painel e pela Conta. */
export default function Badges() {
  const { data, error, isPending, isFetching, refetch } = useStudent();
  const leave = useLeave();
  if (data === null) return <Redirect href={HOME_PATH} />;
  if (data) return <BadgesScreen />;
  return (
    <SafeAreaView style={styles.screen} testID="badges-student-loading">
      <View style={styles.center}>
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
            <TextLink label={BADGES_BACK} onPress={leave} testID="badges-student-back" />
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
