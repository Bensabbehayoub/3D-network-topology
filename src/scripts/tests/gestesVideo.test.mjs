// Étape 4 : les défauts vus dans la vidéo du 10 déc. (poste de travail porté, bras croisés, refus « trop loin »).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';

const { createHands } = await import('../render/labHands.mjs');

function setup() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1.4, 0.05, 100);
  scene.add(camera);
  const hands = createHands(camera, scene);
  hands.setEnabled(true);
  const rig = scene.getObjectByName('mains');
  // Dans le groupe « mains » : main, avant-bras, bras et maillage de chaque côté (gauche d'abord).
  return { scene, camera, hands, left: rig.children[0], right: rig.children[4] };
}
/** Un poste de travail complet porté : 62 cm de large, 42 de haut, 30 de profondeur. */
const workstation = () => new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.3), new THREE.MeshStandardMaterial());

test('porté : le haut d\'un objet volumineux reste sous la ligne du regard ; un objet plat garde sa hauteur', () => {
  const { scene, hands } = setup();
  const big = workstation();
  hands.setHeld(big);
  for (let i = 0; i < 20; i += 1) hands.update(16);
  scene.updateMatrixWorld(true);
  const top = new THREE.Box3().setFromObject(big).max.y;
  assert.ok(top < -0.1, `haut de l'objet à ${top.toFixed(3)} m des yeux (au-dessus, il cachait la salle)`);

  const flat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.045, 0.3), new THREE.MeshStandardMaterial());
  hands.setHeld(flat);
  for (let i = 0; i < 20; i += 1) hands.update(16);
  scene.updateMatrixWorld(true);
  const center = new THREE.Box3().setFromObject(flat).getCenter(new THREE.Vector3());
  assert.ok(Math.abs(center.y + 0.25) < 0.03, `un switch se tient toujours à hauteur de poitrine (${center.y.toFixed(3)})`);
});

test('prise de biais (45°) : chaque main garde son flanc, les bras ne se croisent pas et ne sautent pas', () => {
  const { scene, hands, left, right } = setup();
  const object = workstation();
  // Sur une étagère, de biais par rapport à Steve.
  const from = new THREE.Matrix4().compose(new THREE.Vector3(0.35, -0.9, -0.75), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4), new THREE.Vector3(1, 1, 1));
  for (let i = 0; i < 40; i += 1) hands.update(16); // les mains en place, au repos
  hands.setHeld(object, { from });
  let previous = null;
  let worst = 0;
  for (let frame = 0; frame < 220; frame += 1) {
    hands.update(16);
    scene.updateMatrixWorld(true);
    assert.ok(left.position.x < right.position.x, `image ${frame} : bras croisés (gauche ${left.position.x.toFixed(3)}, droite ${right.position.x.toFixed(3)})`);
    const now = [left.position.clone(), right.position.clone()];
    if (previous) worst = Math.max(worst, now[0].distanceTo(previous[0]), now[1].distanceTo(previous[1]));
    previous = now;
  }
  assert.ok(worst < 0.06, `pas de saut d'une image à l'autre (au pire ${worst.toFixed(3)} m)`);
  assert.equal(hands.heldObject, object);
});

test('hors de portée : les mains se détendent, sans gêner un objet porté', () => {
  const { hands, left } = setup();
  for (let i = 0; i < 40; i += 1) hands.update(16);
  const ready = left.position.clone();
  hands.setRelaxed(true);
  assert.equal(hands.relaxed, true);
  for (let i = 0; i < 60; i += 1) hands.update(16);
  assert.ok(left.position.y < ready.y - 0.06, 'la main descend');
  assert.ok(left.position.z > ready.z + 0.05, 'et revient vers le corps (elle ne se tend plus vers l\'objet)');
  hands.setRelaxed(false);
  assert.equal(hands.relaxed, false);
  hands.setHeld(workstation());
  hands.setRelaxed(true);
  assert.equal(hands.relaxed, false, 'les mains qui portent quelque chose ne le lâchent pas');
});
