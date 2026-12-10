// Mains de Steve en VR (src/scripts/xr/handPose.mjs) : articulations suivies et boutons des manettes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOINTS, CURL_ANGLES, readHand, controllerHand, nextPinch, nextFist, anglesOf, MODEL_HAND, measureHand, handFit, blendFit, armOf } from '../xr/handPose.mjs';

const SIDE = [1, 0, 0]; // axe x du poignet : doigts vers -z, dos de la main vers +y

/**
 * Fausse main : chaque doigt part de son métacarpe et plie vers la paume (-y) de `bends[i]` à
 * chaque articulation. `thumbTip` : où est le bout du pouce.
 */
function fakeHand(bends = [0, 0, 0], { thumbTip = [0.06, -0.01, -0.06] } = {}) {
  const joints = { wrist: [0, 0, 0] };
  ['index', 'middle', 'ring', 'pinky'].forEach((finger, f) => {
    let p = [0.03 - f * 0.02, 0, -0.03];
    let angle = 0;
    const lengths = [0.05, 0.04, 0.025, 0.02];
    ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].forEach((bone, i) => {
      joints[`${finger}-finger-${bone}`] = p;
      if (i === 4) return;
      if (i >= 1) angle += bends[i - 1];
      p = [p[0], p[1] - Math.sin(angle) * lengths[i], p[2] - Math.cos(angle) * lengths[i]];
    });
  });
  joints['thumb-metacarpal'] = [0.03, -0.01, -0.01];
  joints['thumb-phalanx-proximal'] = [0.05, -0.01, -0.03];
  joints['thumb-phalanx-distal'] = [0.06, -0.01, -0.045];
  joints['thumb-tip'] = thumbTip;
  return joints;
}

test('mains suivies : 25 articulations, une main ouverte a les doigts droits', () => {
  assert.equal(JOINTS.length, 25);
  const hand = readHand(fakeHand(), SIDE);
  for (const angles of hand.fingers) for (const a of angles) assert.ok(Math.abs(a) < 1e-9);
  assert.ok(hand.grip < 0.01);
});

test('mains suivies : les phalanges pliées vers la paume donnent leurs angles, la main fermée fait un poing', () => {
  const bends = [0.9, 1.1, 0.7];
  const hand = readHand(fakeHand(bends), SIDE);
  for (const angles of hand.fingers) angles.forEach((a, i) => assert.ok(Math.abs(a - bends[i]) < 1e-6, `${a} ≠ ${bends[i]}`));
  assert.ok(hand.grip > 0.8, 'presque fermée');
  // Plier vers le dos de la main (hyperextension) donne un angle négatif, borné.
  const back = readHand(fakeHand([-0.15, 0, 0]), SIDE);
  assert.ok(back.fingers[0][0] < 0 && back.fingers[0][0] >= -0.25);
  // Une articulation manquante : pas de main.
  const missing = fakeHand();
  delete missing['ring-finger-tip'];
  assert.equal(readHand(missing, SIDE), null);
});

test('mains suivies : pincer rapproche le bout du pouce de celui de l\'index', () => {
  const open = readHand(fakeHand(), SIDE);
  assert.ok(open.pinch > 0.05);
  const indexTip = fakeHand([0.5, 0.5, 0.3])['index-finger-tip'];
  const pinched = readHand(fakeHand([0.5, 0.5, 0.3], { thumbTip: [indexTip[0] + 0.01, indexTip[1], indexTip[2]] }), SIDE);
  assert.ok(pinched.pinch < 0.02);
  // Seuils avec hystérésis : pas de clignotement autour du seuil.
  assert.equal(nextPinch(false, 0.015), true);
  assert.equal(nextPinch(true, 0.03), true, 'encore pincé');
  assert.equal(nextPinch(true, 0.04), false);
  assert.equal(nextPinch(false, 0.03), false);
  assert.equal(nextFist(false, 0.8), true);
  assert.equal(nextFist(true, 0.6), true, 'encore fermé');
  assert.equal(nextFist(true, 0.4), false);
});

