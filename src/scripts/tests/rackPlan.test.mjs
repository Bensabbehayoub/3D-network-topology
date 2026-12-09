// Plans des salles de l'aile des équipements : allocation des U, chevauchements, dégagements
// (src/scripts/render/equipment/rackPlan.mjs), sans navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RACK_CABINET, CLEARANCE, rackHeight, uBottom, occupancy, canPlaceInRack, freeRuns, firstFreeU, allocate, usedUnits,
  validatePlan, obstaclesOf, doorZone, footprintOf, gapBetween, slotPose, installedEquipment, spanOf,
} from '../render/equipment/rackPlan.mjs';
import { equipmentLayout, U_HEIGHT } from '../render/equipment/layout.mjs';
import { RACK_UNIT, LAB_SCALE } from '../render/labLayout.mjs';

import { ROOMS, ROOM_PLANS, validateRooms } from '../render/equipment/rooms.mjs';

const plan = ROOM_PLANS.routers; // salle de gauche : passage sur le mur +x
const servers = ROOM_PLANS.servers; // salle de droite (miroir) : passage sur le mur -x, tours au sol
const rack = (items, units = 12) => ({ id: 'r', x: 0, z: 0, rot: 0, units, items });

test('baie : dimensions 19 pouces (le U de la salle est le U du laboratoire)', () => {
  assert.equal(RACK_CABINET.unit, RACK_UNIT);
  assert.equal(U_HEIGHT * LAB_SCALE, RACK_UNIT);
  assert.ok(Math.abs(rackHeight(24) - (0.15 + 2.4 + 0.12)) < 1e-9);
  assert.equal(uBottom(1), RACK_CABINET.base);
  assert.ok(Math.abs(uBottom(5) - uBottom(4) - RACK_UNIT) < 1e-9);
});

test('baie : un équipement tient où il y a de la place, et nulle part ailleurs', () => {
  const r = rack([{ id: 'cisco-asr1002hx', u: 3 }]); // U3-U4
  assert.deepEqual(spanOf(r.items[0]), [3, 4]);
  assert.equal(canPlaceInRack(r, 'cisco-isr4331', 2).ok, true);
  assert.equal(canPlaceInRack(r, 'cisco-isr4331', 4).reason, 'taken');
  assert.equal(canPlaceInRack(r, 'juniper-mx304', 2).reason, 'taken'); // U2-U3 chevauche U3
  assert.equal(canPlaceInRack(r, 'juniper-mx304', 12).reason, 'range'); // 2U en U12 dépasse une baie de 12 U
  assert.equal(canPlaceInRack(r, 'cisco-isr4331', 0).reason, 'range');
  assert.equal(canPlaceInRack(r, 'cisco-isr4331', 1.5).reason, 'range');
  assert.equal(canPlaceInRack(r, 'dell-t560', 1).reason, 'kind'); // un serveur tour va au sol
  assert.equal(canPlaceInRack(r, 'pdu-vertical', 1).reason, 'kind'); // 0U : à l'arrière
  assert.equal(canPlaceInRack(r, 'cisco-asr1002hx', 3, 0).ok, true); // on peut remettre l'élément où il est
});

test('baie : plages libres, premier emplacement libre, allocation', () => {
  let r = rack([{ id: 'cisco-asr1002hx', u: 3 }, { id: 'cisco-isr4331', u: 6 }], 8);
  assert.deepEqual(freeRuns(r), [{ u: 1, units: 2 }, { u: 5, units: 1 }, { u: 7, units: 2 }]);
  assert.equal(firstFreeU(r, 'cisco-isr4331'), 1);
  assert.equal(firstFreeU(r, 'cisco-asr1002hx'), 1);
  r = allocate(r, 'cisco-asr1002hx'); // U1-U2
  assert.deepEqual(r.items.at(-1), { id: 'cisco-asr1002hx', u: 1 });
  assert.equal(firstFreeU(r, 'cisco-asr1002hx'), 7);
  r = allocate(r, 'cisco-asr1002hx');
  assert.equal(firstFreeU(r, 'cisco-isr4331'), 5);
  assert.equal(usedUnits(r), 2 + 1 + 2 + 2);
  assert.throws(() => allocate(rack([{ id: 'apc-srt3000', u: 1 }], 2), 'cisco-isr4331'), /Plus de place/);
  assert.throws(() => allocate(r, 'cisco-isr4331', 3), /taken/);
  assert.ok(occupancy(r).slice(1).every((value) => value !== -1), 'aucun U en conflit');
});

