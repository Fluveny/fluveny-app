// Atalhos de teclado do App web (7.3; EXPERIENCE.md, Accessibility Floor,
// "Teclado"). Enter aciona a ação principal habilitada, 1–4 e A–D escolhem a
// alternativa, Espaço liga e desliga o microfone e Esc equivale ao ✕. Só no
// web e só com teclado físico: nunca com Ctrl, Cmd ou Alt, nem durante a
// composição de texto (IME). Os atalhos chamam os mesmos handlers do toque:
// tocar e clicar continuam bastando.
//
// A decisão fica na função pura `keyAction`; o `useKeyboardShortcuts` só lê o
// documento (o foco e se há um modal aberto) e chama o handler escolhido.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Platform } from 'react-native';

/**
 * O que tem o foco: um controle que o navegador já ativa; um controle que deixa
 * o Enter passar para a ação principal (`pass`, o cartão de alternativa depois
 * do clique); um campo de uma linha; um campo que envia sozinho no Enter
 * (`submit`); um texto longo; ou nada disso.
 */
export type FocusKind = 'control' | 'pass' | 'field' | 'submit' | 'textarea' | 'none';

/**
 * Marca (o `dataSet` do react-native-web, `data-key-submit`) do campo que envia
 * sozinho no Enter (`onSubmitEditing`): a camada não age no Enter dele. Assim o
 * envio é um só, também no teclado virtual do web, que chega como IME.
 */
export const KEY_SUBMIT = { keySubmit: 'self' };

/** A marca do controle que deixa o Enter passar (`KEY_PASS` do `ChoiceCard`, no kit). */
const KEY_PASS_SELECTOR = '[data-key-pass="enter"]';

/** O evento de teclado, só com o que a decisão lê (o `KeyboardEvent` do navegador serve). */
export type KeyInput = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  repeat?: boolean;
};

/** O que a tela oferece agora. */
export type KeyState = {
  focus: FocusKind;
  /** Um modal aberto (`aria-modal`: a Expressão Útil, o aviso de privacidade): ele cuida do teclado. */
  modal: boolean;
  /** A folha de feedback aberta: Esc não faz nada. */
  feedback: boolean;
  /** Há ação principal habilitada (já sem desabilitado, `busy` ou falta de rede). */
  primary: boolean;
  /** A Atividade aceita escolher alternativa pelo número ou pela letra. */
  choose: boolean;
  /** A Atividade aceita ligar e desligar o microfone. */
  mic: boolean;
  /** Há o ✕. */
  close: boolean;
};

export type KeyAction =
  | { type: 'primary' }
  | { type: 'choose'; index: number }
  | { type: 'mic' }
  | { type: 'close' }
  | { type: 'blur' }
  | { type: 'none' };

const NONE: KeyAction = { type: 'none' };

/** O `keyCode` das teclas durante a composição (IME) em navegadores que não marcam `isComposing`. */
const COMPOSING_KEY_CODE = 229;

/** 1–4 e A–D (sem caixa) → 0–3; outra tecla, `undefined`. */
export function choiceIndex(key: string): number | undefined {
  if (key.length !== 1) return undefined;
  const digit = '1234'.indexOf(key);
  if (digit !== -1) return digit;
  const letter = 'abcd'.indexOf(key.toLowerCase());
  return letter === -1 ? undefined : letter;
}

/**
 * A decisão de um atalho, pura. Nada com modificador, durante a composição,
 * com a tecla segurada (cada toque age uma vez) ou com um modal aberto. Enter e
 * Espaço não agem com o foco num controle (o navegador já o ativa) nem num
 * texto longo (a quebra de linha da Resposta Livre); Espaço e as escolhas não
 * agem num campo (é texto digitado). Enter num campo de uma linha, ou num
 * controle `pass`, aciona a ação principal; num campo que envia sozinho, nada;
 * Shift+Enter, nada. Esc num campo só tira o foco dele (o texto digitado fica);
 * fora de um campo, é o ✕.
 */
export function keyAction(event: KeyInput, state: KeyState): KeyAction {
  if (event.ctrlKey || event.metaKey || event.altKey) return NONE;
  if (event.isComposing || event.keyCode === COMPOSING_KEY_CODE) return NONE;
  if (event.repeat || state.modal) return NONE;
  const typing = state.focus === 'field' || state.focus === 'submit' || state.focus === 'textarea';
  switch (event.key) {
    case 'Enter':
      if (event.shiftKey) return NONE;
      if (state.focus === 'control' || state.focus === 'submit' || state.focus === 'textarea') return NONE;
      return state.primary ? { type: 'primary' } : NONE;
    case ' ':
    case 'Spacebar':
      if (state.focus === 'control' || state.focus === 'pass' || typing) return NONE;
      return state.mic ? { type: 'mic' } : NONE;
    case 'Escape':
    case 'Esc':
      if (typing) return { type: 'blur' };
      if (state.feedback) return NONE;
      return state.close ? { type: 'close' } : NONE;
    default: {
      if (typing || !state.choose) return NONE;
      const index = choiceIndex(event.key);
      return index === undefined ? NONE : { type: 'choose', index };
    }
  }
}

