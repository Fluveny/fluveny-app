// Matriz da 3.3 (Leitura no App): a Leitura real dentro da moldura, com as Expressões Úteis.
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { MOCK_READING_DIARY, MOCK_READING_DICTIONARY, MOCK_READING_POSTERS } from '../../api/mocks/routes';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../../auth/student';
import { ExpressionsProvider, type UsefulExpression } from '../../renderer';
import { DICTIONARY_EYEBROW, EXPRESSION_CLOSE_LABEL, EXPRESSION_EYEBROW } from '../../ui';
import { color } from '../../ui/tokens';
import { visitorStore } from '../../visitor/store';
import { clearVisitorCache } from '../../visitor/useVisitor';
import { PlayerFrame } from '../PlayerFrame';
import { registry, resolveActivity, type ActivityResult, type ActivityView, type FooterAction } from '../registry';
import { cardLine, CONTINUE_LABEL, NEXT_CARD_LABEL, ReadingActivity } from '../types/ReadingActivity';

jest.mock('../../observability/sentry', () => {
  const actual = jest.requireActual('../../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

type ReadingView = Extract<ActivityView, { type: 'reading' }>;

const EXPRESSIONS: UsefulExpression[] = [
  {
    expressionKey: 'nice-to-meet-you',
    term: 'Nice to meet you',
    meaning: 'Used when you meet someone for the first time.',
    examples: ['Nice to meet you too!'],
  },
];

/** Com um cliente, o perfil do Aluno fica no cache (nome e pronome da conta). */
let studentClient: QueryClient | null = null;

function Harness({ activity, advance }: { activity: ActivityView; advance: jest.Mock }) {
  const [footer, setFooter] = useState<FooterAction | null>(null);
  const frame = (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ExpressionsProvider expressions={EXPRESSIONS}>
        <PlayerFrame
          stageNumber={2}
          stageTitle="Who are you?"
          position={1}
          total={4}
          xp={0}
          online
          footer={footer}
          onClose={jest.fn()}
          contentKey={activity.activityKey}
        >
          <ReadingActivity
            activity={activity}
            versionId="v1"
            setFooter={setFooter}
            setSheet={jest.fn()}
            advance={advance}
          />
        </PlayerFrame>
      </ExpressionsProvider>
    </SafeAreaProvider>
  );
  return studentClient ? <QueryClientProvider client={studentClient}>{frame}</QueryClientProvider> : frame;
}

async function open(activity: ActivityView) {
  const advance = jest.fn<void, [ActivityResult?]>();
  await render(<Harness activity={activity} advance={advance} />);
  // A leitura da loja é assíncrona.
  await act(async () => {});
  return { advance };
}

const footerButton = (label: string) => screen.getByRole('button', { name: label });
const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style as Record<string, unknown>) ?? {});

let announce: jest.SpyInstance;
beforeEach(() => {
  global.__resetSqlite();
  clearVisitorCache();
  studentClient = null;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('Leitura (3.3)', () => {
  it('o registro liga `reading` ao componente', () => {
    expect(registry.reading).toBe(ReadingActivity);
    expect(resolveActivity('reading')).toBe(ReadingActivity);
  });

  it('diário do Visitante: READING TIME, texto em paper, Variáveis em ouro, "— Alex" e CONTINUE conclui com viewed', async () => {
    await visitorStore.setVariable('name', 'Ana');
    await visitorStore.setVariable('country', 'Brazil');
    const { advance } = await open(MOCK_READING_DIARY);
    expect(screen.getByTestId('mode-tag')).toHaveTextContent('READING TIME');
    expect(screen.getByRole('header', { name: "Alex's Diary" })).toBeTruthy();
    const paper = screen.getByTestId('reading-paper');
    expect(flat(paper.props.style)).toMatchObject({
      backgroundColor: color.paper,
      borderColor: color.paperLine,
      borderWidth: 2,
    });
    const second = within(paper).getByTestId('reading-paragraph-2');
    // Sem pronome, o Visitante lê a variante `they`.
    expect(second).toHaveTextContent('I met my roommate, Ana. They are from Brazil. Nice to meet you!');
    expect(
      within(second)
        .getAllByTestId('student-var')
        .map((node) => node.props.children),
    ).toEqual(['Ana', 'Brazil']);
    const signature = screen.getByTestId('reading-signature');
    expect(signature).toHaveTextContent('— Alex');
    expect(flat(signature.props.style)).toMatchObject({ color: color.red, textAlign: 'right', fontWeight: '900' });
    expect(screen.queryByTestId('reading-dots')).toBeNull();
    await fireEvent.press(footerButton(CONTINUE_LABEL));
    expect(advance).toHaveBeenCalledWith({ outcome: 'viewed', xp: 0 });
  });

  it('diário do Aluno: o nome e o pronome da conta', async () => {
    const profile: StudentProfile = {
      email: 'bia@exemplo.test',
      name: 'Bia',
      country: 'Canada',
      pronounSet: 'SHE',
      emailConfirmed: true,
      emailConfirmationOverdue: false,
    };
    studentClient = new QueryClient();
    studentClient.setQueryData(STUDENT_QUERY_KEY, profile);
    await open(MOCK_READING_DIARY);
    expect(screen.getByTestId('reading-paragraph-2')).toHaveTextContent(
      'I met my roommate, Bia. She is from Canada. Nice to meet you!',
    );
  });

  it('expressão no texto: o toque abre a folha de dicionário e GOT IT fecha sem mudar a Atividade', async () => {
    const { advance } = await open(MOCK_READING_DIARY);
    await fireEvent.press(screen.getByTestId('expression-nice-to-meet-you'));
    expect(screen.getByTestId('expression-sheet')).toBeTruthy();
    expect(screen.getByText(EXPRESSION_EYEBROW)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: EXPRESSION_CLOSE_LABEL }));
    expect(screen.queryByTestId('expression-sheet')).toBeNull();
    expect(screen.getByTestId('reading-paper')).toBeTruthy();
    expect(advance).not.toHaveBeenCalled();
  });

  it('cartazes: um por vez, a imagem diz o alt, os pontos dizem "Card n of m"; NEXT CARD ×2 e CONTINUE no 3º', async () => {
    const posters = MOCK_READING_POSTERS.posters!;
    const { advance } = await open(MOCK_READING_POSTERS);
    const dots = within(screen.getByTestId('reading-dots')).getAllByRole('button');
    expect(dots.map((dot) => dot.props.accessibilityLabel)).toEqual(['Card 1 of 3', 'Card 2 of 3', 'Card 3 of 3']);
    expect(dots[0]!.props.accessibilityState).toMatchObject({ selected: true });
    // Os ainda não vistos não respondem.
    expect(dots[1]!.props.accessibilityState).toMatchObject({ disabled: true });

    const first = screen.getByTestId(`reading-poster-${posters[0]!.posterKey}`);
    expect(within(first).getByRole('image').props.accessibilityLabel).toBe(posters[0]!.alt);
    expect(within(first).getByRole('header', { name: 'Sam' })).toBeTruthy();
    expect(within(first).getByTestId('reading-attribution')).toHaveTextContent(posters[0]!.attribution!);
    expect(screen.getByTestId('reading-position')).toHaveTextContent(cardLine(1, 3));
    expect(screen.queryByTestId(`reading-poster-${posters[1]!.posterKey}`)).toBeNull();
    // A entrada não anuncia o cartaz.
    expect(announce).not.toHaveBeenCalledWith(expect.stringMatching(/^Card /));

    await fireEvent.press(footerButton(NEXT_CARD_LABEL));
    // Chave fora do registro do App: o alt em texto, sem quebrar; sem atribuição, sem a linha.
    const second = screen.getByTestId(`reading-poster-${posters[1]!.posterKey}`);
    expect(within(second).getByText(posters[1]!.alt as string)).toBeTruthy();
    expect(within(second).queryByTestId('reading-attribution')).toBeNull();
    expect(announce).toHaveBeenLastCalledWith('Card 2 of 3');

    // O ponto já visto volta ao cartaz.
    await fireEvent.press(screen.getByTestId('reading-dot-1'));
    expect(screen.getByTestId(`reading-poster-${posters[0]!.posterKey}`)).toBeTruthy();
    expect(footerButton(NEXT_CARD_LABEL)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reading-dot-2'));

    await fireEvent.press(footerButton(NEXT_CARD_LABEL));
    expect(screen.getByTestId('reading-position')).toHaveTextContent(cardLine(3, 3));
    expect(screen.queryByRole('button', { name: NEXT_CARD_LABEL })).toBeNull();
    expect(advance).not.toHaveBeenCalled();
    await fireEvent.press(footerButton(CONTINUE_LABEL));
    expect(advance).toHaveBeenCalledWith({ outcome: 'viewed', xp: 0 });
  });

  it('dicionário: cada verbete com o eyebrow DICTIONARY, termo, significado e exemplos; CONTINUE conclui', async () => {
    await visitorStore.setVariable('name', 'Ana');
    const { advance } = await open(MOCK_READING_DICTIONARY);
    for (const entry of MOCK_READING_DICTIONARY.entries!) {
      const card = screen.getByTestId(`reading-entry-${entry.entryKey}`);
      expect(within(card).getByText(DICTIONARY_EYEBROW)).toBeTruthy();
      expect(within(card).queryByText(EXPRESSION_EYEBROW)).toBeNull();
      expect(within(card).getByRole('header', { name: entry.term as string })).toBeTruthy();
      expect(within(card).getByText(entry.meaning as string)).toBeTruthy();
    }
    expect(screen.getByText('Ana, is your teacher nice?')).toBeTruthy();
    await fireEvent.press(footerButton(CONTINUE_LABEL));
    expect(advance).toHaveBeenCalledWith({ outcome: 'viewed', xp: 0 });
  });

  it('alt malformado (sem a variante they): a imagem do cartaz diz o nome, nunca um rótulo vazio', async () => {
    const [first] = MOCK_READING_POSTERS.posters!;
    const broken = {
      ...MOCK_READING_POSTERS,
      posters: [{ ...first!, alt: { he: 'A man.', she: 'A woman.' } }],
    } as unknown as ReadingView;
    await open(broken);
    expect(screen.getByRole('image').props.accessibilityLabel).toBe('Sam');
  });

  it('conteúdo sem nenhuma forma: só o título e CONTINUE, sem quebrar', async () => {
    const bare = { activityKey: 'bare', type: 'reading', title: 'Empty' } as ReadingView;
    const { advance } = await open(bare);
    expect(screen.queryByTestId('reading-paper')).toBeNull();
    await fireEvent.press(footerButton(CONTINUE_LABEL));
    expect(advance).toHaveBeenCalledWith({ outcome: 'viewed', xp: 0 });
  });
});
