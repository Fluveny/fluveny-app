#!/usr/bin/env node
// node scripts/bundle-budget.mjs [dist] (no mise run check, depois do expo export -p web)
// Para cada uma das duas primeiras telas (6.1: a página pública em / e a casa do
// App em /app, onde o PWA abre), soma o gzip dos scripts do index.html do export
// e dos chunks das rotas dela (layout raiz e a página). Acima de 500 KB, sai com 1
// (NFR11, 1.22). Imprime o total e o peso de cada arquivo. Também falha se algum
// texto legal (src/legal/privacy.ts, terms.ts) entrou numa primeira tela ou se o
// export perdeu o manifesto (o <link> no index.html ou o manifest.json no dist).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import budget from './lib/budget.cjs';

const { asyncChunksOf, FIRST_SCREENS, legalLeaks, legalMarkers, measure, pwaProblems, report, routeChunks, scriptsOf } =
  budget;

const LEGAL_SOURCES = ['privacy.ts', 'terms.ts'].map((file) => new URL(`../src/legal/${file}`, import.meta.url));

function main() {
  const dist = process.argv[2] ?? 'dist';
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const scripts = scriptsOf(html);
  if (scripts.length === 0) throw new Error(`nenhum <script> em ${join(dist, 'index.html')}`);
  // Os chunks de rota estão no mapa do `entry` (o contexto de rotas do expo-router).
  const entries = scripts.filter((path) => /\/entry-[^/]+\.js$/.test(path));
  if (entries.length !== 1) throw new Error(`esperado um script entry-*.js no index.html; achei ${entries.length}`);
  const files = asyncChunksOf(readFileSync(join(dist, entries[0]), 'utf8'));
  const read = (path) => readFileSync(join(dist, path));
  const markers = LEGAL_SOURCES.flatMap((path) => legalMarkers(readFileSync(path, 'utf8')));
  if (markers.length === 0) throw new Error('nenhuma marca dos textos legais em src/legal/privacy.ts e terms.ts');
  let failed = false;
  for (const screen of FIRST_SCREENS) {
    const paths = [...scripts, ...routeChunks(files, screen.routes)];
    const result = measure(paths, read);
    console.log(report(result, screen.name));
    const leaks = legalLeaks(paths, read, markers);
    for (const leak of leaks) console.error(`Texto legal na ${screen.name}: ${leak}. Importe só src/legal/paths.ts.`);
    if (!result.ok || leaks.length > 0) failed = true;
  }
  const problems = pwaProblems(html, existsSync(join(dist, 'manifest.json')));
  for (const problem of problems) console.error(`App web não instalável: ${problem}`);
  if (failed || problems.length > 0) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error(`bundle-budget falhou: ${error.message}`);
  process.exitCode = 1;
}
