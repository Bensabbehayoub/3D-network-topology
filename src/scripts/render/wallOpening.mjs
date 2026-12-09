// Mur percé d'une porte : les deux salles du laboratoire (la salle du labo et la salle des équipements)
// se touchent par leur porte ; ouvrir le vantail laisse voir l'autre salle à travers le mur.
//
// Géométrie pure (Three.js sans rendu), testée dans src/scripts/tests/wallOpening.test.mjs.
// Repère du mur : x le long du mur (0 = son milieu), y vers le haut (0 = le sol).

import * as THREE from 'three';

/** Passage entre les deux salles : une large ouverture sans porte ni vantail. */
export const DOOR_OPENING = Object.freeze({ width: 3, height: 2.6 });

/** Une ouverture, une liste d'ouvertures ou rien → liste triée le long du mur. */
const listOf = (openings) => (!openings ? [] : (Array.isArray(openings) ? openings : [openings])).slice().sort((a, b) => a.center - b.center);

/**
 * Mur plein de `width` × `height`, percé de portes (du sol à `opening.height`) centrées en `opening.center`.
 * `openings` : une ouverture, une liste d'ouvertures qui ne se chevauchent pas (un couloir), ou null.
 * Les coordonnées de texture sont en mètres (pour une texture qui se répète : `repeat` = 1 / taille du motif).
 * Le mur est centré verticalement (comme un PlaneGeometry) : on le place par son milieu.
 * @param {number} width
 * @param {number} height
 * @param {{ center: number, width: number, height: number }|Array|null} openings
 */
export function wallGeometry(width, height, openings) {
  const shape = new THREE.Shape();
  const left = -width / 2;
  const right = width / 2;
  shape.moveTo(left, 0);
  for (const opening of listOf(openings)) {
    const from = opening.center - opening.width / 2;
    const to = opening.center + opening.width / 2;
    shape.lineTo(from, 0); shape.lineTo(from, opening.height); shape.lineTo(to, opening.height); shape.lineTo(to, 0);
  }
  shape.lineTo(right, 0); shape.lineTo(right, height); shape.lineTo(left, height);
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.translate(0, -height / 2, 0);
  return geometry;
}

/**
 * Tronçons d'un bandeau (plinthe, soubassement, liseré) qui court le long du mur sans traverser les portes :
 * [{ x: centre du tronçon, w: longueur }].
 */
export function stripSegments(width, openings) {
  const parts = [];
  let cursor = -width / 2;
  for (const opening of listOf(openings)) {
    const from = opening.center - opening.width / 2;
    if (from > cursor) parts.push({ x: (cursor + from) / 2, w: from - cursor });
    cursor = Math.max(cursor, opening.center + opening.width / 2);
  }
  if (cursor < width / 2) parts.push({ x: (cursor + width / 2) / 2, w: width / 2 - cursor });
  return parts;
}
