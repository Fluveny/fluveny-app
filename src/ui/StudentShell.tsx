import { useRouter } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { ACCOUNT_PATH } from '../auth/accountPaths';
import { BADGES_ROUTE } from '../badges/paths';
import { HOME_PATH } from '../navigation/home';
import { Icon, type IconName } from './icons';
import { Kbd } from './Kbd';
import { useDesktopLayout } from './layout';
import { Logo } from './Logo';
import { Pressable3D } from './Pressable3D';
import { color, layout, rounded, size, spacing, typography } from './tokens';

// Copy da navegação lateral (7.1; EXPERIENCE.md, "App do Aluno no computador"). [ASSUMPTION: copy]
export const STUDENT_NAV_LABEL = 'Main';

/** A dica de teclado no pé da navegação, na tela inicial (7.3; mock aprovado). [ASSUMPTION: copy] */
export const NAV_KEYS_TITLE = 'KEYBOARD';
export const NAV_KEYS_BEFORE = 'Press ';
export const NAV_KEYS_AFTER = ' to continue where you stopped.';

export type StudentShellArea = 'home' | 'badges' | 'account';

/** Os itens da navegação lateral, na ordem: rótulo visível, o do leitor de tela, ícone e caminho. */
export const STUDENT_NAV: readonly {
  key: StudentShellArea;
  label: string;
  spoken: string;
  icon: IconName;
  path: string;
}[] = [
  { key: 'home', label: 'HOME', spoken: 'Home', icon: 'home', path: HOME_PATH },
  { key: 'badges', label: 'BADGES', spoken: 'Badges', icon: 'badge', path: BADGES_ROUTE },
  { key: 'account', label: 'ACCOUNT', spoken: 'Account', icon: 'user', path: ACCOUNT_PATH },
];

/** O logo no topo da navegação, o ícone e o rótulo dos itens (mock aprovado, 7.1). */
const NAV_LOGO = 150;
const NAV_ICON = 22;
const NAV_LABEL_TYPE = { ...typography.button, fontSize: 14, letterSpacing: typography.eyebrow.letterSpacing };
/** A sombra sólida do item atual. */
const NAV_EDGE = 3;

/** A largura do conteúdo da casca; só existe no computador. */
const ShellContext = createContext<{ maxWidth: number } | null>(null);

/** Liga a dica de teclado do pé da navegação (7.3); fora da casca, nada. */
const ShellKeysContext = createContext<((active: boolean) => void) | null>(null);

/**
 * A tela diz à casca se o Enter faz algo agora (na tela inicial, o START/CONTINUE
 * com `next` e rede): só aí a dica "Press Enter…" aparece. Ao sair, apaga.
 */
export function useShellKeysHint(active: boolean) {
  const set = useContext(ShellKeysContext);
  useEffect(() => {
    if (!set) return;
    set(active);
    return () => set(false);
  }, [set, active]);
}

/**
 * O estilo do conteúdo dentro da casca no computador: centrado até o `maxWidth`
 * da casca, com as margens de 32 no topo e 40 nas laterais. Fora do computador
 * (ou fora da casca), `null`: a tela fica como no celular. As telas o somam ao
 * `contentContainerStyle` do próprio `ScrollView`, para a barra de rolagem ficar
 * na borda da janela.
 */
export function useShellContentStyle(): ViewStyle | null {
  const shell = useContext(ShellContext);
  return useMemo(
    () =>
      shell
        ? {
            width: '100%',
            maxWidth: shell.maxWidth + 2 * layout.desktopMarginX,
            alignSelf: 'center',
            paddingTop: layout.desktopMarginTop,
            paddingHorizontal: layout.desktopMarginX,
            paddingBottom: layout.desktopMarginTop,
          }
        : null,
    [shell],
  );
}

/**
 * A casca do Aluno com conta no computador (7.1): a navegação lateral de 264 px
 * (logo, HOME, BADGES e ACCOUNT; a atual marcada com `aria-current`; na tela
 * inicial, a dica de teclado no pé quando o Enter age, 7.3) e o conteúdo ao lado, centrado até
 * `maxWidth` (pelo `useShellContentStyle`).
 * Abaixo de 960 px e no Android, só os filhos, como no celular. Os filhos ficam
 * sempre na mesma posição da árvore: trocar de layout não os remonta.
 */
