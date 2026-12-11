import { Redirect } from 'expo-router';
import { HOME_PATH } from '../../src/navigation/home';

/**
 * "Definir senha" (4.1) é só do web (`definir-senha.web.tsx`, AD-1): a equipe não
 * usa o App. No Android, a rota existe só para o Expo Router e volta à casa do App (`/app`).
 */
export default function SetUpPasswordStub() {
  return <Redirect href={HOME_PATH} />;
}
