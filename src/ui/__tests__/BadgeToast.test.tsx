import { act, cleanup, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';

import { BADGE_TOAST_MS, BADGE_TOAST_TITLE, BadgeToast, badgeToastAnnouncement, CARD_TONES } from '..';
import { BADGE_TOAST_ANNOUNCE_DELAY_MS } from '../BadgeToast';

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
  // O `announceForAccessibility` já é um `jest.fn` do setup: as chamadas do teste anterior ficariam.
  (AccessibilityInfo.announceForAccessibility as jest.Mock).mockClear();
});
afterEach(async () => {
  await cleanup();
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
    await act(async () => {
      jest.advanceTimersByTime(BADGE_TOAST_ANNOUNCE_DELAY_MS);
    });
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(badgeToastAnnouncement(NAME, CRITERIA));
    expect(screen.getByLabelText(badgeToastAnnouncement(NAME, CRITERIA)).props.testID).toBe('badge-toast');
    expect(JSON.stringify(screen.toJSON())).toContain(CARD_TONES.reward.background);
  });

  it('não bloqueia: o toque passa por ele (pointerEvents none no estilo)', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    await show();
    expect(StyleSheet.flatten(screen.getByTestId('badge-toast').props.style).pointerEvents).toBe('none');
  });

  it(`o anúncio espera ${BADGE_TOAST_ANNOUNCE_DELAY_MS} ms (a Atividade que entra anuncia antes)`, async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await show();
    await act(async () => {
      jest.advanceTimersByTime(BADGE_TOAST_ANNOUNCE_DELAY_MS - 1);
    });
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(badgeToastAnnouncement(NAME, CRITERIA));
  });

  it('desmontado antes: sem anúncio nem onHide (os relógios são limpos)', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const onHide = await show();
    await screen.unmount();
    await act(async () => {
      jest.advanceTimersByTime(BADGE_TOAST_MS * 2);
    });
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
    expect(onHide).not.toHaveBeenCalled();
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
