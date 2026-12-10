// Étape 2 des performances : programmes de dessin préparés sans figer l'image (pipelines.mjs) et
// éclairage stable, avec toujours le même nombre de lampes (lightRig.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';

const { asyncPipelines, precompile, mustWait } = await import('../render/pipelines.mjs');
const { createLightRig, lampAnchor, pickLamps, LAMP_SLOTS } = await import('../render/lightRig.mjs');
const { createCorridor } = await import('../render/equipment/corridor.mjs');

test('programmes de dessin : asynchrones (createRenderPipelineAsync), sauf le calcul de l\'éclairage d\'ambiance', () => {
  const calls = [];
  const renderer = { backend: { createRenderPipeline(renderObject, promises) { calls.push(promises); } } };
  assert.equal(asyncPipelines(renderer), true);
  assert.equal(asyncPipelines(renderer), false, 'adapté une seule fois');
  renderer.backend.createRenderPipeline({ material: { name: '' } }, null);
  assert.deepEqual(calls.pop(), [], 'image courante : une liste de promesses, donc la voie asynchrone de Three.js');
  renderer.backend.createRenderPipeline({ material: { name: 'PMREM_blur' } }, null);
  assert.equal(calls.pop(), null, 'PMREM : passe unique, elle attend ses programmes');
  const own = [];
  renderer.backend.createRenderPipeline({ material: { name: '' } }, own);
  assert.equal(calls.pop(), own, 'compileAsync garde sa propre liste');
  assert.equal(mustWait({ material: { name: 'PMREM_cubemap' } }), true);
  assert.equal(mustWait({ material: null }), false);
  assert.equal(asyncPipelines(null), false);
});

test('précompilation : le groupe caché et hors champ est vu par compileAsync, puis tout est rétabli', async () => {
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  room.visible = false;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const keep = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  keep.frustumCulled = false;
  room.add(mesh, keep);
  scene.add(room);
  const camera = new THREE.PerspectiveCamera();
  const seen = [];
  const renderer = {
    compileAsync(object, cam, target) {
      seen.push({ visible: object.visible, culled: mesh.frustumCulled, cam, target });
      return Promise.resolve();
    },
  };
  assert.equal(await precompile(renderer, room, camera, scene), true);
  assert.deepEqual(seen, [{ visible: true, culled: false, cam: camera, target: scene }]);
  assert.equal(room.visible, false, 'la salle reste cachée');
  assert.equal(mesh.frustumCulled, true);
  assert.equal(keep.frustumCulled, false, 'un réglage propre à l\'objet est gardé');

  const failing = { compileAsync() { throw new Error('carte perdue'); } };
  const warn = console.warn; console.warn = () => {};
  try {
    assert.equal(await precompile(failing, room, camera, scene), false, 'ne rejette jamais');
  } finally { console.warn = warn; }
  assert.equal(room.visible, false);
  assert.equal(mesh.frustumCulled, true);
  assert.equal(await precompile({}, room, camera, scene), false, 'sans compileAsync : rien');
});

test('lampes : les plus proches, et une lampe allumée garde sa place (pas de clignotement)', () => {
  const at = (id, x) => ({ id, x, y: 0, z: 0 });
  const lamps = [at('a', 1), at('b', 2), at('c', 3), at('d', 4), at('e', 5), at('f', 6)];
  assert.deepEqual(pickLamps(lamps, { x: 0, y: 0, z: 0 }, 4), ['a', 'b', 'c', 'd']);
  // 'e' est allumée : à 1 m près, elle reste devant 'd'.
  assert.deepEqual(pickLamps(lamps, { x: 0, y: 0, z: 0 }, 4, new Set(['e'])), ['a', 'b', 'c', 'e']);
  assert.deepEqual(pickLamps(lamps.slice(0, 2), { x: 0, y: 0, z: 0 }, 4), ['a', 'b'], 'moins de repères que de lampes');
});

test('éclairage stable : toujours LAMP_SLOTS lampes visibles, posées sur les repères visibles', () => {
  const scene = new THREE.Scene();
  const rig = createLightRig(scene);
  const visibleLights = () => { let n = 0; scene.traverseVisible((o) => { if (o.isPointLight) n += 1; }); return n; };
  const near = new THREE.Group();
  const far = new THREE.Group();
  scene.add(near, far);
  for (const x of [1, 2]) { const lamp = lampAnchor(0xffeedd, 1.5, 10, 1); lamp.position.set(x, 3, 0); near.add(lamp); }
  for (const x of [20, 21, 22]) { const lamp = lampAnchor(0xddeeff, 1.1, 8, 1); lamp.position.set(x, 3, 0); far.add(lamp); }
  scene.updateMatrixWorld(); // le rendu le fait à chaque image ; la rampe lit les matrices sans les recalculer
  rig.update(new THREE.Vector3(0, 1.6, 0));
  assert.equal(visibleLights(), LAMP_SLOTS);
  assert.equal(rig.lit, LAMP_SLOTS);
  const on = rig.lights.filter((light) => light.intensity > 0);
  assert.equal(on.length, LAMP_SLOTS);
  assert.ok(on.some((light) => light.position.x === 1 && light.intensity === 1.5 && light.distance === 10));

  far.visible = false; // une salle cachée : ses lampes ne comptent plus, le nombre de lumières ne change pas
  rig.update(new THREE.Vector3(0, 1.6, 0));
  assert.equal(visibleLights(), LAMP_SLOTS);
  assert.equal(rig.lit, 2);
  assert.equal(rig.lights.filter((light) => light.intensity > 0).length, 2, 'les lampes en trop restent allumées à intensité nulle');

  scene.remove(near); // salle reconstruite : ses repères sont oubliés
  rig.update(new THREE.Vector3(0, 1.6, 0));
  assert.equal(rig.lit, 0);
  assert.equal(visibleLights(), LAMP_SLOTS);
});

test('le décor ne porte plus de lumière propre : le couloir de l\'aile n\'a que des repères de lampe', () => {
  const corridor = createCorridor();
  let lights = 0; let anchors = 0;
  corridor.group.traverse((o) => { if (o.isLight) lights += 1; if (o.userData.lamp) anchors += 1; });
  assert.equal(lights, 0);
  assert.equal(anchors, 3);
});
