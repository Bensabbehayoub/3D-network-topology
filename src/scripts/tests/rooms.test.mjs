// L'aile des équipements : disposition des dix salles le long du couloir (rooms.mjs), plans en miroir, et l'aile
// « vivante » (annex.mjs : construire à la demande, prendre, reposer, rapporter au labo), sans carte graphique.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';

const {
  ROOMS, ROOM_BY_ID, ROOM_PLANS, ROOM_BOX, CORRIDOR, CORRIDOR_LENGTH, roomRect, roomOffset, roomCenterZ, corridorRect, locate, mirrorPlan, planOf,
} = await import('../render/equipment/rooms.mjs');
const { doorZone, obstaclesOf } = await import('../render/equipment/rackPlan.mjs');
const { createAnnex } = await import('../render/equipment/annex.mjs');
const { createCorridor } = await import('../render/equipment/corridor.mjs');
const { CATEGORY_OF_ROOM } = await import('../render/equipment/brands.mjs');
const { FURNITURE } = await import('../render/labLayout.mjs');

const overlaps = (a, b) => a.minX < b.maxX - 1e-9 && b.minX < a.maxX - 1e-9 && a.minZ < b.maxZ - 1e-9 && b.minZ < a.maxZ - 1e-9;

test('aile : dix salles, une par type de matériel, la salle du mobilier en premier à droite', () => {
  assert.equal(ROOMS.length, 10);
  assert.equal(new Set(ROOMS.map((room) => room.id)).size, 10);
  for (const id of Object.keys(CATEGORY_OF_ROOM)) assert.ok(ROOM_BY_ID[id], `salle « ${id} »`);
  assert.ok(ROOM_BY_ID.cables && ROOM_BY_ID.furniture);
  assert.deepEqual([ROOM_BY_ID.furniture.side, ROOM_BY_ID.furniture.index], [1, 0]);
  for (const side of [-1, 1]) {
    assert.deepEqual(ROOMS.filter((room) => room.side === side).map((room) => room.index).sort(), [0, 1, 2, 3, 4], `côté ${side}`);
  }
  for (const room of ROOMS.filter((r) => r.layout !== 'furniture')) assert.equal(room.brands.length, 5, `${room.id} : cinq marques`);
});

test('aile : les salles bordent le couloir sans se chevaucher, chaque passage donne sur le couloir', () => {
  const corridor = corridorRect();
  assert.equal(corridor.maxX - corridor.minX, CORRIDOR.width);
  assert.equal(corridor.minZ, -CORRIDOR_LENGTH);
  const rects = ROOMS.map((room) => ({ room, rect: roomRect(room) }));
  for (const { room, rect } of rects) {
    assert.ok(!overlaps(rect, corridor), `${room.id} empiète sur le couloir`);
    assert.ok(rect.maxZ <= 0, `${room.id} : derrière le mur du labo`);
    assert.ok(rect.minZ >= corridor.minZ - 1e-9, `${room.id} : avant le fond du couloir`);
    // Le mur du passage de la salle est le mur du couloir.
    const wall = room.side < 0 ? rect.maxX : rect.minX;
    assert.ok(Math.abs(wall - (room.side < 0 ? corridor.minX : corridor.maxX)) < 1e-9, `${room.id} : passage sur le couloir`);
    assert.ok(Math.abs((rect.minZ + rect.maxZ) / 2 - roomCenterZ(room)) < 1e-9);
  }
  for (let i = 0; i < rects.length; i += 1) for (let j = i + 1; j < rects.length; j += 1) {
    assert.ok(!overlaps(rects[i].rect, rects[j].rect), `${rects[i].room.id} et ${rects[j].room.id} se chevauchent`);
  }
});

test('aile : locate dit où l\'on est (labo, couloir, salle, dehors)', () => {
  assert.equal(locate(0, 1).place, 'lab');
  assert.equal(locate(0, -5).place, 'corridor');
  for (const room of ROOMS) {
    const { dx, dz } = roomOffset(room);
    const plan = ROOM_PLANS[room.id];
    const x = (plan.room.minX + plan.room.maxX) / 2 + dx;
    const found = locate(x, dz);
    assert.equal(found.place, 'room');
    assert.equal(found.room.id, room.id);
  }
  assert.equal(locate(40, -5).place, 'outside');
});

