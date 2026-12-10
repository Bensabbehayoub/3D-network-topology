// Étape 5 : les salles de l'aile se construisent en arrière-plan par tranches (room.mjs equipmentRoomSteps,
// annex.mjs prebuild), sans figer l'image.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';

const { equipmentRoomSteps, createEquipmentRoom } = await import('../render/equipment/room.mjs');
const { ROOMS, ROOM_PLANS } = await import('../render/equipment/rooms.mjs');
const { createAnnex } = await import('../render/equipment/annex.mjs');

const hands = { setHeld: () => {}, setCable: () => {}, reach: () => {}, dropTo: () => Promise.resolve(), heldObject: null };
const wing = (background) => {
  const scene = new THREE.Scene();
  const annex = createAnnex({ scene, hands, background });
  annex.setPose({ x: -3, z: -5 });
  return annex;
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (check()) return true; await sleep(20); }
  return false;
}

test('salle par tranches : une dizaine d\'étapes au moins, et le même résultat que d\'un coup', () => {
  for (const id of ['switches', 'servers', 'cables']) {
    const steps = equipmentRoomSteps({ plan: ROOM_PLANS[id] });
    let count = 0;
    let step = steps.next();
    while (!step.done) { count += 1; step = steps.next(); }
    assert.ok(count >= 10, `${id} : ${count} tranches`);
    const whole = createEquipmentRoom({ plan: ROOM_PLANS[id] });
    assert.deepEqual(step.value.stats, whole.stats, `${id} : mêmes appels de dessin et mêmes équipements`);
    assert.deepEqual(step.value.obstacles, whole.obstacles);
  }
});

test('aile : la construction en arrière-plan rend la main entre deux tranches, puis toutes les salles sont prêtes', async () => {
  const annex = wing(true);
  annex.prebuild();
  assert.equal(annex.stats.rooms, 0, 'rien n\'est construit dans la même tâche : l\'image continue');
  assert.ok(await until(() => annex.stats.rooms === ROOMS.length), 'toutes les salles finissent par être construites');
  const reference = wing(false);
  for (const room of ROOMS) reference.update(insideOf(reference, room.id));
  assert.equal(annex.stats.devices, reference.stats.devices);
  assert.equal(annex.stats.drawCalls, reference.stats.drawCalls);
  annex.dispose();
  reference.dispose();
});

test('aile : entrer dans une salle en cours de construction la termine tout de suite', async () => {
  const annex = wing(true);
  annex.prebuild();
  await until(() => annex.stats.rooms >= 1);
  const target = ROOMS.find((room) => !annex.built[room.id]);
  const state = annex.update(insideOf(annex, target.id));
  assert.equal(state.place, 'room');
  assert.ok(annex.built[target.id], 'la salle où Steve entre est prête à l\'image même');
  assert.ok(annex.built[target.id].group.visible);
  annex.dispose();
});

test('aile : arrêtée (sortie de l\'application) pendant la construction, plus rien ne se construit', async () => {
  const annex = wing(true);
  annex.prebuild();
  await sleep(40);
  const rooms = annex.stats.rooms;
  annex.dispose();
  await sleep(300);
  assert.equal(annex.stats.rooms, rooms);
});

test('aile : en entrant dans une salle, ses objets se mettent à porter leur ombre par lots (pas tous dans la même image)', () => {
  const casters = (group) => { let n = 0; group.traverse((o) => { if (o.isMesh && o.castShadow) n += 1; }); return n; };
  const expected = { switches: casters(createEquipmentRoom({ plan: ROOM_PLANS.switches }).group), routers: casters(createEquipmentRoom({ plan: ROOM_PLANS.routers }).group) };
  const scene = new THREE.Scene();
  const shadowRoots = new Set();
  let invalidated = 0;
  const annex = createAnnex({ scene, hands, background: false, shadowRoots, invalidateShadows: () => { invalidated += 1; } });
  annex.setPose({ x: -3, z: -5 });
  const at = insideOf(annex, 'switches');
  annex.update(at);
  const room = annex.built.switches.group;
  assert.ok(shadowRoots.has(room));
  const first = casters(room);
  assert.ok(first > 0 && first < expected.switches / 2, `un premier lot seulement (${first} sur ${expected.switches})`);
  for (let frame = 0; frame < 12; frame += 1) annex.update(at);
  assert.equal(casters(room), expected.switches, 'à la fin, tout porte son ombre comme avant');
  assert.ok(invalidated >= 4, `carte d'ombre refaite à chaque lot (${invalidated} fois)`);
  // Changer de salle avant la fin des lots : la salle quittée retrouve tout de suite toutes ses ombres.
  annex.update(insideOf(annex, 'routers'));
  const routers = annex.built.routers.group;
  assert.ok(casters(routers) < expected.routers);
  annex.update({ x: -3, z: -2 }); // retour au labo
  assert.equal(casters(routers), expected.routers);
  annex.dispose();
});

function insideOf(annex, id) {
  const r = annex.rectOf(id);
  return { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
}
