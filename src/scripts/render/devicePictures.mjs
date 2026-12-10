// Images des équipements (src/assets/devices/<modèle>.png) : des vues des modèles 3D de l'application,
// affichées sur le plan 2D, sa palette et la table à dessin.

import { modelsOfType } from '../sim/catalog.mjs';

/** Identifiant du modèle d'un équipement (le modèle courant de son type s'il n'en précise pas). */
export const modelIdOf = (def) => def.model || modelsOfType(def.type)[0].id;

export const pictureUrl = (model) => new URL(`../../assets/devices/${model}.png`, import.meta.url).href;

const cache = new Map();

/** L'image du modèle si elle est chargée, sinon null (`onReady` est alors appelé à son arrivée). */
export function pictureOf(model, onReady) {
  if (typeof Image === 'undefined') return null;
  let image = cache.get(model);
  if (!image) {
    image = new Image();
    image.src = pictureUrl(model);
    cache.set(model, image);
  }
  if (image.complete && image.naturalWidth) return image;
  if (onReady) image.addEventListener('load', onReady, { once: true });
  return null;
}
