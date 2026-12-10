// Où est l'utilisateur dans le labo, en VR : un ESPACE DE RÉFÉRENCE WebXR décalé.
//
// Se téléporter ou tourner par crans ne déplace pas la salle autour de lui : on donne au casque un nouvel espace de
// référence, dérivé de l'espace de base par XRReferenceSpace.getOffsetReferenceSpace(new XRRigidTransform(...)). La
// tête, les manettes et les mains suivies arrivent alors directement à la place de Steve dans la salle, qui reste où
// elle est (repère du monde = repère de la salle).
//
//   - L'espace de base est `bounded-floor` si le casque le fournit (aire de jeu délimitée : ses limites,
//     XRBoundedReferenceSpace.boundsGeometry, sont dessinées au sol), sinon `local-floor`, sinon `local`.
//   - Quand l'utilisateur recentre sa vue (bouton du casque), l'espace de base émet « reset » : on recalcule l'espace
//     décalé depuis la nouvelle base, Steve reste où il était dans la salle.
//   - Le groupe `player` suit l'aire de jeu dans la salle : on y accroche ce qui accompagne l'utilisateur (panneaux,
//     contour de l'aire de jeu).
//
// La pose (x, z, cap) de l'aire de jeu dans la salle est la seule donnée ; offsetFor() en tire le décalage WebXR
// (calcul pur : xrOffset.mjs, testé dans src/scripts/tests/xrOrigin.test.mjs).

import * as THREE from 'three';
import { offsetFor, poseToBringHead } from './xrOffset.mjs';

export { offsetFor, poseToBringHead };

/**
 * @param {{ session: XRSession, baseSpace: XRReferenceSpace, setSpace: (space: XRReferenceSpace) => void, scene: THREE.Scene,
 *   RigidTransform?: Function }} o
 *   setSpace : l'espace dans lequel le rendu lit la tête et les mains (renderer.xr.setReferenceSpace, ou le pont).
 */
export function createXROrigin({ session, baseSpace, setSpace, scene, RigidTransform = globalThis.XRRigidTransform }) {
  const player = new THREE.Group();
  player.name = 'aire-de-jeu';
  scene.add(player);
  let base = baseSpace;
  let pose = { x: 0, z: 0, yaw: 0 };
  const listeners = new Set();

  function apply() {
    const { position, orientation } = offsetFor(pose.x, pose.z, pose.yaw);
    setSpace(base.getOffsetReferenceSpace(new RigidTransform(position, orientation)));
    player.position.set(pose.x, 0, pose.z);
    player.rotation.set(0, pose.yaw, 0);
    player.updateMatrixWorld(true);
  }

  // Aire de jeu délimitée : son contour au sol (XRBoundedReferenceSpace.boundsGeometry), dans le repère de l'aire.
  const points = Array.from(base.boundsGeometry || []);
  let boundary = null;
  if (points.length >= 3) {
    const loop = points.map((p) => new THREE.Vector3(p.x, 0.012, p.z));
    loop.push(loop[0].clone());
    boundary = new THREE.Line(new THREE.BufferGeometry().setFromPoints(loop), new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.8, toneMapped: false }));
    boundary.name = 'limites-aire-de-jeu';
    boundary.raycast = () => {};
    player.add(boundary);
  }

  // Recentrage par l'utilisateur : la base change, on recalcule l'espace décalé (Steve reste à sa place).
  const onReset = () => { apply(); for (const fn of listeners) fn(); };
  if (base.addEventListener) base.addEventListener('reset', onReset);

  apply();
  return {
    /** Ce qui suit l'utilisateur dans la salle (panneaux, contour de l'aire de jeu). */
    player,
    /** Pose de l'aire de jeu dans la salle : { x, z, yaw }. */
    get pose() { return { ...pose }; },
    /** Place l'aire de jeu : son origine en (x, z) de la salle, tournée de `yaw`. */
    setPose(x, z, yaw) { pose = { x, z, yaw }; apply(); },
    /** Amène la tête (`head`, monde) au point (x, z) de la salle, en tournant de `turn` autour d'elle. */
    bringHead(head, x, z, turn = 0) { pose = poseToBringHead(pose, head, x, z, turn); apply(); },
    /** Contour de l'aire de jeu ({ x, z } dans son repère), vide sans `bounded-floor`. */
    get bounds() { return points.map((p) => ({ x: p.x, z: p.z })); },
    get kind() { return points.length >= 3 ? 'bounded-floor' : 'floor'; },
    /** fn() quand l'utilisateur recentre sa vue (évènement « reset » de l'espace de référence). */
    onReset(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    dispose() {
      if (base.removeEventListener) base.removeEventListener('reset', onReset);
      scene.remove(player);
      if (boundary) { boundary.geometry.dispose(); boundary.material.dispose(); }
    },
  };
}
