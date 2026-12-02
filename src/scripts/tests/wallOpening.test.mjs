// Mur percé d'une porte (render/wallOpening.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';

const { wallGeometry, stripSegments, DOOR_OPENING } = await import('../render/wallOpening.mjs');

test('mur percé : couvre le mur sauf la porte, du sol à la hauteur de l\'ouverture', () => {
  const opening = { center: 1, width: 1, height: 2 };
  const geometry = wallGeometry(10, 3, opening);
  geometry.computeBoundingBox();
  assert.deepEqual([geometry.boundingBox.min.x, geometry.boundingBox.max.x], [-5, 5]);
  assert.deepEqual([geometry.boundingBox.min.y, geometry.boundingBox.max.y], [-1.5, 1.5]);
  // Aire du mur plein (30 m²) moins celle de la porte (1 × 2).
  const position = geometry.attributes.position;
  const index = geometry.index;
  let area = 0;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i)); b.fromBufferAttribute(position, index.getX(i + 1)); c.fromBufferAttribute(position, index.getX(i + 2));
    area += new THREE.Triangle(a, b, c).getArea();
  }
  assert.ok(Math.abs(area - 28) < 1e-6, `aire ${area}`);
});

test('mur sans porte : un rectangle plein', () => {
  const geometry = wallGeometry(4, 3, null);
  const position = geometry.attributes.position;
  let area = 0;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < geometry.index.count; i += 3) {
    a.fromBufferAttribute(position, geometry.index.getX(i)); b.fromBufferAttribute(position, geometry.index.getX(i + 1)); c.fromBufferAttribute(position, geometry.index.getX(i + 2));
    area += new THREE.Triangle(a, b, c).getArea();
  }
  assert.ok(Math.abs(area - 12) < 1e-6);
});

test('bandeaux : deux tronçons de part et d\'autre de la porte, ou un seul sans porte', () => {
  assert.deepEqual(stripSegments(6, null), [{ x: 0, w: 6 }]);
  const parts = stripSegments(10, { center: 1, width: 1, height: 2 });
  assert.equal(parts.length, 2);
  assert.ok(Math.abs(parts[0].w + parts[1].w + 1 - 10) < 1e-9, 'tout le mur sauf la porte');
  assert.ok(parts[0].x + parts[0].w / 2 <= 0.5 + 1e-9 && parts[1].x - parts[1].w / 2 >= 1.5 - 1e-9);
  // Une porte contre un bord : un seul tronçon.
  assert.equal(stripSegments(10, { center: -4.5, width: 1, height: 2 }).length, 1);
});

test('passage : large (≥ 2,5 m) et plus haut qu une porte, mais sous le plafond du labo', () => {
  assert.ok(DOOR_OPENING.width >= 2.5 && DOOR_OPENING.height > 2.15 && DOOR_OPENING.height < 3);
});
