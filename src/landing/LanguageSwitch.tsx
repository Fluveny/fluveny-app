import { StyleSheet, Text, View } from 'react-native';

import { Flag, type FlagCountry } from '../ui/art/Flags';
import { Pressable3D } from '../ui/Pressable3D';
import { color, rounded, size, spacing, typography } from '../ui/tokens';
import { HTML_LANG, LANDING_LANGS, LANGUAGE_NAMES, type LandingLang } from './copy';

/** A bandeira (decorativa) e o código de cada opção. */
const OPTIONS: Record<LandingLang, { flag: FlagCountry; code: string }> = {
  en: { flag: 'us', code: 'EN' },
  pt: { flag: 'br', code: 'PT' },
};

const ARROWS: ReadonlySet<string> = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

/**
 * O que uma tecla faz na opção focada, como num grupo de rádio: Espaço marca a
 * opção, e as setas marcam a outra (são só duas). O Enter fica com o `Pressable`.
 * `null`: a tecla não é do seletor.
 */
export function switchKey(key: string, focused: LandingLang): LandingLang | null {
  if (key === ' ' || key === 'Spacebar') return focused;
  if (ARROWS.has(key)) return LANDING_LANGS.find((lang) => lang !== focused) ?? null;
  return null;
}

/** Os rádios do grupo no DOM, na ordem de `LANDING_LANGS` (só no web). */
type GroupNode = { querySelectorAll?: (selector: string) => ArrayLike<{ focus?: () => void }> };

/** O evento de teclado do react-native-web (o `keydown` do DOM), na opção. */
type KeyEvent = {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  preventDefault?: () => void;
  currentTarget?: { parentNode?: GroupNode | null } | null;
};

/** Props que só o react-native-web entende (`lang`, `onKeyDown`); os tipos do RN não as têm. */
function web(props: Record<string, unknown>): object {
  return props;
}

export type LanguageSwitchProps = {
  value: LandingLang;
  onChange: (lang: LandingLang) => void;
  /** Nome do grupo para o leitor de tela, no idioma da página ("Language", "Idioma"). */
  label: string;
};

/**
 * Seletor de idioma da página pública (6.6; DESIGN.md, "Página pública";
 * UX-DR172): pastilha com borda branca e duas opções de 48 px, cada uma com a
 * bandeira e o código ("EN", "PT"). É um grupo de rádio: cada opção anuncia o
 * idioma por extenso, na própria língua (o `lang` da opção), e se está marcada.
 * No web, Tab chega às duas, Enter e Espaço marcam a focada e as setas, a outra.
 */
export function LanguageSwitch({ value, onChange, label }: LanguageSwitchProps) {
  const choose = (lang: LandingLang) => {
    if (lang !== value) onChange(lang);
  };
  const onKey = (lang: LandingLang, event: KeyEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = switchKey(event.key, lang);
    if (!next) return;
    // Espaço rolaria a página; as setas também.
    event.preventDefault?.();
    // A seta leva o foco junto, para a opção marcada.
    if (next !== lang) {
      event.currentTarget?.parentNode?.querySelectorAll?.('[role="radio"]')[LANDING_LANGS.indexOf(next)]?.focus?.();
    }
    choose(next);
  };
  return (
    <View style={styles.pill} accessibilityRole="radiogroup" accessibilityLabel={label} testID="language-switch">
      {LANDING_LANGS.map((lang) => {
        const checked = lang === value;
        return (
          <View key={lang} {...web({ lang: HTML_LANG[lang], onKeyDown: (event: KeyEvent) => onKey(lang, event) })}>
            <Pressable3D
              accessibilityRole="radio"
              accessibilityLabel={LANGUAGE_NAMES[lang]}
              accessibilityState={{ checked }}
              onPress={() => choose(lang)}
              edge={{ color: color.surface, height: 0 }}
              minHeight={size.touchMin}
              style={[styles.option, checked ? styles.checked : null]}
              testID={`language-${lang}`}
            >
              <Flag country={OPTIONS[lang].flag} />
              <Text style={[styles.code, checked ? styles.codeChecked : null]}>{OPTIONS[lang].code}</Text>
            </Pressable3D>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    flexShrink: 0,
    gap: spacing[1],
    padding: spacing[1],
    borderWidth: size.border,
    borderColor: color.surface,
    borderRadius: rounded.full,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: rounded.full,
  },
  checked: { backgroundColor: color.surface },
  code: { ...typography.meta, color: color.surface },
  codeChecked: { color: color.ink },
});
