// Manipulation directe en VR (src/scripts/xr/directMath.mjs) : poignet, rails, fiche.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { twistAbout, tighteningAbout, railGuide, plugGuide, pulledOut } from '../xr/directMath.mjs';

const about = (axis, angle) => [axis[0] * Math.sin(angle / 2), axis[1] * Math.sin(angle / 2), axis[2] * Math.sin(angle / 2), Math.cos(angle / 2)];
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

test('poignet : la rotation autour de l\'axe de la vis, quelle que soit la pose de la main', () => {
  const start = about([1, 0, 0], 0.7); // la main penchée, de travers
  const turned = mul(about([0, 0, 1], 0.4), start); // puis tournée de 0,4 rad autour de +z (le monde)
  assert.ok(Math.abs(twistAbout(start, turned, [0, 0, 1]) - 0.4) < 1e-9);
  // Une rotation autour d'un autre axe ne compte pas.
  const tilted = mul(about([0, 1, 0], 0.5), start);
  assert.ok(Math.abs(twistAbout(start, tilted, [0, 0, 1])) < 1e-9);
  // Serrer : sens des aiguilles d'une montre vu de face (autour de -out).
  const out = [0, 0, 1];
  const clockwise = mul(about([0, 0, -1], Math.PI / 4), start);
  assert.ok(Math.abs(tighteningAbout(start, clockwise, out) - Math.PI / 4) < 1e-9);
  assert.ok(tighteningAbout(start, turned, out) < 0, 'dans l\'autre sens, on desserre');
});

test('rails : guidé dans l\'axe devant l\'emplacement, ce qui reste à pousser jusqu\'à la butée', () => {
  const frontZ = 0.34; const depth = 0.5; // un routeur de 50 cm, façade à 34 cm du centre de la baie
  const finalZ = frontZ - depth / 2;
  assert.deepEqual(railGuide([0.02, 1, finalZ + 0.3], frontZ, depth), { guided: true, d: 0.3 });
  assert.equal(railGuide([0.02, 1, finalZ], frontZ, depth).d, 0, 'en butée');
  assert.equal(railGuide([0.3, 1, finalZ + 0.3], frontZ, depth).guided, false, 'pas dans l\'axe');
  assert.equal(railGuide([0, 1, finalZ + 1.5], frontZ, depth).guided, false, 'trop loin devant');
});

test('fiche : guidée dans l\'axe de la prise, enfoncée jusqu\'au fond ; tirer la fait venir', () => {
  const port = [0, 1, 0]; const out = [0, 0, 1];
  const near = plugGuide([0.005, 1, 0.03], [0, 0, 1], port, out);
  assert.equal(near.guided, true);
  assert.ok(Math.abs(near.depth - 0.03) < 1e-9);
  assert.equal(plugGuide([0, 1, -0.002], [0, 0, 1], port, out).depth, 0, 'au fond');
  assert.equal(plugGuide([0.05, 1, 0.03], [0, 0, 1], port, out).guided, false, 'à côté de la prise');
  assert.equal(plugGuide([0, 1, 0.03], [1, 0, 0], port, out).guided, false, 'fiche de travers');
  assert.equal(pulledOut([0, 1, 0.01], [0, 1, 0.06], out), true);
  assert.equal(pulledOut([0, 1, 0.01], [0.06, 1, 0.01], out), false, 'tirer de côté ne la sort pas');
});
