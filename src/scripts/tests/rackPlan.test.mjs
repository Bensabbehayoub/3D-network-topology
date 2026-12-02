// Plan de la salle des équipements : allocation des U, chevauchements, dégagements
// (src/scripts/render/equipment/rackPlan.mjs), sans navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EQUIPMENT_ROOM_PLAN, RACK_CABINET, CLEARANCE, rackHeight, uBottom, occupancy, canPlaceInRack, freeRuns, firstFreeU, allocate, usedUnits,
  validatePlan, obstaclesOf, doorZone, footprintOf, gapBetween, slotPose, installedEquipment, spanOf,
} from '../render/equipment/rackPlan.mjs';
import { equipmentLayout, U_HEIGHT } from '../render/equipment/layout.mjs';
import { RACK_UNIT, LAB_SCALE } from '../render/labLayout.mjs';

const plan = EQUIPMENT_ROOM_PLAN;
const rack = (items, units = 12) => ({ id: 'r', x: 0, z: 0, rot: 0, units, items });

test('baie : dimensions 19 pouces (le U de la salle est le U du laboratoire)', () => {
  assert.equal(RACK_CABINET.unit, RACK_UNIT);
  assert.equal(U_HEIGHT * LAB_SCALE, RACK_UNIT);
  assert.ok(Math.abs(rackHeight(24) - (0.15 + 2.4 + 0.12)) < 1e-9);
  assert.equal(uBottom(1), RACK_CABINET.base);
  assert.ok(Math.abs(uBottom(5) - uBottom(4) - RACK_UNIT) < 1e-9);
});

test('baie : un équipement tient où il y a de la place, et nulle part ailleurs', () => {
  const r = rack([{ id: 'core-router-2u', u: 3 }]); // U3-U4
  assert.deepEqual(spanOf(r.items[0]), [3, 4]);
  assert.equal(canPlaceInRack(r, 'edge-router-1u', 2).ok, true);
  assert.equal(canPlaceInRack(r, 'edge-router-1u', 4).reason, 'taken');
  assert.equal(canPlaceInRack(r, 'core-switch-2u', 2).reason, 'taken'); // U2-U3 chevauche U3
  assert.equal(canPlaceInRack(r, 'core-switch-2u', 12).reason, 'range'); // 2U en U12 dépasse une baie de 12 U
  assert.equal(canPlaceInRack(r, 'edge-router-1u', 0).reason, 'range');
  assert.equal(canPlaceInRack(r, 'edge-router-1u', 1.5).reason, 'range');
  assert.equal(canPlaceInRack(r, 'server-tower', 1).reason, 'kind'); // un serveur tour va au sol
  assert.equal(canPlaceInRack(r, 'pdu-vertical', 1).reason, 'kind'); // 0U : à l'arrière
  assert.equal(canPlaceInRack(r, 'core-router-2u', 3, 0).ok, true); // on peut remettre l'élément où il est
});

test('baie : plages libres, premier emplacement libre, allocation', () => {
  let r = rack([{ id: 'core-router-2u', u: 3 }, { id: 'edge-router-1u', u: 6 }], 8);
  assert.deepEqual(freeRuns(r), [{ u: 1, units: 2 }, { u: 5, units: 1 }, { u: 7, units: 2 }]);
  assert.equal(firstFreeU(r, 'edge-router-1u'), 1);
  assert.equal(firstFreeU(r, 'core-router-2u'), 1);
  r = allocate(r, 'core-router-2u'); // U1-U2
  assert.deepEqual(r.items.at(-1), { id: 'core-router-2u', u: 1 });
  assert.equal(firstFreeU(r, 'core-router-2u'), 7);
  r = allocate(r, 'core-router-2u');
  assert.equal(firstFreeU(r, 'edge-router-1u'), 5);
  assert.equal(usedUnits(r), 2 + 1 + 2 + 2);
  assert.throws(() => allocate(rack([{ id: 'ups-3u', u: 1 }], 3), 'edge-router-1u'), /Plus de place/);
  assert.throws(() => allocate(r, 'edge-router-1u', 3), /taken/);
  assert.ok(occupancy(r).slice(1).every((value) => value !== -1), 'aucun U en conflit');
});

