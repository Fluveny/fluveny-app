import { useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { Flag, type FlagCountry } from '../ui/art/Flags';
import { motion, useReducedMotion } from '../ui/motion';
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

/** Onde cada opção fica na trilha (o `onLayout` do invólucro). */
type Slot = { x: number; width: number };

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
 * Ao trocar, a pastilha branca desliza até a opção marcada (sem animação com
 * "reduzir movimento"); antes de medir as opções, a marcada tem o fundo fixo.
 */
export function LanguageSwitch({ value, onChange, label }: LanguageSwitchProps) {
  const [slots, setSlots] = useState<Partial<Record<LandingLang, Slot>>>({});
  const index = LANDING_LANGS.indexOf(value);
  const [progress] = useState(() => new Animated.Value(index));
  const reduced = useReducedMotion();
  const placed = useRef(false);
  const first = slots[LANDING_LANGS[0]];
  const second = slots[LANDING_LANGS[1]];
  const measured = Boolean(first && second);
  // Antes da pintura, para a pastilha não aparecer no lugar errado.
  useLayoutEffect(() => {
    if (!measured) return;
    if (!placed.current || reduced) {
      placed.current = true;
      progress.setValue(index);
      return;
    }
    const run = Animated.timing(progress, {
      toValue: index,
      duration: motion.switchMs,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    run.start();
    return () => run.stop();
  }, [index, measured, reduced, progress]);
  const measure = (lang: LandingLang) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setSlots((prev) => (prev[lang]?.x === x && prev[lang]?.width === width ? prev : { ...prev, [lang]: { x, width } }));
  };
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
      <View style={styles.track}>
        {first && second ? (
          <Animated.View
            pointerEvents="none"
            testID="language-thumb"
            style={[
              styles.thumb,
              {
                left: progress.interpolate({ inputRange: [0, 1], outputRange: [first.x, second.x] }),
                width: progress.interpolate({ inputRange: [0, 1], outputRange: [first.width, second.width] }),
              },
            ]}
          />
        ) : null}
        {LANDING_LANGS.map((lang, i) => {
          const checked = lang === value;
          // Sobre a pastilha, o código vai do branco ao preto junto com ela.
          const codeColor = measured
            ? progress.interpolate({
                inputRange: [0, 1],
                outputRange: i === 0 ? [color.ink, color.surface] : [color.surface, color.ink],
              })
            : checked
              ? color.ink
              : color.surface;
          return (
            <View
              key={lang}
              onLayout={measure(lang)}
              {...web({ lang: HTML_LANG[lang], onKeyDown: (event: KeyEvent) => onKey(lang, event) })}
            >
              <Pressable3D
                accessibilityRole="radio"
                accessibilityLabel={LANGUAGE_NAMES[lang]}
                accessibilityState={{ checked }}
                onPress={() => choose(lang)}
                edge={{ color: color.surface, height: 0 }}
                minHeight={size.touchMin}
                style={[styles.option, checked && !measured ? styles.checked : null]}
                testID={`language-${lang}`}
              >
                <Flag country={OPTIONS[lang].flag} />
                <Animated.Text style={[styles.code, { color: codeColor }]}>{OPTIONS[lang].code}</Animated.Text>
              </Pressable3D>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    flexShrink: 0,
    padding: spacing[1],
    borderWidth: size.border,
    borderColor: color.surface,
    borderRadius: rounded.full,
  },
  // A pastilha e as opções medem a posição na mesma caixa (sem borda nem padding).
  track: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  thumb: { position: 'absolute', top: 0, bottom: 0, borderRadius: rounded.full, backgroundColor: color.surface },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: rounded.full,
  },
  checked: { backgroundColor: color.surface },
  code: { ...typography.meta },
});
