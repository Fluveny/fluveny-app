// Orçamento das primeiras telas do web (NFR11, 1.22; duas desde a 6.1): o gzip
// dos scripts do index.html mais os chunks das rotas que cada primeira tela
// carrega. Puro, para teste; o scripts/bundle-budget.mjs lê o dist e imprime.
const { gzipSync } = require('node:zlib');

/** Limite da primeira tela, em bytes com gzip (500 KB). */
const LIMIT = 500 * 1000;

/**
 * As duas primeiras telas (6.1), cada uma com as suas rotas: a página pública na
 * raiz (`app/(public)/index.web.tsx`) e a casa do App em `/app`, onde o PWA abre
 * (`app/(public)/app.tsx`). Cada uma tem o seu limite.
 */
const FIRST_SCREENS = [
  { name: 'página pública (/)', routes: ['_layout', 'index'] },
  { name: 'casa do App (/app, o PWA)', routes: ['_layout', 'app'] },
];

const CHUNK_DIR = '_expo/static/js/web';

/** Os `src` dos `<script>` do index.html, sem a barra inicial, na ordem. */
function scriptsOf(html) {
  return [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((match) => match[1].replace(/^\//, ''));
}

/**
 * Os chunks assíncronos que um bundle referencia (o mapa `"<id>":"/_expo/…/x.js"` do
 * Metro), só o nome do arquivo. No `entry`, são os chunks das rotas (o contexto do
 * expo-router); o `import()` do Sentry, por exemplo, fica no mapa do `__common`.
 */
function asyncChunksOf(bundle) {
  const pattern = new RegExp(`"\\d+":"/${CHUNK_DIR}/([^"/]+\\.js)"`, 'g');
  return [...new Set([...bundle.matchAll(pattern)].map((match) => match[1]))];
}

/**
 * Os chunks de cada rota de uma primeira tela, pelo nome que o Metro dá
 * (`<rota>-<hash>.js`), entre os chunks de rota (`asyncChunksOf` do `entry`). Uma
 * rota com versão web e nativa (`index.web.tsx` e `index.tsx`, 6.1) tem dois chunks
 * no export, e o navegador baixa só um: entram os dois, e a conta erra para cima,
 * pelo tamanho do outro. Falha se uma rota não tem chunk ou tem mais de dois (o par
 * web/nativo): aí o nome não basta e o script precisa de outro critério, em vez de
 * medir errado.
 */
function routeChunks(files, routes) {
  return routes.flatMap((route) => {
    const pattern = new RegExp(`^${route}-[0-9a-f]+\\.js$`);
    const found = files.filter((file) => pattern.test(file));
    if (found.length === 0) throw new Error(`Rota "${route}": nenhum chunk em ${CHUNK_DIR}.`);
    if (found.length > 2) {
      throw new Error(
        `Rota "${route}": ${found.length} chunks em ${CHUNK_DIR} (${found.join(', ')}); esperado 1, ou 2 com a versão web e a nativa.`,
      );
    }
    return found.map((file) => `${CHUNK_DIR}/${file}`);
  });
}

function gzipSize(content) {
  return gzipSync(content).length;
}

/** Peso de cada arquivo (gzip), o total e se passa do limite. `read(path)` devolve o conteúdo. */
function measure(paths, read, limit = LIMIT) {
  const files = [...new Set(paths)].map((path) => ({ path, gzip: gzipSize(read(path)) }));
  const total = files.reduce((sum, file) => sum + file.gzip, 0);
  return { files, total, limit, ok: total <= limit };
}

/**
 * O que o export precisa para o App web ser instalável (1.22): o `<link>` do
 * manifesto no index.html e o `manifest.json` no dist. Devolve as falhas (vazio: ok).
 */
function pwaProblems(html, hasManifest) {
  const problems = [];
  if (!/<link\s+rel="manifest"\s+href="\/manifest\.json"/.test(html)) {
    problems.push('index.html sem <link rel="manifest" href="/manifest.json">: confira o public/index.html.');
  }
  if (!hasManifest) problems.push('manifest.json fora do dist: confira o public/manifest.json.');
  return problems;
}

/**
 * Marcas dos textos legais (1.21): as strings longas (60+ caracteres, em aspas simples ou duplas) do fonte de
 * `src/legal/privacy.ts` ou `terms.ts`, os parágrafos. Nenhuma pode estar numa
 * primeira tela (6.1).
 */
function legalMarkers(source) {
  // Aspas simples ou duplas: o Prettier usa as duplas quando o texto tem apóstrofo.
  return [...source.matchAll(/(['"])((?:(?!\1)[^\\\n]|\\.){60,})\1/g)].map((match) =>
    match[2].replace(/\\(['"])/g, '$1'),
  );
}

/** Escapa o não-ASCII como o minificador: `\xNN` até U+00FF (se `latin`), senão `\uNNNN`. */
function escapeNonAscii(text, { latin, upper }) {
  return text.replace(/[^\x00-\x7f]/g, (char) => {
    const code = char.charCodeAt(0);
    const hex = code.toString(16).padStart(latin && code <= 0xff ? 2 : 4, '0');
    const escaped = latin && code <= 0xff ? `\\x${hex}` : `\\u${hex}`;
    return upper ? escaped.replace(hex, hex.toUpperCase()) : escaped;
  });
}

/** A string como o bundle pode trazê-la: crua ou com o não-ASCII em `\xNN`/`\uNNNN`. */
function encodings(text) {
  const forms = [text];
  for (const latin of [false, true])
    for (const upper of [false, true]) forms.push(escapeNonAscii(text, { latin, upper }));
  return [...new Set(forms)];
}

/** Os arquivos que contêm alguma marca dos textos legais. `read(path)` devolve o conteúdo. */
function legalLeaks(paths, read, markers) {
  const forms = markers.flatMap(encodings);
  return [...new Set(paths)].filter((path) => {
    const content = read(path).toString();
    return forms.some((form) => content.includes(form));
  });
}

const kb = (bytes) => `${(bytes / 1000).toFixed(1)} KB`;

/** O relatório que o script imprime, de uma primeira tela. */
function report({ files, total, limit, ok }, name = 'primeira tela') {
  const lines = files.map((file) => `  ${kb(file.gzip).padStart(10)}  ${file.path}`);
  lines.push(`  ${kb(total).padStart(10)}  total da ${name} (limite ${kb(limit)}, gzip)`);
  lines.unshift(ok ? `Orçamento do web, ${name}: dentro do limite.` : `Orçamento do web, ${name}: ESTOUROU o limite.`);
  return lines.join('\n');
}

module.exports = {
  asyncChunksOf,
  CHUNK_DIR,
  encodings,
  FIRST_SCREENS,
  LIMIT,
  gzipSize,
  legalLeaks,
  legalMarkers,
  measure,
  pwaProblems,
  report,
  routeChunks,
  scriptsOf,
};