test('plans : les dix salles sont valides (pas de chevauchement, tout dans les baies, passages libres)', () => {
  const { ok, issues } = validateRooms();
  assert.deepEqual(issues, []);
  assert.equal(ok, true);
  assert.equal(ROOMS.length, 10);
  assert.throws(() => validatePlan(), TypeError, 'plus de plan par défaut : chaque salle a le sien');
});

test('plans : une baie de 24 U par marque, garnie de ses modèles, avec de la place pour la suite', () => {
  for (const room of ROOMS.filter((r) => r.layout === 'racks')) {
    const p = ROOM_PLANS[room.id];
    assert.equal(p.racks.length, 5, room.id);
    assert.deepEqual(p.racks.map((r) => r.brand), room.brands);
    for (const r of p.racks) {
      assert.equal(r.units, 24);
      const ids = new Set(r.items.flatMap((item) => [item.id, ...(item.on || [])]));
      for (const id of Object.keys(EQUIPMENT).filter((other) => EQUIPMENT[other].room === room.id && EQUIPMENT[other].maker === r.brand && mountOf(EQUIPMENT[other]) !== 'floor')) {
        assert.ok(ids.has(id), `${r.id} : ${id}`);
      }
      assert.ok(freeRuns(r).some((run) => run.units >= 4), `${r.id} garde de la place pour de futurs équipements`);
    }
  }
  // Les serveurs tours sont au sol, contre le mur du fond.
  assert.deepEqual(servers.floor.map((item) => item.id).sort(), ['dell-t560', 'hpe-ml350', 'lenovo-st650', 'supermicro-7049a']);
});

test('plans : passe-câbles entre les équipements, panneau de brassage en bas, multiprise en haut', () => {
  for (const r of plan.racks) {
    assert.equal(r.items[0].id, 'patch-panel-24');
    assert.equal(r.items[r.items.length - 1].id, 'pdu-1u');
    assert.ok(r.items.filter((item) => item.id === 'cable-manager-1u').length >= 3, r.id);
  }
});

test('plan : une erreur est détectée (chevauchement, hors baie, inconnu, mauvais support)', () => {
  const bad = (change) => validatePlan({ ...plan, racks: [change(plan.racks[0]), ...plan.racks.slice(1)] }).issues.map((issue) => issue.code);
  assert.ok(bad((r) => ({ ...r, items: [...r.items, { id: 'cisco-isr4331', u: 3 }] })).includes('overlap'));
  assert.ok(bad((r) => ({ ...r, items: [...r.items, { id: 'cisco-isr4331', u: 25 }] })).includes('range'));
  assert.ok(bad((r) => ({ ...r, items: [...r.items, { id: 'routeur-fantome', u: 24 }] })).includes('unknown'));
  assert.ok(bad((r) => ({ ...r, items: [...r.items, { id: 'dell-t560', u: 24 }] })).includes('kind'));
  assert.ok(bad((r) => ({ ...r, items: [{ id: 'cable-manager-1u', u: 24, on: ['netgear-dm200'] }] })).includes('shelf'));
  assert.ok(bad((r) => ({ ...r, items: [{ id: 'shelf-2u', u: 22, on: ['netgear-dm200', 'netgear-cm1000', 'huawei-b535', 'tplink-vr600'] }] })).includes('shelf'), 'trop de matériel sur une tablette');
  assert.ok(bad((r) => ({ ...r, items: [{ id: 'shelf-2u', u: 22, on: ['cisco-asr1002hx'] }] })).includes('shelf'));
  assert.ok(bad((r) => ({ ...r, zeroU: [{ id: 'cisco-isr4331', side: 1 }] })).includes('kind'));
  const ceiling = validatePlan({ ...plan, ceiling: [{ id: 'cisco-isr4331', x: 0, z: 0 }] }).issues.map((issue) => issue.code);
  assert.ok(ceiling.includes('kind'), 'au plafond : seulement des points d\'accès');
  const furniture = validatePlan({ ...plan, labFurniture: [{ kind: 'canape', x: 0, z: 0 }] }).issues.map((issue) => issue.code);
  assert.ok(furniture.includes('unknown'), 'meuble inconnu');
});