test('miroir : les salles de droite ont leur passage sur le mur -x, tout le reste est retourné', () => {
  const left = planOf({ ...ROOM_BY_ID.servers, side: -1 });
  const right = ROOM_PLANS.servers;
  assert.equal(right.mirrored, true);
  assert.equal(right.door.wall, 'minX');
  assert.deepEqual([right.room.minX, right.room.maxX], [-ROOM_BOX.maxX, -ROOM_BOX.minX]);
  left.racks.forEach((rack, i) => {
    assert.equal(right.racks[i].x, -rack.x);
    assert.equal(right.racks[i].z, rack.z);
    assert.equal(right.racks[i].rot, rack.rot, 'une baie face à l\'allée (0° ou 180°) le reste');
  });
  left.floor.forEach((item, i) => assert.equal(right.floor[i].rot, (360 - item.rot) % 360, 'un quart de tour change de sens'));
  // Le miroir du miroir est le plan d'origine (à la marque « mirrored » près).
  const twice = mirrorPlan(right);
  assert.deepEqual(twice.racks, left.racks);
  assert.deepEqual(twice.floor, left.floor);
  assert.deepEqual(twice.room, left.room);
  const zone = doorZone(right);
  assert.equal(zone.minX, right.room.minX);
  for (const box of obstaclesOf(right)) assert.ok(!overlaps(box, zone), 'rien devant le passage');
});

test('salle du mobilier : chaque meuble du labo y est exposé, à sa taille', () => {
  const plan = ROOM_PLANS.furniture;
  assert.deepEqual(new Set(plan.labFurniture.map((item) => item.kind)), new Set(Object.keys(FURNITURE)));
  assert.equal(plan.banners.length, 4);
});

test('couloir : une enseigne par salle, se construit avec peu d\'appels de dessin', () => {
  const corridor = createCorridor();
  corridor.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(corridor.group);
  assert.ok(box.min.x >= -CORRIDOR.width / 2 - 1e-6 && box.max.x <= CORRIDOR.width / 2 + 1e-6, 'dans la largeur du couloir');
  assert.ok(box.min.z >= -CORRIDOR_LENGTH - 1e-6 && box.max.z <= 0.05);
  assert.ok(corridor.stats.drawCalls < 60, `${corridor.stats.drawCalls} appels de dessin`);
  corridor.dispose();
});

// ------------------------------------------------------------------ l'aile vivante

function makeWing(extra = {}) {
  const scene = new THREE.Scene();
  const calls = [];
  const hands = {
    setHeld: (object) => calls.push(['held', !!object]),
    setCable: (color) => calls.push(['cable', color]),
    reach: () => {},
  };
  const shadowRoots = new Set();
  const notices = [];
  const wing = createAnnex({ scene, hands, shadowRoots, background: false, notify: (code) => notices.push(code), ...extra });
  wing.setPose({ x: -3, z: -5 });
  return { scene, wing, calls, shadowRoots, notices };
}

