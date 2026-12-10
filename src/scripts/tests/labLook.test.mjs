// Matériel de marque de l'aile des équipements installé dans le labo (src/scripts/render/labLook.mjs, labLayout.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EQUIPMENT } from '../render/equipment/catalog.mjs';
import { MODELS } from '../sim/catalog.mjs';
import { lookOf, labEquivalentOf, isFixture, lookKinds, lookUnits, lookOnTray } from '../render/labLook.mjs';
import { EMPTY_ROOM, canMount, mountKindsOf, unitsOf, needsTray, mountPose, contentsOf, layoutOf, placeFixture, removeFixture, ensureLayout } from '../render/labLayout.mjs';

const room = () => ({ room: { ...EMPTY_ROOM }, furniture: [{ id: 'b', kind: 'rack12', x: 0, z: 0, rot: 0 }, { id: 't', kind: 'table', x: 3, z: 0, rot: 0 }, { id: 'd', kind: 'desk', x: -3, z: 0, rot: 0 }], mounts: {} });

test('aile → labo : tout le matériel de marque a une place (sauf la multiprise verticale 0U)', () => {
  const homeless = Object.keys(EQUIPMENT).filter((id) => !labEquivalentOf(id) && !isFixture(id));
  assert.deepEqual(homeless, ['pdu-vertical']);
  for (const id of Object.keys(EQUIPMENT)) {
    const ref = labEquivalentOf(id);
    if (ref) assert.ok(MODELS[ref], `${id} → ${ref} existe dans la simulation`);
    if (id !== 'pdu-vertical') assert.ok(lookKinds(id).length > 0, `${id} va sur au moins un meuble`);
  }
});

test('aile → labo : ce qui n\'avait pas d\'équivalent en reçoit un qui fonctionne en réseau', () => {
  assert.equal(labEquivalentOf('cisco-isr4331'), 'rt-4g', 'la fiche de Khalil (carry) d\'abord');
  assert.equal(labEquivalentOf('cisco-c9120'), 'sw-8g', 'point d\'accès : un pont filaire / sans fil');
  assert.equal(labEquivalentOf('cisco-c9800l'), 'sw-24m', 'contrôleur Wi-Fi de baie');
  assert.equal(labEquivalentOf('huawei-hg8245h'), 'rt-2g', 'terminal fibre : il route vers l\'opérateur');
  assert.equal(labEquivalentOf('cisco-cp8841'), 'pc-std', 'téléphone IP : un terminal');
  assert.equal(labEquivalentOf('patch-panel-24'), null);
  assert.equal(isFixture('patch-panel-24'), true, 'accessoire passif, en baie');
  assert.equal(isFixture('apc-srt3000'), true, 'onduleur');
  assert.equal(isFixture('cisco-isr4331'), false);
});

test('aile → labo : chaque matériel va là où il va vraiment (baie, table, bureau)', () => {
  const layout = room();
  const at = (look, type, model) => ({ id: 'n', type, model, look });
  const router = at('cisco-isr4331', 'router', 'rt-4g');
  const desktop = at('cisco-isr1100', 'router', 'rt-4g'); // routeur d'agence : un boîtier de bureau
  const ap = at('cisco-c9120', 'switch', 'sw-8g');
  const laptop = at('dell-latitude', 'host', 'pc-std');
  assert.deepEqual(mountKindsOf(router), ['rack']);
  assert.equal(canMount(layout, [], router, 't', 0).reason, 'kind');
  assert.deepEqual(mountKindsOf(desktop), ['table', 'rack']);
  assert.equal(canMount(layout, [], desktop, 't', 0).ok, true, 'sur une table, alors que son équivalent rt-4g est un 1U de baie');
  assert.equal(canMount(layout, [], desktop, 'b', 4).ok, true, 'ou sur une tablette de baie');
  assert.equal(needsTray(desktop), true);
  assert.equal(canMount(layout, [], ap, 't', 1).ok, true);
  assert.equal(canMount(layout, [], laptop, 'd', 0).ok, true);
  assert.equal(canMount(layout, [], laptop, 't', 0).ok, true);
  assert.equal(unitsOf(router), 1);
  assert.equal(unitsOf(at('cisco-asr1002hx', 'router', 'rt-4g')), 2);
  assert.equal(lookOnTray('cisco-isr4331'), false);
  assert.ok(lookUnits('cisco-isr1100') >= 1);
  assert.equal(lookOf({ look: 'inconnu' }), null, 'une apparence inconnue est ignorée');
});

test('accessoires passifs : ils occupent leurs U en baie, se reprennent et se retirent', () => {
  const draft = { id: 'x', devices: [{ id: 'r1', type: 'router', model: 'rt-4g', position: [0, 0, 0] }], links: [], steps: [], lab: { ...room(), mounts: { r1: { on: 'b', slot: 5 } } } };
  const placed = placeFixture(draft, 'patch-panel-24', 'b', 7);
  assert.equal(placed.id, 'a1');
  const layout = layoutOf(placed.draft);
  assert.deepEqual(layout.fixtures, [{ id: 'a1', look: 'patch-panel-24', on: 'b', slot: 7 }]);
  assert.ok(contentsOf(layout, 'b').some((c) => c.deviceId === 'a1' && c.look === 'patch-panel-24'));
  // Il prend sa place : un équipement ne peut plus s'y mettre ; un accessoire ne s'installe pas sur une table.
  assert.equal(canMount(layout, placed.draft.devices, { id: 'n', type: 'switch', model: 'sw-24g' }, 'b', 7).reason, 'taken');
  assert.throws(() => placeFixture(placed.draft, 'patch-panel-24', 't', 0), /baie/);
  assert.throws(() => placeFixture(placed.draft, 'pdu-1u', 'b', 5), /occupé/, 'U5 : le routeur');
  assert.ok(mountPose(layout, { id: 'a1', look: 'patch-panel-24' }), 'il a une place dans la salle');
  // Déplacé (même identifiant), puis retiré.
  const moved = placeFixture(placed.draft, 'patch-panel-24', 'b', 9, 'a1');
  assert.deepEqual(layoutOf(moved.draft).fixtures, [{ id: 'a1', look: 'patch-panel-24', on: 'b', slot: 9 }]);
  const removed = removeFixture(moved.draft, 'a1');
  assert.equal((layoutOf(removed).fixtures || []).length, 0);
  // Un accessoire sur un meuble qui n'existe plus disparaît du plan ; un plan sans accessoire n'en a pas.
  assert.equal(layoutOf({ ...placed.draft, lab: { ...placed.draft.lab, fixtures: [{ id: 'a2', look: 'pdu-1u', on: 'm99', slot: 1 }] } }).fixtures, undefined);
  assert.equal(ensureLayout(draft).lab.fixtures, undefined);
});
