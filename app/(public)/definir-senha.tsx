import { Redirect } from 'expo-router';

/**
 * "Definir senha" (4.1) é só do web (`definir-senha.web.tsx`, AD-1): a equipe não
 * usa o App. No Android, a rota existe só para o Expo Router e volta à raiz.
 */
export default function SetUpPasswordStub() {
  return <Redirect href="/" />;
}