/** Tête de Steve au milieu de la salle `id` (repère du labo). */
function insideOf(wing, id) {
  const r = wing.rectOf(id);
  return { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
}

test('aile : rien n\'est construit avant d\'y entrer ; dans une salle, elle seule est affichée et porte des ombres', () => {
  const { wing, shadowRoots } = makeWing();
  assert.equal(wing.update({ x: -3, z: -2 }).place, 'lab');
  assert.equal(wing.stats.rooms, 0);
  const state = wing.update(insideOf(wing, 'firewalls'));
  assert.equal(state.place, 'room');
  assert.equal(state.room.id, 'firewalls');
  assert.equal(state.labVisible, false, 'le labo n\'est pas dessiné depuis une salle');
  assert.ok(wing.built.firewalls.group.visible);
  for (const [id, made] of Object.entries(wing.built)) if (id !== 'firewalls') assert.equal(made.group.visible, false, `${id} masquée`);
  assert.equal(shadowRoots.size, 1);
  assert.ok(shadowRoots.has(wing.built.firewalls.group));
  assert.equal(wing.update({ x: -3, z: -9 }).place, 'corridor');
  assert.equal(shadowRoots.size, 0, 'dans le couloir, aucune salle ne porte d\'ombres');
  wing.dispose();
});

test('aile : où marcher — couloir, salles, et un seuil par passage', () => {
  const { wing } = makeWing();
  wing.update(insideOf(wing, 'routers'));
  const { areas, obstacles, bounds } = wing.worldRects(0.3);
  assert.equal(areas.length, 1 + 2 * ROOMS.length);
  assert.ok(obstacles.length >= 5, 'les baies de la salle construite');
  assert.equal(bounds.maxZ, -5);
  const inArea = (x, z) => areas.some((a) => x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ);
  for (const room of ROOMS) {
    const step = wing.doorstep(room.id, false);
    const inside = wing.doorstep(room.id, true);
    assert.ok(inArea(step.x, step.z), `${room.id} : devant le passage`);
    assert.ok(inArea(inside.x, inside.z), `${room.id} : juste après le seuil`);
    // Tout point du seuil, du couloir à la salle, est praticable.
    for (let t = 0; t <= 1; t += 0.1) assert.ok(inArea(step.x + (inside.x - step.x) * t, step.z), `${room.id} : seuil à ${t.toFixed(1)}`);
  }
  wing.dispose();
});

test('aile : prendre un routeur, le reposer ; le rapporter au labo rend son équivalent dans la simulation et son apparence', () => {
  const { wing, calls } = makeWing();
  wing.update(insideOf(wing, 'routers'));
  const before = wing.plans.routers;
  const hit = { kind: 'equipment', id: 'cisco-isr4331', room: 'routers', where: 'routers-cisco', rack: 'routers-cisco', u: 3 };
  assert.equal(wing.take(hit), true);
  assert.deepEqual(wing.held, { id: 'cisco-isr4331', reel: false, furniture: null });
  assert.notEqual(wing.plans.routers, before, 'la salle est reconstruite sans lui');
  wing.putBack();
  assert.equal(wing.plans.routers, before, 'remis à sa place');
  assert.equal(wing.held, null);
  assert.equal(wing.take(hit), true);
  assert.deepEqual(wing.takeForLab(), { ref: 'rt-4g', look: 'cisco-isr4331' }, 'son équivalent, et son apparence (labLook.mjs)');
  assert.equal(wing.held, null);
  assert.ok(calls.some(([what, on]) => what === 'held' && on));
  wing.dispose();
});

test('aile : un routeur se pose dans la baie d\'une autre marque, pas sur un U pris', () => {
  const { wing, notices } = makeWing();
  wing.update(insideOf(wing, 'routers'));
  wing.take({ kind: 'equipment', id: 'cisco-isr4331', room: 'routers', where: 'routers-cisco', rack: 'routers-cisco', u: 3 });
  assert.equal(wing.place({ kind: 'rack', rack: 'routers-juniper', u: 5 }, 'routers'), false, 'U5 pris, rien de libre autour');
  assert.equal(wing.place({ kind: 'rack', rack: 'routers-juniper', u: 20 }, 'routers'), true, 'U20 libre');
  assert.ok(wing.plans.routers.racks[2].items.some((item) => item.id === 'cisco-isr4331'));
  wing.take({ kind: 'equipment', id: 'juniper-mx304', room: 'routers', where: 'routers-juniper', rack: 'routers-juniper', u: 7 });
  assert.equal(wing.place({ kind: 'floor', x: 0, z: 0 }, 'routers'), false, 'un équipement de baie ne va pas au sol');
  assert.deepEqual(notices, ['nofit', 'nofit']);
  wing.putBack();
  wing.dispose();
});

test('aile : une bobine rend son câble simulé ; un meuble de la salle du mobilier rend son type', () => {
  const { wing, calls } = makeWing({ furnitureModel: () => new THREE.Mesh(new THREE.BoxGeometry(1.2, 2, 0.8)) });
  assert.equal(wing.take({ kind: 'reel', id: 'panduit-tx6a', room: 'cables' }), true);
  assert.equal(wing.held.reel, true);
  assert.deepEqual(wing.takeForLab(), { cable: 'cat6a' });
  assert.equal(wing.take({ kind: 'reel', id: 'corning-smf28', room: 'cables' }), true);
  assert.equal(wing.takeForLab(), null, 'pas de monomode dans la simulation : la bobine reste en main');
  wing.putBack();
  assert.equal(wing.held, null);
  assert.equal(wing.take({ kind: 'labFurniture', furniture: 'rack12', room: 'furniture' }), true);
  assert.deepEqual(wing.held, { id: null, reel: false, furniture: 'rack12' });
  assert.ok(calls.at(-1)[0] === 'held' && calls.at(-1)[1], 'une maquette dans les mains');
  assert.deepEqual(wing.takeForLab(), { furniture: 'rack12' });
  assert.equal(wing.take({ kind: 'equipment', id: 'cisco-c9120', room: 'wireless', where: 'ceiling' }), false);
  wing.dispose();
});

test('aile : viser un équipement d\'une salle construite', () => {
  const { scene, wing } = makeWing();
  wing.update(insideOf(wing, 'routers'));
  scene.updateMatrixWorld(true);
  const { dx, dz } = roomOffset(ROOM_BY_ID.routers);
  const rack = ROOM_PLANS.routers.racks[2]; // Juniper, rangée du fond, façade vers +z
  let aim = null;
  for (let y = 0.2; y < 2.2 && !(aim && aim.kind === 'equipment'); y += 0.04) {
    const ray = new THREE.Raycaster(new THREE.Vector3(-3 + dx + rack.x, y, -5 + dz), new THREE.Vector3(0, 0, -1));
    aim = wing.aim(ray.intersectObjects(wing.pickables, true), { reach: 5, toRoom: (point) => point.clone() });
  }
  assert.ok(aim && aim.kind === 'equipment', 'un équipement visé');
  assert.equal(aim.room, 'routers');
  assert.equal(aim.rack, 'routers-juniper');
  wing.dispose();
});
