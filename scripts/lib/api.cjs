// Funções comuns de api:sync, api:check e api:types (AD-11). Em CommonJS para o
// jest importar sem transformação.
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

const ROOT = resolve(__dirname, '../..');
const API_REPO = 'Fluveny/fluveny-api';
const CONTRACT_PATH = 'openapi/openapi.json';
const COPY = join(ROOT, 'src/api/openapi.json');
const LOCK = join(ROOT, 'src/api/openapi.lock');
const TYPES = join(ROOT, 'src/api/schema.d.ts');
// Vetores de renderização (AD-8): copiados no mesmo sha do contrato e rodados no jest.
const VECTORS_PATH = 'content/schema/render-vectors.json';
const VECTORS_COPY = join(ROOT, 'src/renderer/render-vectors.json');
const VECTORS_LOCK = join(ROOT, 'src/renderer/render-vectors.lock');
// Lista de países da pergunta `country` do Diálogo (1.13): copiada no mesmo sha do contrato.
const COUNTRIES_PATH = 'content/schema/countries.json';
const COUNTRIES_COPY = join(ROOT, 'src/player/countries.json');
const COUNTRIES_LOCK = join(ROOT, 'src/player/countries.lock');
// Formulário de Atividade do Painel (8.4): o registro de `widget` (`EditorForm.WIDGETS`) e os
// arquivos de `content/schema` (o fixture do mock de `GET /admin/content/schema`), do sha do contrato.
const EDITOR_FORM_PATH = 'src/main/java/com/fluveny/fluveny_backend/content/draft/EditorForm.java';
const SCHEMA_DIR = 'content/schema/';
const EDITOR_WIDGETS_COPY = join(ROOT, 'src/api/editor-widgets.json');
const EDITOR_SCHEMA_COPY = join(ROOT, 'src/api/mocks/editor-schema.json');
const EDITOR_LOCK = join(ROOT, 'src/api/editor.lock');
// Expressões Úteis e Badges reais da unit-1 (8.7): o fixture do mock do Painel, tirado do
// `unit.json` da API no sha do contrato (só as duas listas), com lock do sha256 do fixture.
const UNIT_CONTENT_PATH = 'src/test/resources/content-fixtures/units/unit-1/unit.json';
const UNIT_CONTENT_COPY = join(ROOT, 'src/api/mocks/unit-1-unit-content.json');
const UNIT_CONTENT_LOCK = join(ROOT, 'src/api/mocks/unit-1-unit-content.lock');

// openapi-typescript 7.13 pede typescript ^5; o App usa o 6. O gerador fica
// isolado em tools/openapi-types, com as versões presas no package-lock dele.
const TOOLS = join(ROOT, 'tools/openapi-types');
const OPENAPI_TYPESCRIPT_CLI = join(TOOLS, 'node_modules/openapi-typescript/bin/cli.js');

function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

function githubHeaders() {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'fluveny-app-api-sync' };
  // Opcional, só para o limite de taxa (a CI passa o GITHUB_TOKEN). Nunca é gravado.
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return headers;
}

async function github(path) {
  const response = await fetch(`https://api.github.com/repos/${API_REPO}${path}`, { headers: githubHeaders() });
  if (!response.ok) {
    throw new Error(`GitHub ${path}: ${response.status} ${response.statusText}`);
  }
  return response.json();
}

/** O sha completo da ponta da `main` da API. */
async function mainSha() {
  const commit = await github('/commits/main');
  return commit.sha;
}

/**
 * O sha completo de `ref`, se ele estiver na `main` da API (igual a ela ou
 * ancestral dela). Senão, lança.
 */
async function shaOnMain(ref) {
  if (!/^[0-9a-f]{7,40}$/i.test(ref)) throw new Error(`"${ref}" não é um sha de commit`);
  const compare = await github(`/compare/${ref}...main`);
  if (compare.status !== 'identical' && compare.status !== 'ahead') {
    throw new Error(`O sha ${ref} não está na main de ${API_REPO} (compare: ${compare.status}).`);
  }
  return compare.base_commit.sha;
}

/** Um arquivo da API no sha, como texto (raw do GitHub; o repositório é público). */
async function fileAt(sha, path) {
  const url = `https://raw.githubusercontent.com/${API_REPO}/${sha}/${path}`;
  const response = await fetch(url, { headers: { 'User-Agent': 'fluveny-app-api-sync' } });
  if (!response.ok) {
    throw new Error(`Não deu para baixar ${path} em ${sha}: ${response.status} ${response.statusText}`);
  }
  return response.text();
}

