#!/usr/bin/env node
// npm run api:sync [sha]
// Copia o openapi/openapi.json da API num sha da `main` (padrão: a ponta da
// `main`) para src/api/openapi.json, grava o lock (sha e sha256) e regenera
// src/api/schema.d.ts. No mesmo sha, copia o content/schema/render-vectors.json
// para src/renderer/render-vectors.json, com o lock dele (AD-8), e o
// content/schema/countries.json para src/player/countries.json (1.13) e, para o
// formulário de Atividade do Painel (8.4), grava src/api/editor-widgets.json (o
// registro de `widget` do EditorForm.java) e src/api/mocks/editor-schema.json (os
// arquivos de content/schema, o fixture do mock), com o src/api/editor.lock (sha e
// sha256 das duas, que o api:check confere sem rede) e, para o mock do Painel (8.7), o
// src/api/mocks/unit-1-unit-content.json (as Expressões Úteis e os Badges do
// src/test/resources/content-fixtures/units/unit-1/unit.json, a fixture congelada na 8.10), com o lock dele. É o único jeito de mudar esses
// arquivos (AD-11).
// Atômico: baixa e gera os tipos numa pasta temporária; só então grava os doze
// arquivos como temporários na pasta de destino e os renomeia no fim (o rename
// na mesma pasta não deixa arquivo pela metade).
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import api from './lib/api.cjs';

const {
  API_REPO,
  CONTRACT_PATH,
  COPY,
  LOCK,
  TYPES,
  VECTORS_COPY,
  VECTORS_LOCK,
  VECTORS_PATH,
  COUNTRIES_COPY,
  COUNTRIES_LOCK,
  COUNTRIES_PATH,
  EDITOR_WIDGETS_COPY,
  EDITOR_SCHEMA_COPY,
  EDITOR_LOCK,
  UNIT_CONTENT_COPY,
  UNIT_CONTENT_LOCK,
  UNIT_CONTENT_PATH,
  unitContentAt,
  editorLock,
  contractAt,
  editorAt,
  countriesAt,
  mainSha,
  sha256,
  shaOnMain,
  typesFrom,
  vectorsAt,
  withTempDir,
} = api;

async function main() {
  const ref = process.argv[2];
  const sha = ref ? await shaOnMain(ref) : await mainSha();
  const contract = await contractAt(sha);
  JSON.parse(contract); // falha cedo se não for JSON
  const vectors = await vectorsAt(sha);
  JSON.parse(vectors);
  const countries = await countriesAt(sha);
  JSON.parse(countries);
  const editor = await editorAt(sha);
  const unitContent = await unitContentAt(sha);

  const types = withTempDir((dir) => {
    const copy = join(dir, 'openapi.json');
    writeFileSync(copy, contract);
    return typesFrom(copy);
  });
  const lock = { repo: API_REPO, path: CONTRACT_PATH, sha, sha256: sha256(contract) };
  const vectorsLock = { repo: API_REPO, path: VECTORS_PATH, sha, sha256: sha256(vectors) };
  const countriesLock = { repo: API_REPO, path: COUNTRIES_PATH, sha, sha256: sha256(countries) };
  const unitContentLock = { repo: API_REPO, path: UNIT_CONTENT_PATH, sha, sha256: sha256(unitContent) };

  const outputs = [
    [COPY, contract],
    [LOCK, JSON.stringify(lock, null, 2) + '\n'],
    [TYPES, types],
    [VECTORS_COPY, vectors],
    [VECTORS_LOCK, JSON.stringify(vectorsLock, null, 2) + '\n'],
    [COUNTRIES_COPY, countries],
    [COUNTRIES_LOCK, JSON.stringify(countriesLock, null, 2) + '\n'],
    [EDITOR_WIDGETS_COPY, editor.widgets],
    [EDITOR_SCHEMA_COPY, editor.schema],
    [EDITOR_LOCK, JSON.stringify(editorLock(sha, editor), null, 2) + '\n'],
    [UNIT_CONTENT_COPY, unitContent],
    [UNIT_CONTENT_LOCK, JSON.stringify(unitContentLock, null, 2) + '\n'],
  ];
  const temps = outputs.map(([target]) => `${target}.${process.pid}.tmp`);
  try {
    outputs.forEach(([, content], i) => writeFileSync(temps[i], content));
    outputs.forEach(([target], i) => renameSync(temps[i], target));
  } finally {
    for (const temp of temps) rmSync(temp, { force: true });
  }
  console.log(
    `Contrato de ${API_REPO}@${sha.slice(0, 12)} copiado; tipos regenerados; vetores de renderização, países, registro de widget, schema do editor e Expressões e Badges da unit-1 copiados.`,
  );
}

main().catch((error) => {
  console.error(`api:sync falhou: ${error.message}`);
  process.exit(1);
});
