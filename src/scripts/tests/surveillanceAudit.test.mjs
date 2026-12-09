import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';
const { createAnnex } = await import('../render/equipment/annex.mjs');
const { corridorPlacements } = await import('../render/surveillance/cameraLayout.mjs');
const { createCameraModelFactory } = await import('../render/surveillance/cameraModel.mjs');
const { createMonitoringStation } = await import('../render/surveillance/monitoringStation.mjs');
const { DOOR_OPENING } = await import('../render/wallOpening.mjs');

test('audit CCTV : le préchargement normal promeut une première salle construite à distance', async () => {
  const scene = new THREE.Scene();
  const wing = createAnnex({ scene, hands: {}, background: true });
  try {
    const made = wing.ensureRoomForRemoteView('routers');
    wing.update({ x: 0, z: 1 });
    assert.equal(made.remoteOnly, true);
    wing.prebuild();
    await new Promise((r) => setTimeout(r, 25));
    assert.equal(made.remoteOnly, false, 'le préchargement normal ne saute pas la salle distante');
    assert.equal(made.group.visible, true, 'la première salle redevient visible depuis le labo');
  } finally { wing.dispose(); }
});

test('audit CCTV : le montage du couloir reste entièrement sur le linteau', () => {
  const f = createCameraModelFactory();
  try {
    const model = f.create('entrance', corridorPlacements()[0]);
    const box = new THREE.Box3().setFromObject(model.root);
    assert.ok(box.min.y >= DOOR_OPENING.height, `${box.min.y} : le conduit ne pend pas dans le passage`);
  } finally { f.dispose(); }
});

test('audit CCTV : le poste ne recouvre pas la porte d’un plan étroit et son support touche le mur', () => {
  const station = createMonitoringStation();
  try {
    const room = { minX: 0, maxX: 4, minZ: -4, maxZ: 4 };
    station.place(room); const box = new THREE.Box3().setFromObject(station.root);
    const entryFrameLeft = 2 - .61;
    assert.ok(box.max.x < entryFrameLeft, `${box.max.x} recouvre la porte à ${entryFrameLeft}`);
    assert.ok(Math.abs(box.max.z - room.maxZ) < 1e-6, 'le dos du support est posé contre le mur');
  } finally { station.dispose(); }
});