/** O contrato no sha, como texto. */
function contractAt(sha) {
  return fileAt(sha, CONTRACT_PATH);
}

/** Os vetores de renderização no sha, como texto. */
function vectorsAt(sha) {
  return fileAt(sha, VECTORS_PATH);
}

/** A lista de países no sha, como texto. */
function countriesAt(sha) {
  return fileAt(sha, COUNTRIES_PATH);
}

/**
 * O fixture das Expressões Úteis e dos Badges (8.7) a partir do texto do `unit.json`: só as duas
 * listas, nessa ordem (ausente vale `[]`), em JSON com 2 espaços e quebra de linha no fim.
 */
function unitContentFrom(unitJson) {
  const unit = JSON.parse(unitJson);
  const list = (name) => {
    const value = unit[name];
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error(`${UNIT_CONTENT_PATH}: ${name} não é lista`);
    return value;
  };
  return JSON.stringify({ usefulExpressions: list('usefulExpressions'), badges: list('badges') }, null, 2) + '\n';
}

/** O fixture das Expressões Úteis e dos Badges da unit-1 no sha. */
async function unitContentAt(sha) {
  return unitContentFrom(await fileAt(sha, UNIT_CONTENT_PATH));
}

/** O código Java sem comentários de linha e de bloco (fora de string), com os literais intactos. */
function stripJavaComments(java) {
  let out = '';
  let index = 0;
  while (index < java.length) {
    const char = java[index];
    if (char === '"' || char === "'") {
      let end = index + 1;
      while (end < java.length && java[end] !== char) end += java[end] === '\\' ? 2 : 1;
      out += java.slice(index, end + 1);
      index = end + 1;
    } else if (java.startsWith('//', index)) {
      const end = java.indexOf('\n', index);
      index = end === -1 ? java.length : end;
    } else if (java.startsWith('/*', index)) {
      const end = java.indexOf('*/', index + 2);
      if (end === -1) throw new Error(`${EDITOR_FORM_PATH}: comentário sem fim`);
      out += ' ';
      index = end + 2;
    } else {
      out += char;
      index += 1;
    }
  }
  return out;
}

/**
 * Os literais da constante `name` (`List.of(...)` ou `Set.of(...)`) do `EditorForm.java`: lê os
 * tokens dentro da chamada até o `);` dela, sem comentários. Qualquer coisa além de string e
 * vírgula ali (uma constante, outra chamada) falha, em vez de pular em silêncio.
 */
function javaStrings(java, name, { allowEmpty = false } = {}) {
  const code = stripJavaComments(java);
  const start = new RegExp(`\\b${name}\\s*=\\s*(?:List|Set)\\.of\\s*\\(`).exec(code);
  if (!start) throw new Error(`${EDITOR_FORM_PATH} sem a constante ${name}`);
  const values = [];
  let index = start.index + start[0].length;
  let expectValue = true;
  for (;;) {
    while (index < code.length && /\s/.test(code[index])) index += 1;
    const char = code[index];
    if (char === undefined) throw new Error(`${EDITOR_FORM_PATH}: ${name} sem o \`);\``);
    if (char === ')') {
      const rest = /^\)\s*;/.exec(code.slice(index));
      if (!rest) throw new Error(`${EDITOR_FORM_PATH}: ${name} não termina em \`);\``);
      break;
    }
    if (char === ',' && !expectValue) {
      expectValue = true;
      index += 1;
      continue;
    }
    if (char !== '"' || !expectValue) throw new Error(`${EDITOR_FORM_PATH}: ${name} tem algo além de strings`);
    let end = index + 1;
    let value = '';
    while (end < code.length && code[end] !== '"') {
      if (code[end] === '\\') throw new Error(`${EDITOR_FORM_PATH}: ${name} tem escape numa string`);
      value += code[end];
      end += 1;
    }
    if (end >= code.length) throw new Error(`${EDITOR_FORM_PATH}: ${name} com string sem fim`);
    values.push(value);
    expectValue = false;
    index = end + 1;
  }
  if (values.length === 0 && !allowEmpty) throw new Error(`${EDITOR_FORM_PATH}: ${name} vazio`);
  return values;
}

