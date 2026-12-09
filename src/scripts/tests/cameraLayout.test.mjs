import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraInventory, roomCameraPlacement, laboratoryPlacement, corridorPlacements } from '../render/surveillance/cameraLayout.mjs';
import { ROOMS, ROOM_PLANS, ROOM_BOX, mirrorPlan, corridorRect } from '../render/equipment/rooms.mjs';

test('CCTV : inventaire complet, ordonné, unique, sans construction de salle', () => {
  const all = cameraInventory();
  assert.equal(all.length, ROOMS.length + 3); assert.equal(all.length, 13);
  assert.equal(new Set(all.map((e) => e.id)).size, 13);
  assert.deepEqual(all.map((e) => e.id), Array.from({ length: 13 }, (_, i) => `CAM-${String(i + 1).padStart(2, '0')}`));
  for (const room of ROOMS) assert.equal(all.filter((e) => e.roomId === room.id).length, 1);
  assert.deepEqual(cameraInventory(), all);
  for (const entry of all) assert.ok([...entry.position, ...entry.target, entry.fov].every(Number.isFinite));
});

test('CCTV : identités conservées après réordre et ajout futur', () => {
  const extra = { ...ROOMS[0], id: 'future', index: 5, title: { fr: 'Futur', en: 'Future' } };
  const inventory = cameraInventory({ rooms: [extra, ...ROOMS.slice().reverse()], plans: { ...ROOM_PLANS, future: { ...ROOM_PLANS.routers, id: 'future' } } });
  assert.equal(inventory.length, 14);
  for (const e of cameraInventory()) assert.equal(inventory.find((i) => i.id === e.id).roomId, e.roomId);
  assert.equal(inventory.find((e) => e.roomId === 'future').id, 'CAM-ROOM-future');
});

test('CCTV : tous les montages touchent leur mur et gardent 30 cm au plafond', () => {
  for (const plan of Object.values(ROOM_PLANS)) {
    const p = roomCameraPlacement(plan); const b = plan.room;
    assert.ok([...p.position, ...p.target, ...p.normal, p.fov, p.near, p.far].every(Number.isFinite));
    assert.ok(p.position[0] === b.maxX || p.position[0] === b.minX);
    assert.equal(p.position[1], b.height - .3);
    assert.ok(p.position[2] > b.minZ && p.position[2] < b.maxZ);
    assert.ok(p.target[0] > b.minX && p.target[0] < b.maxX && p.target[2] > b.minZ && p.target[2] < b.maxZ);
    assert.ok(p.target[1] < p.position[1]);
    assert.ok((p.target[0] - p.position[0]) * p.normal[0] > 0);
  }
});

test('CCTV : orientation du miroir, éclairage de plafond et dimensions invalides', () => {
  const left = roomCameraPlacement(ROOM_PLANS.routers);
  const right = roomCameraPlacement(mirrorPlan(ROOM_PLANS.routers));
  assert.equal(right.position[0], -left.position[0]); assert.equal(right.target[0], -left.target[0]);
  assert.equal(right.normal[0], -left.normal[0]); assert.equal(right.position[2], left.position[2]);
  const p = roomCameraPlacement({ room: ROOM_BOX, ceiling: [{ x: ROOM_BOX.minX, z: ROOM_BOX.maxZ - .32 }] });
  assert.equal(p.position[2], ROOM_BOX.minZ + .32);
  assert.throws(() => laboratoryPlacement({ minX: NaN, maxX: 2, minZ: 0, maxZ: 2 }), /bounds/);
});

test('CCTV : deux caméras aux extrémités du couloir, orientées vers son intérieur', () => {
  const [a, b] = corridorPlacements(); const r = corridorRect();
  assert.ok(a.position[0] > r.minX && a.position[0] < r.maxX);
  assert.ok(b.position[0] > r.minX && b.position[0] < r.maxX);
  assert.ok(a.target[2] < a.position[2]); assert.ok(b.target[2] > b.position[2]);
  assert.ok(Math.abs(a.position[2] - r.maxZ) < .002 && b.position[2] === r.minZ);
});
