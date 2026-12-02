// Environnement minimal pour construire des objets Three.js dans Node, sans navigateur ni carte graphique :
//   - « three » est résolu comme dans l'application (three-loader.mjs) ;
//   - `document.createElement('canvas')` rend un canevas dont le contexte 2D ignore tout dessin
//     (les textures de façade se construisent, sans pixels : on teste la géométrie, pas l'image).
// À importer AVANT tout module de rendu : `import './three-env.mjs'` puis `await import('../render/…')`.

import { register } from 'node:module';

register('./three-loader.mjs', import.meta.url);

const noop = () => {};
const context = new Proxy({}, {
  get: (target, name) => {
    if (name === 'createLinearGradient' || name === 'createRadialGradient') return () => ({ addColorStop: noop });
    if (name === 'measureText') return () => ({ width: 10 });
    return target[name] ?? noop;
  },
  set: (target, name, value) => { target[name] = value; return true; },
});

globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => context, style: {} }),
};
globalThis.window = globalThis.window || { matchMedia: () => ({ matches: false }) };

export const THREE = await import('three');
