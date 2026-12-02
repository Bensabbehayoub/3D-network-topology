import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../../assets/models/tools/build-site.mjs';

const SITE = fileURLToPath(new URL('../..', import.meta.url)); // src/

test('build : dist/ contient le site, sans les tests ni les outils', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-'));
  try {
    const { files } = buildSite(SITE, out);
    const has = (file) => fs.existsSync(path.join(out, file));
    for (const file of ['index.html', 'sw.mjs', 'manifest.json', 'precache-manifest.mjs', '.nojekyll',
      'styles/styles.css', 'scripts/main.mjs', 'scripts/three/three.webgpu.mjs', 'scenarios/index.json',
      'assets/models/pc.glb', 'assets/icons/icon-192.png']) {
      assert.ok(has(file), `${file} manque dans dist/`);
    }
    assert.ok(!has('scripts/tests'), 'les tests ne sont pas publiés');
    assert.ok(!has('assets/models/tools'), 'les outils ne sont pas publiés');
    assert.ok(files > 100, 'la liste du cache est remplie');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