test('plan : le contenu des étagères murales est contrôlé aussi', () => {
  const cables = ROOM_PLANS.cables;
  const shelved = (change) => validatePlan({ ...cables, shelving: [change(cables.shelving[0])] }).issues.map((issue) => issue.code);
  assert.deepEqual(shelved((unit) => unit), []);
  assert.ok(shelved((unit) => ({ ...unit, boards: [{ items: ['cisco-isr4331'] }] })).includes('shelf'), 'un équipement de baie ne se pose pas sur une étagère');
  assert.ok(shelved((unit) => ({ ...unit, boards: [{ transceivers: ['xfp'] }] })).includes('unknown'));
  assert.ok(shelved((unit) => ({ ...unit, boards: [{ reels: ['bobine-fantome'] }] })).includes('unknown'));
});

test('plan : baies trop proches, contre un mur, devant le passage', () => {
  const move = (index, change) => validatePlan({ ...plan, racks: plan.racks.map((r, i) => (i === index ? { ...r, ...change } : r)) }).issues.map((issue) => issue.code);
  assert.ok(move(1, { x: -2.9 }).includes('overlap'), 'deux baies superposées');
  assert.ok(move(1, { x: -1.5 }).includes('aisle'), 'passage trop étroit entre deux baies');
  assert.ok(move(0, { x: -5.0 }).includes('wall'), 'baie contre le mur');
  assert.ok(move(0, { z: -3.2 }).includes('wall'), 'pas de passage derrière la baie');
  assert.ok(move(2, { x: 3.5, z: 0 }).includes('door'));
  const zone = doorZone(plan);
  assert.ok(zone.maxX === plan.room.maxX && Math.abs(zone.maxX - zone.minX - CLEARANCE.door) < 1e-9);
  const mirrored = doorZone(servers);
  assert.ok(mirrored.minX === servers.room.minX && Math.abs(mirrored.maxX - mirrored.minX - CLEARANCE.door) < 1e-9, 'salle en miroir : passage sur le mur -x');
});

test('plan : dégagements réels entre les baies', () => {
  const boxes = plan.racks.map((r) => footprintOf(r, [RACK_CABINET.width, RACK_CABINET.depth]));
  assert.ok(gapBetween(boxes[0], boxes[1]) >= CLEARANCE.between, 'entre deux baies d\'une même rangée');
  assert.ok(gapBetween(boxes[0], boxes[3]) >= 1.2, 'allée froide entre les deux rangées');
  for (const box of boxes) {
    assert.ok(box.minZ - plan.room.minZ >= CLEARANCE.wall || plan.room.maxZ - box.maxZ >= CLEARANCE.wall);
  }
  assert.equal(obstaclesOf(plan).length, plan.racks.length + plan.floor.length + plan.shelving.length + plan.catalog.length);
  assert.equal(obstaclesOf(ROOM_PLANS.furniture).length, ROOM_PLANS.furniture.labFurniture.length, 'les meubles exposés sont des obstacles');
});

test('plan : les deux rangées se font face, façade vers l\'allée', () => {
  assert.deepEqual(plan.racks.map((r) => r.rot), [0, 0, 0, 180, 180]);
  assert.ok(plan.racks[0].z < 0 && plan.racks[3].z > 0);
});

test('baie : position d\'un équipement monté (au ras de la façade, dans son U)', () => {
  const front = RACK_CABINET.depth / 2 - RACK_CABINET.frontInset;
  for (const rackPlan of Object.values(ROOM_PLANS).flatMap((p) => p.racks)) {
    for (const item of rackPlan.items) {
      const pose = slotPose(item.id, item.u);
      const layout = equipmentLayout(item.id);
      assert.ok(Math.abs(pose.z + (layout.depth * LAB_SCALE) / 2 - front) < 1e-9, `${item.id} : façade au ras de la baie`);
      assert.ok(pose.y >= uBottom(item.u) - 1e-9 && pose.y < uBottom(item.u) + RACK_UNIT, `${item.id} : dans son U`);
      const top = pose.y + layout.height * LAB_SCALE;
      assert.ok(top <= uBottom(item.u + layout.units) + 1e-6, `${item.id} : ne dépasse pas au-dessus de ses U`);
    }
  }
});

test('plan : liste des équipements installés', () => {
  const list = installedEquipment(servers);
  assert.ok(list.length > 40);
  assert.ok(list.some((e) => e.where === 'floor'));
  assert.ok(installedEquipment(ROOM_PLANS.wireless).some((e) => e.where === 'ceiling'));
});

// ------------------------------------------------------------------ prendre et poser

import { takeFromPlan, placeInPlan, uAt, validatePlan as validate } from '../render/equipment/rackPlan.mjs';
import { EQUIPMENT } from '../render/equipment/catalog.mjs';
import { mountOf } from '../render/equipment/layout.mjs';

