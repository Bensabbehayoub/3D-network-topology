import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';
import { fakeRenderer, rendererSnapshot } from './cctvHelpers.mjs';
const { createCameraFeeds, createFeedScheduler, feedPreset } = await import('../render/surveillance/cameraFeeds.mjs');
const { createCameraRegistry } = await import('../render/surveillance/cameraRegistry.mjs');
const { createCameraModelFactory } = await import('../render/surveillance/cameraModel.mjs');
const { withVisibility } = await import('../render/surveillance/renderScope.mjs');

function setup() {
  const registry = createCameraRegistry(Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, roomId: `r${i}`, name: { fr: `r${i}` },
    position: [0, 2.9, 0], normal: [0, 0, 1], target: [2, 1.15, 4], fov: 72 })));
  const scene = new THREE.Scene(); const hidden = new THREE.Group(); hidden.visible = false; scene.add(hidden);
  const ghost = new THREE.Group(); scene.add(ghost);
  const factory = createCameraModelFactory(); const renderer = fakeRenderer(); let prepared = 0; let disposedTargets = 0;
  const feeds = createCameraFeeds({
    render: { scene, renderer }, registry,
    async prepare(e) { if (!e.model) { const model = factory.create(e.id, e); hidden.add(model.root); registry.bind(e.id, model); } prepared++; },
    remoteView: (e, fn) => withVisibility({ show: [e.model.root.parent] }, fn), exclusions: () => [ghost],
    allocate: (width, height) => ({ width, height, texture: new THREE.Texture(), setSize(w, h) { this.width = w; this.height = h; }, dispose() { disposedTargets++; } }),
    onError() {},
  });
  return { registry, scene, renderer, hidden, ghost, feeds, get prepared() { return prepared; },
    get disposedTargets() { return disposedTargets; }, dispose() { feeds.dispose(); registry.dispose(); factory.dispose(); } };
}

test('CCTV ordonnanceur : bornes, ordre circulaire, cadence et absence de rafale après suspension', () => {
  const s = createFeedScheduler(); assert.equal(s.due(0, 8), null);
  s.select(['a', 'b', 'c', 'd', 'e', 'a']); assert.deepEqual(s.ids, ['a', 'b', 'c', 'd']);
  assert.equal(s.due(0, 8), 'a'); assert.equal(s.due(1, 8), null);
  assert.equal(s.due(32, 8), 'b'); assert.equal(s.due(64, 8), 'c'); assert.equal(s.due(96, 8), 'd');
  assert.equal(s.due(100000, 8), 'a'); assert.equal(s.due(100000, 8), null);
  s.select(['c']); assert.equal(s.due(100001, 15), 'c');
});

test('CCTV flux : fermé ne construit ni ne dessine ; grid bornée et construction paresseuse', async () => {
  const s = setup(); s.feeds.tick(0); assert.equal(s.prepared, 0); assert.equal(s.renderer.calls.length, 0);
  s.feeds.select(['c0', 'c1', 'c2', 'c3', 'c4']);
  for (let t = 0; t <= 800; t += 40) { s.feeds.tick(t); await s.feeds.whenReady(); }
  assert.deepEqual(s.feeds.activeIds, ['c0', 'c1', 'c2', 'c3']);
  assert.equal(s.feeds.stats.targets, 4); assert.equal(s.feeds.stats.allocations, 4);
  assert.equal(s.registry.get('c4').model, null); assert.ok(s.feeds.stats.renders > 4);
  s.dispose(); assert.equal(s.disposedTargets, 4);
});

test('CCTV flux : capture réelle de la scène fournie, optique, exclusions et restauration exacte', async () => {
  const s = setup(); const before = rendererSnapshot(s.renderer);
  s.renderer.inspect = () => {
    assert.equal(s.hidden.visible, true); assert.equal(s.ghost.visible, false);
    assert.equal(s.registry.get('c0').model.root.visible, false); assert.equal(s.renderer.shadowMap.enabled, false);
  };
  s.feeds.select(['c0'], 'single'); s.feeds.tick(0); await s.feeds.whenReady(); s.feeds.tick(100);
  assert.equal(s.renderer.calls.length, 1); const call = s.renderer.calls[0];
  assert.equal(call.scene, s.scene); assert.ok(call.camera.isPerspectiveCamera);
  assert.deepEqual(call.camera.position.toArray(), s.registry.get('c0').model.opticalPose().position.toArray());
  assert.deepEqual(rendererSnapshot(s.renderer), before); assert.equal(s.hidden.visible, false); assert.equal(s.ghost.visible, true);
  assert.ok(s.feeds.texture('c0')); assert.equal(s.feeds.stats.dimensions[0][0], 960);
  s.dispose();
});

