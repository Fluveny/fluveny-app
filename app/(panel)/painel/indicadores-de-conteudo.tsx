import { Redirect } from 'expo-router';
import { HOME_PATH } from '../../../src/navigation/home';

/**
 * O Painel (4.2) é só do web (`indicadores-de-conteudo.web.tsx`, AD-1): a equipe não usa o App. No
 * Android, a rota existe só para o Expo Router e volta à casa do App (`/app`).
 */
export default function PanelStub() {
  return <Redirect href={HOME_PATH} />;
}