test('manettes : l\'index suit la gâchette, les autres doigts la poignée, le pouce les boutons', () => {
  const rest = controllerHand({ buttons: [{ value: 0 }, { value: 0 }, {}, { touched: false }, { touched: false }] });
  const pressed = controllerHand({ buttons: [{ value: 1 }, { value: 1 }, {}, { touched: true }, {}] });
  assert.ok(rest.curl[0] > 0.2 && rest.curl[0] < 0.4, 'index posé sur la gâchette');
  assert.ok(rest.curl[1] > 0.5, 'les doigts tiennent la poignée');
  assert.ok(pressed.curl[0] > rest.curl[0] + 0.5);
  assert.ok(pressed.grip > 0.9);
  assert.ok(pressed.thumb[0] > rest.thumb[0], 'le pouce descend sur un bouton');
  assert.deepEqual(anglesOf(1), [...CURL_ANGLES]);
  // Sans boutons (manette inconnue) : une main au repos, pas d'erreur.
  assert.ok(controllerHand(null).curl[1] > 0.5);
});

/** La fausse main, agrandie de `k` (toutes les articulations), et des rayons d'articulation de `r` mètres. */
const scaled = (joints, k) => Object.fromEntries(Object.entries(joints).map(([n, p]) => [n, p.map((v) => v * k)]));
const radii = (r) => Object.fromEntries(JOINTS.map((n) => [n, r]));

test('main de l\'utilisateur : mesurée sur ses articulations (fillPoses) et leurs rayons (fillJointRadii)', () => {
  const hand = fakeHand();
  const m = measureHand(hand, radii(0.009));
  assert.equal(m.fingers.length, 4);
  assert.ok(Math.abs(m.fingers[1].length - (0.04 + 0.025 + 0.02)) < 1e-9, 'trois phalanges du majeur');
  assert.equal(m.fingers[0].radius, 0.009);
  assert.equal(measureHand(hand, null).fingers[0].radius, null, 'sans rayons : épaisseur du modèle');
  const missing = { ...hand }; delete missing.wrist;
  assert.equal(measureHand(missing), null);
});

test('main de l\'utilisateur : la main dessinée prend sa taille (paume, longueur et épaisseur des doigts)', () => {
  const base = handFit(measureHand(fakeHand(), radii(0.009)));
  const big = handFit(measureHand(scaled(fakeHand(), 1.2), radii(0.009 * 1.2)));
  assert.ok(Math.abs(big.palm / base.palm - 1.2) < 1e-9, 'une main 20 % plus grande : une paume 20 % plus grande');
  big.fingers.forEach((f, i) => {
    assert.ok(Math.abs(f.length - base.fingers[i].length) < 1e-9, 'mêmes proportions, relatives à la paume');
    assert.ok(Math.abs(f.radius - base.fingers[i].radius) < 1e-9);
  });
  // Des doigts plus épais à paume égale : l'épaisseur seule change.
  const thick = handFit(measureHand(fakeHand(), radii(0.012)));
  assert.ok(thick.fingers[0].radius > base.fingers[0].radius && thick.palm === base.palm);
  // Une mesure aberrante est bornée ; la moyenne glissante ne saute pas d'une image à l'autre.
  const wild = handFit(measureHand(scaled(fakeHand(), 5), radii(0.2)));
  assert.equal(wild.palm, 1.4);
  const smooth = blendFit(base, big, 0.1);
  assert.ok(smooth.palm > base.palm && smooth.palm < big.palm);
  assert.equal(blendFit(null, base), base);
  assert.ok(MODEL_HAND.fingers[1].length > MODEL_HAND.fingers[3].length, 'l\'auriculaire est le plus court');
});

test('bras suivis (Body Tracking) : épaule et coude, ou rien si le corps n\'est pas suivi', () => {
  const body = { 'left-arm-upper': [-0.2, 1.4, 0], 'left-arm-lower': [-0.25, 1.1, -0.1] };
  assert.deepEqual(armOf(-1, (n) => body[n] || null), { shoulder: [-0.2, 1.4, 0], elbow: [-0.25, 1.1, -0.1] });
  assert.equal(armOf(1, (n) => body[n] || null), null);
});