/** Papéis que o navegador (ou o react-native-web) já ativa com Enter e Espaço. */
const CONTROL_ROLES = new Set([
  'button',
  'link',
  'checkbox',
  'radio',
  'switch',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'combobox',
]);

/** Os `type` de `<input>` que são controles, não texto. */
const CONTROL_INPUTS = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'file', 'image']);

/** O elemento com o foco, só com o que a classificação lê. */
type FocusTarget = {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  hasAttribute?: (name: string) => boolean;
  closest?: (selector: string) => unknown;
  blur?: () => void;
};

/** Classifica o elemento com o foco. */
export function focusKind(element: FocusTarget | null | undefined): FocusKind {
  if (!element || typeof element.getAttribute !== 'function') return 'none';
  const tag = (element.tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA' || element.isContentEditable) return 'textarea';
  if (tag === 'INPUT') {
    const type = (element.getAttribute('type') ?? 'text').toLowerCase();
    if (CONTROL_INPUTS.has(type)) return 'control';
    return element.getAttribute('data-key-submit') === 'self' ? 'submit' : 'field';
  }
  if (element.getAttribute('data-key-pass') === 'enter' || element.closest?.(KEY_PASS_SELECTOR)) return 'pass';
  if (tag === 'BUTTON' || tag === 'SELECT') return 'control';
  if (tag === 'A' && element.hasAttribute?.('href')) return 'control';
  const role = element.getAttribute('role');
  if (role === 'textbox' || role === 'searchbox') return 'field';
  return role && CONTROL_ROLES.has(role) ? 'control' : 'none';
}

/**
 * As ações que a tela oferece; ausente ou `null`, o atalho não existe. `choose`
 * devolve se escolheu (o número além das opções, ou um Item travado, não age);
 * `mic` pode devolver `false` quando não havia microfone para ligar.
 */
export type KeyHandlers = {
  primary?: (() => void) | null;
  choose?: ((index: number) => boolean) | null;
  mic?: (() => boolean | void) | null;
  close?: (() => void) | null;
  /** A folha de feedback aberta. */
  feedback?: boolean;
};

/** O documento, só com o que a camada usa (nos testes, um substituto). */
type KeyDocument = {
  addEventListener: (type: 'keydown', listener: (event: KeyboardEvent) => void, capture: boolean) => void;
  removeEventListener: (type: 'keydown', listener: (event: KeyboardEvent) => void, capture: boolean) => void;
  activeElement?: FocusTarget | null;
  querySelector?: (selector: string) => unknown;
};

function documentOf(): KeyDocument | null {
  if (typeof document === 'undefined') return null;
  const doc = document as unknown as Partial<KeyDocument>;
  return typeof doc.addEventListener === 'function' && typeof doc.removeEventListener === 'function'
    ? (doc as KeyDocument)
    : null;
}

/** Executa a ação; devolve se agiu (só aí o navegador deixa de fazer o padrão da tecla). */
function run(action: KeyAction, handlers: KeyHandlers, focused: FocusTarget | null | undefined): boolean {
  switch (action.type) {
    case 'blur':
      focused?.blur?.();
      return true;
    case 'primary':
      handlers.primary?.();
      return Boolean(handlers.primary);
    case 'choose':
      return handlers.choose?.(action.index) ?? false;
    case 'mic':
      return handlers.mic ? handlers.mic() !== false : false;
    case 'close':
      handlers.close?.();
      return Boolean(handlers.close);
    default:
      return false;
  }
}

/**
 * A camada de teclado de uma tela: um `keydown` no documento, só no web e só
 * com `enabled` (a tela em foco na pilha). Escuta na captura: o `TextInput` do
 * react-native-web para a propagação do Enter, e a fase de bolha nunca o veria.
 * Por isso também olha o `aria-modal` (o `Modal` do web fecha no `keyup` do
 * Esc, depois deste `keydown`). `preventDefault` só quando age: o Espaço não
 * rola a página. Com o foco num controle `pass`, o Enter que age também para
 * a propagação, para o controle não ser acionado junto.
 */
export function useKeyboardShortcuts(handlers: KeyHandlers, enabled: boolean) {
  // No commit (layout), junto com o DOM: a tecla logo depois de uma mudança (B e Enter em
  // seguida) já vê a ação habilitada que a tela mostra.
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || !enabled) return;
    const doc = documentOf();
    if (!doc) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const current = latest.current;
      const focused = doc.activeElement;
      const focus = focusKind(focused);
      const action = keyAction(event, {
        focus,
        modal: Boolean(doc.querySelector?.('[aria-modal="true"]')),
        feedback: current.feedback === true,
        primary: Boolean(current.primary),
        choose: Boolean(current.choose),
        mic: Boolean(current.mic),
        close: Boolean(current.close),
      });
      if (!run(action, current, focused)) return;
      event.preventDefault();
      // O Enter que passou do cartão para a ação principal não chega a ele: sem tocá-lo de novo.
      if (focus === 'pass') event.stopPropagation();
    };
    doc.addEventListener('keydown', onKeyDown, true);
    return () => doc.removeEventListener('keydown', onKeyDown, true);
  }, [enabled]);
}