test('CCTV flux : exception restaure visibilité/renderer, erreur claire et pas de boucle d’échecs', async () => {
  const s = setup(); const before = rendererSnapshot(s.renderer); s.renderer.fail = true;
  s.feeds.select(['c0']); s.feeds.tick(0); await s.feeds.whenReady(); s.feeds.tick(200);
  assert.equal(s.registry.get('c0').status, 'error'); assert.equal(s.feeds.texture('c0'), null);
  assert.deepEqual(rendererSnapshot(s.renderer), before); assert.equal(s.hidden.visible, false);
  for (let t = 400; t < 2000; t += 200) s.feeds.tick(t);
  assert.equal(s.renderer.calls.length, 1); s.dispose();
});

test('CCTV flux : changement de caméra réemploie les cibles, mode individuel et qualité basse', async () => {
  const s = setup(); s.feeds.select(['c0', 'c1', 'c2', 'c3']);
  for (let t = 0; t < 800; t += 40) { s.feeds.tick(t); await s.feeds.whenReady(); }
  s.feeds.select(['c4', 'c5'], 'single'); assert.deepEqual(s.feeds.activeIds, ['c4']);
  s.feeds.tick(900, { quality: 'low' }); await s.feeds.whenReady(); s.feeds.tick(1200, { quality: 'low' });
  assert.equal(s.feeds.stats.allocations, 4); assert.deepEqual(s.feeds.stats.dimensions[0], [320, 180]);
  assert.deepEqual(feedPreset('single', 'high'), { width: 960, height: 540, fps: 15 });
  assert.deepEqual(feedPreset('grid', 'high'), { width: 480, height: 270, fps: 8 }); s.dispose();
});

test('CCTV flux : hors ligne, onglet caché et XR ne rendent ni n’allouent', async () => {
  const s = setup(); s.registry.setCameraOnline('c0', false); s.feeds.select(['c0']);
  s.feeds.tick(0); assert.equal(s.prepared, 0); assert.equal(s.feeds.stats.targets, 0);
  s.registry.setCameraOnline('c0', true); s.feeds.tick(200, { hidden: true }); s.feeds.tick(400, { xr: true });
  assert.equal(s.registry.get('c0').status, 'unsupported'); assert.equal(s.renderer.calls.length, 0);
  s.feeds.tick(500); await s.feeds.whenReady(); s.feeds.tick(700);
  assert.equal(s.renderer.calls.length, 1); s.registry.setCameraOnline('c0', false);
  assert.equal(s.feeds.texture('c0'), null); s.feeds.tick(900); assert.equal(s.renderer.calls.length, 1); s.dispose();
});

test('CCTV flux : ouvert/fermé rapidement, annulation de présentation et libération idempotente', async () => {
  const s = setup();
  for (let i = 0; i < 8; i++) {
    s.feeds.select(['c0']); s.feeds.tick(i * 1000); await s.feeds.whenReady(); s.feeds.tick(i * 1000 + 200);
    s.feeds.close(); const count = s.renderer.calls.length; s.feeds.tick(i * 1000 + 400);
    assert.equal(s.renderer.calls.length, count); assert.equal(s.feeds.stats.targets, 0);
  }
  assert.equal(s.disposedTargets, s.feeds.stats.allocations);
  s.feeds.select(['c5']); s.feeds.tick(20000); s.feeds.close(); await s.feeds.whenReady();
  s.feeds.tick(22000); assert.equal(s.feeds.stats.targets, 0); s.dispose(); s.feeds.dispose();
});

test('audit CCTV : erreur GPU asynchrone arrête les captures et libère le pool, même après réouverture', async () => {
  const s = setup(); s.feeds.select(['c0']); s.feeds.tick(0); await s.feeds.whenReady(); s.feeds.tick(200);
  const count = s.renderer.calls.length;
  s.feeds.failRendering(new Error('Controlled asynchronous GPU error'));
  assert.equal(s.registry.get('c0').status, 'error'); assert.equal(s.feeds.texture('c0'), null);
  assert.equal(s.feeds.stats.targets, 0); assert.equal(s.feeds.stats.active, 0);
  s.feeds.tick(400); assert.equal(s.renderer.calls.length, count);
  s.feeds.close(); s.feeds.select(['c1']); s.feeds.tick(1000);
  assert.equal(s.registry.get('c1').status, 'error'); assert.equal(s.feeds.stats.targets, 0);
  s.dispose();
});
