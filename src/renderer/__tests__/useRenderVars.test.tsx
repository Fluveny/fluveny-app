import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';

import { STUDENT_QUERY_KEY } from '../../auth/student';

import type { VisitorStore } from '../../visitor/types';
import { RenderedText } from '../RenderedText';
import { toRenderContext, useRenderVars, withStudent } from '../useRenderVars';

/** Loja falsa: `pending` deixa as leituras sem resposta. */
function fakeStore(variables: Record<string, string>) {
  let pending = false;
  const answer = <T,>(value: T) => (pending ? new Promise<T>(() => {}) : Promise.resolve(value));
  const store: VisitorStore = {
    deviceId: () => answer('device'),
    getVariable: async (key) => variables[key] ?? null,
    setVariable: async () => {},
    variables: () => answer(variables),
    progress: () => answer([]),
    recordProgress: async () => {},
    recordReceipt: async () => {},
    receipts: () => answer([]),
    seen: async () => false,
    markSeen: async () => {},
    clear: async () => {},
    subscribe: () => () => {},
  };
  return { store, stall: () => (pending = true) };
}

function Title({ store }: { store: VisitorStore }) {
  const { vars, pronoun } = useRenderVars(store);
  return <RenderedText text="Hi, {name}!" vars={vars} pronoun={pronoun} />;
}

describe('useRenderVars()', () => {
  it('uma segunda montagem já começa com o nome lido antes, sem passar por {name}', async () => {
    const { store, stall } = fakeStore({ name: 'Ana', pronoun: 'she' });
    const first = await render(<Title store={store} />);
    await act(async () => {});
    expect(screen.getByText('Hi, Ana!')).toBeTruthy();
    await first.unmount();

    stall(); // a nova leitura não responde: só o último estado lido pode dar o nome
    await render(<Title store={store} />);
    expect(screen.getByText('Hi, Ana!')).toBeTruthy();
    expect(screen.queryByText('Hi, {name}!')).toBeNull();
  });
});

describe('useRenderVars() com o Aluno da sessão (2.1)', () => {
  function Sentence({ store }: { store: VisitorStore }) {
    const { vars, pronoun } = useRenderVars(store);
    return (
      <RenderedText
        text={{ he: '{name}: he is here.', she: '{name}: she is here.', they: '{name}: they are here.' }}
        vars={vars}
        pronoun={pronoun}
      />
    );
  }

  it('o nome e o pronome da conta vencem os do aparelho; sem pronome na conta, they', async () => {
    const { store } = fakeStore({ name: 'Zé', pronoun: 'he', country: 'BR' });
    // Sem gc: o timer de coleta seguraria o jest aberto.
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    client.setQueryData(STUDENT_QUERY_KEY, { email: 'ana@exemplo.test', name: 'Ana', pronounSet: 'SHE' });
    await render(
      <QueryClientProvider client={client}>
        <Sentence store={store} />
      </QueryClientProvider>,
    );
    await act(async () => {});
    expect(screen.getByText('Ana: she is here.')).toBeTruthy();

    await act(async () => client.setQueryData(STUDENT_QUERY_KEY, { email: 'ana@exemplo.test', pronounSet: null }));
    expect(screen.getByText('Zé: they are here.')).toBeTruthy();

    await act(async () => client.setQueryData(STUDENT_QUERY_KEY, null));
    expect(screen.getByText('Zé: he is here.')).toBeTruthy();
    client.clear();
  });
});

describe('withStudent() e o avatar (3.2)', () => {
  const STUDENT = {
    email: 'ana@exemplo.test',
    name: 'Ana',
    pronounSet: null,
    emailConfirmed: true,
    emailConfirmationOverdue: false,
  } as const;

  it('com o Aluno, as avatar.* vêm só da conta; as do aparelho são descartadas', () => {
    const device = toRenderContext({
      name: 'Zé',
      'avatar.hair': 'curly',
      'avatar.eyes': 'blue',
      'likes.food': 'pizza',
    });
    const { vars } = withStudent(device, { ...STUDENT, avatar: { hair: 'short and black', skinTone: 'light brown' } });
    expect(vars).toEqual({
      name: 'Ana',
      'avatar.hair': 'short and black',
      'avatar.skinTone': 'light brown',
    });
  });

  it('conta sem avatar: nenhuma avatar.*, nem as do aparelho', () => {
    const device = toRenderContext({ 'avatar.hair': 'curly' });
    expect(withStudent(device, STUDENT).vars).not.toHaveProperty('avatar.hair');
  });

  it('sem Aluno, as avatar.* do aparelho ficam (Visitante)', () => {
    const device = toRenderContext({ 'avatar.hair': 'curly' });
    expect(withStudent(device, null).vars).toEqual({ 'avatar.hair': 'curly' });
  });

  it('{avatar.hair} do Aluno aparece em ouro', async () => {
    const { store } = fakeStore({ 'avatar.hair': 'blue' });
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    client.setQueryData(STUDENT_QUERY_KEY, { ...STUDENT, avatar: { hair: 'curly' } });
    function Hair() {
      const { vars, pronoun } = useRenderVars(store);
      return <RenderedText text="My hair is {avatar.hair}." vars={vars} pronoun={pronoun} />;
    }
    await render(
      <QueryClientProvider client={client}>
        <Hair />
      </QueryClientProvider>,
    );
    await act(async () => {});
    expect(screen.getByTestId('student-var')).toHaveTextContent('curly');
    await act(async () => client.clear());
  });
});

describe('withStudent() e os gostos do Swipe (3.4)', () => {
  const STUDENT = {
    email: 'ana@exemplo.test',
    name: 'Ana',
    pronounSet: null,
    emailConfirmed: true,
    emailConfirmationOverdue: false,
  } as const;

  it('com o Aluno, as likes.* vêm só da conta; as do aparelho são descartadas', () => {
    const device = toRenderContext({ 'likes.coffee': 'dislike', 'likes.tea': 'like', country: 'Brazil' });
    const { vars } = withStudent(device, { ...STUDENT, likes: { coffee: 'like', orangeJuice: 'dislike' } });
    expect(vars).toEqual({ name: 'Ana', country: 'Brazil', 'likes.coffee': 'like', 'likes.orangeJuice': 'dislike' });
  });

  it('conta sem likes: nenhuma likes.*, nem as do aparelho', () => {
    const device = toRenderContext({ 'likes.coffee': 'like' });
    expect(withStudent(device, STUDENT).vars).not.toHaveProperty('likes.coffee');
  });

  it('sem Aluno, as likes.* do aparelho ficam (Visitante)', () => {
    const device = toRenderContext({ 'likes.coffee': 'dislike' });
    expect(withStudent(device, null).vars).toEqual({ 'likes.coffee': 'dislike' });
  });

  it('{likes.coffee} do Aluno que marcou coffee aparece como like', async () => {
    const { store } = fakeStore({ 'likes.coffee': 'dislike' });
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    client.setQueryData(STUDENT_QUERY_KEY, { ...STUDENT, likes: { coffee: 'like' } });
    function Coffee() {
      const { vars, pronoun } = useRenderVars(store);
      return <RenderedText text="You {likes.coffee} coffee." vars={vars} pronoun={pronoun} />;
    }
    await render(
      <QueryClientProvider client={client}>
        <Coffee />
      </QueryClientProvider>,
    );
    await act(async () => {});
    expect(screen.getByTestId('student-var')).toHaveTextContent(/^like$/);
    await act(async () => client.clear());
  });
});
