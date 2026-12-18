const api = require('../lib/api.cjs');
const budget = require('../lib/budget.cjs');
const { frontmatter } = require('../lib/design.cjs');

describe('design-sync: frontmatter()', () => {
  it('extrai o YAML entre os ---', () => {
    expect(frontmatter('---\na: 1\nb: x\n---\n# Título\n')).toBe('a: 1\nb: x\n');
  });

  it('aceita CRLF e o --- final no fim do arquivo', () => {
    expect(frontmatter('---\r\na: 1\r\n---\r\n')).toBe('a: 1\n');
    expect(frontmatter('---\na: 1\n---')).toBe('a: 1\n');
  });

  it('sem frontmatter, falha', () => {
    expect(() => frontmatter('# Só título\n')).toThrow('frontmatter');
  });
});

describe('api: shaOnMain()', () => {
  const full = 'a'.repeat(40);
  const compare = (status) =>
    jest.fn().mockResolvedValue({ ok: true, json: async () => ({ status, base_commit: { sha: full } }) });

  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it.each(['identical', 'ahead'])('aceita %s e devolve o sha completo', async (status) => {
    global.fetch = compare(status);
    await expect(api.shaOnMain('aaaaaaa')).resolves.toBe(full);
    expect(global.fetch.mock.calls[0][0]).toBe(
      'https://api.github.com/repos/Fluveny/fluveny-api/compare/aaaaaaa...main',
    );
  });

  it.each(['behind', 'diverged'])('recusa %s (sha fora da main)', async (status) => {
    global.fetch = compare(status);
    await expect(api.shaOnMain('aaaaaaa')).rejects.toThrow('não está na main');
  });

  it('recusa ref que não é sha, sem chamar o GitHub', async () => {
    global.fetch = jest.fn();
    await expect(api.shaOnMain('main')).rejects.toThrow('não é um sha');
    await expect(api.shaOnMain('abc; rm -rf /')).rejects.toThrow('não é um sha');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('sha desconhecido no GitHub (404): falha', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404, statusText: 'Not Found' });
    await expect(api.shaOnMain('1234567')).rejects.toThrow('404');
  });
});

describe('api: validateLock()', () => {
  const lock = {
    repo: 'Fluveny/fluveny-api',
    path: 'openapi/openapi.json',
    sha: 'b'.repeat(40),
    sha256: 'c'.repeat(64),
  };

  it('aceita o formato gravado pelo api:sync', () => {
    expect(api.validateLock(lock)).toBe(lock);
  });

  it.each([
    ['repo', { ...lock, repo: 'outro/repo' }],
    ['sha curto', { ...lock, sha: 'bbbbbbb' }],
    ['sha256 ausente', { ...lock, sha256: undefined }],
    ['não objeto', []],
  ])('recusa %s', (_, bad) => {
    expect(() => api.validateLock(bad)).toThrow();
  });
});

describe('api: checkVectors()', () => {
  const sha = 'b'.repeat(40);
  const copy = '{"vectors":[]}\n';
  const lock = {
    repo: 'Fluveny/fluveny-api',
    path: 'content/schema/render-vectors.json',
    sha,
    sha256: api.sha256(copy),
  };
  const upstream = (body) => jest.fn().mockResolvedValue({ ok: true, text: async () => body });

  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('cópia, lock e arquivo da API no sha do contrato: confere', async () => {
    global.fetch = upstream(copy);
    await expect(api.checkVectors({ sha }, { lock, copy })).resolves.toEqual([]);
    expect(global.fetch.mock.calls[0][0]).toBe(
      `https://raw.githubusercontent.com/Fluveny/fluveny-api/${sha}/content/schema/render-vectors.json`,
    );
  });

  it('cópia editada à mão: falha e manda rodar api:sync', async () => {
    global.fetch = upstream(copy);
    const failures = await api.checkVectors({ sha }, { lock, copy: copy + ' ' });
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('npm run api:sync');
  });

  it('lock dos vetores noutro sha que o do contrato: falha', async () => {
    global.fetch = upstream(copy);
    const failures = await api.checkVectors({ sha: 'd'.repeat(40) }, { lock, copy });
    expect(failures).toEqual([expect.stringContaining('sha do contrato')]);
  });

  it('arquivo da API no sha diferente do lock: falha', async () => {
    global.fetch = upstream('{"vectors":[1]}');
    const failures = await api.checkVectors({ sha }, { lock, copy });
    expect(failures).toEqual([expect.stringContaining('não é o do lock')]);
  });

  it('download dos vetores falha: falha citando o arquivo', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404, statusText: 'Not Found' });
    const failures = await api.checkVectors({ sha }, { lock, copy });
    expect(failures).toEqual([expect.stringContaining('content/schema/render-vectors.json')]);
    expect(failures[0]).toContain('404');
  });

  it('cópia ausente: falha dizendo que não existe', async () => {
    global.fetch = upstream(copy);
    const failures = await api.checkVectors({ sha }, { lock, copy: null });
    expect(failures).toEqual([expect.stringContaining('não existe')]);
  });

  it('lock com path do contrato: recusa', async () => {
    global.fetch = upstream(copy);
    const failures = await api.checkVectors({ sha }, { lock: { ...lock, path: 'openapi/openapi.json' }, copy });
    expect(failures).toEqual([expect.stringContaining('render-vectors.lock inválido')]);
  });

  it('os arquivos gravados pelo api:sync conferem com o lock do contrato', async () => {
    const { readFileSync } = require('node:fs');
    const committed = readFileSync(api.VECTORS_COPY, 'utf8');
    global.fetch = upstream(committed);
    await expect(api.checkVectors(api.readLock())).resolves.toEqual([]);
  });
});