test('plan : la salle est valide (pas de chevauchement, tout dans les baies, passages libres)', () => {
  const { ok, issues } = validatePlan(plan);
  assert.deepEqual(issues, []);
  assert.equal(ok, true);
});

test('plan : six baies de 24 U, organisées par rôle', () => {
  assert.equal(plan.racks.length, 6);
  const ids = (r) => new Set(r.items.map((item) => item.id));
  assert.ok(ids(plan.racks[0]).has('core-router-2u') && ids(plan.racks[0]).has('core-switch-2u') && ids(plan.racks[0]).has('fiber-panel-24'));
  assert.ok(ids(plan.racks[1]).has('access-switch-48') && ids(plan.racks[1]).has('patch-panel-24') && ids(plan.racks[1]).has('cable-manager-1u'));
  assert.ok(ids(plan.racks[2]).has('nas-2u') && ids(plan.racks[2]).has('backup-appliance-2u') && ids(plan.racks[2]).has('server-web-1u'));
  assert.ok(ids(plan.racks[3]).has('firewall-8g') && ids(plan.racks[3]).has('ups-3u') && ids(plan.racks[3]).has('pdu-1u'));
  for (const r of plan.racks) {
    assert.equal(r.units, 24);
    assert.ok(freeRuns(r).some((run) => run.units >= 1), `${r.id} garde de la place pour de futurs équipements`);
  }
});

test('plan : les équipements lourds sont en bas (UPS, stockage), les passe-câbles entre les équipements', () => {
  assert.equal(plan.racks[3].items.find((item) => item.id === 'ups-3u').u, 1);
  assert.equal(plan.racks[2].items.find((item) => item.id === 'nas-2u').u, 1);
  for (const r of plan.racks.slice(0, 2)) assert.ok(r.items.some((item) => item.id === 'cable-manager-1u'));
});

test('plan : une erreur est détectée (chevauchement, hors baie, inconnu, mauvais support)', () => {
  const bad = (change) => validatePlan({ ...plan, racks: [change(plan.racks[0]), ...plan.racks.slice(1)] }).issues.map((issue) => issue.code);
  assert.ok(bad((r) => ({ ...r, items: [...r.items, { id: 'edge-router-1u', u: 3 }] })).includes('overlap'));
  assert.ok(bad((r) => ({ ...r, items: [...r.items, { id: 'edge-router-1u', u: 25 }] })).includes('range'));
  assert.ok(bad((r) => ({ ...r, items: [...r.items, { id: 'routeur-fantome', u: 24 }] })).includes('unknown'));
  assert.ok(bad((r) => ({ ...r, items: [...r.items, { id: 'server-tower', u: 24 }] })).includes('kind'));
  assert.ok(bad((r) => ({ ...r, items: [{ id: 'cable-manager-1u', u: 24, on: ['dsl-modem'] }] })).includes('shelf'));
  assert.ok(bad((r) => ({ ...r, items: [{ id: 'shelf-2u', u: 22, on: ['dsl-modem', 'cable-modem', 'wireless-router'] }] })).includes('shelf'), 'trop de matériel sur une tablette');
  assert.ok(bad((r) => ({ ...r, items: [{ id: 'shelf-2u', u: 22, on: ['core-router-2u'] }] })).includes('shelf'));
  assert.ok(bad((r) => ({ ...r, zeroU: [{ id: 'edge-router-1u', side: 1 }] })).includes('kind'));
});

