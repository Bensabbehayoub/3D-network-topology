// Câble souple (src/scripts/render/rope.mjs) : il pend, se déroule, se pose au sol.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRope, stepRope, ropeLength, slackFor } from '../render/rope.mjs';

/** Laisse la corde se stabiliser (`seconds` à 60 images par seconde). */
function settle(rope, ends, seconds = 3) {
  for (let t = 0; t < seconds; t += 1 / 60) stepRope(rope, { ...ends, dt: 1 / 60 });
  return rope.points;
}
const lowest = (points) => Math.min(...points.map((p) => p[1]));

test('corde : tenue par ses deux bouts, elle pend au milieu et garde sa longueur', () => {
  const from = [0, 1.2, 0];
  const to = [1, 1.2, 0];
  const rope = createRope({ from, to, length: 1.4 });
  const points = settle(rope, { from, to });
  assert.deepEqual(points[0], from);
  assert.deepEqual(points.at(-1), to);
  const middle = points[Math.floor(points.length / 2)];
  assert.ok(middle[1] < 1.2 - 0.3, `elle pend (${middle[1].toFixed(2)})`);
  assert.ok(Math.abs(middle[0] - 0.5) < 0.05, 'symétrique');
  assert.ok(Math.abs(ropeLength(rope) - 1.4) < 0.03, 'elle ne s\'allonge pas sous son poids');
});

test('corde : elle sort de la fiche dans son axe', () => {
  const from = [0, 1, 0];
  const to = [0.6, 1, 0];
  const rope = createRope({ from, to, length: 1 });
  const points = settle(rope, { from, to, fromDir: [0, 0, 1] });
  assert.ok(points[1][2] > 0.03 && Math.abs(points[1][1] - 1) < 1e-9, 'le premier segment part le long de +z');
});

test('corde : quand Steve s\'éloigne, le rouleau en donne ; quand il revient, il réenroule le mou en trop', () => {
  const port = [0, 1, 0];
  const rope = createRope({ from: port, to: [0.6, 1, 0], length: 1, payout: true, segments: 30 });
  let hand = [0.6, 1, 0];
  settle(rope, { from: port, to: hand }, 1);
  // Il recule de 3 m, pas à pas.
  for (let x = 0.6; x <= 3.6; x += 0.02) {
    hand = [x, 1, 0];
    stepRope(rope, { from: port, to: hand, dt: 1 / 60 });
  }
  assert.ok(rope.length >= 3.5, `déroulée (${rope.length.toFixed(2)} m)`);
  // Il revient près de la prise : le câble ne s'enroule pas d'un coup, puis le mou en trop revient sur le rouleau.
  for (let x = 3.6; x >= 0.4; x -= 0.03) stepRope(rope, { from: port, to: [x, 1, 0], dt: 1 / 60 });
  assert.ok(rope.length > slackFor(0.4), 'encore du mou juste après');
  settle(rope, { from: port, to: [0.4, 1, 0] }, 5);
  assert.ok(Math.abs(rope.length - slackFor(0.4)) < 1e-9, `réenroulé jusqu'à un mou raisonnable (${rope.length.toFixed(2)} m)`);
  assert.ok(rope.points.every((p) => p[1] >= rope.floor + rope.radius - 1e-9), 'jamais sous le sol');
});

test('corde : le mou d\'un câble branché bas se pose au sol', () => {
  const port = [0, 0.25, 0]; // une prise près du sol
  const hand = [0.8, 1.1, 0];
  const rope = createRope({ from: port, to: hand, length: 2.2, payout: true, segments: 30 });
  const points = settle(rope, { from: port, to: hand }, 4);
  assert.ok(lowest(points) <= rope.radius + 1e-6, 'il touche le sol');
  assert.ok(points.every((p) => p[1] >= rope.floor + rope.radius - 1e-9));
  // Posé au sol, il ne s'y empile pas : ses points y sont étalés, pas entassés sous la main.
  const onFloor = points.filter((p) => p[1] <= rope.radius + 1e-3).map((p) => p[0]);
  assert.ok(Math.max(...onFloor) - Math.min(...onFloor) > 0.2, 'étalé au sol');
});

test('corde : une longueur fixe ne se déroule pas (cordon entre le rouleau et la fiche)', () => {
  const rope = createRope({ from: [0, 1, 0], to: [0.2, 1, 0], length: 0.4 });
  for (let i = 0; i < 120; i += 1) stepRope(rope, { from: [0, 1, 0], to: [0.3, 1, 0], dt: 1 / 60 });
  assert.equal(rope.length, 0.4);
});

test('corde : après une téléportation, elle repart en arc au lieu de s\'étirer d\'un coup', () => {
  const rope = createRope({ from: [0, 1, 0], to: [0.5, 1, 0], length: 0.8, payout: true });
  settle(rope, { from: [0, 1, 0], to: [0.5, 1, 0] }, 1);
  stepRope(rope, { from: [0, 1, 0], to: [6, 1, 0], dt: 1 / 60 });
  assert.ok(rope.length >= 6, 'déroulée jusqu\'à la nouvelle place');
  assert.ok(rope.points.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), 'stable');
});

test('corde : calculée sur place, sans nouveaux tableaux à chaque image (pas de ramasse-miettes en VR)', () => {
  const from = [0, 1, 0];
  const to = [1.2, 1.1, 0.2];
  const rope = createRope({ from, to, length: 2, segments: 30, payout: true });
  settle(rope, { from, to, fromDir: [0, 0, 1] }, 0.5);
  const points = rope.points;
  const first = points[5];
  const before = rope.previous[5];
  for (let i = 0; i < 120; i += 1) stepRope(rope, { from, to: [1.2 + Math.sin(i / 20) * 0.1, 1.1, 0.2], fromDir: [0, 0, 1], toDir: [0, 1, 0], dt: 1 / 72 });
  assert.equal(rope.points, points, 'le même tableau de points');
  assert.equal(rope.points[5], first, 'les mêmes points, déplacés');
  assert.equal(rope.previous[5], before);
});
