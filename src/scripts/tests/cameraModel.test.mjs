import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';
const { createCameraModelFactory } = await import('../render/surveillance/cameraModel.mjs');
const { roomCameraPlacement } = await import('../render/surveillance/cameraLayout.mjs');
const { ROOM_PLANS } = await import('../render/equipment/rooms.mjs');
const { mergeStatic } = await import('../render/mergeStatic.mjs');

test('CCTV modèle : dimensions réalistes, repère optique et axe de visée', () => {
  const factory = createCameraModelFactory();
  for (const plan of Object.values(ROOM_PLANS)) {
    const p = roomCameraPlacement(plan); const model = factory.create(plan.id, p);
    const box = new THREE.Box3().setFromObject(model.root); const size = box.getSize(new THREE.Vector3());
    assert.ok(size.length() < .45 && size.length() > .15, `${plan.id}: ${size.toArray()}`);
    assert.ok(box.min.x >= plan.room.minX - 1e-6 && box.max.x <= plan.room.maxX + 1e-6);
    assert.ok(box.max.y < plan.room.height);
    const { position, forward, up } = model.opticalPose();
    const desired = new THREE.Vector3(...p.target).sub(position).normalize();
    assert.ok(forward.dot(desired) > .99999); assert.ok(Math.abs(forward.length() - 1) < 1e-8);
    assert.ok(up.y > .9, 'image droite, pas de roulis');
    model.root.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
  }
  factory.dispose();
});

test('CCTV modèle : optique exacte sous parents tournés et mis à échelle', () => {
  const factory = createCameraModelFactory();
  for (const plan of [ROOM_PLANS.routers, ROOM_PLANS.servers]) {
    const p = roomCameraPlacement(plan); const m = factory.create(plan.id, p); const parent = new THREE.Group();
    parent.position.set(4, 2, -8); parent.rotation.y = .4; parent.scale.setScalar(.5); parent.add(m.root);
    const pose = m.opticalPose(); const target = parent.localToWorld(new THREE.Vector3(...p.target));
    assert.ok(pose.forward.dot(target.sub(pose.position).normalize()) > .99999);
    assert.ok(pose.position.distanceTo(m.lens.getWorldPosition(new THREE.Vector3())) < 1e-8);
  }
  factory.dispose();
});

test('CCTV modèle : ressources partagées, LED indépendante, références protégées contre la fusion', () => {
  const f = createCameraModelFactory(); const p = roomCameraPlacement(ROOM_PLANS.routers);
  const a = f.create('a', p); const b = f.create('b', p);
  assert.equal(a.head.children[0].geometry, b.head.children[0].geometry);
  assert.equal(a.head.children[0].material, b.head.children[0].material);
  a.setOnline(false); assert.notEqual(a.led.material, b.led.material);
  const parent = new THREE.Group(); parent.add(a.root); mergeStatic(parent);
  assert.equal(a.lens.parent, a.head); assert.ok(a.root.parent === parent);
  let meshes = 0; let triangles = 0;
  a.root.traverse((o) => { if (o.isMesh) { meshes++; triangles += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3; } });
  assert.ok(meshes < 16, `${meshes} appels`); assert.ok(triangles < 14000, `${triangles} triangles`);
  let releases = 0; a.head.children[0].geometry.addEventListener('dispose', () => releases++);
  a.dispose(); assert.equal(releases, 0); f.dispose(); f.dispose(); assert.equal(releases, 1);
  assert.throws(() => f.create('late', p), /disposed/);
});