describe('api: checkCountries()', () => {
  const sha = 'b'.repeat(40);
  const copy = '[{"code":"BR","name":"Brazil"}]\n';
  const lock = {
    repo: 'Fluveny/fluveny-api',
    path: 'content/schema/countries.json',
    sha,
    sha256: api.sha256(copy),
  };
  const upstream = (body) => jest.fn().mockResolvedValue({ ok: true, text: async () => body });

  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('cópia, lock e arquivo da API no sha do contrato: confere', async () => {
    global.fetch = upstream(copy);
    await expect(api.checkCountries({ sha }, { lock, copy })).resolves.toEqual([]);
    expect(global.fetch.mock.calls[0][0]).toBe(
      `https://raw.githubusercontent.com/Fluveny/fluveny-api/${sha}/content/schema/countries.json`,
    );
  });

  it('cópia editada à mão: falha citando a cópia', async () => {
    global.fetch = upstream(copy);
    const failures = await api.checkCountries({ sha }, { lock, copy: copy + ' ' });
    expect(failures).toEqual([expect.stringContaining('src/player/countries.json não bate')]);
  });

  it('lock noutro sha que o do contrato: falha', async () => {
    global.fetch = upstream(copy);
    const failures = await api.checkCountries({ sha: 'd'.repeat(40) }, { lock, copy });
    expect(failures).toEqual([expect.stringContaining('sha do contrato')]);
  });

  it('lock com o path dos vetores: recusa', async () => {
    global.fetch = upstream(copy);
    const failures = await api.checkCountries(
      { sha },
      { lock: { ...lock, path: 'content/schema/render-vectors.json' }, copy },
    );
    expect(failures).toEqual([expect.stringContaining('countries.lock inválido')]);
  });

  it('os arquivos gravados pelo api:sync conferem com o lock do contrato', async () => {
    const { readFileSync } = require('node:fs');
    const committed = readFileSync(api.COUNTRIES_COPY, 'utf8');
    global.fetch = upstream(committed);
    await expect(api.checkCountries(api.readLock())).resolves.toEqual([]);
  });
});

