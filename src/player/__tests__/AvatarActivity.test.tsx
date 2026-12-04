// Matriz da 3.2 (Avatar no App): o Avatar real dentro da moldura.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { MOCK_AVATAR } from '../../api/mocks/routes';
import { messageFor } from '../../api/errors';
import { STUDENT_QUERY_KEY, type StudentProfile } from '../../auth/student';
import * as sentry from '../../observability/sentry';
import { visitorStore } from '../../visitor/store';
import { clearVisitorCache } from '../../visitor/useVisitor';
import { PlayerFrame } from '../PlayerFrame';
import { PlayerSessionContext, VISITOR_SESSION } from '../playerSession';
import { registry, type ActivityResult, type ActivityView, type FooterAction, type SheetSpec } from '../registry';
import { avatarXml, DEFAULT_AVATAR_LABEL } from '../../ui';
import {
  AVATAR_PREVIEW_SIZE,
  AvatarActivity,
  BUILT_FROM_CHOICES,
  CONTINUE_LABEL,
  DONE_LABEL,
} from '../types/AvatarActivity';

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

jest.mock('../../observability/sentry', () => {
  const actual = jest.requireActual('../../observability/sentry');
  return { ...actual, captureError: jest.fn() };
});

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

type AvatarView = Extract<ActivityView, { type: 'avatar' }>;

const AVATAR: AvatarView = MOCK_AVATAR;

/** Só o cabelo, como a fixture mínima da API. */
const HAIR_ONLY: AvatarView = {
  activityKey: 's2-avatar',
  type: 'avatar',
  title: 'Build your avatar',
  features: [
    {
      field: 'hair',
      label: 'Hair · My hair is…',
      sentence: {
        he: 'His hair is {avatar.hair}.',
        she: 'Her hair is {avatar.hair}.',
        they: 'Their hair is {avatar.hair}.',
      },
      options: [{ value: 'short and black' }, { value: 'curly' }],
    },
  ],
  paragraph: { title: 'Describe yourself', text: 'My name is {name}. My hair is {avatar.hair}.' },
};

/** Com um cliente, o Avatar roda no modo Aluno, com o perfil no cache. */
let studentClient: QueryClient | null = null;

function Harness({ activity, advance }: { activity: ActivityView; advance: jest.Mock }) {
  const [footer, setFooter] = useState<FooterAction | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const frame = (
    <SafeAreaProvider initialMetrics={METRICS}>
      <PlayerFrame
        stageNumber={2}
        stageTitle="Who are you?"
        position={1}
        total={4}
        xp={0}
        online
        footer={footer}
        sheet={sheet}
        onClose={jest.fn()}
        contentKey={activity.activityKey}
      >
        <AvatarActivity
          activity={activity}
          versionId="v1"
          setFooter={setFooter}
          setSheet={setSheet}
          advance={advance}
        />
      </PlayerFrame>
    </SafeAreaProvider>
  );
  if (!studentClient) return frame;
  return (
    <QueryClientProvider client={studentClient}>
      <PlayerSessionContext.Provider value={{ ...VISITOR_SESSION, mode: 'student' }}>
        {frame}
      </PlayerSessionContext.Provider>
    </QueryClientProvider>
  );
}

async function open(activity: ActivityView = AVATAR) {
  const advance = jest.fn<void, [ActivityResult?]>();
  await render(<Harness activity={activity} advance={advance} />);
  // A leitura da loja é assíncrona.
  await act(async () => {});
  return { advance };
}

const done = () => screen.getByRole('button', { name: DONE_LABEL });
const chip = (field: string, value: string) => screen.getByTestId(`avatar-${field}-${value.replace(/ /g, '-')}`);
const selected = (field: string, value: string) => chip(field, value).props.accessibilityState?.selected === true;

async function chooseAll() {
  await fireEvent.press(chip('skinTone', 'light brown'));
  await fireEvent.press(chip('height', 'tall'));
  await fireEvent.press(chip('hair', 'curly'));
  await fireEvent.press(chip('eyes', 'green'));
}

const CHOSEN = { skinTone: 'light brown', height: 'tall', hair: 'curly', eyes: 'green' };

