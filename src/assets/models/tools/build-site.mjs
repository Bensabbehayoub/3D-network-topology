// Construit le site prêt à publier dans dist/ : la même construction sert à Vercel, à GitHub
// Pages (CI) et à l'archive des releases, pour que les trois publient exactement la même chose.
//
//   node src/assets/models/tools/build-site.mjs        (ou : npm run build)
//
// Étapes : générer src/precache-manifest.mjs (liste du cache hors ligne), puis copier src/,
// racine du site, dans dist/ sans les dossiers réservés au développement (tests, outils).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOT_PUBLISHED, OUTPUT, buildManifest, render } from './generate-precache.mjs';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'); // src/
const REPO_ROOT = path.dirname(SITE_ROOT);
export const DIST = path.join(REPO_ROOT, 'dist');

/**
 * Construit le site de `root` dans `out` (vidé au préalable).
 * @returns {{ files: number, version: string }}
 */
export function buildSite(root = SITE_ROOT, out = DIST) {
  const manifest = buildManifest(root);
  fs.writeFileSync(path.join(root, OUTPUT), render(manifest));

  fs.rmSync(out, { recursive: true, force: true });
  const excluded = new Set(NOT_PUBLISHED.map((directory) => path.join(root, directory)));
  fs.cpSync(root, out, { recursive: true, filter: (source) => !excluded.has(source) });
  // .nojekyll : GitHub Pages sert le site tel quel (sans traitement Jekyll).
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  return { files: manifest.files.length, version: manifest.version };
}

// Exécuté directement (et non importé par un test) ? Comparaison sur le nom du fichier : elle
// reste juste sous Windows, où la casse de la lettre du lecteur peut varier.
if (process.argv[1] && import.meta.url.endsWith('/' + path.basename(process.argv[1]))) {
  const { files, version } = buildSite();
  console.log(`dist/ : site construit (${files} fichiers en cache, version ${version})`);
}
