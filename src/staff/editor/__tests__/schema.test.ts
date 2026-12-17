// As contas puras do formulário de Atividade (8.4) sobre o schema do fixture
// (`src/api/mocks/editor-schema.json`, gravado pelo `api:sync`). Desde a 8.5, o
// `visibleWhen` de presença, o grupo exclusivo e a tolerância a anotação
// desconhecida.
import editorSchema from '../../../api/mocks/editor-schema.json';
import { captureWarning } from '../../../observability/sentry';
import {
  activityNode,
  activityProblems,
  badPlaceholders,
  cleanForSave,
  collectKeys,
  exclusiveGroups,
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
  presentShape,
  propertiesOf,
  widgetOf,
  withProperty,
  withShape,
  type SchemaFiles,
  type SchemaNode,
} from '../schema';
import { forgetAnnotationWarnings } from '../tolerance';

jest.mock('../../../observability/sentry', () => ({ captureError: jest.fn(), captureWarning: jest.fn() }));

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

  it('visibleWhen present (8.5): a assinatura da Leitura aparece com a chave paragraphs, inclusive lista vazia', () => {
    const reading = activityNode(files, 'reading');
    const signature = property('reading', 'signature').node;
    const at = (value: unknown) => isVisible(files, signature, [{ node: reading, value }]);
    expect(at({ paragraphs: ['a'] })).toBe(true);
    expect(at({ paragraphs: [] })).toBe(true);
    expect(at({ posters: [] })).toBe(false);
    expect(at({})).toBe(false);
    // Sem `paragraphs`, a assinatura sai do JSON ao salvar.
    expect(cleanForSave(files, reading, { title: 't', posters: [], signature: 'Alex' })).toEqual({
      title: 't',
      posters: [],
    });
  });

  it('exclusive (8.5): o grupo da raiz da Leitura, a forma presente e a troca que tira as outras listas e a assinatura', () => {
    const reading = activityNode(files, 'reading');
    expect(widgetOf(reading)).toBe('exclusiveGroup');
    const [group] = exclusiveGroups(files, reading);
    expect(group).toEqual(['paragraphs', 'posters', 'entries']);
    expect(exclusiveGroups(files, activityNode(files, 'choice'))).toEqual([]);
    expect(presentShape(group!, { posters: [] })).toBe('posters');
    expect(presentShape(group!, {})).toBeUndefined();
    const value = { title: 't', paragraphs: ['a'], signature: 'Alex', entries: [] };
    expect(withShape(files, reading, value, group!, 'posters')).toEqual({ title: 't' });
    expect(withShape(files, reading, value, group!, 'paragraphs')).toEqual({
      title: 't',
      paragraphs: ['a'],
      signature: 'Alex',
    });
  });

  it('tolerância (8.5): widget desconhecido cai na dedução e visibleWhen de outra forma vale visível, com um aviso só', () => {
    forgetAnnotationWarnings();
    (captureWarning as jest.Mock).mockClear();
    const xp = property('choice', 'xp').node;
    const future: SchemaNode = { ...xp, annotation: { ...xp.annotation, widget: 'futuro' } };
    expect(widgetOf(future)).toBe('integer');
    expect(widgetOf(future)).toBe('integer');
    const odd = { ...xp, annotation: { visibleWhen: { field: 'variant', equals: 'qa' } } } as unknown as SchemaNode;
    expect(isVisible(files, odd, [{ node: activityNode(files, 'choice'), value: {} }])).toBe(true);
    expect(isVisible(files, odd, [{ node: activityNode(files, 'choice'), value: {} }])).toBe(true);
    expect(captureWarning).toHaveBeenCalledTimes(2);
    expect(captureWarning).toHaveBeenNthCalledWith(1, expect.stringContaining('o campo usou a dedução'));
    expect(captureWarning).toHaveBeenNthCalledWith(2, expect.stringContaining('o campo foi mostrado'));
    // Os 4 widgets novos do registro da API são conhecidos.
    for (const name of ['variableName', 'swipeItemRef', 'emoji', 'exclusiveGroup']) {
      expect(widgetOf({ ...xp, annotation: { widget: name } })).toBe(name);
    }
    expect(captureWarning).toHaveBeenCalledTimes(2);
    // `widget` que nem é texto também cai na dedução, com aviso.
    expect(widgetOf({ ...xp, annotation: { widget: 3 } } as unknown as SchemaNode)).toBe('integer');
    expect(captureWarning).toHaveBeenCalledTimes(3);
  });

  it('exclusive malformado (8.5): a parte inválida e a propriedade já de outro grupo são ignoradas, com aviso', () => {
    forgetAnnotationWarnings();
    (captureWarning as jest.Mock).mockClear();
    const reading = activityNode(files, 'reading');
    const withGroups = (exclusive: unknown) =>
      exclusiveGroups(files, { ...reading, annotation: { ...reading.annotation, exclusive } } as SchemaNode);
    expect(
      withGroups([
        ['paragraphs', 'posters'],
        ['posters', 'entries', 'title'],
      ]),
    ).toEqual([
      ['paragraphs', 'posters'],
      ['entries', 'title'],
    ]);
    expect(withGroups('paragraphs')).toEqual([]);
    expect(withGroups([['paragraphs', 'nope']])).toEqual([]);
    expect(captureWarning).toHaveBeenCalledTimes(3);
    expect(captureWarning).toHaveBeenLastCalledWith(expect.stringContaining('exclusive malformado'));
  });

  it('withShape (8.5): tira também o campo cuja condição `in` olhava a lista tirada', () => {
    const reading = activityNode(files, 'reading');
    const title = property('reading', 'title').node;
    const dependent = {
      ...reading,
      schema: {
        ...reading.schema,
        properties: {
          ...(reading.schema.properties as object),
          note: {
            type: 'string',
            'x-fluveny-editor': { label: 'Nota', order: 9, visibleWhen: { field: 'posters', in: ['x'] } },
          },
        },
      },
    } as SchemaNode;
    expect(title.text).toBe(true);
    const [group] = exclusiveGroups(files, dependent);
    expect(withShape(files, dependent, { posters: [], note: 'n', title: 't' }, group!, 'entries')).toEqual({
      title: 't',
    });
  });
});
