import { fireEvent, render, screen } from '@testing-library/react-native';

import { TextLink } from '../TextLink';
import { color, size, typography } from '../tokens';
import { styleOf, touchHeight } from '../../test-utils/kit';

describe('TextLink (link a um documento)', () => {
  it('caption azul e sublinhado, área de toque ≥ 48 e o toque chama o handler', async () => {
    const onPress = jest.fn();
    await render(<TextLink label="Privacy policy" onPress={onPress} />);
    const link = screen.getByRole('button', { name: 'Privacy policy' });
    expect(link).toBeEnabled();
    expect(touchHeight(link)).toBeGreaterThanOrEqual(size.touchMin);
    expect(styleOf(screen.getByText('Privacy policy'))).toEqual(
      expect.objectContaining({
        fontSize: typography.caption.fontSize,
        lineHeight: typography.caption.lineHeight,
        color: color.blue,
        textDecorationLine: 'underline',
      }),
    );
    await fireEvent.press(link);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('desabilitado: texto em muted, não dispara e anuncia disabled', async () => {
    const onPress = jest.fn();
    await render(<TextLink label="Terms of use" onPress={onPress} disabled />);
    const link = screen.getByRole('button', { name: 'Terms of use' });
    expect(link).toBeDisabled();
    expect(styleOf(screen.getByText('Terms of use')).color).toBe(color.muted);
    await fireEvent.press(link);
    expect(onPress).not.toHaveBeenCalled();
  });
});
