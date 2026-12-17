// As contas puras do formulário de Atividade (8.4) sobre o schema do fixture
// (`src/api/mocks/editor-schema.json`, gravado pelo `api:sync`).
import editorSchema from '../../../api/mocks/editor-schema.json';
import {
  activityNode,
  activityProblems,
  badPlaceholders,
  cleanForSave,
  collectKeys,
  isVisible,
  itemNodeOf,
  jsonEqual,
  keyPrefix,
  keyRefOptions,
  lookup,
  placeholderPattern,
  pointerOf,
  pointerLabel,
  pointerSegments,
  propertiesOf,
  widgetOf,
  withProperty,
  type SchemaFiles,
} from '../schema';

const files = editorSchema.files as SchemaFiles;
const property = (type: string, name: string) =>
  propertiesOf(files, activityNode(files, type)).find((entry) => entry.name === name)!;

describe('schema do editor (8.4)', () => {
  it('resolve $ref entre arquivos e dentro do arquivo', () => {
    expect(lookup(files, 'activities/choice.schema.json', '../text.schema.json').file).toBe('text.schema.json');
    expect(lookup(files, 'activities/choice.schema.json', '#/$defs/item').schema.type).toBe('object');
    expect(lookup(files, 'activities/free.schema.json', 'gaps.schema.json#/$defs/item').file).toBe(
      'activities/gaps.schema.json',
    );
    expect(() => lookup(files, 'activities/choice.schema.json', '#/$defs/nope')).toThrow();
  });

  it('a anotação da propriedade vence a do alvo; o texto do conteúdo é contentText, e textarea vence', () => {
    const title = property('choice', 'title');
    expect(title.node.text).toBe(true);
    expect(title.node.annotation.label).toBe('Título');
    expect(widgetOf(title.node)).toBe('contentText');
    expect(widgetOf(property('choice', 'items').node)).toBe('list');
    expect(widgetOf(property('choice', 'xp').node)).toBe('integer');
    expect(widgetOf(property('choice', 'variant').node)).toBe('enum');
    expect(widgetOf(property('choice', 'activityKey').node)).toBe('hidden');
    expect(widgetOf(property('gaps', 'profile').node)).toBe('boolean');
    expect(widgetOf(property('free', 'extraHelp').node)).toBe('object');
    expect(widgetOf(property('dialogue', 'title').node)).toBe('contentText');
    const item = itemNodeOf(files, property('choice', 'items').node);
    const justification = propertiesOf(files, item).find((entry) => entry.name === 'justification')!;
    expect(widgetOf(justification.node)).toBe('textarea');
    expect(justification.node.text).toBe(true);
    // O itemWidget da lista vira o widget do item.
    expect(widgetOf(itemNodeOf(files, property('gaps', 'lines').node))).toBe('textarea');
  });

  it('as propriedades saem na ordem da anotação', () => {
    expect(propertiesOf(files, activityNode(files, 'choice')).map((entry) => entry.name)).toEqual([
      'activityKey',
      'type',
      'variant',
      'title',
      'prompt',
      'items',
      'xp',
    ]);
  });

  it('visibleWhen: irmão (mode) e objeto acima (../variant), com o primeiro valor do enum quando ausente', () => {
    const gaps = activityNode(files, 'gaps');
    const bank = property('gaps', 'bank').node;
    expect(isVisible(files, bank, [{ node: gaps, value: { mode: 'bank' } }])).toBe(true);
    expect(isVisible(files, bank, [{ node: gaps, value: { mode: 'typed' } }])).toBe(false);
    expect(isVisible(files, bank, [{ node: gaps, value: {} }])).toBe(true);
    const choice = activityNode(files, 'choice');
    const item = itemNodeOf(files, property('choice', 'items').node);
    const personalized = propertiesOf(files, item).find((entry) => entry.name === 'personalized')!.node;
    const inside = (variant?: string) => [
      { node: choice, value: variant ? { variant } : {} },
      { node: item, value: {} },
    ];
    expect(isVisible(files, personalized, inside())).toBe(true);
    expect(isVisible(files, personalized, inside('qa'))).toBe(true);
    expect(isVisible(files, personalized, inside('truefalse'))).toBe(false);
  });

  it('keyRef: as chaves e o texto da lista apontada (options no item, ../responses no Associar)', () => {
    const choiceItem = itemNodeOf(files, property('choice', 'items').node);
    const correct = propertiesOf(files, choiceItem).find((entry) => entry.name === 'correctOptionKey')!.node;
    const value = { options: [{ optionKey: 'a', text: 'Alpha' }, { optionKey: 'b' }, { text: 'sem chave' }] };
    expect(keyRefOptions(files, correct, [{ node: choiceItem, value }])).toEqual([
      { key: 'a', text: 'Alpha' },
      { key: 'b', text: undefined },
    ]);
    const match = activityNode(files, 'match');
    const matchItem = itemNodeOf(files, property('match', 'items').node);
    const response = propertiesOf(files, matchItem).find((entry) => entry.name === 'correctResponseKey')!.node;
    const root = { responses: [{ responseKey: 'r1', text: 'Hi' }] };
    expect(
      keyRefOptions(files, response, [
        { node: match, value: root },
        { node: matchItem, value: {} },
      ]),
    ).toEqual([{ key: 'r1', text: 'Hi' }]);
  });

  it('cleanForSave tira o valor escondido em qualquer profundidade e mantém o resto', () => {
    const gaps = activityNode(files, 'gaps');
    expect(cleanForSave(files, gaps, { mode: 'typed', bank: [{ wordKey: 'a', text: 'a' }], extra: 1 })).toEqual({
      mode: 'typed',
      extra: 1,
    });
    const choice = activityNode(files, 'choice');
    expect(
      cleanForSave(files, choice, {
        variant: 'truefalse',
        items: [{ itemKey: 'i', personalized: [{ whenLikes: 'tea', correctOptionKey: 'x' }] }],
      }),
    ).toEqual({ variant: 'truefalse', items: [{ itemKey: 'i' }] });
  });

  it('collectKeys junta as chaves geradas; keyPrefix sai do nome da propriedade', () => {
    const choice = activityNode(files, 'choice');
    const keys = collectKeys(files, choice, {
      activityKey: 'not-generated',
      items: [{ itemKey: 'i1', options: [{ optionKey: 'o1' }, { optionKey: 'o2' }], correctOptionKey: 'o1' }],
    });
    expect([...keys].sort()).toEqual(['i1', 'o1', 'o2']);
    expect(keyPrefix('itemKey')).toBe('item');
    expect(keyPrefix('sentenceKey')).toBe('sentence');
    expect(keyPrefix('optionKey')).toBe('option');
  });

  it('placeholders fora da gramática do text.schema.json', () => {
    const pattern = placeholderPattern(files);
    expect(badPlaceholders('{name} from {country}, {avatar.hair} {likes.coffee}', pattern)).toEqual([]);
    expect(badPlaceholders('{foo} {avatar.nose} {foo} {}', pattern)).toEqual(['{foo}', '{avatar.nose}', '{}']);
  });

  it('pendências da Atividade: pelo arquivo do Estágio e a posição, ou pelo arquivo próprio', () => {
    const where = { stageKey: 'stage-1', index: 1, activityKey: 's1-greetings' };
    const problem = (file: string, pointer: string) => ({ file, pointer, message: 'm', rule: 'R' });
    expect(
      activityProblems(
        [
          problem('units/unit-1/stages/stage-1.json', '/activities/1/items/0/justification'),
          problem('units/unit-1/stages/stage-1.json', '/activities/1'),
          problem('units/unit-1/stages/stage-1.json', '/activities/10/title'),
          problem('units/unit-1/stages/stage-2.json', '/activities/1'),
          problem('units/unit-1/activities/s1-greetings.json', '/xp'),
          problem('units/unit-1/unit.json', '/stages'),
        ],
        where,
      ).map((entry) => entry.pointer),
    ).toEqual(['/items/0/justification', '', '/xp']);
  });

  it('ponteiros, withProperty e jsonEqual', () => {
    expect(pointerSegments('/a/b~1c/~0d')).toEqual(['a', 'b/c', '~d']);
    expect(pointerOf(['a', 'b/c', 0])).toBe('/a/b~1c/0');
    expect(withProperty({ a: 1, b: 2 }, 'a', '')).toEqual({ b: 2 });
    expect(withProperty({ a: 1 }, 'a', undefined)).toEqual({});
    expect(withProperty(undefined, 'a', 0)).toEqual({ a: 0 });
    expect(jsonEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(jsonEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(jsonEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  });

  it('pointerLabel: o rótulo pt-BR do campo do ponteiro; sem campo, null', () => {
    const choice = activityNode(files, 'choice');
    expect(pointerLabel(files, choice, '/items/0/justification')).toBe('Itens 1 › Justificativa');
    expect(pointerLabel(files, choice, '/title/she')).toBe('Título (she)');
    expect(pointerLabel(files, choice, '')).toBeNull();
    expect(pointerLabel(files, choice, '/nope')).toBeNull();
  });

  it('cleanForSave: as formas de pronome vazias saem; o inteiro apagado sai da lista, o texto guarda a posição', () => {
    const choice = activityNode(files, 'choice');
    expect(cleanForSave(files, choice, { title: { he: '', she: '', they: '' }, xp: 1 })).toEqual({ xp: 1 });
    expect(cleanForSave(files, choice, { title: { he: 'a', she: '', they: '' } })).toEqual({
      title: { he: 'a', she: '', they: '' },
    });
    const gaps = activityNode(files, 'gaps');
    expect(cleanForSave(files, gaps, { lines: ['a', undefined, 'c'] })).toEqual({ lines: ['a', '', 'c'] });
  });
});
