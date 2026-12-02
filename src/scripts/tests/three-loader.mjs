// Crochet de chargement pour les tests qui construisent de la 3D sans navigateur : dans l'application,
// « three » est résolu par l'import map de index.html ; ici, on lui donne les mêmes cibles.
// Utilisation (voir three-env.mjs) : register('./three-loader.mjs', import.meta.url).

const root = new URL('../three/', import.meta.url).href;

export async function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: `${root}three.webgpu.mjs`, shortCircuit: true };
  if (specifier.startsWith('three/addons/')) return { url: `${root}addons/${specifier.slice('three/addons/'.length)}`, shortCircuit: true };
  return next(specifier, context);
}
