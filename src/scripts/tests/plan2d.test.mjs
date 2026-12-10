import test from 'node:test';
import assert from 'node:assert/strict';
import { GRID, COLUMNS, ROWS, snap, isTaken, freeCell, extentOf, planToApply, connected } from '../sim/plan2d.mjs';
import * as B from '../sim/builder.mjs';
import { layoutOf, canPlaceFurniture } from '../render/labLayout.mjs';

test('plan 2D : un point est ramené à la case la plus proche, dans les limites du plan', () => {
  assert.deepEqual(snap(0.4, -0.4), [0, 0, 0]);
  assert.deepEqual(snap(GRID * 1.6, -GRID * 0.6), [GRID * 2, 0, -GRID]);
  assert.deepEqual(snap(999, -999), [GRID * COLUMNS, 0, -GRID * ROWS]);
});

test('plan 2D : les cases libres se remplissent sans doublon, puis le plan est plein', () => {
  let draft = B.emptyDraft();
  const cells = (2 * COLUMNS + 1) * (2 * ROWS + 1);
  for (let n = 0; n < cells; n += 1) {
    const [x, , z] = freeCell(draft);
    assert.equal(isTaken(draft, x, z), false);
    draft = B.addDevice(draft, 'host', { position: [x, 0, z] }).draft;
  }
  assert.equal(freeCell(draft), null);
});

test('plan 2D : un plan rempli donne des meubles qui tiennent tous dans la salle, sans chevauchement', () => {
  let draft = B.emptyDraft();
  const types = ['host', 'server', 'switch', 'router', 'firewall'];
  for (let n = 0; ; n += 1) {
    const cell = freeCell(draft);
    if (!cell) break;
    draft = B.addDevice(draft, types[n % types.length], { position: cell }).draft;
  }
  const layout = layoutOf(draft);
  for (const item of layout.furniture) {
    assert.deepEqual(canPlaceFurniture(layout, item, item.id), { ok: true }, `${item.id} en (${item.x}, ${item.z})`);
  }
  assert.equal(Object.keys(layout.mounts).length, draft.devices.length);
});

test('plan 2D : la zone dessinée s\'élargit aux équipements hors de la grille', () => {
  const far = { devices: [{ id: 'a', position: [40, 0, 0] }] };
  assert.ok(extentOf(far).x > 40);
  assert.ok(extentOf(B.emptyDraft()).x >= GRID * COLUMNS);
});

test('plan 2D : déplacer un équipement réaménage la salle, câbler seulement la garde', () => {
  let draft = B.addDevice(B.emptyDraft(), 'host', { position: [0, 0, 0] }).draft;
  draft = B.addDevice(draft, 'switch', { position: [GRID, 0, 0] }).draft;
  const original = { ...draft, lab: layoutOf(draft) };
  const wired = B.addLink(original, 'pc1', 'sw1').draft;
  assert.deepEqual(planToApply(original, wired).lab, original.lab);
  const moved = B.moveDevice(original, 'pc1', [-GRID, 0, 0]);
  assert.equal(planToApply(original, moved).lab, undefined);
  assert.ok(moved.lab, 'le plan reçu n\'est pas modifié');
});

test('plan 2D : un ping a besoin d\'un chemin de câbles, qui ne traverse ni poste ni serveur', () => {
  let draft = B.emptyDraft();
  for (const type of ['host', 'host', 'switch']) draft = B.addDevice(draft, type, { position: freeCell(draft) }).draft;
  assert.equal(connected(draft, 'pc1', 'pc2'), false);
  draft = B.addLink(draft, 'pc1', 'sw1').draft;
  draft = B.addLink(draft, 'pc2', 'sw1').draft;
  assert.equal(connected(draft, 'pc1', 'pc2'), true);
});