describe('api: Expressões e Badges da unit-1 (8.7)', () => {
  const sha = 'b'.repeat(40);
  const unitJson = JSON.stringify({
    unitKey: 'unit-1',
    title: 'Unit 1',
    stages: ['stage-1'],
    badges: [{ badgeKey: 'b', rule: { type: 'UNIT_COMPLETED' } }],
    usefulExpressions: [{ expressionKey: 'e', term: 'E' }],
  });
  const copy = api.unitContentFrom(unitJson);
  const lock = {
    repo: 'Fluveny/fluveny-api',
    path: 'src/test/resources/content-fixtures/units/unit-1/unit.json',
    sha,
    sha256: api.sha256(copy),
  };
  const upstream = (body) => jest.fn().mockResolvedValue({ ok: true, text: async () => body });

  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('unitContentFrom: só as duas listas, nessa ordem; ausente vale []; não lista falha', () => {
    expect(JSON.parse(copy)).toEqual({
      usefulExpressions: [{ expressionKey: 'e', term: 'E' }],
      badges: [{ badgeKey: 'b', rule: { type: 'UNIT_COMPLETED' } }],
    });
    expect(Object.keys(JSON.parse(copy))).toEqual(['usefulExpressions', 'badges']);
    expect(copy.endsWith('\n')).toBe(true);
    expect(JSON.parse(api.unitContentFrom('{}'))).toEqual({ usefulExpressions: [], badges: [] });
    expect(() => api.unitContentFrom('{"badges": {}}')).toThrow('badges não é lista');
  });

  it('cópia, lock e unit.json da API no sha do contrato: confere', async () => {
    global.fetch = upstream(unitJson);
    await expect(api.checkUnitContent({ sha }, { lock, copy })).resolves.toEqual([]);
    expect(global.fetch.mock.calls[0][0]).toBe(
      `https://raw.githubusercontent.com/Fluveny/fluveny-api/${sha}/src/test/resources/content-fixtures/units/unit-1/unit.json`,
    );
  });

  it('cópia editada à mão, outro sha ou unit.json da API diferente: falha', async () => {
    global.fetch = upstream(unitJson);
    expect(await api.checkUnitContent({ sha }, { lock, copy: copy + ' ' })).toEqual([
      expect.stringContaining('src/api/mocks/unit-1-unit-content.json não bate'),
    ]);
    expect(await api.checkUnitContent({ sha: 'd'.repeat(40) }, { lock, copy })).toEqual([
      expect.stringContaining('sha do contrato'),
    ]);
    global.fetch = upstream(JSON.stringify({ badges: [] }));
    expect(await api.checkUnitContent({ sha }, { lock, copy })).toEqual([expect.stringContaining('não é o do lock')]);
  });

  it('os arquivos gravados pelo api:sync conferem com o lock do contrato', async () => {
    const { readFileSync } = require('node:fs');
    const committed = JSON.parse(readFileSync(api.UNIT_CONTENT_COPY, 'utf8'));
    // O unit.json da API tem mais campos; o fixture sai só das duas listas.
    global.fetch = upstream(JSON.stringify({ unitKey: 'unit-1', ...committed, stages: [] }));
    await expect(api.checkUnitContent(api.readLock())).resolves.toEqual([]);
  });
});

