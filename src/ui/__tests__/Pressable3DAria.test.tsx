// Item 21 da revisão da 4.4: o estado do `Pressable3D` chega ao DOM do web como `aria-*`. O
// react-native-web 0.21 ignora o `accessibilityState`; aqui o componente roda com o
// react-native-web de verdade e o HTML sai do `react-dom/server`, para conferir o atributo.
import type { ComponentType, ReactElement } from 'react';

import { ariaStateProps } from '../Pressable3D';
import { color } from '../tokens';

type Web = {
  renderToStaticMarkup: (element: ReactElement) => string;
  Pressable3D: ComponentType<Record<string, unknown>>;
  Card: ComponentType<Record<string, unknown>>;
  Text: ComponentType<{ children: string }>;
};

function loadWeb(): Web {
  let web: Web | undefined;
  jest.isolateModules(() => {
    jest.doMock('react-native', () => jest.requireActual('react-native-web'));
    // Os ícones usam o react-native-svg nativo; o rádio da prévia não tem ícone.
    jest.doMock('../icons', () => ({ Icon: () => null }));
    web = {
      renderToStaticMarkup:
        jest.requireActual<Pick<Web, 'renderToStaticMarkup'>>('react-dom/server').renderToStaticMarkup,
      Pressable3D: jest.requireActual<Pick<Web, 'Pressable3D'>>('../Pressable3D').Pressable3D,
      Card: jest.requireActual<Pick<Web, 'Card'>>('../Card').Card,
      Text: jest.requireActual('react-native-web').Text,
    };
  });
  return web!;
}

const EDGE = { color: color.ink, height: 4 };

describe('Pressable3D: o estado no DOM do web', () => {
  const web = loadWeb();
  const html = (element: ReactElement) => web.renderToStaticMarkup(element);

  it('rádio marcado e desmarcado: aria-checked, sem aria-selected', () => {
    const on = html(
      <web.Card tone="selected" accessibilityRole="radio" accessibilityLabel="they" onPress={() => {}}>
        <web.Text>they</web.Text>
      </web.Card>,
    );
    expect(on).toContain('role="radio"');
    expect(on).toContain('aria-checked="true"');
    expect(on).not.toContain('aria-selected');
    const off = html(
      <web.Card tone="neutral" accessibilityRole="radio" accessibilityLabel="he" onPress={() => {}}>
        <web.Text>he</web.Text>
      </web.Card>,
    );
    expect(off).toContain('aria-checked="false"');
  });

  it('desabilitado: aria-disabled; habilitado, sem o atributo', () => {
    const disabled = html(
      <web.Pressable3D accessibilityLabel="CHECK" edge={EDGE} minHeight={48} disabled onPress={() => {}}>
        <web.Text>CHECK</web.Text>
      </web.Pressable3D>,
    );
    expect(disabled).toContain('aria-disabled="true"');
    const enabled = html(
      <web.Pressable3D accessibilityLabel="CHECK" edge={EDGE} minHeight={48} onPress={() => {}}>
        <web.Text>CHECK</web.Text>
      </web.Pressable3D>,
    );
    expect(enabled).not.toContain('aria-disabled');
  });

  it('selecionado: aria-selected só em papel que o aceita (tab), não em botão', () => {
    const tab = html(
      <web.Pressable3D
        accessibilityRole="tab"
        accessibilityLabel="Aba"
        accessibilityState={{ selected: true }}
        edge={EDGE}
        minHeight={48}
        onPress={() => {}}
      >
        <web.Text>Aba</web.Text>
      </web.Pressable3D>,
    );
    expect(tab).toContain('aria-selected="true"');
    const button = html(
      <web.Pressable3D
        accessibilityLabel="Chip"
        accessibilityState={{ selected: true }}
        edge={EDGE}
        minHeight={48}
        onPress={() => {}}
      >
        <web.Text>Chip</web.Text>
      </web.Pressable3D>,
    );
    expect(button).not.toContain('aria-selected');
  });
});

describe('ariaStateProps', () => {
  it('checked (inclusive mixed), disabled só quando verdadeiro, selected só nos papéis que aceitam', () => {
    expect(ariaStateProps('radio', { checked: true, selected: true, disabled: false })).toEqual({
      'aria-checked': true,
    });
    expect(ariaStateProps('checkbox', { checked: 'mixed' })).toEqual({ 'aria-checked': 'mixed' });
    expect(ariaStateProps('button', { disabled: true, selected: false })).toEqual({ 'aria-disabled': true });
    expect(ariaStateProps('tab', { selected: false })).toEqual({ 'aria-selected': false });
  });
});
