// Matriz da 3.6: a escolha da frase da Fala, a mesma regra do `SpeechTargets.java` da API.
import { chooseSpeechTarget, type SpeechSentences } from '../speechTarget';

const RECEPTIONIST: SpeechSentences = {
  target: "Hello! I'm a new student.",
  personalized: [{ target: 'Hello! My hair is {avatar.hair}.' }],
};

const COFFEE_SHOP: SpeechSentences = {
  target: 'A coffee, please.',
  personalized: [
    { whenLikes: 'tea', target: 'Tea, please.' },
    { whenLikes: 'coffee', target: 'Coffee, please.' },
  ],
};

describe('frase da Fala com escolhas (3.6)', () => {
  it('recepcionista com o avatar: a personalizada, marcada como personalizada', () => {
    expect(chooseSpeechTarget(RECEPTIONIST, { 'avatar.hair': 'curly' }, 'they')).toEqual({
      text: 'Hello! My hair is {avatar.hair}.',
      personalized: true,
    });
  });

  it('sem a Variável do avatar: a reserva, sem origem', () => {
    expect(chooseSpeechTarget(RECEPTIONIST, { name: 'Ana', 'avatar.eyes': 'green' }, 'they')).toEqual({
      text: RECEPTIONIST.target,
      personalized: false,
    });
  });

  it('cafeteria: tea dislike e coffee like escolhem "Coffee, please."', () => {
    const vars = { 'likes.tea': 'dislike', 'likes.coffee': 'like' };
    expect(chooseSpeechTarget(COFFEE_SHOP, vars, 'they').text).toBe('Coffee, please.');
  });

  it('cafeteria: a primeira que se aplica vence (tea like antes de coffee like)', () => {
    const vars = { 'likes.tea': 'like', 'likes.coffee': 'like' };
    expect(chooseSpeechTarget(COFFEE_SHOP, vars, 'they').text).toBe('Tea, please.');
  });

  it('cafeteria sem gostar de nenhum: a reserva', () => {
    const vars = { 'likes.tea': 'dislike', 'likes.coffee': 'dislike' };
    expect(chooseSpeechTarget(COFFEE_SHOP, vars, 'they')).toEqual({ text: COFFEE_SHOP.target, personalized: false });
  });

  it('Visitante sem Variáveis: a reserva; entrada sem escolha nem whenLikes sempre se aplica', () => {
    expect(chooseSpeechTarget(RECEPTIONIST, {}, null).personalized).toBe(false);
    expect(chooseSpeechTarget(COFFEE_SHOP, undefined, undefined).personalized).toBe(false);
    const plain = { target: 'Hi.', personalized: [{ target: 'Hi, {name}!' }] };
    expect(chooseSpeechTarget(plain, {}, 'they')).toEqual({ text: 'Hi, {name}!', personalized: true });
  });

  it('{likes.*} no texto precisa de valor (like ou dislike)', () => {
    const likes = { target: 'Hi.', personalized: [{ target: 'Cake? I {likes.cake} it.' }] };
    expect(chooseSpeechTarget(likes, { 'likes.cake': 'dislike' }, 'they').personalized).toBe(true);
    expect(chooseSpeechTarget(likes, { 'likes.tea': 'like' }, 'they').personalized).toBe(false);
  });

  it('pronome: só os placeholders da variante do Aluno contam', () => {
    const byPronoun: SpeechSentences = {
      target: 'Hello.',
      personalized: [
        {
          target: {
            he: 'He has {avatar.hair} hair.',
            she: 'She is {avatar.height}.',
            they: 'They are here.',
          },
        },
      ],
    };
    const vars = { 'avatar.hair': 'curly' };
    expect(chooseSpeechTarget(byPronoun, vars, 'he').personalized).toBe(true);
    expect(chooseSpeechTarget(byPronoun, vars, 'she').personalized).toBe(false);
    expect(chooseSpeechTarget(byPronoun, {}, 'they').personalized).toBe(true);
  });
});
