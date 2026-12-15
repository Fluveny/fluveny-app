import { StyleSheet, Text } from 'react-native';

import { Pressable3D } from './Pressable3D';
import { color, size, spacing, typography } from './tokens';

export type TextLinkProps = {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  testID?: string;
};

/**
 * Link a um documento (a política e os termos, 1.21): texto pequeno (`caption`)
 * azul e sublinhado, sem fundo nem sombra, área de toque de 48 dp. Papel de
 * botão para o leitor de tela. Ação nunca é link: é o `Button` (`ghost` quando
 * secundária).
 */
export function TextLink({ label, onPress, disabled = false, testID }: TextLinkProps) {
  return (
    <Pressable3D
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      edge={{ color: color.surface, height: 0 }}
      minHeight={size.touchMin}
      style={styles.link}
      testID={testID}
    >
      <Text style={[styles.text, disabled ? styles.off : null]}>{label}</Text>
    </Pressable3D>
  );
}

const styles = StyleSheet.create({
  link: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing[3] },
  text: {
    ...typography.caption,
    color: color.blue,
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  off: { color: color.muted },
});