test('plan : le contenu des étagères murales est contrôlé aussi', () => {
  const shelved = (change) => validatePlan({ ...plan, shelving: [change(plan.shelving[0])] }).issues.map((issue) => issue.code);
  assert.deepEqual(shelved((unit) => unit), []);
  assert.ok(shelved((unit) => ({ ...unit, boards: [{ items: ['edge-router-1u'] }] })).includes('shelf'), 'un équipement de baie ne se pose pas sur une étagère');
  assert.ok(shelved((unit) => ({ ...unit, boards: [{ items: ['wireless-router'] }] })).includes('shelf'), 'antennes trop profondes pour le mur');
  assert.ok(shelved((unit) => ({ ...unit, length: 1 })).includes('shelf'), 'planche trop chargée');
  assert.ok(shelved((unit) => ({ ...unit, boards: [{ transceivers: ['xfp'] }] })).includes('unknown'));
});

test('plan : baies trop proches, contre un mur, devant la porte', () => {
  const move = (index, change) => validatePlan({ ...plan, racks: plan.racks.map((r, i) => (i === index ? { ...r, ...change } : r)) }).issues.map((issue) => issue.code);
  assert.ok(move(1, { x: -0.7 }).includes('overlap'), 'deux baies superposées');
  assert.ok(move(1, { x: -0.55 }).includes('aisle'), 'à 15 cm de la voisine');
  assert.ok(move(1, { x: -0.2 }).includes('aisle'), 'passage trop étroit entre deux baies');
  assert.ok(move(0, { x: -4.9 }).includes('wall'), 'baie contre le mur');
  assert.ok(move(0, { z: -4.1 }).includes('wall'), 'pas de passage derrière la baie');
  assert.ok(move(1, { x: 4.5, z: 0 }).includes('door'));
  const zone = doorZone(plan);
  assert.ok(zone.maxX === plan.room.maxX && Math.abs(zone.maxX - zone.minX - CLEARANCE.door) < 1e-9);
});

test('plan : dégagements réels entre les baies', () => {
  const boxes = plan.racks.map((r) => footprintOf(r, [RACK_CABINET.width, RACK_CABINET.depth]));
  assert.ok(gapBetween(boxes[0], boxes[1]) >= CLEARANCE.between, 'entre deux baies d\'une même rangée');
  assert.ok(gapBetween(boxes[0], boxes[3]) >= 2, 'allée entre les deux rangées');
  for (const box of boxes) {
    assert.ok(box.minZ - plan.room.minZ >= CLEARANCE.wall || plan.room.maxZ - box.maxZ >= CLEARANCE.wall);
  }
  assert.equal(obstaclesOf(plan).length, plan.racks.length + plan.floor.length + plan.shelving.length + plan.catalog.length);
});

test('plan : les deux rangées se font face, façade vers l\'allée', () => {
  assert.deepEqual(plan.racks.map((r) => r.rot), [0, 0, 180, 180, 0, 180]);
  assert.ok(plan.racks[0].z < 0 && plan.racks[3].z > 0 && plan.racks[4].z < 0 && plan.racks[5].z > 0);
});

