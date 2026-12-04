import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';

import { BADGE_TOAST_MS, BADGE_TOAST_TITLE, BadgeToast, badgeToastAnnouncement, CARD_TONES } from '..';

const NAME = 'Sharp Mind';
const CRITERIA = 'Get 10 activities right on the first try.';

async function show(onHide = jest.fn()) {
  await render(<BadgeToast name={NAME} criteria={CRITERIA} art={<Text>arte</Text>} onHide={onHide} />);
  await act(async () => {});
  return onHide;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('BadgeToast (3.16)', () => {
  it('cartão ouro com "New badge!" e o nome; anunciado uma vez com nome e critério', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    await show();
    expect(screen.getByText(BADGE_TOAST_TITLE)).toBeTruthy();
    expect(screen.getByText(NAME)).toBeTruthy();
    expect(badgeToastAnnouncement(NAME, CRITERIA)).toBe(`New badge! ${NAME}. ${CRITERIA}`);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(badgeToastAnnouncement(NAME, CRITERIA));
    expect(screen.getByLabelText(badgeToastAnnouncement(NAME, CRITERIA)).props.testID).toBe('badge-toast');
    expect(JSON.stringify(screen.toJSON())).toContain(CARD_TONES.reward.background);
  });

  it('não bloqueia: o toque passa por ele (pointerEvents none)', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    await show();
    expect(screen.getByTestId('badge-toast').props.pointerEvents).toBe('none');
  });

  it(`some sozinho em ${BADGE_TOAST_MS} ms`, async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    const onHide = await show();
    await act(async () => {
      jest.advanceTimersByTime(BADGE_TOAST_MS - 1);
    });
    expect(onHide).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('com animações, sobe ao entrar', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    await show();
    expect(StyleSheet.flatten(screen.getByTestId('badge-toast').props.style)?.transform).toBeDefined();
  });

  it('"remover animações": aparece sem deslizar', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await show();
    await act(async () => {});
    expect(StyleSheet.flatten(screen.getByTestId('badge-toast').props.style)?.transform).toBeUndefined();
  });
});