export function StudentShell({
  current,
  maxWidth,
  children,
}: {
  current: StudentShellArea;
  /** A largura máxima do conteúdo no computador, sem as margens. */
  maxWidth: number;
  children: ReactNode;
}) {
  const desktop = useDesktopLayout();
  const value = useMemo(() => (desktop ? { maxWidth } : null), [desktop, maxWidth]);
  const [keysHint, setKeysHint] = useState(false);
  return (
    <View style={desktop ? styles.row : styles.fill} testID="student-shell">
      {desktop ? <SideNav current={current} keysHint={keysHint} /> : null}
      <View style={styles.fill} testID="student-shell-content">
        <ShellKeysContext.Provider value={setKeysHint}>
          <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
        </ShellKeysContext.Provider>
      </View>
    </View>
  );
}

function SideNav({ current, keysHint }: { current: StudentShellArea; keysHint: boolean }) {
  return (
    <View style={styles.nav} accessibilityRole="navigation" accessibilityLabel={STUDENT_NAV_LABEL} testID="student-nav">
      <View style={styles.logo}>
        <Logo width={NAV_LOGO} />
      </View>
      <View style={styles.items}>
        {STUDENT_NAV.map((item) => (
          <NavItem key={item.key} item={item} current={current} />
        ))}
      </View>
      {/* Só na tela inicial e só quando o Enter aciona o START/CONTINUE (7.3: com `next` e rede). */}
      {current === 'home' && keysHint ? (
        <View style={styles.keys} testID="student-nav-keys">
          <Text style={styles.keysTitle}>{NAV_KEYS_TITLE}</Text>
          <Text style={styles.keysText}>
            {NAV_KEYS_BEFORE}
            <Kbd>Enter</Kbd>
            {NAV_KEYS_AFTER}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function NavItem({ item, current }: { item: (typeof STUDENT_NAV)[number]; current: StudentShellArea }) {
  const router = useRouter();
  const selected = item.key === current;
  const go = () => {
    if (selected) return;
    // Da tela inicial, empilha; de volta a ela, desempilha; entre Badges e Conta, troca.
    if (current === 'home') router.navigate(item.path as never);
    else if (item.key === 'home') router.dismissTo(HOME_PATH);
    else router.replace(item.path as never);
  };
  const tint = selected ? color.blue : color.mutedStrong;
  return (
    <Pressable3D
      accessibilityRole="link"
      accessibilityLabel={item.spoken}
      accessibilityState={{ selected }}
      ariaCurrent={selected ? 'page' : undefined}
      onPress={go}
      // O item atual no tom `selected` com a sombra de 3; os outros, rentes.
      edge={selected ? { color: color.blue, height: NAV_EDGE } : { color: color.surface, height: 0 }}
      border={selected ? { color: color.blue, width: size.border } : undefined}
      minHeight={size.touchMin}
      style={[styles.item, selected ? styles.itemCurrent : null]}
      testID={`student-nav-${item.key}`}
    >
      <Icon name={item.icon} size={NAV_ICON} color={tint} />
      <Text style={[styles.itemText, { color: tint }]}>{item.label}</Text>
    </Pressable3D>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  row: { flex: 1, flexDirection: 'row', backgroundColor: color.canvas },
  nav: {
    width: layout.sideNav,
    flexShrink: 0,
    backgroundColor: color.surface,
    borderRightWidth: size.border,
    borderRightColor: color.line,
    paddingVertical: 28,
    paddingHorizontal: spacing[5],
    gap: 28,
  },
  logo: { alignItems: 'flex-start', marginLeft: spacing[2] },
  items: { gap: 6 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    borderRadius: rounded.chip,
  },
  // A borda de 2 do atual sai do recuo, para o ícone e o rótulo não pularem.
  itemCurrent: { backgroundColor: color.blueLt, paddingHorizontal: spacing[4] - size.border },
  itemText: { ...NAV_LABEL_TYPE },
  // A caixa da dica, no pé da navegação.
  keys: { marginTop: 'auto', backgroundColor: color.canvas, borderRadius: rounded.md, padding: 14, gap: 6 },
  keysTitle: { ...typography.eyebrow, color: color.mutedStrong },
  keysText: { ...typography.caption, fontSize: 13, lineHeight: 19, color: color.mutedStrong },
});