beforeEach(() => {
  global.__resetSqlite();
  clearVisitorCache();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  global.fetch = jest.fn() as jest.Mock;
  studentClient = null;
  (sentry.captureError as jest.Mock).mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Avatar: tela e escolhas', () => {
  it('está no registro', () => {
    expect(registry.avatar).toBe(AvatarActivity);
  });

  it('tag GAME TIME, título, uma linha de chips por feature com o rótulo; DONE desabilitado sem todas as escolhas', async () => {
    await open();
    expect(screen.getByTestId('mode-tag')).toHaveTextContent('GAME TIME');
    expect(screen.getByRole('header', { name: 'Build your avatar' })).toBeTruthy();
    for (const feature of AVATAR.features) {
      const row = screen.getByTestId(`avatar-feature-${feature.field}`);
      expect(within(row).getByText(feature.label as string)).toBeTruthy();
      expect(within(row).queryAllByRole('button')).toHaveLength(feature.options.length);
    }
    expect(done()).toBeDisabled();
    await fireEvent.press(chip('skinTone', 'light brown'));
    await fireEvent.press(chip('height', 'tall'));
    await fireEvent.press(chip('hair', 'curly'));
    expect(done()).toBeDisabled();
    await fireEvent.press(chip('eyes', 'green'));
    expect(done()).toBeEnabled();
  });

  it('cada chip diz a palavra e se está selecionado; escolha única por feature', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'short and black' })).toBeTruthy();
    expect(selected('hair', 'curly')).toBe(false);
    await fireEvent.press(chip('hair', 'curly'));
    expect(selected('hair', 'curly')).toBe(true);
    await fireEvent.press(chip('hair', 'short and black'));
    expect(selected('hair', 'curly')).toBe(false);
    expect(selected('hair', 'short and black')).toBe(true);
  });

  it('com a escolha, a frase da feature aparece logo abaixo, com a Variável em ouro', async () => {
    await open();
    expect(screen.queryByTestId('avatar-sentence-hair')).toBeNull();
    await fireEvent.press(chip('hair', 'short and black'));
    const sentence = screen.getByTestId('avatar-sentence-hair');
    expect(sentence).toHaveTextContent('My hair is short and black.');
    expect(within(sentence).getByTestId('student-var')).toHaveTextContent('short and black');
    expect(screen.queryByTestId('avatar-sentence-eyes')).toBeNull();
  });
});

describe('Avatar: prévia desenhada (3.12)', () => {
  const preview = () => screen.getByTestId('avatar-preview');
  const drawing = () => within(preview()).getByTestId('svg-xml', { includeHiddenElements: true }).props.xml as string;

  it('sem escolha: o avatar neutro de 120 dp logo após o título, com o rótulo Default avatar', async () => {
    await open();
    expect(preview()).toBe(screen.getByRole('image', { name: DEFAULT_AVATAR_LABEL }));
    expect(preview().props.style).toMatchObject({ width: AVATAR_PREVIEW_SIZE, height: AVATAR_PREVIEW_SIZE });
    expect(drawing()).toBe(avatarXml({}));
  });

  it('cada toque redesenha a prévia e troca o rótulo', async () => {
    await open();
    await fireEvent.press(chip('hair', 'curly'));
    expect(preview()).toBe(screen.getByRole('image', { name: 'Avatar: curly hair' }));
    expect(drawing()).toBe(avatarXml({ hair: 'curly' }));
    await fireEvent.press(chip('hair', 'short and black'));
    expect(drawing()).toBe(avatarXml({ hair: 'short and black' }));
    await fireEvent.press(chip('skinTone', 'light brown'));
    await fireEvent.press(chip('height', 'tall'));
    await fireEvent.press(chip('eyes', 'blue'));
    expect(preview()).toBe(
      screen.getByRole('image', { name: 'Avatar: short and black hair, blue eyes, light brown skin, tall' }),
    );
    expect(drawing()).toBe(
      avatarXml({ skinTone: 'light brown', height: 'tall', hair: 'short and black', eyes: 'blue' }),
    );
  });

  it('a prévia mostra a escolha salva (aparelho) e segue depois do DONE', async () => {
    await visitorStore.setVariable('avatar.hair', 'curly');
    await open();
    expect(screen.getByRole('image', { name: 'Avatar: curly hair' })).toBe(preview());
    await chooseAll();
    await fireEvent.press(done());
    await screen.findByTestId('avatar-paragraph');
    expect(drawing()).toBe(avatarXml(CHOSEN));
  });
});

