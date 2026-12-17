import { useQueryClient } from '@tanstack/react-query';
import { Redirect, usePathname, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../api/client';
import { UNKNOWN_ERROR } from '../api/errors';
import { captureError } from '../observability/sentry';
import { Button, Logo } from '../ui';
import { focusRingProps } from '../ui/focusRing';
import { color, layout, rounded, size, spacing, typography } from '../ui/tokens';
import { useDocumentLang } from '../ui/useDocumentLang';
import { areaOf, areasFor, canSee, ROLE_LABELS, type PanelArea, type PanelAreaKey } from './areas';
import { ConfirmDialog, panelFocus, type Focusable } from './ConfirmDialog';
import { contentAreaVisible, isDraftsDisabled, useDrafts } from './contentDrafts';
import { panelErrorFor } from './errors';
import { LeaveGuardContext, useLeaveGuard, type LeaveGuard } from './leaveGuard';
import { PANEL_ROOT, PANEL_SIGN_IN } from './paths';
import { signOutStaff, useStaff, useStaffSessionExpiry, type StaffProfile } from './staff';

// Copy do layout do Painel (4.2, UX-DR152; revisão de UX de 04/12, UX-DR159).
export const NAV_LABEL = 'Áreas do Painel';
export const SIGN_OUT_LABEL = 'SAIR';
export const COMING_SOON = 'Em breve.';
export const LOADING_LABEL = 'Carregando o Painel';
// [ASSUMPTION: copy] A falha ao ler a sessão.
export const RETRY_LABEL = 'TENTAR DE NOVO';
// Alteração não salva (8.4). [ASSUMPTION: copy]
export const UNSAVED_TITLE = 'Sair sem salvar?';
export const UNSAVED_BODY = 'As alterações desta página ainda não foram salvas e vão se perder.';
export const UNSAVED_LEAVE_LABEL = 'SAIR SEM SALVAR';
export const UNSAVED_STAY_LABEL = 'CONTINUAR EDITANDO';

/**
 * A guarda das páginas logadas do Painel (4.2): sem sessão, vai a Entrar; área
 * fora do papel, à raiz do Painel (que abre a primeira área do papel). A
 * autorização de verdade é da API. Também ouve o 401 de qualquer chamada do
 * Painel (`useStaffSessionExpiry`).
 */
export function PanelShell({
  area,
  wide = false,
  children,
}: {
  area: PanelAreaKey;
  /** O conteúdo pode passar de 1200 px (as três colunas da Prévia, 4.4, UX-DR153). */
  wide?: boolean;
  children?: ReactNode;
}) {
  useDocumentLang('pt-BR');
  useStaffSessionExpiry();
  const staff = useStaff();
  // A lista de rascunhos diz se a área Conteúdo existe neste ambiente (8.2).
  const drafts = useDrafts(Boolean(staff.data));

  if (staff.data === null) return <Redirect href={PANEL_SIGN_IN} />;
  if (staff.data === undefined) {
    if (staff.isError) {
      return (
        <View style={styles.status} testID="panel-error">
          <Text style={styles.statusText} accessibilityRole="alert">
            {panelErrorFor(staff.error instanceof ApiError ? staff.error.code : UNKNOWN_ERROR)}
          </Text>
          <Button label={RETRY_LABEL} onPress={() => void staff.refetch()} small testID="panel-retry" />
        </View>
      );
    }
    return (
      <View style={styles.status} testID="panel-loading">
        <ActivityIndicator color={color.blue} accessibilityLabel={LOADING_LABEL} />
      </View>
    );
  }
  if (!canSee(staff.data.role, area)) return <Redirect href={PANEL_ROOT} />;
  const current = areaOf(area);
  // Produção (editor desligado): a área Conteúdo não existe, e a rota volta à raiz.
  if (current.needsDrafts && isDraftsDisabled(drafts.error)) return <Redirect href={PANEL_ROOT} />;
  return (
    <PanelLayout staff={staff.data} current={current} wide={wide} drafts={contentAreaVisible(drafts) === true}>
      {children}
    </PanelLayout>
  );
}

/**
 * O layout logado (UX-DR152): a navegação lateral fixa de 240 px, colada à
 * esquerda da janela (logo, as áreas do papel, o nome, o papel e SAIR), e o
 * conteúdo com margens de 32 px, até 1200 px somando a navegação (`wide`: sem
 * o limite de largura). A área atual fica marcada (`aria-current`). Na ordem
 * do Tab: a navegação, depois o conteúdo.
 */
function PanelLayout({
  staff,
  current,
  wide,
  drafts,
  children,
}: {
  staff: StaffProfile;
  current: PanelArea;
  wide: boolean;
  /** Se a área Conteúdo aparece (o editor está ligado na API). */
  drafts: boolean;
  children: ReactNode;
}) {
  // Alteração não salva (8.4): a página avisa; a navegação pede licença e, com alteração, pergunta.
  const dirty = useRef(false);
  const [pending, setPending] = useState<{ go: () => void; origin: Focusable | null } | null>(null);
  const guard = useMemo<LeaveGuard>(
    () => ({
      request(go) {
        if (!dirty.current) go();
        else setPending({ go, origin: panelFocus.current() });
      },
      setDirty(value) {
        dirty.current = value;
      },
    }),
    [],
  );
  return (
    <LeaveGuardContext.Provider value={guard}>
      <View style={styles.page} testID="panel-page">
        <View style={styles.frame} testID="panel-frame">
          <View style={styles.nav} accessibilityRole="navigation" accessibilityLabel={NAV_LABEL} testID="panel-nav">
            <View style={styles.logo}>
              <Logo width={140} />
            </View>
            <View style={styles.items}>
              {areasFor(staff.role, drafts || current.needsDrafts === true).map((area) => (
                <NavItem key={area.key} area={area} current={area.key === current.key} />
              ))}
            </View>
            <View style={styles.grow} />
            <SignOut staff={staff} />
          </View>
          <ScrollView
            style={styles.content}
            contentContainerStyle={[styles.contentInner, wide ? styles.contentWide : null]}
            testID="panel-content"
          >
            <Text style={styles.title} accessibilityRole="header">
              {current.title}
            </Text>
            {children ?? <Text style={styles.body}>{COMING_SOON}</Text>}
          </ScrollView>
        </View>
      </View>
      <ConfirmDialog
        open={pending !== null}
        title={UNSAVED_TITLE}
        body={UNSAVED_BODY}
        confirmLabel={UNSAVED_LEAVE_LABEL}
        cancelLabel={UNSAVED_STAY_LABEL}
        onConfirm={() => {
          // `dirty` fica como está: se a saída falhar (SAIR sem rede), a página segue guardada; ao
          // sair de fato, a página desmonta e o desliga.
          const go = pending?.go;
          setPending(null);
          go?.();
        }}
        onCancel={() => setPending(null)}
        returnFocus={pending?.origin ?? null}
        testID="panel-unsaved-dialog"
      />
    </LeaveGuardContext.Provider>
  );
}

function NavItem({ area, current }: { area: PanelArea; current: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const guard = useLeaveGuard();
  // O `aria-current` vai direto ao DOM no react-native-web.
  const currentProps: Record<string, unknown> = current ? { 'aria-current': 'page' } : {};
  return (
    <Pressable
      {...focusRingProps()}
      {...currentProps}
      accessibilityRole="link"
      accessibilityLabel={area.title}
      accessibilityState={{ selected: current }}
      onPress={() => {
        // Dentro da área (a página de uma Unidade ou de uma Atividade), o item volta ao começo dela.
        if (!current || pathname !== area.path) guard.request(() => router.replace(area.path));
      }}
      style={[styles.item, current ? styles.itemCurrent : null]}
      testID={`panel-nav-${area.key}`}
    >
      <Text style={[styles.itemText, current ? styles.itemTextCurrent : null]}>{area.title}</Text>
    </Pressable>
  );
}

function SignOut({ staff }: { staff: StaffProfile }) {
  const client = useQueryClient();
  const router = useRouter();
  const guard = useLeaveGuard();
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const signOut = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setFailure(null);
    try {
      await signOutStaff(client);
      router.replace(PANEL_SIGN_IN);
    } catch (error) {
      if (!(error instanceof ApiError)) captureError(error);
      if (mounted.current) setFailure(error instanceof ApiError ? error.code : UNKNOWN_ERROR);
    } finally {
      inFlight.current = false;
      if (mounted.current) setSending(false);
    }
  };

  return (
    <View style={styles.who} testID="panel-who">
      {staff.name ? (
        <Text style={styles.name} testID="panel-name">
          {staff.name}
        </Text>
      ) : null}
      <Text style={styles.role} testID="panel-role">
        {ROLE_LABELS[staff.role]}
      </Text>
      {failure ? (
        <Text style={styles.failure} accessibilityRole="alert" testID="panel-signout-failure">
          {panelErrorFor(failure)}
        </Text>
      ) : null}
      <Button
        label={SIGN_OUT_LABEL}
        variant="ghost"
        small
        fullWidth
        busy={sending}
        onPress={() => guard.request(() => void signOut())}
        testID="panel-signout"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.canvas },
  // A navegação fica colada à esquerda em qualquer largura; só o conteúdo tem limite.
  frame: { flex: 1, flexDirection: 'row', width: '100%' },
  nav: {
    width: layout.panelNav,
    flexShrink: 0,
    backgroundColor: color.surface,
    borderRightWidth: size.border,
    borderRightColor: color.line,
    paddingVertical: spacing[6],
    paddingHorizontal: spacing[4],
    gap: spacing[4],
  },
  logo: { alignItems: 'flex-start', paddingHorizontal: spacing[2], paddingBottom: spacing[2] },
  items: { gap: spacing[1] },
  item: {
    minHeight: size.touchMin,
    justifyContent: 'center',
    paddingHorizontal: spacing[3],
    borderRadius: rounded.sm,
  },
  itemCurrent: { backgroundColor: color.blueLt },
  itemText: { ...typography.bodyStrong, color: color.ink },
  itemTextCurrent: { color: color.blue },
  grow: { flex: 1 },
  who: { gap: spacing[2] },
  name: { ...typography.item, color: color.ink },
  role: { ...typography.meta, color: color.mutedStrong },
  failure: { ...typography.caption, color: color.redDk },
  content: { flex: 1 },
  // Até 1200 px com a navegação: o conteúdo para em 1200 − 240, alinhado à navegação.
  contentInner: {
    width: '100%',
    maxWidth: layout.panelMax - layout.panelNav,
    padding: layout.panelMargin,
    gap: spacing[4],
  },
  // `undefined` não desfaz o `maxWidth` no react-native-web (o estilo anterior fica); 100% desfaz.
  contentWide: { maxWidth: '100%' },
  title: { ...typography.h1, color: color.ink },
  body: { ...typography.body, color: color.mutedStrong },
  status: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[4],
    padding: layout.panelMargin,
    backgroundColor: color.canvas,
  },
  statusText: { ...typography.bodyStrong, color: color.ink, textAlign: 'center' },
});