test('prendre : un équipement de baie quitte le plan (l\'original reste intact)', () => {
  const before = plan.racks[0].items.length;
  const taken = takeFromPlan(plan, { id: 'cisco-isr4331', where: 'routers-cisco', u: 3 });
  assert.equal(taken.id, 'cisco-isr4331');
  assert.equal(taken.plan.racks[0].items.length, before - 1);
  assert.equal(plan.racks[0].items.length, before);
  assert.ok(validate(taken.plan).ok);
});

test('prendre : un boîtier posé sur une tablette, un serveur tour au sol', () => {
  const box = takeFromPlan(plan, { id: 'cisco-isr1100', where: 'routers-cisco', u: 10 });
  assert.deepEqual(box.plan.racks[0].items.find((i) => i.u === 10).on, []);
  const tower = takeFromPlan(servers, { id: 'dell-t560', where: 'floor', x: 4.75, z: -2.6 });
  assert.equal(tower.plan.floor.length, servers.floor.length - 1);
});

test('prendre : une tablette chargée, un point d\'accès au plafond, une cible inconnue ne se prennent pas', () => {
  assert.equal(takeFromPlan(plan, { id: 'shelf-2u', where: 'routers-cisco', u: 10 }), null);
  assert.equal(takeFromPlan(ROOM_PLANS.wireless, { id: 'cisco-c9120', where: 'ceiling' }), null);
  assert.equal(takeFromPlan(plan, { id: 'cisco-c8300', where: 'routers-huawei', u: 5 }), null);
});

test('poser : au U visé s\'il est libre, sinon au plus proche, sinon refusé', () => {
  const taken = takeFromPlan(plan, { id: 'cisco-isr4331', where: 'routers-cisco', u: 3 });
  const back = placeInPlan(taken.plan, 'cisco-isr4331', { kind: 'rack', rack: 'routers-cisco', u: 3 });
  assert.ok(back && back.racks[0].items.some((i) => i.id === 'cisco-isr4331' && i.u === 3));
  const free = placeInPlan(plan, 'cisco-isr4331', { kind: 'rack', rack: 'routers-juniper', u: 24 });
  assert.ok(free && free.racks[2].items.some((i) => i.id === 'cisco-isr4331' && i.u === 24), 'un routeur Cisco peut aller dans la baie Juniper');
  const full = { ...plan, racks: plan.racks.map((r, i) => (i === 0 ? { ...r, units: 12 } : r)) };
  assert.equal(placeInPlan(full, 'juniper-mx304', { kind: 'rack', rack: 'routers-cisco', u: 3 }), null, 'plus de 2 U libres d\'affilée');
  assert.equal(placeInPlan(plan, 'cisco-isr4331', { kind: 'rack', rack: 'baie-fantome', u: 1 }), null);
});

test('poser : un boîtier se pose sur une tablette, une tour au sol, pas dans une baie ni devant le passage', () => {
  const taken = takeFromPlan(plan, { id: 'cisco-isr1100', where: 'routers-cisco', u: 10 });
  const onShelf = placeInPlan(taken.plan, 'cisco-isr1100', { kind: 'rack', rack: 'routers-cisco', u: 10 });
  assert.ok(onShelf && onShelf.racks[0].items.find((i) => i.u === 10).on.includes('cisco-isr1100'));
  assert.equal(placeInPlan(plan, 'cisco-isr1100', { kind: 'rack', rack: 'routers-juniper', u: 2 }), null, 'pas de tablette ici');
  const tower = placeInPlan(servers, 'dell-t560', { kind: 'floor', x: -1.5, z: 0 });
  assert.ok(tower && tower.floor.length === servers.floor.length + 1);
  assert.equal(placeInPlan(servers, 'dell-t560', { kind: 'floor', x: -3.5, z: 0 }), null, 'devant le passage');
  assert.equal(placeInPlan(servers, 'dell-t560', { kind: 'floor', x: 1, z: -1.85 }), null, 'dans une baie');
  assert.equal(placeInPlan(servers, 'dell-r660', { kind: 'floor', x: -1.5, z: 0 }), null, 'un équipement de baie ne va pas au sol');
});

test('uAt : retrouve le U d\'après la hauteur', () => {
  assert.equal(uAt(uBottom(1) + 0.01), 1);
  assert.equal(uAt(uBottom(7) + 0.05), 7);
  assert.equal(uAt(uBottom(24) + 0.09), 24);
});