describe('Avatar do Visitante', () => {
  it('DONE grava as Variáveis só no aparelho, sem rede, e mostra o cartão ouro; CONTINUE conclui com viewed', async () => {
    await visitorStore.setVariable('name', 'Ana');
    const { advance } = await open();
    await chooseAll();
    expect(screen.queryByTestId('avatar-paragraph')).toBeNull();
    await fireEvent.press(done());
    const card = await screen.findByTestId('avatar-paragraph');
    expect(within(card).getByRole('header', { name: 'Describe yourself' })).toBeTruthy();
    expect(card).toHaveTextContent(
      'My name is Ana. I am tall. My skin is light brown, my hair is curly and my eyes are green.',
      { exact: false },
    );
    // O nome e as quatro escolhas, em ouro.
    expect(within(card).getAllByTestId('student-var')).toHaveLength(5);
    expect(within(card).getByTestId('avatar-origin')).toHaveTextContent(BUILT_FROM_CHOICES);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(`Describe yourself. ${BUILT_FROM_CHOICES}`);
    expect(await visitorStore.variables()).toMatchObject({
      'avatar.skinTone': 'light brown',
      'avatar.height': 'tall',
      'avatar.hair': 'curly',
      'avatar.eyes': 'green',
    });
    // Os chips ficam travados depois do DONE.
    expect(chip('hair', 'short and black')).toBeDisabled();
    expect(advance).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE_LABEL }));
    expect(advance).toHaveBeenCalledWith({ outcome: 'viewed', xp: 0 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('pré-seleciona as escolhas do aparelho só quando o valor é uma opção da feature', async () => {
    await visitorStore.setVariable('avatar.hair', 'curly');
    await visitorStore.setVariable('avatar.eyes', 'purple');
    await open();
    expect(selected('hair', 'curly')).toBe(true);
    expect(AVATAR.features.find((f) => f.field === 'eyes')!.options.some((o) => selected('eyes', o.value))).toBe(false);
    expect(screen.getByTestId('avatar-sentence-hair')).toHaveTextContent('My hair is curly.');
    expect(screen.queryByTestId('avatar-sentence-eyes')).toBeNull();
  });
});

describe('Avatar do Aluno', () => {
  const PROFILE: StudentProfile = {
    email: 'ana@exemplo.test',
    name: 'Ana',
    country: null,
    pronounSet: 'SHE',
    emailConfirmed: true,
    emailConfirmationOverdue: false,
  };

  function asStudent(profile: StudentProfile = PROFILE) {
    process.env.EXPO_PUBLIC_API_URL = 'https://api.exemplo.test';
    studentClient = new QueryClient();
    studentClient.setQueryData(STUDENT_QUERY_KEY, profile);
  }

  const bodies = () =>
    (global.fetch as jest.Mock).mock.calls.map(([url, init]: [string, RequestInit]) => ({
      url: String(url),
      method: init.method,
      body: JSON.parse(String(init.body)),
    }));

  it('DONE faz o PUT com as quatro escolhas, atualiza o perfil em cache e mostra o parágrafo; nada vai ao aparelho', async () => {
    asStudent();
    (global.fetch as jest.Mock).mockResolvedValue(new Response(null, { status: 204 }));
    const { advance } = await open();
    await chooseAll();
    await fireEvent.press(done());
    const card = await screen.findByTestId('avatar-paragraph');
    expect(card).toHaveTextContent('My name is Ana.', { exact: false });
    expect(bodies()).toEqual([
      {
        url: 'https://api.exemplo.test/api/v1/students/me/avatar-choices',
        method: 'PUT',
        body: { versionId: 'v1', activityKey: AVATAR.activityKey, ...CHOSEN },
      },
    ]);
    expect(studentClient!.getQueryData<StudentProfile>(STUDENT_QUERY_KEY)?.avatar).toEqual(CHOSEN);
    expect(await visitorStore.variables()).not.toHaveProperty('avatar.hair');
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE_LABEL }));
    expect(advance).toHaveBeenCalledWith({ outcome: 'viewed', xp: 0 });
  });

  it('pré-seleciona da conta, nunca do aparelho (outro Visitante); a variante do pronome da conta vale', async () => {
    await visitorStore.setVariable('avatar.hair', 'short and black');
    asStudent({ ...PROFILE, avatar: { hair: 'curly' } });
    await open(HAIR_ONLY);
    expect(selected('hair', 'curly')).toBe(true);
    expect(selected('hair', 'short and black')).toBe(false);
    expect(screen.getByTestId('avatar-sentence-hair')).toHaveTextContent('Her hair is curly.');
    expect(done()).toBeEnabled();
  });

  it('conta sem avatar: nada pré-selecionado, mesmo com Variáveis no aparelho', async () => {
    await visitorStore.setVariable('avatar.hair', 'curly');
    asStudent();
    await open(HAIR_ONLY);
    expect(selected('hair', 'curly')).toBe(false);
    expect(done()).toBeDisabled();
  });

  it('PUT recusado: messageFor no rodapé, a tela fica sem o cartão, e o cache não muda', async () => {
    asStudent();
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(JSON.stringify({ code: 'VALIDATION_FAILED' }), {
        status: 400,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
    );
    const { advance } = await open();
    await chooseAll();
    await fireEvent.press(done());
    expect(await screen.findByText(messageFor('VALIDATION_FAILED'))).toBeTruthy();
    expect(screen.queryByTestId('avatar-paragraph')).toBeNull();
    expect(done()).toBeEnabled();
    expect(studentClient!.getQueryData<StudentProfile>(STUDENT_QUERY_KEY)?.avatar).toBeUndefined();
    expect(advance).not.toHaveBeenCalled();
    expect(sentry.captureError).not.toHaveBeenCalled();
    // Uma nova escolha tira a mensagem.
    await fireEvent.press(chip('hair', 'short and black'));
    expect(screen.queryByText(messageFor('VALIDATION_FAILED'))).toBeNull();
  });

  it('desmontado durante o PUT: sem mostrar o cartão nem avançar', async () => {
    asStudent();
    let answer!: (response: Response) => void;
    (global.fetch as jest.Mock).mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    const { advance } = await open();
    await chooseAll();
    await fireEvent.press(done());
    await act(async () => screen.unmount());
    await act(async () => answer(new Response(null, { status: 204 })));
    expect(advance).not.toHaveBeenCalled();
    await waitFor(() => expect(studentClient!.getQueryData<StudentProfile>(STUDENT_QUERY_KEY)?.avatar).toEqual(CHOSEN));
  });
});