/**
 * Os Tipos com formulário (na ordem da API), o registro de `widget` (em ordem alfabética) e as partes
 * da Unidade com formulário (`UNIT_PARTS`, desde a 8.7, na ordem da API; ausente num sha antigo ou
 * `List.of()`, lista vazia: sem formulário da Unidade) do `EditorForm.java`.
 */
function parseEditorForm(java) {
  const unitParts = new RegExp('\\bUNIT_PARTS\\s*=').test(stripJavaComments(java))
    ? javaStrings(java, 'UNIT_PARTS', { allowEmpty: true })
    : [];
  return {
    editorTypes: javaStrings(java, 'TYPES'),
    widgets: [...javaStrings(java, 'WIDGETS')].sort(),
    unitEditor: unitParts,
  };
}

/**
 * O que o api:sync grava para o formulário de Atividade (8.4) no sha: `widgets`, o texto de
 * `src/api/editor-widgets.json` (a lista de `widget`), e `schema`, o de
 * `src/api/mocks/editor-schema.json` (o `data` de `GET /admin/content/schema`: os `.schema.json`
 * de `content/schema` pelo caminho relativo, `editorTypes`, `widgets` e `unitEditor`, 8.7).
 */
async function editorAt(sha) {
  const form = parseEditorForm(await fileAt(sha, EDITOR_FORM_PATH));
  const tree = await github(`/git/trees/${sha}?recursive=1`);
  if (tree.truncated) throw new Error(`A árvore de ${sha} veio truncada do GitHub.`);
  const paths = tree.tree
    .map((entry) => entry.path)
    .filter((path) => path.startsWith(SCHEMA_DIR) && path.endsWith('.schema.json'))
    .sort();
  if (paths.length === 0) throw new Error(`Nenhum .schema.json em ${SCHEMA_DIR} no sha ${sha}.`);
  const files = {};
  for (const path of paths) files[path.slice(SCHEMA_DIR.length)] = JSON.parse(await fileAt(sha, path));
  return {
    widgets: JSON.stringify(form.widgets, null, 2) + '\n',
    schema:
      JSON.stringify(
        { files, editorTypes: form.editorTypes, widgets: form.widgets, unitEditor: form.unitEditor },
        null,
        2,
      ) + '\n',
  };
}

/** O `src/api/editor.lock`: o sha e o sha256 das duas cópias do editor (8.4). */
function editorLock(sha, editor) {
  return {
    repo: API_REPO,
    path: EDITOR_FORM_PATH,
    sha,
    files: {
      [relative(EDITOR_WIDGETS_COPY)]: sha256(editor.widgets),
      [relative(EDITOR_SCHEMA_COPY)]: sha256(editor.schema),
    },
  };
}

/**
 * Conferências do registro de `widget` e do fixture do schema (api:check), sem rede: o
 * `editor.lock` está no sha do contrato, cada cópia bate com o sha256 do lock e o registro do
 * fixture é o do `editor-widgets.json`. O api:sync grava as três juntas. `lock` e as cópias
 * (pelo caminho do arquivo) vêm dos arquivos; os testes passam outros.
 */
function checkEditor(contractLock, overrides = {}) {
  const read = (file) => (file in overrides ? overrides[file] : existsSync(file) ? readFileSync(file, 'utf8') : null);
  let lock;
  try {
    lock = 'lock' in overrides ? overrides.lock : JSON.parse(read(EDITOR_LOCK) ?? 'null');
  } catch {
    lock = null;
  }
  const lockName = relative(EDITOR_LOCK);
  if (
    !lock ||
    lock.repo !== API_REPO ||
    lock.path !== EDITOR_FORM_PATH ||
    typeof lock.sha !== 'string' ||
    typeof lock.files !== 'object' ||
    lock.files === null
  ) {
    return [`${lockName} inválido ou ausente. Rode \`npm run api:sync\`.`];
  }
  const failures = [];
  if (lock.sha !== contractLock.sha) {
    failures.push(
      `O ${lockName} (${lock.sha.slice(0, 12)}) não está no sha do contrato (${contractLock.sha.slice(0, 12)}). Rode \`npm run api:sync ${contractLock.sha}\`.`,
    );
  }
  const copies = {};
  for (const file of [EDITOR_WIDGETS_COPY, EDITOR_SCHEMA_COPY]) {
    const name = relative(file);
    const copy = read(file);
    copies[file] = copy;
    if (copy === null) failures.push(`${name} não existe. Rode \`npm run api:sync\`.`);
    else if (sha256(copy) !== lock.files[name]) {
      failures.push(`${name} não bate com o sha256 do ${lockName}. Não edite a cópia: rode \`npm run api:sync\`.`);
    }
  }
  if (failures.length === 0) {
    try {
      const widgets = JSON.parse(copies[EDITOR_WIDGETS_COPY]);
      const schema = JSON.parse(copies[EDITOR_SCHEMA_COPY]);
      if (JSON.stringify(schema.widgets) !== JSON.stringify(widgets)) {
        failures.push(`O registro de ${relative(EDITOR_SCHEMA_COPY)} não é o de ${relative(EDITOR_WIDGETS_COPY)}.`);
      }
    } catch {
      failures.push(`As cópias do editor não são JSON. Rode \`npm run api:sync\`.`);
    }
  }
  return failures;
}

