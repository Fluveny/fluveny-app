// Matriz da 3.12 (avatar com imagens): as peças por palavra-chave, o rótulo e a imagem.
import { render, screen } from '@testing-library/react-native';

import { avatarLabel, AvatarPortrait, DEFAULT_AVATAR_LABEL } from '../art/AvatarPortrait';
import { AVATAR_HEIGHT_SCALE, avatarParts, avatarXml } from '../art/avatarSvg';
import { color } from '../tokens';

// O desenho vira um View com o `xml`, para o teste ler a peça que a tela pediu.
jest.mock('react-native-svg', () => {
  const actual = jest.requireActual('react-native-svg');
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    ...actual,
    SvgXml: (props: object) => createElement(View, { ...props, testID: 'svg-xml' }),
  };
});

describe('avatarParts: as peças por palavra-chave', () => {
  it('sem escolha nenhuma: pele neutra, sem cabelo, olhos em tinta, figura média', () => {
    const neutral = { skin: 'neutral', height: 'medium', hairStyle: 'none', hairColor: 'default', eyes: 'ink' };
    expect(avatarParts(undefined)).toEqual(neutral);
    expect(avatarParts(null)).toEqual(neutral);
    expect(avatarParts({})).toEqual(neutral);
    expect(avatarParts({ skinTone: null, height: '  ', hair: '', eyes: null })).toEqual(neutral);
  });

  it('as opções do Avatar: light brown, tall, short and black, blue', () => {
    const parts = avatarParts({ skinTone: 'light brown', height: 'tall', hair: 'short and black', eyes: 'blue' });
    // Pele, altura, estilo e cor do cabelo, olhos.
    expect([parts.skin, parts.height, parts.hairStyle, parts.hairColor, parts.eyes]).toEqual([
      'lightBrown',
      'tall',
      'short',
      'black',
      'blue',
    ]);
  });

  it.each([
    ['light', 'light'],
    ['light brown', 'lightBrown'],
    ['medium', 'lightBrown'],
    ['brown', 'brown'],
    ['dark', 'dark'],
    ['dark brown', 'dark'],
    ['Light', 'light'],
    ['purple', 'neutral'],
  ])('pele "%s" → %s', (skinTone, skin) => {
    expect(avatarParts({ skinTone }).skin).toBe(skin);
  });

  it.each([
    ['short', 'short'],
    ['medium height', 'medium'],
    ['tall', 'tall'],
    ['giant', 'medium'],
  ])('altura "%s" → %s', (height, expected) => {
    expect(avatarParts({ height }).height).toBe(expected);
  });

  it.each([
    ['curly', 'curly', 'default'],
    ['short and black', 'short', 'black'],
    ['long and blond', 'long', 'blond'],
    ['long red', 'long', 'red'],
    ['curly brown', 'curly', 'brown'],
    ['bald', 'none', 'default'],
    ['spiky', 'short', 'default'],
  ])('cabelo "%s" → %s, %s', (hair, hairStyle, hairColor) => {
    expect(avatarParts({ hair })).toMatchObject({ hairStyle, hairColor });
  });

  it.each([
    ['brown', 'brown'],
    ['blue', 'blue'],
    ['green', 'green'],
    ['hazel', 'ink'],
  ])('olhos "%s" → %s', (eyes, expected) => {
    expect(avatarParts({ eyes }).eyes).toBe(expected);
  });
});

describe('avatarXml: o desenho', () => {
  it('fundo wall, sem contorno; a escala da altura ancorada embaixo', () => {
    const xml = avatarXml({ height: 'short' });
    expect(xml).toContain('viewBox="0 0 120 120"');
    expect(xml).toContain('stroke="none"');
    expect(xml).toContain(`fill="${color.wall}"`);
    expect(xml).toContain(`scale(${AVATAR_HEIGHT_SCALE.short})`);
    expect(avatarXml({ height: 'tall' })).toContain('scale(1)');
    expect(AVATAR_HEIGHT_SCALE.short).toBeLessThan(AVATAR_HEIGHT_SCALE.medium);
  });

  it('cada escolha muda o desenho; valor desconhecido não quebra', () => {
    const neutral = avatarXml({});
    expect(avatarXml({ hair: 'curly' })).not.toBe(neutral);
    expect(avatarXml({ hair: 'curly' })).not.toBe(avatarXml({ hair: 'short and black' }));
    expect(avatarXml({ eyes: 'blue' })).toContain(`fill="${color.blue}"`);
    expect(avatarXml({ eyes: 'hazel' })).toBe(neutral);
    expect(() => avatarXml({ skinTone: '"><script>', hair: 'long red', eyes: 'hazel' })).not.toThrow();
  });

  it('o valor do Aluno nunca entra no XML', () => {
    const marker = 'zz-injected-zz';
    const xml = avatarXml({
      skinTone: `dark "/>${marker}`,
      hair: `long red ${marker}`,
      height: `tall ${marker}`,
      eyes: `blue ${marker}`,
    });
    expect(xml).not.toContain(marker);
  });
});

describe('avatarLabel: o texto alternativo', () => {
  it('sem escolha: Default avatar', () => {
    expect(avatarLabel(undefined)).toBe(DEFAULT_AVATAR_LABEL);
    expect(avatarLabel({ hair: ' ', eyes: null })).toBe(DEFAULT_AVATAR_LABEL);
  });

  it('cabelo, olhos, pele e altura, na ordem da EXPERIENCE.md', () => {
    expect(avatarLabel({ skinTone: 'light brown', height: 'tall', hair: 'short and black', eyes: 'blue' })).toBe(
      'Avatar: short and black hair, blue eyes, light brown skin, tall',
    );
  });

  it('só os escolhidos, com o valor cru (também o desconhecido)', () => {
    expect(avatarLabel({ hair: 'curly' })).toBe('Avatar: curly hair');
    expect(avatarLabel({ hair: 'long red', eyes: 'hazel' })).toBe('Avatar: long red hair, hazel eyes');
  });
});

describe('AvatarPortrait', () => {
  it('imagem com o rótulo; o desenho fica oculto do leitor', async () => {
    await render(<AvatarPortrait look={{ hair: 'curly' }} size={72} testID="portrait" />);
    const image = screen.getByRole('image', { name: 'Avatar: curly hair' });
    expect(image.props.testID).toBe('portrait');
    expect(image.props.style).toMatchObject({ width: 72, height: 72, borderRadius: 36, overflow: 'hidden' });
    // O desenho não é achado pelo leitor, só com os elementos ocultos.
    expect(screen.queryByTestId('svg-xml')).toBeNull();
    const svg = screen.getByTestId('svg-xml', { includeHiddenElements: true });
    expect(svg.props.xml).toBe(avatarXml({ hair: 'curly' }));
  });

  it('sem escolhas: Default avatar', async () => {
    await render(<AvatarPortrait look={null} size={120} />);
    expect(screen.getByRole('image', { name: DEFAULT_AVATAR_LABEL })).toBeTruthy();
  });
});
