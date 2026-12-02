// Mur percé d'une porte : les deux salles du laboratoire (la salle du labo et la salle des équipements)
// se touchent par leur porte ; ouvrir le vantail laisse voir l'autre salle à travers le mur.
//
// Géométrie pure (Three.js sans rendu), testée dans src/scripts/tests/wallOpening.test.mjs.
// Repère du mur : x le long du mur (0 = son milieu), y vers le haut (0 = le sol).

import * as THREE from 'three';

/** Passage entre les deux salles : une large ouverture sans porte ni vantail. */
export const DOOR_OPENING = Object.freeze({ width: 3, height: 2.6 });

/**
 * Mur plein de `width` × `height`, percé d'une porte (du sol à `opening.height`) centrée en `opening.center`.
 * Les coordonnées de texture sont en mètres (pour une texture qui se répète : `repeat` = 1 / taille du motif).
 * Le mur est centré verticalement (comme un PlaneGeometry) : on le place par son milieu.
 * @param {number} width
 * @param {number} height
 * @param {{ center: number, width: number, height: number }|null} opening
 */
export function wallGeometry(width, height, opening) {
  const shape = new THREE.Shape();
  const left = -width / 2;
  const right = width / 2;
  if (!opening) {
    shape.moveTo(left, 0); shape.lineTo(right, 0); shape.lineTo(right, height); shape.lineTo(left, height);
  } else {
    const from = opening.center - opening.width / 2;
    const to = opening.center + opening.width / 2;
    shape.moveTo(left, 0);
    shape.lineTo(from, 0); shape.lineTo(from, opening.height); shape.lineTo(to, opening.height); shape.lineTo(to, 0);
    shape.lineTo(right, 0); shape.lineTo(right, height); shape.lineTo(left, height);
  }
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.translate(0, -height / 2, 0);
  return geometry;
}

/**
 * Tronçons d'un bandeau (plinthe, soubassement, liseré) qui court le long du mur sans traverser la porte :
 * [{ x: centre du tronçon, w: longueur }].
 */
export function stripSegments(width, opening) {
  if (!opening) return [{ x: 0, w: width }];
  const left = -width / 2;
  const right = width / 2;
  const from = opening.center - opening.width / 2;
  const to = opening.center + opening.width / 2;
  const parts = [];
  if (from > left) parts.push({ x: (left + from) / 2, w: from - left });
  if (to < right) parts.push({ x: (to + right) / 2, w: right - to });
  return parts;
}