/** Caminho relativo à raiz, para as mensagens. */
function relative(file) {
  return file.slice(ROOT.length + 1);
}

/**
 * Confere o formato do lock; lança com o motivo. Padrão: o lock do contrato;
 * `{ path, file }` confere outro (o dos vetores).
 */
function validateLock(lock, { path = CONTRACT_PATH, file = LOCK } = {}) {
  const problems = [];
  if (!lock || typeof lock !== 'object' || Array.isArray(lock)) throw new Error('o lock não é um objeto JSON');
  if (lock.repo !== API_REPO) problems.push(`repo deveria ser ${API_REPO}`);
  if (lock.path !== path) problems.push(`path deveria ser ${path}`);
  if (typeof lock.sha !== 'string' || !/^[0-9a-f]{40}$/.test(lock.sha)) problems.push('sha deveria ter 40 hex');
  if (typeof lock.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(lock.sha256))
    problems.push('sha256 deveria ter 64 hex');
  if (problems.length > 0)
    throw new Error(`${relative(file)} inválido: ${problems.join('; ')}. Rode \`npm run api:sync\`.`);
  return lock;
}

function readLockAt(file, path) {
  const name = relative(file);
  if (!existsSync(file)) {
    throw new Error(`${name} não existe. Rode \`npm run api:sync\`.`);
  }
  let lock;
  try {
    lock = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new Error(`${name} não é JSON. Rode \`npm run api:sync\`.`);
  }
  return validateLock(lock, { path, file });
}

function readLock() {
  return readLockAt(LOCK, CONTRACT_PATH);
}

function readVectorsLock() {
  return readLockAt(VECTORS_LOCK, VECTORS_PATH);
}

function readCountriesLock() {
  return readLockAt(COUNTRIES_LOCK, COUNTRIES_PATH);
}

/**
 * Conferências de um arquivo da API copiado com lock próprio (api:check): a
 * cópia bate com o lock, o lock está no sha do contrato e o arquivo da API
 * nesse sha é o do lock. Devolve as falhas (vazio quando confere). `lock` e
 * `copy` vêm dos arquivos; os testes passam outros.
 */
async function checkLockedCopy(contractLock, { path, copyFile, lockFile, derive = (text) => text }, overrides = {}) {
  const failures = [];
  const copyName = relative(copyFile);
  let lock;
  try {
    lock = 'lock' in overrides ? validateLock(overrides.lock, { path, file: lockFile }) : readLockAt(lockFile, path);
  } catch (error) {
    return [error.message];
  }
  let copy = overrides.copy;
  if (copy === undefined) {
    copy = existsSync(copyFile) ? readFileSync(copyFile, 'utf8') : null;
  }
  if (copy === null) {
    failures.push(`${copyName} não existe. Rode \`npm run api:sync\`.`);
  } else if (sha256(copy) !== lock.sha256) {
    failures.push(`${copyName} não bate com o sha256 do lock. Não edite a cópia: rode \`npm run api:sync\`.`);
  }
  if (lock.sha !== contractLock.sha) {
    failures.push(
      `O lock de ${copyName} (${lock.sha.slice(0, 12)}) não está no sha do contrato (${contractLock.sha.slice(0, 12)}). Rode \`npm run api:sync ${contractLock.sha}\`.`,
    );
  }
  try {
    const upstream = derive(await fileAt(lock.sha, path));
    if (sha256(upstream) !== lock.sha256) {
      failures.push(
        `O ${path} da API em ${lock.sha.slice(0, 12)} não é o do lock. Rode \`npm run api:sync ${lock.sha}\`.`,
      );
    }
  } catch (error) {
    failures.push(error.message);
  }
  return failures;
}