describe('api: editor do Painel (8.4)', () => {
  const sha = 'e'.repeat(40);
  const java = `
    public static final List<String> TYPES =
            List.of(
                    "dialogue",
                    "choice");
    public static final Set<String> WIDGETS =
            Set.of("list", "hidden", "enum");
    public static final List<String> UNIT_PARTS = List.of("usefulExpressions", "badges");`;
  const choice = { title: 'Escolha' };
  const text = { title: 'Texto' };

  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  /** O GitHub no sha: o EditorForm.java, a árvore e os .schema.json. */
  function github() {
    return jest.fn(async (url) => {
      if (url.endsWith('/EditorForm.java')) return { ok: true, text: async () => java };
      if (url.includes('/git/trees/')) {
        return {
          ok: true,
          json: async () => ({
            truncated: false,
            tree: [
              { path: 'content/schema/text.schema.json' },
              { path: 'content/schema/activities/choice.schema.json' },
              { path: 'content/schema/render-vectors.json' },
              { path: 'src/main/resources/other.schema.json' },
            ],
          }),
        };
      }
      if (url.endsWith('/choice.schema.json')) return { ok: true, text: async () => JSON.stringify(choice) };
      if (url.endsWith('/text.schema.json')) return { ok: true, text: async () => JSON.stringify(text) };
      return { ok: false, status: 404, statusText: 'Not Found' };
    });
  }

  it('parseEditorForm: os Tipos na ordem e os widgets em ordem alfabética', () => {
    expect(api.parseEditorForm(java)).toEqual({
      editorTypes: ['dialogue', 'choice'],
      widgets: ['enum', 'hidden', 'list'],
      unitEditor: ['usefulExpressions', 'badges'],
    });
    expect(() => api.parseEditorForm('class X {}')).toThrow('TYPES');
  });

  it('parseEditorForm: sem UNIT_PARTS (sha anterior à 8.7), unitEditor vazio; comentada não conta', () => {
    const old = 'TYPES = List.of("a"); WIDGETS = Set.of("b"); // UNIT_PARTS = List.of("badges");';
    expect(api.parseEditorForm(old)).toEqual({ editorTypes: ['a'], widgets: ['b'], unitEditor: [] });
  });

  it('parseEditorForm: UNIT_PARTS = List.of() é lista vazia (sem formulário); o que não é string falha', () => {
    const none = 'TYPES = List.of("a"); WIDGETS = Set.of("b"); UNIT_PARTS = List.of();';
    expect(api.parseEditorForm(none)).toEqual({ editorTypes: ['a'], widgets: ['b'], unitEditor: [] });
    expect(() =>
      api.parseEditorForm('TYPES = List.of("a"); WIDGETS = Set.of("b"); UNIT_PARTS = List.of("badges", PARTS);'),
    ).toThrow('UNIT_PARTS tem algo além de strings');
    expect(() => api.parseEditorForm('TYPES = List.of("a"); WIDGETS = Set.of("b"); UNIT_PARTS = List.of(1);')).toThrow(
      'UNIT_PARTS tem algo além de strings',
    );
  });

  it('parseEditorForm: comentários e parênteses dentro de string não enganam; o que não é string falha', () => {
    const tricky = `
      // TYPES = List.of("velho");
      /* WIDGETS = Set.of("comentado"); */
      static final List<String> TYPES = List.of(
          "dialogue", // o Diálogo
          /* a Escolha */ "choice");
      static final Set<String> WIDGETS = Set.of("a)b", "list");`;
    expect(api.parseEditorForm(tricky)).toEqual({
      editorTypes: ['dialogue', 'choice'],
      widgets: ['a)b', 'list'],
      unitEditor: [],
    });
    expect(() => api.parseEditorForm('TYPES = List.of("a", OUTRO); WIDGETS = Set.of("b");')).toThrow('além de strings');
    expect(() => api.parseEditorForm('TYPES = List.of("a" "b"); WIDGETS = Set.of("b");')).toThrow('além de strings');
    expect(() => api.parseEditorForm('TYPES = List.of(); WIDGETS = Set.of("b");')).toThrow('TYPES vazio');
    expect(() => api.parseEditorForm('TYPES = List.of("a"')).toThrow('sem o');
    expect(() => api.parseEditorForm('TYPES = List.of("a").stream(); WIDGETS = Set.of("b");')).toThrow('não termina');
    expect(() => api.parseEditorForm('/* TYPES = List.of("a");')).toThrow('comentário sem fim');
  });

  it('editorAt: o registro de widget e os .schema.json de content/schema pelo caminho relativo', async () => {
    global.fetch = github();
    const editor = await api.editorAt(sha);
    expect(JSON.parse(editor.widgets)).toEqual(['enum', 'hidden', 'list']);
    expect(JSON.parse(editor.schema)).toEqual({
      files: { 'activities/choice.schema.json': choice, 'text.schema.json': text },
      editorTypes: ['dialogue', 'choice'],
      widgets: ['enum', 'hidden', 'list'],
      unitEditor: ['usefulExpressions', 'badges'],
    });
  });

  it('editorAt: árvore truncada, sem .schema.json ou arquivo que falha rejeitam', async () => {
    const tree = (body) =>
      jest.fn(async (url) => {
        if (url.endsWith('/EditorForm.java')) return { ok: true, text: async () => java };
        if (url.includes('/git/trees/')) return { ok: true, json: async () => body };
        return { ok: false, status: 404, statusText: 'Not Found' };
      });
    global.fetch = tree({ truncated: true, tree: [] });
    await expect(api.editorAt(sha)).rejects.toThrow('truncada');
    global.fetch = tree({ truncated: false, tree: [{ path: 'content/schema/countries.json' }] });
    await expect(api.editorAt(sha)).rejects.toThrow('Nenhum .schema.json');
    global.fetch = tree({ truncated: false, tree: [{ path: 'content/schema/text.schema.json' }] });
    await expect(api.editorAt(sha)).rejects.toThrow();
    global.fetch = jest.fn(async () => ({ ok: false, status: 404, statusText: 'Not Found' }));
    await expect(api.editorAt(sha)).rejects.toThrow();
  });

  describe('checkEditor (sem rede)', () => {
    const widgets = '["enum","list"]\n';
    const schema = '{"files":{},"editorTypes":["choice"],"widgets":["enum","list"]}\n';
    const lock = api.editorLock(sha, { widgets, schema });
    const copies = { lock, [api.EDITOR_WIDGETS_COPY]: widgets, [api.EDITOR_SCHEMA_COPY]: schema };

    it('lock no sha do contrato e cópias que batem: confere, sem chamar a rede', () => {
      global.fetch = jest.fn();
      expect(api.checkEditor({ sha }, copies)).toEqual([]);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('cópia editada à mão: falha citando o arquivo', () => {
      expect(api.checkEditor({ sha }, { ...copies, [api.EDITOR_WIDGETS_COPY]: '[]\n' })).toEqual([
        expect.stringContaining('src/api/editor-widgets.json não bate com o sha256'),
      ]);
    });

    it('cópia ausente, lock noutro sha, lock inválido e registros diferentes: falham', () => {
      expect(api.checkEditor({ sha }, { ...copies, [api.EDITOR_SCHEMA_COPY]: null })).toEqual([
        expect.stringContaining('editor-schema.json não existe'),
      ]);
      expect(api.checkEditor({ sha: 'd'.repeat(40) }, copies)).toEqual([expect.stringContaining('sha do contrato')]);
      expect(api.checkEditor({ sha }, { ...copies, lock: { ...lock, path: 'x' } })).toEqual([
        expect.stringContaining('editor.lock inválido'),
      ]);
      expect(api.checkEditor({ sha }, { ...copies, lock: null })).toEqual([
        expect.stringContaining('editor.lock inválido'),
      ]);
      const other = '{"files":{},"editorTypes":[],"widgets":["list"]}\n';
      expect(
        api.checkEditor(
          { sha },
          { ...copies, lock: api.editorLock(sha, { widgets, schema: other }), [api.EDITOR_SCHEMA_COPY]: other },
        ),
      ).toEqual([expect.stringContaining('não é o de src/api/editor-widgets.json')]);
    });

    it('os arquivos gravados pelo api:sync conferem com o lock do contrato', () => {
      expect(api.checkEditor(api.readLock())).toEqual([]);
    });
  });
});

describe('api: apiImage()', () => {
  it('é a tag sha-<sha completo> que a CI da API publica no GHCR', () => {
    const sha = 'b'.repeat(40);
    expect(api.apiImage(sha)).toBe(`ghcr.io/fluveny/fluveny-api:sha-${sha}`);
  });

  it('recusa sha curto', () => {
    expect(() => api.apiImage('bbbbbbb')).toThrow('40 hex');
  });

  it('a mensagem de imagem ausente manda rodar api:sync e não pede docker login', () => {
    const message = api.missingImageMessage('ghcr.io/fluveny/fluveny-api:sha-x');
    expect(message).toContain('npm run api:sync');
    expect(message).not.toContain('docker login');
  });
});

describe('bundle-budget (1.22)', () => {
  const html =
    '<html><head><link rel="manifest" href="/manifest.json"/></head><body>' +
    '<script src="/_expo/static/js/web/__expo-metro-runtime-aa.js" defer></script>' +
    '<script defer src="/_expo/static/js/web/entry-bb.js"></script></body></html>';

  it('scriptsOf: os src dos <script>, sem a barra inicial', () => {
    expect(budget.scriptsOf(html)).toEqual([
      '_expo/static/js/web/__expo-metro-runtime-aa.js',
      '_expo/static/js/web/entry-bb.js',
    ]);
  });

  it('asyncChunksOf: os chunks do mapa de import() do bundle, sem repetir', () => {
    const entry =
      'x={paths:{"760":"/_expo/static/js/web/em-breve-c1.js","761":"/_expo/static/js/web/index-cb.js"}};' +
      'y={paths:{"761":"/_expo/static/js/web/index-cb.js"}}';
    expect(budget.asyncChunksOf(entry)).toEqual(['em-breve-c1.js', 'index-cb.js']);
  });

  it('as duas primeiras telas (6.1): a página pública e a casa do App, cada uma com o layout raiz', () => {
    expect(budget.FIRST_SCREENS.map((screen) => screen.routes)).toEqual([
      ['_layout', 'index'],
      ['_layout', 'app'],
    ]);
  });

  it('routeChunks: o chunk do layout raiz e o de cada primeira tela', () => {
    const files = ['_layout-e6.js', 'index-cb.js', 'app-a1.js', 'player-76.js', 'kit-25.js', 'entry-bb.js'];
    const [page, home] = budget.FIRST_SCREENS;
    expect(budget.routeChunks(files, page.routes)).toEqual([
      '_expo/static/js/web/_layout-e6.js',
      '_expo/static/js/web/index-cb.js',
    ]);
    expect(budget.routeChunks(files, home.routes)).toEqual([
      '_expo/static/js/web/_layout-e6.js',
      '_expo/static/js/web/app-a1.js',
    ]);
  });

  it('routeChunks: rota sem chunk falha, em vez de medir errado', () => {
    expect(() => budget.routeChunks(['index-cb.js'], ['_layout', 'index'])).toThrow('Rota "_layout": nenhum chunk');
  });

  it('routeChunks: rota com mais de dois chunks (além do par web/nativo) falha', () => {
    expect(() =>
      budget.routeChunks(['_layout-e6.js', 'index-cb.js', 'index-d1.js', 'index-f2.js'], ['_layout', 'index']),
    ).toThrow('Rota "index": 3 chunks');
  });

  it('routeChunks: rota com versão web e nativa (index.web.tsx e index.tsx) mede os dois chunks', () => {
    expect(budget.routeChunks(['_layout-e6.js', 'index-cb.js', 'index-d1.js'], ['_layout', 'index'])).toEqual([
      '_expo/static/js/web/_layout-e6.js',
      '_expo/static/js/web/index-cb.js',
      '_expo/static/js/web/index-d1.js',
    ]);
  });

  it('legalMarkers: as strings longas do fonte de um texto legal', () => {
    const source =
      "export const DOC = { title: 'Curto', paragraphs: ['Um parágrafo longo o bastante para servir de marca, com acento e \\'aspas\\'.'] };";
    expect(budget.legalMarkers(source)).toEqual([
      "Um parágrafo longo o bastante para servir de marca, com acento e 'aspas'.",
    ]);
  });

  it('legalMarkers: também as strings em aspas duplas (o Prettier as usa quando há apóstrofo)', () => {
    const source =
      'export const DOC = { paragraphs: ["Um parágrafo longo com o apóstrofo d\'água, que o Prettier põe em aspas duplas."] };';
    expect(budget.legalMarkers(source)).toEqual([
      "Um parágrafo longo com o apóstrofo d'água, que o Prettier põe em aspas duplas.",
    ]);
  });

  it('legalLeaks: acha a marca crua ou com o não-ASCII escapado', () => {
    const marker = 'Um parágrafo longo o bastante para servir de marca, com acento.';
    const contents = {
      'cru.js': `x="${marker}"`,
      'escapado.js': 'x="Um par\\u00e1grafo longo o bastante para servir de marca, com acento."',
      'latin.js': "x='Um par\\xe1grafo longo o bastante para servir de marca, com acento.'",
      'limpo.js': 'x="Privacy policy"',
    };
    const paths = ['cru.js', 'escapado.js', 'latin.js', 'limpo.js'];
    expect(budget.legalLeaks(paths, (path) => contents[path], [marker])).toEqual(['cru.js', 'escapado.js', 'latin.js']);
  });

  it('dentro do limite: passa e imprime cada arquivo e o total', () => {
    const contents = { 'a.js': 'x'.repeat(10), 'b.js': 'y'.repeat(10) };
    const result = budget.measure(['a.js', 'b.js', 'a.js'], (path) => contents[path]);
    expect(result.files.map((file) => file.path)).toEqual(['a.js', 'b.js']);
    expect(result.total).toBe(budget.gzipSize(contents['a.js']) + budget.gzipSize(contents['b.js']));
    expect(result.ok).toBe(true);
    const text = budget.report(result);
    expect(text).toMatch(/dentro do limite/);
    expect(text).toMatch(/a\.js/);
    expect(text).toMatch(/total da primeira tela \(limite 500\.0 KB, gzip\)/);
    expect(budget.report(result, 'casa do App')).toMatch(/total da casa do App \(limite/);
  });

  it('acima do limite: não passa e lista os arquivos', () => {
    const { randomBytes } = require('node:crypto');
    const big = randomBytes(2000);
    const result = budget.measure(['grande.js'], () => big, 1000);
    expect(result.ok).toBe(false);
    expect(budget.report(result)).toMatch(/ESTOUROU[\s\S]*grande\.js/);
  });

  it('pwaProblems: o index.html liga o manifesto e o manifest.json está no dist', () => {
    expect(budget.pwaProblems(html, true)).toEqual([]);
    expect(budget.pwaProblems('<html><head></head></html>', true)).toEqual([
      expect.stringContaining('<link rel="manifest"'),
    ]);
    expect(budget.pwaProblems(html, false)).toEqual([expect.stringContaining('manifest.json fora do dist')]);
  });

  it('o limite é 500 KB', () => {
    expect(budget.LIMIT).toBe(500000);
  });
});
