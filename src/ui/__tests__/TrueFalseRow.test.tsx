import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { styleOf, touchHeight } from '../../test-utils/kit';
import { CARD_TONES } from '../Card';
import type { ChoiceState } from '../ChoiceCard';
import { TrueFalseRow, type TrueFalseKey } from '../TrueFalseRow';
import { color, size } from '../tokens';

const STATEMENT = 'Alex is a freshman.';

function Row() {
  const [pick, setPick] = useState<TrueFalseKey | null>(null);
  return (
    <TrueFalseRow
      statement={STATEMENT}
      states={{ true: pick === 'true' ? 'selected' : 'neutral', false: pick === 'false' ? 'selected' : 'neutral' }}
      onChoose={setPick}
    />
  );
}

describe('TrueFalseRow (V/F, 3.1)', () => {
  it('dois botões lado a lado, TRUE e FALSE, de 48 dp, com a afirmação no rótulo', async () => {
    await render(<Row />);
    const yes = screen.getByRole('button', { name: `${STATEMENT}, TRUE` });
    const no = screen.getByRole('button', { name: `${STATEMENT}, FALSE` });
    expect(touchHeight(yes)).toBeGreaterThanOrEqual(size.touchMin);
    expect(touchHeight(no)).toBeGreaterThanOrEqual(size.touchMin);
    expect(styleOf(screen.getByTestId('true-false'))).toEqual(expect.objectContaining({ flexDirection: 'row' }));
    expect(screen.getByText('TRUE')).toBeTruthy();
    expect(screen.getByText('FALSE')).toBeTruthy();
  });

  it('escolha única: tocar o outro troca a escolha', async () => {
    await render(<Row />);
    await fireEvent.press(screen.getByTestId('true-false-true'));
    expect(screen.getByTestId('true-false-true')).toBeSelected();
    await fireEvent.press(screen.getByTestId('true-false-false'));
    expect(screen.getByTestId('true-false-false')).toBeSelected();
    expect(screen.getByTestId('true-false-true')).not.toBeSelected();
    expect(styleOf(screen.getByTestId('true-false-false')).backgroundColor).toBe(CARD_TONES.selected.background);
  });

  it.each([
    ['wrong', 'icon-x', color.redDk],
    ['right', 'icon-check', color.ink],
  ] as [ChoiceState, string, string][])('%s: tom, ícone, estado no rótulo e travado', async (state, icon, ink) => {
    const onChoose = jest.fn();
    await render(
      <TrueFalseRow statement={STATEMENT} states={{ true: state, false: 'neutral' }} locked onChoose={onChoose} />,
    );
    const yes = screen.getByRole('button', { name: `${STATEMENT}, TRUE, ${state}` });
    expect(yes).toBeDisabled();
    expect(styleOf(yes).backgroundColor).toBe(CARD_TONES[state].background);
    expect(screen.getByTestId(icon, { includeHiddenElements: true })).toBeTruthy();
    expect(styleOf(screen.getByText('TRUE')).color).toBe(ink);
    await fireEvent.press(yes);
    expect(onChoose).not.toHaveBeenCalled();
  });
});