test('baie : position d\'un équipement monté (au ras de la façade, dans son U)', () => {
  const front = RACK_CABINET.depth / 2 - RACK_CABINET.frontInset;
  for (const rackPlan of plan.racks) {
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
  const list = installedEquipment(plan);
  assert.ok(list.length > 40);
  assert.ok(list.some((e) => e.where === 'floor') && list.some((e) => e.where === 'ceiling'));
});

// ------------------------------------------------------------------ prendre et poser

import { takeFromPlan, placeInPlan, uAt, validatePlan as validate } from '../render/equipment/rackPlan.mjs';

test('prendre : un équipement de baie quitte le plan (l\'original reste intact)', () => {
  const before = plan.racks[1].items.length;
  const taken = takeFromPlan(plan, { id: 'access-switch-24', where: 'rack2', u: 6 });
  assert.equal(taken.id, 'access-switch-24');
  assert.equal(taken.plan.racks[1].items.length, before - 1);
  assert.equal(plan.racks[1].items.length, before);
  assert.ok(validate(taken.plan).ok);
});

test('prendre : un boîtier posé sur une tablette, un équipement au sol, une pièce de rechange', () => {
  const modem = takeFromPlan(plan, { id: 'dsl-modem', where: 'rack4', u: 13 });
  assert.deepEqual(modem.plan.racks[3].items.find((i) => i.u === 13).on, ['cable-modem']);
  const tower = takeFromPlan(plan, { id: 'server-tower', where: 'floor', x: 4.4, z: 3.4 });
  assert.equal(tower.plan.floor.length, plan.floor.length - 1);
  const spare = takeFromPlan(plan, { id: 'cable-modem', where: 'spares' });
  assert.equal(spare.plan.shelving[0].boards[0].items.filter((id) => id === 'cable-modem').length, 0);
});

test('prendre : une tablette chargée, un point d\'accès au plafond, une cible inconnue ne se prennent pas', () => {
  assert.equal(takeFromPlan(plan, { id: 'shelf-2u', where: 'rack4', u: 13 }), null);
  assert.equal(takeFromPlan(plan, { id: 'access-point', where: 'ceiling' }), null);
  assert.equal(takeFromPlan(plan, { id: 'nas-2u', where: 'rack3', u: 9 }), null);
});

test('poser : au U visé s\'il est libre, sinon au plus proche, sinon refusé', () => {
  const taken = takeFromPlan(plan, { id: 'access-switch-24', where: 'rack2', u: 6 });
  const back = placeInPlan(taken.plan, 'access-switch-24', { kind: 'rack', rack: 'rack2', u: 6 });
  assert.ok(back && back.racks[1].items.some((i) => i.id === 'access-switch-24' && i.u === 6));
  const free = placeInPlan(plan, 'server-web-1u', { kind: 'rack', rack: 'rack3', u: 24 });
  assert.ok(free && free.racks[2].items.some((i) => i.id === 'server-web-1u' && i.u === 24));
  assert.equal(placeInPlan(plan, 'server-web-1u', { kind: 'rack', rack: 'rack1', u: 3 }), null, 'U occupés autour');
  assert.equal(placeInPlan(plan, 'server-web-1u', { kind: 'rack', rack: 'rack9', u: 1 }), null);
});

test('poser : un 2U ne tient pas dans un trou de 1 U ; un boîtier se pose sur une tablette, un tour au sol', () => {
  assert.equal(placeInPlan(plan, 'nas-2u', { kind: 'rack', rack: 'rack2', u: 24 }), null);
  const taken = takeFromPlan(plan, { id: 'dsl-modem', where: 'rack4', u: 13 });
  const onShelf = placeInPlan(taken.plan, 'dsl-modem', { kind: 'rack', rack: 'rack4', u: 13 });
  assert.ok(onShelf && onShelf.racks[3].items.find((i) => i.u === 13).on.includes('dsl-modem'));
  assert.equal(placeInPlan(plan, 'dsl-modem', { kind: 'rack', rack: 'rack1', u: 23 }), null, 'pas de tablette ici');
  const tower = placeInPlan(plan, 'server-tower', { kind: 'floor', x: -4, z: 0 });
  assert.ok(tower && tower.floor.length === plan.floor.length + 1);
  assert.equal(placeInPlan(plan, 'server-tower', { kind: 'floor', x: 4.5, z: 0 }), null, 'devant la porte');
  assert.equal(placeInPlan(plan, 'server-tower', { kind: 'floor', x: -2.05, z: -2.1 }), null, 'dans une baie');
  assert.equal(placeInPlan(plan, 'nas-2u', { kind: 'floor', x: -4, z: 0 }), null, 'un équipement de baie ne va pas au sol');
});

test('uAt : retrouve le U d\'après la hauteur', () => {
  assert.equal(uAt(uBottom(1) + 0.01), 1);
  assert.equal(uAt(uBottom(7) + 0.05), 7);
  assert.equal(uAt(uBottom(24) + 0.09), 24);
});
