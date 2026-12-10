// Étape 3 des performances : matrices figées pour le décor immobile (staticMatrices.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';

const { freezeMatrices, moved } = await import('../render/staticMatrices.mjs');
const { createAnnex } = await import('../render/equipment/annex.mjs');
const { lampAnchor, createLightRig } = await import('../render/lightRig.mjs');

/** Objets dont la matrice monde ne correspond pas à leur position et à celle de leur parent. */
function stale(root) {
  const bad = [];
  const local = new THREE.Matrix4();
  const expected = new THREE.Matrix4();
  root.traverse((object) => {
    if (!object.parent) return;
    local.compose(object.position, object.quaternion, object.scale);
    expected.multiplyMatrices(object.parent.matrixWorld, local);
    if (object.matrixWorld.elements.some((v, i) => Math.abs(v - expected.elements[i]) > 1e-6)) bad.push(object.name || object.type);
  });
  return bad;
}

test('matrices figées : calculées une fois, plus recalculées à chaque image', () => {
  const scene = new THREE.Scene();
  scene.matrixAutoUpdate = false;
  const room = new THREE.Group();
  room.position.set(5, 0, -2);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  shelf.position.set(1, 1, 0);
  room.add(shelf);
  scene.add(room);
  freezeMatrices(room);
  assert.deepEqual(stale(scene), []);
  assert.equal(shelf.matrixAutoUpdate, false);
  assert.deepEqual(shelf.matrixWorld.elements.slice(12, 15), [6, 1, -2]);

  // Une image : rien n'est recalculé (on le voit en changeant la position sans prévenir).
  shelf.position.x = 99;
  scene.updateMatrixWorld();
  assert.equal(shelf.matrixWorld.elements[12], 6, 'objet figé : sa matrice ne bouge plus toute seule');
  shelf.position.x = 1;

  // Un objet ajouté plus tard (caméra de surveillance) reste automatique et suit son parent figé.
  const camera = new THREE.Object3D();
  camera.position.set(0, 2, 0);
  room.add(camera);
  scene.updateMatrixWorld();
  assert.deepEqual(camera.matrixWorld.elements.slice(12, 15), [5, 2, -2]);
  camera.position.y = 3;
  scene.updateMatrixWorld();
  assert.equal(camera.matrixWorld.elements[13], 3);
});

test('matrices figées : un groupe déplacé emporte tout son contenu, tout de suite', () => {
  const scene = new THREE.Scene();
  scene.matrixAutoUpdate = false;
  const wing = new THREE.Group();
  const corridor = new THREE.Group();
  const lamp = lampAnchor(0xffffff, 1, 5, 1);
  lamp.position.set(0, 3, -2);
  corridor.add(lamp);
  wing.add(corridor);
  scene.add(wing);
  freezeMatrices(wing);
  // Le piège : un getWorldPosition() sur un descendant recalcule les parents et efface leur indicateur
  // « à mettre à jour » ; si moved() comptait sur l'image suivante, le couloir resterait à l'ancienne place.
  wing.position.set(-3, 0, -5);
  moved(wing);
  lamp.getWorldPosition(new THREE.Vector3());
  scene.updateMatrixWorld();
  assert.deepEqual(stale(scene), []);
  assert.deepEqual(lamp.matrixWorld.elements.slice(12, 15), [-3, 3, -7]);
});

test('aile des équipements : couloir et salles figés, à leur place après setPose (même avec l\'éclairage qui lit les lampes)', () => {
  const scene = new THREE.Scene();
  scene.matrixAutoUpdate = false;
  const rig = createLightRig(scene);
  const hands = { setHeld: () => {}, setCable: () => {}, reach: () => {} };
  const wing = createAnnex({ scene, hands, background: false });
  rig.update(new THREE.Vector3()); // lit les repères de lampe du couloir avant que l'aile soit placée
  wing.setPose({ x: -3, z: -5 });
  rig.update(new THREE.Vector3(-3, 1.6, -6));
  wing.update({ x: -3, z: -6 }); // dans le couloir : les salles voisines sont construites (et figées)
  scene.updateMatrixWorld();
  assert.deepEqual(stale(scene), [], 'aucune matrice en retard');
  assert.ok(Object.keys(wing.built).length > 0);
  for (const made of Object.values(wing.built)) {
    let auto = 0;
    made.group.traverse((object) => { if (object.matrixAutoUpdate) auto += 1; });
    assert.equal(auto, 0, 'salle entièrement figée');
  }
  assert.equal(wing.corridorGroup.matrixAutoUpdate, false);
  // Le couloir suit l'aile : son origine est sur le passage du labo.
  assert.deepEqual(wing.corridorGroup.matrixWorld.elements.slice(12, 15).map((v) => Math.round(v * 100) / 100), [-3, 0, -5]);
});
