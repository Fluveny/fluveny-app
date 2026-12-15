// A decisão dos atalhos do App web (7.3), pela função pura: uma linha da
// matriz por teste, mais as guardas (modificador, IME, tecla segurada, modal e
// o foco num controle, num campo ou num texto longo).
import { choiceIndex, focusKind, keyAction, type KeyInput, type KeyState } from '../keyboard';

const idle: KeyState = {
  focus: 'none',
  modal: false,
  feedback: false,
  primary: false,
  choose: false,
  mic: false,
  close: true,
};

const press = (key: string, extra: Partial<KeyInput> = {}) => ({ key, ...extra });

describe('atalhos: a decisão (7.3)', () => {
  it('Enter com resposta: a ação principal; sem ação habilitada (desabilitada, busy, sem rede), nada', () => {
    expect(keyAction(press('Enter'), { ...idle, primary: true })).toEqual({ type: 'primary' });
    expect(keyAction(press('Enter'), idle)).toEqual({ type: 'none' });
  });

  it('Enter na folha de feedback: a ação principal dela (o foco no título da folha não é controle)', () => {
    expect(keyAction(press('Enter'), { ...idle, feedback: true, primary: true })).toEqual({ type: 'primary' });
  });

  it('Enter num campo de uma linha (lacuna, nome do Diálogo): a ação do rodapé; num texto longo, nada', () => {
    expect(keyAction(press('Enter'), { ...idle, focus: 'field', primary: true })).toEqual({ type: 'primary' });
    expect(keyAction(press('Enter'), { ...idle, focus: 'textarea', primary: true })).toEqual({ type: 'none' });
  });

  it('Enter e Espaço com o foco num controle: nada (o navegador já o ativa)', () => {
    const state: KeyState = { ...idle, focus: 'control', primary: true, mic: true };
    expect(keyAction(press('Enter'), state)).toEqual({ type: 'none' });
    expect(keyAction(press(' '), state)).toEqual({ type: 'none' });
  });

  it('1–4 e A–D (sem caixa) escolhem a alternativa, também com o foco num cartão', () => {
    const state: KeyState = { ...idle, choose: true };
    expect(keyAction(press('1'), state)).toEqual({ type: 'choose', index: 0 });
    expect(keyAction(press('4'), state)).toEqual({ type: 'choose', index: 3 });
    expect(keyAction(press('b'), state)).toEqual({ type: 'choose', index: 1 });
    expect(keyAction(press('D'), { ...state, focus: 'control' })).toEqual({ type: 'choose', index: 3 });
  });

  it('escolha: tecla além de D/4, sem Escolha na tela ou digitando num campo, nada', () => {
    expect(keyAction(press('5'), { ...idle, choose: true })).toEqual({ type: 'none' });
    expect(keyAction(press('e'), { ...idle, choose: true })).toEqual({ type: 'none' });
    expect(keyAction(press('a'), idle)).toEqual({ type: 'none' });
    expect(keyAction(press('a'), { ...idle, choose: true, focus: 'field' })).toEqual({ type: 'none' });
    expect(keyAction(press('1'), { ...idle, choose: true, focus: 'textarea' })).toEqual({ type: 'none' });
  });

  it('Espaço na Fala: o microfone (ligar e desligar são o mesmo toque); sem microfone ou num campo, nada', () => {
    expect(keyAction(press(' '), { ...idle, mic: true })).toEqual({ type: 'mic' });
    expect(keyAction(press(' '), idle)).toEqual({ type: 'none' });
    expect(keyAction(press(' '), { ...idle, mic: true, focus: 'field' })).toEqual({ type: 'none' });
  });

  it('Esc sem folha: o ✕; com a folha de feedback aberta, nada', () => {
    expect(keyAction(press('Escape'), idle)).toEqual({ type: 'close' });
    expect(keyAction(press('Escape'), { ...idle, feedback: true })).toEqual({ type: 'none' });
    expect(keyAction(press('Escape'), { ...idle, close: false })).toEqual({ type: 'none' });
  });

  it('modal aberto (Expressão Útil, aviso de privacidade): nenhum atalho; o Esc é do Modal', () => {
    const state: KeyState = { ...idle, modal: true, primary: true, choose: true, mic: true };
    for (const key of ['Escape', 'Enter', ' ', '1', 'a'])
      expect(keyAction(press(key), state)).toEqual({ type: 'none' });
  });

  it('Ctrl, Cmd ou Alt, composição (IME) e tecla segurada: nada', () => {
    const state: KeyState = { ...idle, primary: true, choose: true, mic: true };
    expect(keyAction(press('Enter', { ctrlKey: true }), state)).toEqual({ type: 'none' });
    expect(keyAction(press('1', { metaKey: true }), state)).toEqual({ type: 'none' });
    expect(keyAction(press('a', { altKey: true }), state)).toEqual({ type: 'none' });
    expect(keyAction(press('Enter', { isComposing: true }), state)).toEqual({ type: 'none' });
    expect(keyAction(press('Process', { keyCode: 229 }), state)).toEqual({ type: 'none' });
    expect(keyAction(press('Enter', { keyCode: 229 }), state)).toEqual({ type: 'none' });
    expect(keyAction(press('Enter', { repeat: true }), state)).toEqual({ type: 'none' });
    expect(keyAction(press(' ', { repeat: true }), state)).toEqual({ type: 'none' });
    // Shift não é modificador de atalho: a letra em caixa alta ainda escolhe.
    expect(keyAction(press('A', { shiftKey: true }), state)).toEqual({ type: 'choose', index: 0 });
  });

  it('cartão de alternativa com o foco (pass): Enter vai à ação principal; Espaço é do cartão; as letras escolhem', () => {
    const state: KeyState = { ...idle, focus: 'pass', primary: true, choose: true, mic: true };
    expect(keyAction(press('Enter'), state)).toEqual({ type: 'primary' });
    expect(keyAction(press(' '), state)).toEqual({ type: 'none' });
    expect(keyAction(press('b'), state)).toEqual({ type: 'choose', index: 1 });
  });

  it('campo que envia sozinho (submit): Enter é dele; Espaço e letras são texto; Esc tira o foco', () => {
    const state: KeyState = { ...idle, focus: 'submit', primary: true, choose: true, mic: true };
    expect(keyAction(press('Enter'), state)).toEqual({ type: 'none' });
    expect(keyAction(press(' '), state)).toEqual({ type: 'none' });
    expect(keyAction(press('a'), state)).toEqual({ type: 'none' });
    expect(keyAction(press('Escape'), state)).toEqual({ type: 'blur' });
  });

  it('Esc num campo ou texto longo só tira o foco (o texto fica), também sem o ✕', () => {
    for (const focus of ['field', 'textarea'] as const) {
      expect(keyAction(press('Escape'), { ...idle, focus })).toEqual({ type: 'blur' });
    }
  });

  it('Shift+Enter: nada (nem num campo de uma linha)', () => {
    const state: KeyState = { ...idle, primary: true };
    expect(keyAction(press('Enter', { shiftKey: true }), state)).toEqual({ type: 'none' });
    expect(keyAction(press('Enter', { shiftKey: true }), { ...state, focus: 'field' })).toEqual({ type: 'none' });
  });

  it('choiceIndex: só 1–4 e A–D', () => {
    expect(['1', '2', '3', '4', 'a', 'B', 'c', 'D'].map(choiceIndex)).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    expect(['0', '5', 'e', 'Enter', ' '].map(choiceIndex)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

/** Um elemento do DOM, só com o que a classificação lê. */
function element(tagName: string, attributes: Record<string, string> = {}, editable = false, insidePass = false) {
  return {
    tagName,
    isContentEditable: editable,
    getAttribute: (name: string) => attributes[name] ?? null,
    hasAttribute: (name: string) => name in attributes,
    closest: (selector: string) => (insidePass && selector === '[data-key-pass="enter"]' ? {} : null),
  };
}

describe('atalhos: o foco (7.3)', () => {
  it('botão, link, select e os papéis de controle do react-native-web são controles', () => {
    expect(focusKind(element('BUTTON'))).toBe('control');
    expect(focusKind(element('A', { href: '/privacidade' }))).toBe('control');
    expect(focusKind(element('SELECT'))).toBe('control');
    for (const role of ['button', 'link', 'checkbox', 'radio', 'tab', 'switch']) {
      expect(focusKind(element('DIV', { role }))).toBe('control');
    }
    expect(focusKind(element('SPAN', { role: 'button' }))).toBe('control');
    expect(focusKind(element('INPUT', { type: 'checkbox' }))).toBe('control');
  });

  it('marcas da camada: o cartão (ou o que está dentro dele) é pass; o campo marcado é submit', () => {
    expect(focusKind(element('DIV', { role: 'button', 'data-key-pass': 'enter' }))).toBe('pass');
    expect(focusKind(element('SPAN', {}, false, true))).toBe('pass');
    expect(focusKind(element('INPUT', { type: 'text', 'data-key-submit': 'self' }))).toBe('submit');
  });

  it('campo de uma linha e texto longo', () => {
    expect(focusKind(element('INPUT'))).toBe('field');
    expect(focusKind(element('INPUT', { type: 'email' }))).toBe('field');
    expect(focusKind(element('TEXTAREA'))).toBe('textarea');
    expect(focusKind(element('DIV', {}, true))).toBe('textarea');
  });

  it('o resto (o corpo, o título focável da folha, um link sem href) não é controle', () => {
    expect(focusKind(null)).toBe('none');
    expect(focusKind(element('BODY'))).toBe('none');
    expect(focusKind(element('DIV', { role: 'heading', tabindex: '0' }))).toBe('none');
    expect(focusKind(element('A'))).toBe('none');
  });
});
