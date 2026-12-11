import { Redirect } from 'expo-router';

import { HOME_PATH } from '../../src/navigation/home';

/**
 * A página pública (6.1) é só do web (`index.web.tsx`). No Android, a raiz
 * redireciona para a casa do App.
 */
export default function RootRedirect() {
  return <Redirect href={HOME_PATH} />;
}
