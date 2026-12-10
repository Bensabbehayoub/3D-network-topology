// Différence entre deux versions d'un même réseau (patron Observer à grain fin).
//
// Une modification du réseau affiché (geste du laboratoire, éditeur, console, correction du
// diagnostic) ne publie plus « scenario:loaded », qui fait tout reconstruire, mais
// « scenario:changed » avec cette différence : chaque abonné ne refait que ce qui a changé
// (un équipement ajouté, un câble retiré, un meuble déplacé…). Fonctions pures, sans DOM.

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Compare deux listes d'objets portant un `id` : { added, removed, changed } (identifiants, dans l'ordre). */
export function diffById(before = [], after = []) {
  const old = new Map(before.map((item) => [item.id, item]));
  const now = new Map(after.map((item) => [item.id, item]));
  return {
    added: after.filter((item) => !old.has(item.id)).map((item) => item.id),
    removed: before.filter((item) => !now.has(item.id)).map((item) => item.id),
    changed: after.filter((item) => old.has(item.id) && !same(old.get(item.id), item)).map((item) => item.id),
  };
}

const touched = (part) => part.added.length + part.removed.length + part.changed.length > 0;

/**
 * Ce qui distingue `after` de `before` :
 *   - devices, links : { added, removed, changed } (identifiants) ;
 *   - lab : le plan de la salle (meubles, accessoires, dimensions) a changé ;
 *   - rest : autre chose a changé (titre, étapes, protocoles, explications…) ;
 *   - empty : rien n'a changé.
 * Sans `before` (premier réseau), tout est « ajouté ».
 */
export function diffScenario(before, after) {
  const prev = before || {};
  const next = after || {};
  const devices = diffById(prev.devices, next.devices);
  const links = diffById(prev.links, next.links);
  const lab = !same(prev.lab, next.lab);
  const others = (scenario) => Object.fromEntries(Object.entries(scenario).filter(([key]) => !['devices', 'links', 'lab'].includes(key)));
  const rest = !same(others(prev), others(next));
  return { devices, links, lab, rest, empty: !touched(devices) && !touched(links) && !lab && !rest };
}

/**
 * Ce qui, dans un équipement, change son modèle 3D (type, modèle, apparence de marque, vis) :
 * deux définitions de même clé gardent le même objet 3D ; seuls sa place et son étiquette changent.
 */
export function modelKey(def) {
  if (!def) return '';
  return [def.type || '', def.model || '', def.look || '', def.looseScrews ? 'vis' : ''].join('|');
}
