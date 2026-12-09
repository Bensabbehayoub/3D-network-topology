import test from 'node:test';
import assert from 'node:assert/strict';
import { createCameraRegistry, CAMERA_STATUSES } from '../render/surveillance/cameraRegistry.mjs';
import { cameraInventory } from '../render/surveillance/cameraLayout.mjs';

const model = () => ({ disposed: 0, online: null, dispose() { this.disposed++; }, setOnline(v) { this.online = v; } });

test('CCTV registre : liste complète, lookup, doublons et disponibilité sans GPU', () => {
  const r = createCameraRegistry(cameraInventory());
  assert.equal(r.list().length, 13); assert.equal(r.byRoom('corridor').length, 2); assert.equal(r.get('absent'), null);
  assert.ok(r.list().every((e) => e.status === 'configured' && e.online && !e.camera && !e.model));
  assert.throws(() => r.register(r.list()[0]), /duplicate/);
  r.setCameraOnline('CAM-09', false); assert.equal(r.get('CAM-09').status, 'offline');
  r.setStatus('CAM-09', 'loading'); assert.equal(r.get('CAM-09').status, 'offline');
  r.setCameraOnline('CAM-09', true); assert.equal(r.get('CAM-09').status, 'configured');
  assert.throws(() => r.setStatus('CAM-09', 'unknown'), /status/);
  assert.equal(CAMERA_STATUSES.length, 6); r.dispose();
});

test('CCTV registre : liaison/reconstruction sûre et création paresseuse du point de vue', () => {
  const r = createCameraRegistry(cameraInventory()); const first = model(); const second = model(); let created = 0;
  assert.throws(() => r.viewpoint('CAM-01', () => ({})), /not loaded/);
  r.bind('CAM-01', first); const view = r.viewpoint('CAM-01', () => { created++; return {}; });
  assert.equal(r.viewpoint('CAM-01', () => null), view); assert.equal(created, 1);
  r.bind('CAM-01', second); assert.equal(first.disposed, 1); assert.equal(r.get('CAM-01').camera, null);
  assert.equal(r.unbind('CAM-01', first), false); assert.equal(r.get('CAM-01').model, second);
  r.setCameraOnline('CAM-01', false); assert.equal(second.online, false);
  assert.equal(r.unbind('CAM-01', second), true); assert.equal(second.disposed, 1);
  assert.equal(r.get('CAM-01').status, 'offline'); r.dispose(); r.dispose();
});

test('CCTV registre : désabonnement, libération et initialisations indépendantes', () => {
  const r = createCameraRegistry(cameraInventory()); const m = model(); let changes = 0;
  const off = r.subscribe(() => changes++); r.bind('CAM-01', m); assert.equal(changes, 1);
  off(); r.setCameraOnline('CAM-01', false); assert.equal(changes, 1);
  r.dispose(); assert.equal(m.disposed, 1); assert.equal(r.list().length, 0);
  assert.throws(() => r.setCameraOnline('CAM-01', true), /disposed/);
  const fresh = createCameraRegistry(cameraInventory()); assert.equal(fresh.list().length, 13); fresh.dispose();
});