/** Conferências dos vetores de renderização (AD-8). */
function checkVectors(contractLock, overrides = {}) {
  return checkLockedCopy(
    contractLock,
    { path: VECTORS_PATH, copyFile: VECTORS_COPY, lockFile: VECTORS_LOCK },
    overrides,
  );
}

/** Conferências da lista de países do Diálogo (1.13). */
function checkCountries(contractLock, overrides = {}) {
  return checkLockedCopy(
    contractLock,
    { path: COUNTRIES_PATH, copyFile: COUNTRIES_COPY, lockFile: COUNTRIES_LOCK },
    overrides,
  );
}

/** Conferências do fixture das Expressões Úteis e dos Badges da unit-1 (8.7), tirado do `unit.json`. */
function checkUnitContent(contractLock, overrides = {}) {
  return checkLockedCopy(
    contractLock,
    { path: UNIT_CONTENT_PATH, copyFile: UNIT_CONTENT_COPY, lockFile: UNIT_CONTENT_LOCK, derive: unitContentFrom },
    overrides,
  );
}

/** Gera os tipos de `input` em `output` com o openapi-typescript de tools/openapi-types. */
function generateTypes(input, output) {
  if (!existsSync(OPENAPI_TYPESCRIPT_CLI)) {
    throw new Error('Gerador de tipos não instalado. Rode `npm run api:tools` (npm ci em tools/openapi-types).');
  }
  execFileSync(process.execPath, [OPENAPI_TYPESCRIPT_CLI, input, '-o', output], {
    cwd: ROOT,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}

/** Roda `fn` com uma pasta temporária, apagada no fim. */
function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'fluveny-api-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Os tipos que sairiam de `input` (padrão: a cópia), sem tocar no schema.d.ts. */
function typesFrom(input = COPY) {
  return withTempDir((dir) => {
    const out = join(dir, 'schema.d.ts');
    generateTypes(input, out);
    return readFileSync(out, 'utf8');
  });
}

/** Imagem da API publicada pela CI dela no GHCR. */
const API_IMAGE = 'ghcr.io/fluveny/fluveny-api';

/** A imagem da API no sha do lock: a CI da API publica `sha-<sha completo>` a cada push na main. */
function apiImage(sha) {
  if (typeof sha !== 'string' || !/^[0-9a-f]{40}$/.test(sha)) throw new Error('sha deveria ter 40 hex');
  return `${API_IMAGE}:sha-${sha}`;
}

/** Mensagem quando a imagem do lock não existe ou não está acessível. */
function missingImageMessage(image) {
  return [
    `A imagem ${image} não existe ou não foi baixada.`,
    '- Se o lock aponta para um sha anterior ao perfil local da API (história 1.4), rode `npm run api:sync`.',
    '- A imagem é pública no GHCR e não pede login: se o download falhou, confira a rede e se o Docker está rodando.',
  ].join('\n');
}

/** Avisa na CI (GitHub Actions) ou no terminal. */
function warn(message) {
  if (process.env.GITHUB_ACTIONS) console.log(`::warning::${message}`);
  else console.warn(`aviso: ${message}`);
}

module.exports = {
  ROOT,
  API_IMAGE,
  apiImage,
  missingImageMessage,
  API_REPO,
  CONTRACT_PATH,
  COPY,
  LOCK,
  TYPES,
  VECTORS_PATH,
  VECTORS_COPY,
  VECTORS_LOCK,
  COUNTRIES_PATH,
  COUNTRIES_COPY,
  COUNTRIES_LOCK,
  EDITOR_FORM_PATH,
  EDITOR_WIDGETS_COPY,
  EDITOR_SCHEMA_COPY,
  EDITOR_LOCK,
  UNIT_CONTENT_PATH,
  UNIT_CONTENT_COPY,
  UNIT_CONTENT_LOCK,
  unitContentFrom,
  unitContentAt,
  checkUnitContent,
  editorLock,
  OPENAPI_TYPESCRIPT_CLI,
  sha256,
  mainSha,
  shaOnMain,
  fileAt,
  contractAt,
  vectorsAt,
  countriesAt,
  validateLock,
  readLock,
  readVectorsLock,
  readCountriesLock,
  checkVectors,
  checkCountries,
  parseEditorForm,
  editorAt,
  checkEditor,
  generateTypes,
  withTempDir,
  typesFrom,
  warn,
};
