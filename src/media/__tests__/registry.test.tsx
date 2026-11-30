import { render, screen } from '@testing-library/react-native';

import { MEDIA, MediaImage } from '../registry';

describe('registro de mídia (3.1)', () => {
  it('a arte de teste está no registro', () => {
    expect(Object.keys(MEDIA)).toContain('test-person');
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
