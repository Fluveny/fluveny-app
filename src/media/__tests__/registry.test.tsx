import { render, screen } from '@testing-library/react-native';

import { MEDIA, MediaImage } from '../registry';

/** As chaves do contrato com o conteúdo (spec da 3.8, tabela de mediaKeys). */
const UNIT_1_KEYS = [
  'person-alex',
  'person-mrs-wilson',
  'person-mr-jones',
  'person-lucy',
  'person-prof-miller',
  'person-prof-davis',
  'person-prof-chen',
  'poster-radio-dj',
  'poster-soccer-coach',
  'poster-book-club',
  'poster-engineering-fair',
  'badge-campus-explorer',
];

describe('registro de mídia (3.1)', () => {
  it('a arte de teste está no registro', () => {
    expect(Object.keys(MEDIA)).toContain('test-person');
  });

  it('3.8 e 3.9: as personagens do Guess Who, os cartazes do mural e o Badge estão no registro, e só eles além da de teste', () => {
    expect(Object.keys(MEDIA).sort()).toEqual(['test-person', ...UNIT_1_KEYS].sort());
  });

  it.each(UNIT_1_KEYS)('3.8: %s desenha a imagem com o alt do conteúdo', async (key) => {
    await render(<MediaImage mediaKey={key} alt="Someone on campus." />);
    expect(screen.getByRole('image', { name: 'Someone on campus.' }).props.testID).toBe(`media-${key}`);
    expect(screen.queryByTestId(`media-${key}-missing`)).toBeNull();
  });

  it('mediaKey do registro: imagem com o alt como rótulo e o desenho oculto do leitor', async () => {
    await render(<MediaImage mediaKey="test-person" alt="A young man with short hair." />);
    const image = screen.getByRole('image', { name: 'A young man with short hair.' });
    expect(image.props.testID).toBe('media-test-person');
    expect(screen.queryByText('A young man with short hair.')).toBeNull();
  });

  it('mediaKey fora do registro: só o alt em texto, sem quebrar', async () => {
    for (const key of ['who-knows', 'constructor', '__proto__']) {
      const view = await render(<MediaImage mediaKey={key} alt="A woman with long hair." />);
      expect(screen.getByTestId(`media-${key}-missing`)).toHaveTextContent('A woman with long hair.');
      expect(screen.queryByRole('image')).toBeNull();
      await view.unmount();
    }
  });
});
