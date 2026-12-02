import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listFiles, buildManifest, render } from '../../assets/models/tools/generate-precache.mjs';

function fakeSite() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'precache-'));
  const write = (file, content = 'x') => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  };
  // Racine du site = src/ du dépôt.
  ['index.html', 'styles/styles.css', 'manifest.json', 'sw.mjs', 'README.md',
    'scripts/main.mjs', 'scripts/simulation.mjs', 'scripts/ui/index-ui.mjs', 'scenarios/ping.json',
    'assets/models/pc.glb', 'scripts/three/three.module.mjs', 'scripts/three/LICENSE',
    'scripts/tests/a.test.mjs', 'assets/models/tools/serve.mjs', 'scripts/.DS_Store'].forEach((file) => write(file));
  return { root, write };
}

test('pré-cache : seuls les fichiers utiles au navigateur sont listés', () => {
  const { root } = fakeSite();
  assert.deepEqual(listFiles(root), [
    'assets/models/pc.glb', 'index.html', 'manifest.json', 'scenarios/ping.json',
    'scripts/main.mjs', 'scripts/simulation.mjs', 'scripts/three/three.module.mjs', 'scripts/ui/index-ui.mjs',
    'styles/styles.css',
  ]);
});

test('pré-cache : la version change quand un fichier change', () => {
  const { root, write } = fakeSite();
  const before = buildManifest(root);
  assert.equal(buildManifest(root).version, before.version, 'même contenu = même version');
  assert.equal(before.files[0], './', 'la page d\'accueil est en cache');
  write('scenarios/ping.json', 'modifié');
  assert.notEqual(buildManifest(root).version, before.version);
  write('scenarios/tcp.json');
  assert.ok(buildManifest(root).files.includes('scenarios/tcp.json'), 'un fichier ajouté est pris tout seul');
});

test('pré-cache : le fichier généré définit self.__PRECACHE', () => {
  const self = {};
  new Function('self', render({ version: 'abc', files: ['./'] }))(self);
  assert.deepEqual(self.__PRECACHE, { version: 'abc', files: ['./'] });
});

test('pré-cache : tous les fichiers du vrai dépôt existent', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url)); // src/, la racine du site // fileURLToPath : chemin correct aussi sous Windows
  for (const file of listFiles()) assert.ok(fs.existsSync(path.join(root, file)), file);
  assert.ok(listFiles().includes('index.html'));
});
