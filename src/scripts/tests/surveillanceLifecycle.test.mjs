import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';
import { fakeRenderer, rendererSnapshot } from './cctvHelpers.mjs';
const { createAnnex } = await import('../render/equipment/annex.mjs');
const { withRendererState, withVisibility } = await import('../render/surveillance/renderScope.mjs');
const { createCameraModelFactory } = await import('../render/surveillance/cameraModel.mjs');
const { cameraInventory } = await import('../render/surveillance/cameraLayout.mjs');
const { createCameraRegistry } = await import('../render/surveillance/cameraRegistry.mjs');

function setup() {
  const scene = new THREE.Scene(); const parent = new THREE.Group(); parent.visible = false; scene.add(parent);
  const shadowRoots = new Set(); const registry = createCameraRegistry(cameraInventory()); const factory = createCameraModelFactory();
  let gestures = 0;
  const wing = createAnnex({ scene, shadowRoots, background: false,
    hands: { setHeld() { gestures++; }, setCable() { gestures++; }, reach() { gestures++; } },
    onRoomBuilt(id, made) { const entry = registry.byRoom(id)[0]; const model = factory.create(entry.id, entry); made.group.add(model.root); registry.bind(entry.id, model); },
    onRoomDisposed(id) { registry.unbind(registry.byRoom(id)[0].id); },
  });
  parent.add(wing.group); wing.setPose({ x: -3, z: -5 });
  return { wing, scene, parent, shadowRoots, registry, get gestures() { return gestures; }, dispose() { wing.dispose(); registry.dispose(); factory.dispose(); } };
}

test('CCTV cycle : salle distante paresseuse, aucun changement de visée/collision/joueur/ombre', () => {
  const s = setup(); const before = { picks: [...s.wing.pickables], rects: s.wing.worldRects(), version: s.wing.version, plans: { ...s.wing.plans } };
  assert.equal(s.wing.stats.rooms, 0); const made = s.wing.ensureRoomForRemoteView('servers');
  assert.equal(s.wing.stats.rooms, 1); assert.equal(made.group.visible, false); assert.equal(s.wing.group.visible, false);
  assert.equal(s.wing.currentRoom, null); assert.equal(s.wing.version, before.version);
  assert.deepEqual(s.wing.pickables, before.picks); assert.deepEqual(s.wing.worldRects(), before.rects);
  assert.deepEqual(s.wing.plans, before.plans); assert.equal(s.shadowRoots.size, 0); assert.equal(s.gestures, 0);
  assert.equal(s.wing.ensureRoomForRemoteView('servers'), made, 'instance autoritaire réemployée');
  assert.throws(() => s.wing.ensureRoomForRemoteView('absent'), /Unknown room/); s.dispose();
});

test('CCTV cycle : visibilité exacte des parents restaurée, y compris exception et scope imbriqué', () => {
  const s = setup(); const made = s.wing.ensureRoomForRemoteView('servers');
  assert.throws(() => s.wing.withRemoteRoomVisibility('servers', () => {
    assert.equal(s.parent.visible, true); assert.equal(s.wing.group.visible, true); assert.equal(made.group.visible, true);
    withVisibility({ hide: [made.group] }, () => assert.equal(made.group.visible, false));
    assert.equal(made.group.visible, true); throw new Error('injected');
  }), /injected/);
  assert.equal(s.parent.visible, false); assert.equal(s.wing.group.visible, false); assert.equal(made.group.visible, false);
  assert.throws(() => withVisibility({ show: [made.group] }, () => Promise.resolve()), /synchronous/);
  assert.equal(s.parent.visible, false); s.dispose();
});

test('CCTV cycle : la salle distante devient praticable seulement lors de la visite du joueur', () => {
  const s = setup(); const made = s.wing.ensureRoomForRemoteView('servers'); const r = s.wing.rectOf('servers');
  s.wing.update({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 });
  assert.equal(s.wing.currentRoom.id, 'servers'); assert.equal(made.remoteOnly, false);
  assert.ok(s.wing.pickables.includes(made.pickables)); assert.ok(s.wing.worldRects().obstacles.length >= 5);
  assert.ok(s.shadowRoots.has(made.group)); s.dispose();
});

test('CCTV cycle : modifications conservées, reconstruction sans doublon ni ancienne optique', () => {
  const s = setup(); const r = s.wing.rectOf('routers'); s.wing.update({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 });
  const old = s.registry.get('CAM-02').model;
  s.wing.take({ kind: 'equipment', id: 'cisco-isr4331', room: 'routers', where: 'routers-cisco', rack: 'routers-cisco', u: 3 });
  const plan = s.wing.plans.routers; const made = s.wing.built.routers; const current = s.registry.get('CAM-02').model;
  assert.notEqual(current, old); assert.equal(old.root.parent, null); assert.equal(s.registry.byRoom('routers').length, 1);
  assert.equal(made.group.children.filter((o) => o.userData.cameraId === 'CAM-02').length, 1);
  s.wing.withRemoteRoomVisibility('routers', () => assert.equal(s.wing.plans.routers, plan));
  assert.equal(s.wing.plans.routers, plan); assert.equal(s.wing.held.id, 'cisco-isr4331'); s.dispose();
});

test('CCTV cycle : tous les états publics du renderer restaurés après échec', () => {
  const r = fakeRenderer(); const before = rendererSnapshot(r);
  assert.throws(() => withRendererState(r, () => {
    r.setRenderTarget(null); r.setViewport(new THREE.Vector4(0, 0, 1, 1)); r.setScissorTest(false);
    r.autoClear = true; r.shadowMap.enabled = false; r.toneMappingExposure = 8; r.setClearColor(0xff0000, 1);
    throw new Error('GPU failure');
  }), /GPU failure/);
  assert.deepEqual(rendererSnapshot(r), before);
});

test('CCTV cycle : destruction répétée annule les reconstructions et délie les modèles', () => {
  const s = setup(); s.wing.ensureRoomForRemoteView('servers'); s.wing.dispose(); s.wing.dispose();
  assert.equal(s.registry.get('CAM-09').model, null);
  assert.throws(() => s.wing.ensureRoomForRemoteView('servers'), /disposed/);
  s.registry.dispose();
});
