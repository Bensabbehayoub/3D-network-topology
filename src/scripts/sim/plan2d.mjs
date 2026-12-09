// Plan 2D d'une topologie : la grille sur laquelle on pose les équipements vus de dessus, et le passage
// du plan à la salle 3D. Module pur (sans DOM ni Three.js), testé dans src/scripts/tests/plan2d.test.mjs.
//
// Coordonnées : celles de la scène (def.position = [x, 0, z]), 1 unité = 50 cm dans la salle. En haut
// du plan : le fond de la salle (-z) ; en bas : l'entrée (+z).

/** Pas de la grille : 1,75 m dans la salle, plus que le plus grand meuble (bureau 1,4 × 1,5 m, baie 1,24 m). */
export const GRID = 3.5;
/** Demi-largeur et demi-profondeur du plan, en cases : 9 × 7 cases, soit une salle d'environ 20 × 16 m. */
export const COLUMNS = 4;
export const ROWS = 3;

const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

/** Case de la grille la plus proche d'un point : [x, 0, z]. */
export function snap(x, z) {
  return [clamp(Math.round(x / GRID), COLUMNS) * GRID + 0, 0, clamp(Math.round(z / GRID), ROWS) * GRID + 0];
}

/** Un équipement trop près de (x, z) pour que leurs meubles tiennent côte à côte ? */
export function isTaken(draft, x, z, ignoreId = null) {
  return draft.devices.some((def) => def.id !== ignoreId
    && Math.abs(def.position[0] - x) < GRID - 0.01 && Math.abs(def.position[2] - z) < GRID - 0.01);
}

/** Case libre la plus proche de (x, z), ou null si le plan est plein. */
export function freeCell(draft, x = 0, z = 0, ignoreId = null) {
  let best = null;
  let distance = Infinity;
  for (let column = -COLUMNS; column <= COLUMNS; column += 1) {
    for (let row = -ROWS; row <= ROWS; row += 1) {
      const cx = column * GRID + 0;
      const cz = row * GRID + 0;
      const d = Math.hypot(cx - x, cz - z);
      if (d < distance && !isTaken(draft, cx, cz, ignoreId)) { best = [cx, 0, cz]; distance = d; }
    }
  }
  return best;
}

/** Zone dessinée : la grille entière, élargie aux équipements qui en sortent (scénarios existants). */
export function extentOf(scenario) {
  let x = (COLUMNS + 0.5) * GRID;
  let z = (ROWS + 0.5) * GRID;
  for (const def of (scenario && scenario.devices) || []) {
    x = Math.max(x, Math.abs(def.position[0]) + GRID / 2);
    z = Math.max(z, Math.abs(def.position[2]) + GRID / 2);
  }
  return { x, z };
}

const placesOf = (scenario) => JSON.stringify(((scenario && scenario.devices) || [])
  .map((def) => [def.id, def.position[0], def.position[2]]).sort((a, b) => a[0].localeCompare(b[0])));

/**
 * Le réseau à appliquer. Si des équipements ont été ajoutés, retirés ou déplacés, la salle est
 * réaménagée d'après le plan (le champ `lab`, qui fixe les meubles, est abandonné) ; si seuls les
 * câbles ont changé, l'aménagement de la salle est gardé tel quel.
 */
export function planToApply(original, plan) {
  if (placesOf(original) === placesOf(plan)) return plan;
  const next = { ...plan };
  delete next.lab;
  return next;
}

/**
 * Un chemin de câbles mène-t-il de `from` à `to` ? On ne traverse que les switchs, routeurs et
 * pare-feu : un poste ou un serveur ne relaie rien.
 */
export function connected(draft, from, to) {
  const end = (value) => value.slice(0, value.indexOf(':'));
  const relays = new Set(draft.devices.filter((d) => d.type !== 'host' && d.type !== 'server').map((d) => d.id));
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length) {
    const id = queue.shift();
    for (const link of draft.links) {
      const next = end(link.a) === id ? end(link.b) : end(link.b) === id ? end(link.a) : null;
      if (!next || seen.has(next)) continue;
      if (next === to) return true;
      seen.add(next);
      if (relays.has(next)) queue.push(next);
    }
  }
  return false;
}
