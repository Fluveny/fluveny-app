import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useMeta, useVersionStatus } from '../src/api/meta';
import { API_MOCK, startApiMocks } from '../src/api/mocks';
import { AppProviders, createQueryClient } from '../src/AppProviders';
import { useSessionExpiry } from '../src/auth/sessionEnd';
import { ColdStartScreen, isNoResponse } from '../src/ColdStartScreen';
import { isLegalPath } from '../src/legal/paths';
import { isPlayerSurfacePath, isPublicPagePath, isSceneSplitPath, isStudentShellPath } from '../src/navigation/home';
import { isPanelPath } from '../src/staff/paths';
import { captureError, initSentry, wrapRoot } from '../src/observability/sentry';
import { clearReloadMark } from './atualize';
import { Column } from '../src/ui/Column';
import { FONTS } from '../src/ui/fonts';
import { useDesktopLayout } from '../src/ui/layout';
import { color } from '../src/ui/tokens';

// No web, o initSentry agenda o SDK para depois do primeiro render (1.22).
initSentry();
SplashScreen.preventAutoHideAsync().catch(() => {});
// Com EXPO_PUBLIC_API_MOCK=1, o MSW sobe antes do primeiro render (MockGate):
// o /meta do SplashGate já sai para o mock.
const mocksReady = startApiMocks();

/**
 * Um só QueryClient para o App inteiro, fora do componente: o Router pode
 * remontar o layout raiz, e um cliente novo refaria o /meta (e o reportaria de novo).
 */
export const queryClient = createQueryClient();

/** Quanto a splash espera o /meta antes de mostrar o App mesmo assim. */
export const META_SPLASH_TIMEOUT_MS = 3000;

/**
 * Pilha raiz. Abaixo do `minAppVersion` (AD-11), só a tela "Atualize o app"
 * fica disponível: as outras rotas saem da pilha e não há para onde voltar. A
 * política e os termos (1.21) e, no web, a página pública da raiz (6.1) ficam
 * fora dos dois guards: são texto estático e abrem mesmo com o App
 * desatualizado. No nativo, a raiz só redireciona para a casa (`/app`) e fica
 * dentro do guard. Aqui também mora a reação ao 401 de sessão no meio do uso
 * (2.3): leva a Entrar.
 */
export function RootStack() {
  useSessionExpiry();
  // A página pública (6.1) não chama a API: lá, nem o /meta sai.
  const status = useVersionStatus(!isPublicPagePath(usePathname()));
  // No web, a raiz é a página pública, fora dos guards; no nativo, só o redirecionamento para `/app`, dentro.
  const web = Platform.OS === 'web';
  const outdated = status === 'outdated';
  useEffect(() => {
    // Versão ok de novo: a próxima tela de atualizar pode recarregar na hora.
    if (status === 'ok') clearReloadMark();
  }, [status]);
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.canvas } }}>
      <Stack.Protected guard={!outdated}>
        {/* A casa do App em /app (6.1): boas-vindas ou painel; pilha sem abas e sem cabeçalho (EXPERIENCE.md, Information Architecture). */}
        <Stack.Screen name="(public)/app" />
        {web ? null : <Stack.Screen name="(public)/index" />}
        <Stack.Screen name="(public)/em-breve" />
        <Stack.Screen name="(student)/player" />
        {/* O convite ao cadastro no lugar do Estágio 2 do Visitante (1.20). */}
        <Stack.Screen name="(student)/convite" />
        {/* Cadastro do Aluno adulto e os pronomes (2.1). */}
        <Stack.Screen name="(student)/cadastro" />
        {/* Entrar (2.3): pública; o 401 no meio do uso também leva para cá. */}
        <Stack.Screen name="(public)/entrar" />
        {/* O link do e-mail de confirmação (2.2): pública, com ou sem sessão. */}
        <Stack.Screen name="(public)/confirmar-email" />
        {/* Recuperar senha e o link de redefinição (2.8): públicas, com ou sem sessão. */}
        <Stack.Screen name="(public)/recuperar-senha" />
        <Stack.Screen name="(public)/redefinir-senha" />
        {/* Definir senha da equipe (4.1): só no web; no Android, o stub volta à raiz. */}
        <Stack.Screen name="(public)/definir-senha" />
        {/* O Painel da equipe (4.2): só no web, em pt-BR, fora da coluna de 440 px; no Android, stubs que voltam à raiz. */}
        <Stack.Screen name="(panel)/painel" />
        <Stack.Screen name="(panel)/painel/entrar" />
        <Stack.Screen name="(panel)/painel/esqueci-a-senha" />
        <Stack.Screen name="(panel)/painel/previa" />
        <Stack.Screen name="(panel)/painel/indicadores-de-conteudo" />
        <Stack.Screen name="(panel)/painel/indicadores-de-uso" />
        <Stack.Screen name="(panel)/painel/contas" />
        {/* A Conta (2.9), logada, e o link da troca de e-mail: pública, com ou sem sessão. */}
        <Stack.Screen name="(student)/conta" />
        {/* A pesquisa de satisfação (3.10), logada. */}
        <Stack.Screen name="(student)/pesquisa" />
        {/* A tela Badges (3.16), logada. */}
        <Stack.Screen name="(student)/badges" />
        <Stack.Screen name="(public)/confirmar-novo-email" />
        {/* Catálogo do kit (1.8): só abre com __DEV__; no release, redireciona para /. */}
        <Stack.Screen name="kit" />
      </Stack.Protected>
      <Stack.Protected guard={outdated}>
        <Stack.Screen name="atualize" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      {web ? <Stack.Screen name="(public)/index" /> : null}
      <Stack.Screen name="(public)/privacidade" />
      <Stack.Screen name="(public)/termos" />
    </Stack>
  );
}

