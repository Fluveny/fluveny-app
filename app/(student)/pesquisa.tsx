import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useStudent } from '../../src/auth/student';
import { useSurveyStatus } from '../../src/survey/survey';
import { SurveyScreen } from '../../src/survey/SurveyScreen';
import { EndCard } from '../../src/ui';
import { color } from '../../src/ui/tokens';
import { HOME_PATH } from '../../src/navigation/home';

export const SURVEY_LOADING = 'Loading the survey';

/**
 * A pesquisa de satisfação (3.10), logada: sem sessão, volta à raiz. Abre da
 * `UnitDone` e do painel. Já respondida, abre no agradecimento; a falha do
 * `GET` abre o formulário (o POST decide). O ✕, o voltar e o CONTINUE voltam
 * ao painel.
 */
export default function Survey() {
  const router = useRouter();
  const student = useStudent();
  const status = useSurveyStatus(Boolean(student.data));
  const home = useCallback(() => router.dismissTo(HOME_PATH), [router]);

  // O voltar do Android é o ✕: fecha sem gravar e volta ao painel.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      home();
      return true;
    });
    return () => subscription.remove();
  }, [home]);

  if (student.data === null || (student.isError && !student.data)) return <Redirect href={HOME_PATH} />;
  if (!student.data || status.isPending) {
    return (
      <EndCard>
        <SafeAreaView style={styles.screen} testID="survey-loading">
          <View style={styles.center}>
            <ActivityIndicator size="large" color={color.blue} accessibilityLabel={SURVEY_LOADING} />
          </View>
        </SafeAreaView>
      </EndCard>
    );
  }
  return <SurveyScreen answered={status.data?.answered === true} onClose={home} onDone={home} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
