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

/** As nove chaves novas da tabela de Badges da 3.15, com a arte da 3.16. */
const BADGE_KEYS = [
  'badge-meet-and-greet',
  'badge-who-are-you',
  'badge-coffee-break',
  'badge-bulletin-board',
  'badge-first-words',
  'badge-sharp-mind',
  'badge-flawless',
  'badge-speaker',
  'badge-help-seeker',
];

describe('registro de mídia (3.1)', () => {
  it('a arte de teste está no registro', () => {
    expect(Object.keys(MEDIA)).toContain('test-person');
  });

  it('3.8, 3.9 e 3.16: as personagens do Guess Who, os cartazes do mural e os Badges estão no registro, e só eles além da de teste', () => {
    expect(Object.keys(MEDIA).sort()).toEqual(['test-person', ...UNIT_1_KEYS, ...BADGE_KEYS].sort());
  });

  it.each([...UNIT_1_KEYS, ...BADGE_KEYS])('3.8: %s desenha a imagem com o alt do conteúdo', async (key) => {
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
