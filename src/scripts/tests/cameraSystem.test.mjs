import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';
const { createCameraSystem } = await import('../render/surveillance/cameraSystem.mjs');

test('CCTV système : reconstruction labo, ressources et désabonnements idempotents', () => {
  const build = new Set(); const frames = new Set(); const room = new THREE.Group();
  const lab = { room, bounds: { minX: -6, maxX: 6, minZ: -4.5, maxZ: 4.5 }, height: 3.2,
    onBuild(fn) { build.add(fn); return () => build.delete(fn); }, surveillanceExclusions: [] };
  let errors = 0; let losses = 0;
  const originalError = () => errors++; const originalLost = () => losses++;
  const render = { lab, renderer: { onError: originalError, onDeviceLost: originalLost },
    onAfterFrame(fn) { frames.add(fn); return () => frames.delete(fn); } };
  const system = createCameraSystem(render);
  render.surveillance = system;
  assert.equal(system.stats.configured, 13); assert.equal(system.stats.targets, 0);
  assert.equal(build.size, 1); assert.equal(frames.size, 1);
  for (const fn of build) fn();
  const original = system.registry.get('CAM-01').model;
  assert.equal(system.station.root.parent, room);
  room.clear(); lab.bounds.maxZ += 3;
  for (const fn of build) fn();
  assert.notEqual(system.registry.get('CAM-01').model, original);
  assert.equal(original.root.parent, null);
  assert.equal(room.children.filter((o) => o.userData.cameraId).length, 1);
  assert.equal(room.children.filter((o) => o.name === 'surveillance-station').length, 1);
  assert.ok(system.station.root.position.z > 7);
  system.setCameraOnline('CAM-01', false); assert.equal(system.registry.get('CAM-01').status, 'offline');
  system.setCameraOnline('CAM-01', true); system.feeds.select(['CAM-01']);
  render.renderer.onError({ message: 'Controlled GPU error' });
  assert.equal(errors, 1); assert.equal(system.registry.get('CAM-01').status, 'error');
  render.renderer.onDeviceLost({ message: 'Controlled device loss' }); assert.equal(losses, 1);
  let panelDisposals = 0; system.setPanel({ dispose() { panelDisposals++; system.setPanel(null); } });
  system.dispose(); system.dispose();
  assert.equal(panelDisposals, 1); assert.equal(build.size, 0); assert.equal(frames.size, 0);
  assert.equal(room.children.length, 0); assert.equal(system.registry.list().length, 0);
  assert.ok(render.surveillance === null, 'aucune racine de visée ne doit référencer le poste détruit');
  assert.equal(render.renderer.onError, originalError); assert.equal(render.renderer.onDeviceLost, originalLost);
});
