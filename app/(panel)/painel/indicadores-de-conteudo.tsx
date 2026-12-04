import { Redirect } from 'expo-router';

/**
 * O Painel (4.2) é só do web (`indicadores-de-conteudo.web.tsx`, AD-1): a equipe não usa o App. No
 * Android, a rota existe só para o Expo Router e volta à raiz.
 */
export default function PanelStub() {
  return <Redirect href="/" />;
}
