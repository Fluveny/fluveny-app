import { Component, lazy, Suspense, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '../ui';
import { color, layout, spacing, typography } from '../ui/tokens';
import type { PanelAreaKey } from './areas';

// O carregamento das telas do Painel (4.2) pelas rotas `app/(panel)`. Leve de
// propósito: só ele é comum às rotas do Painel, e o resto vem por `import()`.

/** O que o leitor de tela ouve enquanto o código do Painel chega. */
export const PANEL_LOADING_LABEL = 'Carregando o Painel';
/**
 * O código do Painel não chegou (sem rede, ou um deploy no meio). Os mesmos
 * textos do catálogo do Painel (`errors.ts`, `PanelShell.tsx`), repetidos aqui
 * para o catálogo não ir ao chunk comum.
 */
export const CHUNK_ERROR = 'Sem conexão. Confira a internet e tente de novo.';
export const CHUNK_RETRY_LABEL = 'TENTAR DE NOVO';

/**
 * O `import()` das telas, num objeto para o teste trocar: o jest não roda
 * `import()` sem `--experimental-vm-modules` (como o `sdkImport` do Sentry).
 */
export const screensImport = { load: () => import('./screens') };

type Screens = Awaited<ReturnType<typeof screensImport.load>>;

/**
 * As telas, depois do primeiro `import()` que deu certo. Com elas, a rota renderiza direto, sem
 * `lazy` nem `Suspense`: um `lazy` novo suspende pelo menos uma vez mesmo com o código já baixado,
 * e trocar de área no menu piscava a página inteira com o "Carregando o Painel".
 */
let loadedScreens: Screens | null = null;

/** Para os testes: esquece as telas carregadas. */
export function forgetLoadedScreens() {
  loadedScreens = null;
}

function Loading() {
  return (
    <View style={styles.center} testID="panel-chunk-loading">
      <ActivityIndicator color={color.blue} accessibilityLabel={PANEL_LOADING_LABEL} />
    </View>
  );
}

/** A falha do `import()`: o texto e TENTAR DE NOVO, que refaz o `import()` (um `lazy` novo). */
class ChunkBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={styles.center} testID="panel-chunk-error">
        <Text style={styles.text} accessibilityRole="alert">
          {CHUNK_ERROR}
        </Text>
        <Button
          label={CHUNK_RETRY_LABEL}
          small
          onPress={() => {
            this.setState({ failed: false });
            this.props.onRetry();
          }}
          testID="panel-chunk-retry"
        />
      </View>
    );
  }
}

function suspended<P extends object>(pick: (screens: Screens) => ComponentType<P>, props: P) {
  return function PanelRoute() {
    // O `lazy` guarda a rejeição: cada tentativa usa um `lazy` novo, que chama o `import()` de novo.
    const [attempt, setAttempt] = useState(0);
    const Screen = useMemo(
      () =>
        lazy(() =>
          screensImport.load().then((screens) => {
            loadedScreens = screens;
            return { default: pick(screens) };
          }),
        ),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `attempt` é o que pede o `lazy` novo.
      [attempt],
    );
    if (loadedScreens) {
      const Loaded = pick(loadedScreens);
      return <Loaded {...props} />;
    }
    return (
      <ChunkBoundary onRetry={() => setAttempt((n) => n + 1)}>
        <Suspense fallback={<Loading />}>
          <Screen {...props} />
        </Suspense>
      </ChunkBoundary>
    );
  };
}

/** A rota de Entrar no Painel. */
export const panelSignInRoute = () => suspended((screens) => screens.PanelSignIn, {});
/** A rota de Esqueci a senha do Painel. */
export const panelForgotPasswordRoute = () => suspended((screens) => screens.PanelForgotPassword, {});
/** A raiz do Painel. */
export const panelRootRoute = () => suspended((screens) => screens.PanelRoot, {});
/** Uma área logada do Painel. */
export const panelAreaRoute = (area: PanelAreaKey) => suspended((screens) => screens.PanelShell, { area });
/** A área Conteúdo (8.2): as Unidades em rascunho, de toda a equipe, só com o editor ligado na API. */
export const panelContentDraftsRoute = () => suspended((screens) => screens.PanelContentDrafts, {});
/** A página de uma Unidade do rascunho (8.2): a árvore Estágio › Atividade e as pendências. */
export const panelContentUnitRoute = () => suspended((screens) => screens.PanelContentUnit, {});
/** A página de uma Atividade do rascunho (8.4): o formulário guiado pelo schema e as pendências dela. */
export const panelContentActivityRoute = () => suspended((screens) => screens.PanelContentActivity, {});
/** As Expressões Úteis e os Badges da Unidade do rascunho (8.7), num formulário só. */
export const panelContentUnitContentRoute = () => suspended((screens) => screens.PanelContentUnitContent, {});
/** As Versões da Unidade do rascunho (8.9): gerar, aprovar e publicar em homologação. */
export const panelContentVersionsRoute = () => suspended((screens) => screens.PanelContentVersions, {});
/** A Prévia de uma Versão de Unidade (4.4), de toda a equipe. */
export const panelPreviewRoute = () => suspended((screens) => screens.PanelPreview, {});
/** A prévia do rascunho de uma Unidade (8.8), só com o editor ligado na API. */
export const panelDraftPreviewRoute = () => suspended((screens) => screens.PanelDraftPreview, {});
/** As Contas da equipe (4.3), só do Administrador. */
export const panelTeamAccountsRoute = () => suspended((screens) => screens.PanelTeamAccounts, {});
/** Os Indicadores de conteúdo (5.2), do Criador e do Administrador. */
export const panelContentRoute = () => suspended((screens) => screens.PanelContent, {});
/** Os Indicadores de uso (5.1), só do Administrador. */
export const panelUsageRoute = () => suspended((screens) => screens.PanelUsage, {});

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[4],
    padding: layout.panelMargin,
    backgroundColor: color.canvas,
  },
  text: { ...typography.bodyStrong, color: color.ink, textAlign: 'center' },
});
