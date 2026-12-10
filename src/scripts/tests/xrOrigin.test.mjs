// Espace de référence décalé (src/scripts/xr/xrOrigin.mjs) : se téléporter et tourner avec WebXR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offsetFor, poseToBringHead } from '../xr/xrOffset.mjs';

/** Applique une rotation [x, y, z, w] puis une translation à un point (comme XRRigidTransform). */
function transform({ position, orientation }, p) {
  const { x: qx, y: qy, z: qz, w: qw } = orientation;
  const [x, y, z] = p;
  // q · p · q⁻¹
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy + position.x,
    iy * qw + iw * -qy + iz * -qx - ix * -qz + position.y,
    iz * qw + iw * -qz + ix * -qy - iy * -qx + position.z,
  ];
}
const near = (a, b, eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < eps);

test('espace décalé : la pose voulue de l\'aire de jeu, en passant par l\'inverse (convention WebXR)', () => {
  for (const [x, z, yaw] of [[0, 0, 0], [3, -2, 0], [-1.5, 4, Math.PI / 2], [2, 1, -2.3]]) {
    const offset = offsetFor(x, z, yaw);
    // Le décalage envoie la pose voulue de l'origine (x, 0, z) sur l'origine de la base…
    assert.ok(near(transform(offset, [x, 0, z]), [0, 0, 0]), `origine (${x}, ${z}, ${yaw})`);
    // … et un point devant l'aire de jeu (son −z, tourné de yaw) sur le −z de la base.
    const ahead = [x - Math.sin(yaw), 0, z - Math.cos(yaw)];
    assert.ok(near(transform(offset, ahead), [0, 0, -1]), 'devant');
    assert.ok(Math.abs(Math.hypot(offset.orientation.x, offset.orientation.y, offset.orientation.z, offset.orientation.w) - 1) < 1e-12, 'quaternion normé');
    assert.equal(offset.position.w, 1);
  }
});

test('téléportation et rotation : la tête arrive au point visé, et tourne sur elle-même', () => {
  const current = { x: 2, z: -1, yaw: 0.4 };
  const head = { x: 2.6, z: -0.7 }; // l'utilisateur n'est pas au centre de son aire de jeu
  const moved = poseToBringHead(current, head, 5, 3);
  // Là où la tête sera, dans la nouvelle aire (elle ne bouge pas dans l'aire de jeu) : exactement au point visé.
  const local = (pose, p) => { const c = Math.cos(pose.yaw); const s = Math.sin(pose.yaw); const dx = p.x - pose.x; const dz = p.z - pose.z; return [dx * c - dz * s, dx * s + dz * c]; };
  const world = (pose, [lx, lz]) => { const c = Math.cos(pose.yaw); const s = Math.sin(pose.yaw); return [pose.x + lx * c + lz * s, pose.z - lx * s + lz * c]; };
  assert.ok(near(world(moved, local(current, head)), [5, 3]));
  assert.equal(moved.yaw, current.yaw);
  // Un cran de rotation : la tête reste où elle est, l'aire tourne autour d'elle.
  const turned = poseToBringHead(current, head, head.x, head.z, Math.PI / 6);
  assert.ok(near(world(turned, local(current, head)), [head.x, head.z]));
  assert.ok(Math.abs(turned.yaw - (current.yaw + Math.PI / 6)) < 1e-12);
});
