import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { badgeLabel } from '../../badges/badges';
import { UNIT_ALSO_EARNED, UNIT_DONE_CONTINUE, UNIT_DONE_FALLBACK_TITLE, UnitDone } from '../UnitDone';
import type { StudentUnitSummary } from '../studentProgress';

const BADGE = {
  badgeKey: 'campus-explorer',
  unitKey: 'unit-1',
  name: 'Campus Explorer',
  mediaKey: 'badge-campus-explorer',
  criteria: 'Finish every stage of Unit 1.',
  earnedAt: '2026-12-03T12:00:00Z',
};

const SUMMARY: StudentUnitSummary = {
  unitKey: 'unit-1',
  versionId: 'sha256:1',
  completedAt: '2026-12-03T12:00:00Z',
  xpAwarded: 120,
  skippedCount: 2,
  studyTimeMs: 25 * 60_000,
  badge: BADGE,
  media: {},
};

const SHARP_MIND = {
  badgeKey: 'sharp-mind',
  unitKey: 'unit-1',
  name: 'Sharp Mind',
  mediaKey: 'badge-sharp-mind',
  criteria: 'Get 10 activities right on the first try.',
  media: {},
};

async function show(
  summary: StudentUnitSummary = SUMMARY,
  onContinue = jest.fn(),
  alsoEarned: Parameters<typeof UnitDone>[0]['alsoEarned'] = undefined,
) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 800 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <UnitDone summary={summary} name="Ana" onContinue={onContinue} alsoEarned={alsoEarned} />
    </SafeAreaProvider>,
  );
  await act(async () => {});
  return onContinue;
}

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('UnitDone (3.9)', () => {
  it('com animações: o Badge gira em laço e o confete cai', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    // O laço não termina: o teste confere que ele começa e para ao sair, sem rodar quadros.
    const loop = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
    jest.spyOn(Animated, 'loop').mockReturnValue(loop);
    await show();
    expect(screen.getByTestId('unit-done-badge-spinning')).toBeTruthy();
    expect(loop.start).toHaveBeenCalled();
    expect(screen.getByTestId('confetti', { includeHiddenElements: true })).toBeTruthy();
  });

  it('"remover animações": o Badge parado, sem laço e sem confete', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const looped = jest.spyOn(Animated, 'loop');
    await show();
    expect(screen.getByTestId('unit-done-badge-still')).toBeTruthy();
    expect(looped).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confetti', { includeHiddenElements: true })).toBeNull();
  });

  it('stats sem média: "–" e o rótulo sem resultado; plural das puladas; CONTINUE chama onContinue', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const onContinue = await show();
    expect(screen.getByLabelText('120 XP')).toBeTruthy();
    expect(screen.getByLabelText('Average result: no result yet')).toBeTruthy();
    expect(screen.getByLabelText('2 activities skipped')).toBeTruthy();
    expect(screen.getByLabelText('Study time: 25 minutes')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: UNIT_DONE_CONTINUE }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('sem Badge na resposta (a gravação falhou): o título de reserva, sem imagem', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { badge: _badge, ...without } = SUMMARY;
    await show(without);
    expect(screen.getByRole('header', { name: UNIT_DONE_FALLBACK_TITLE })).toBeTruthy();
    expect(screen.queryByRole('image')).toBeNull();
  });

  it('3.16: os outros Badges do último Estágio na linha "You also earned", sem repetir o da Unidade', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { earnedAt: _earnedAt, ...rest } = BADGE;
    const unitBadge = { ...rest, media: {} };
    await show(SUMMARY, jest.fn(), [unitBadge, SHARP_MIND]);
    expect(screen.getByText(UNIT_ALSO_EARNED)).toBeTruthy();
    expect(screen.getByRole('image', { name: badgeLabel(SHARP_MIND) }).props.testID).toBe('unit-done-also-sharp-mind');
    expect(screen.queryByTestId('unit-done-also-campus-explorer')).toBeNull();
  });

  it('3.16: só o Badge da Unidade no Estágio: sem a linha "You also earned"', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { earnedAt: _earnedAt, ...rest } = BADGE;
    const unitBadge = { ...rest, media: {} };
    await show(SUMMARY, jest.fn(), [unitBadge]);
    expect(screen.queryByTestId('unit-done-also')).toBeNull();
  });

  it('3.16: sem o Badge da Unidade na resposta, sem a linha "You also earned" (não se sabe qual é o do UNIT_COMPLETED)', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { earnedAt: _earnedAt, ...rest } = BADGE;
    const unitBadge = { ...rest, media: {} };
    const { badge: _badge, ...without } = SUMMARY;
    await show(without, jest.fn(), [unitBadge, SHARP_MIND]);
    expect(screen.queryByTestId('unit-done-also')).toBeNull();
    expect(screen.queryByText(UNIT_ALSO_EARNED)).toBeNull();
  });
});