/** Fase da abertura: splash nativa, tela azul da partida a frio ou o App. */
export type StartPhase = 'splash' | 'cold' | 'app';

/**
 * Segura a splash até as fontes carregarem (ou falharem) e o /meta responder,
 * por no máximo {@link META_SPLASH_TIMEOUT_MS}. Com o /meta em dia, a
 * boas-vindas não aparece antes do bloqueio. Se o /meta falha antes do teto, o
 * App segue sem checar a versão. Se no teto ele ainda não respondeu, entra a
 * tela azul da partida a frio, que fica até o /meta responder (com dados ou com
 * um erro do servidor); sem resposta (NETWORK_ERROR), ela refaz o /meta.
 * Na política ou nos termos (1.21) e na página pública do web (6.1, que nem
 * busca o /meta), a pilha aparece sem esperar o /meta, só as fontes; a dispensa vale só enquanto a rota
 * for uma delas: saindo com o /meta pendente, volta a espera (a splash e, no
 * teto, a tela azul), e a pilha remonta. Por isso a página pública espera o
 * /meta (`ensureMeta`) antes de sair pelo TRY IT NOW, SIGN IN e CREATE ACCOUNT.
 */
function SplashGate() {
  const pathname = usePathname();
  const publicPage = isPublicPagePath(pathname);
  const legal = isLegalPath(pathname) || publicPage;
  // O layout de computador (7.1, 7.2), para a largura total abaixo.
  const desktop = useDesktopLayout();
  const [fontsLoaded, fontError] = useFonts(FONTS);
  const fontsReady = fontsLoaded || fontError != null;
  // Na página pública, o /meta não sai (6.1): fica pendente, e a dispensa abaixo mostra a pilha.
  const meta = useMeta(!publicPage);
  const [timedOut, setTimedOut] = useState(false);
  const [phase, setPhase] = useState<StartPhase>('splash');
  // Largura total no computador para as telas que montam o próprio layout: a casca do Aluno (7.1), a
  // casa do App com ou sem sessão (a boas-vindas do Visitante, 7.5), o player, o convite e a pesquisa
  // (7.2, com ou sem sessão), os formulários e mensagens do `SceneSplit` (7.4), inclusive o Definir
  // senha da equipe, e a política e os termos (7.6, a página de leitura). Na partida a frio, a tela azul fica no cartão central.
  const wideDesktop =
    phase !== 'cold' &&
    desktop &&
    (isStudentShellPath(pathname) ||
      isPlayerSurfacePath(pathname) ||
      isSceneSplitPath(pathname) ||
      isLegalPath(pathname));
  // "Respondeu": chegou o /meta ou um erro do servidor. Sem resposta ainda: pendente ou NETWORK_ERROR.
  const answered = meta.isSuccess || (meta.isError && !isNoResponse(meta.error));

  // O prazo corre só com o /meta sendo buscado: na página pública ele não sai, e o
  // prazo começa ao sair dela (senão TRY IT NOW, SIGN IN e CREATE ACCOUNT cairiam direto na tela azul).
  useEffect(() => {
    if (publicPage) return;
    const timer = setTimeout(() => setTimedOut(true), META_SPLASH_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [publicPage]);

  useEffect(() => {
    if (fontError) captureError(fontError);
  }, [fontError]);

  // A fase só avança (splash → cold → app); ajustada no render, sem efeito.
  let next = phase;
  if (fontsReady && phase === 'splash') next = !meta.isPending ? 'app' : timedOut && !legal ? 'cold' : 'splash';
  else if (phase === 'cold' && answered) next = 'app';
  if (next !== phase) setPhase(next);
  // Página legal ou pública com o /meta pendente: a pilha aparece, sem mudar a fase.
  const legalBypass = legal && fontsReady && phase === 'splash';
  const visible = phase !== 'splash' || legalBypass;

  useEffect(() => {
    if (visible) SplashScreen.hideAsync().catch(() => {});
  }, [visible]);

  if (!visible) return null;

  // A coluna de 440 px vale fora do Painel, da página pública e, no computador, da casca do
  // Aluno, do player com as telas de fim e dos formulários e mensagens; neles (4.2, 6.1, 7.1,
  // 7.2, 7.4), a largura toda. No computador, a coluna vira o cartão central (`Column`). Só o estilo
  // muda: a pilha não remonta.
  return (
    <Column wide={isPanelPath(pathname) || publicPage || wideDesktop}>
      {phase === 'cold' ? <ColdStartScreen /> : <RootStack />}
    </Column>
  );
}

/**
 * Com o mock da API ligado, só monta o App depois que o MSW está no ar (a
 * splash continua na tela). Sem o mock, renderiza direto. Se o MSW falhar, o
 * App segue contra a API de verdade.
 */
function MockGate({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(!API_MOCK);
  useEffect(() => {
    if (ready) return;
    mocksReady.then(
      () => setReady(true),
      (error: unknown) => {
        captureError(error);
        setReady(true);
      },
    );
  }, [ready]);
  return ready ? children : null;
}

export function RootLayout() {
  return (
    <AppProviders client={queryClient}>
      <StatusBar style="dark" />
      <MockGate>
        <SplashGate />
      </MockGate>
    </AppProviders>
  );
}

// O `Sentry.wrap` só no nativo; no web, o componente segue como está.
export default wrapRoot(RootLayout);
