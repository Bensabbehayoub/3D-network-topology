// Les mains de Steve en VR : à chaque image, ce que le casque sait des mains de l'utilisateur est
// donné aux mains dessinées du laboratoire (src/scripts/render/labHands.mjs, track).
//
//   - main SUIVIE (hand-tracking) : le poignet suit l'articulation « wrist », chaque phalange prend
//     l'angle mesuré (handPose.mjs, readHand). Pincer (pouce contre index) envoie déjà un « select »
//     (le casque le fait) ; FERMER LA MAIN reprend ce qui est visé, comme la poignée d'une manette ;
//   - MANETTE : la main l'enveloppe (pose de la poignée, « gripSpace »), l'index suit la gâchette,
//     les autres doigts la poignée, le pouce les boutons (handPose.mjs, controllerHand).
//
// Les deux voies VR fournissent l'image XR et l'espace de référence : renderer.xr (voie native) ou
// le pont WebGPU (gpuBridge.mjs, rig.frame et rig.space).

import * as THREE from 'three';
import { JOINTS, readHand, controllerHand, nextFist } from './handPose.mjs';

/**
 * Main posée sur une manette, dans le repère de la poignée (WebXR : -z le long de la manette, vers
 * l'avant) : la paume contre le manche, tournée vers lui (vers -x pour la droite, +x pour la gauche),
 * le creux de la main sur l'origine de la poignée.
 */
function gripToHand(side) {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), side > 0 ? -Math.PI / 2 : Math.PI / 2);
  const palm = new THREE.Vector3(0, -0.035, -0.06).applyQuaternion(turn); // creux de la main, dans le repère de la poignée
  return new THREE.Matrix4().compose(palm.negate(), turn, new THREE.Vector3(1, 1, 1));
}
const GRIP_TO_HAND = { [-1]: gripToHand(-1), [1]: gripToHand(1) };

/**
 * @param {Object} app
 * @param {Object} rig  renderer.xr (voie native) ou le pont (gpuBridge.mjs)
 * @param {{ grab?: (handedness: string) => void }} hooks  grab : la main suivie se ferme (reprendre ce qui est visé)
 */
export function initVRHands(app, rig, { grab = null } = {}) {
  const { render } = app;
  const fists = { left: false, right: false };
  const matrix = new THREE.Matrix4();
  const side = new THREE.Vector3();

  function frameAndSpace() {
    if (typeof rig.getFrame === 'function') return [rig.getFrame(), rig.getReferenceSpace && rig.getReferenceSpace()];
    return [rig.frame, rig.space];
  }

  /** Une main suivie : sa pose, ou null si une articulation manque à cette image. */
  function trackedHand(source, frame, space) {
    const joints = {};
    let wrist = null;
    for (const name of JOINTS) {
      const joint = source.hand.get(name);
      const pose = joint && frame.getJointPose && frame.getJointPose(joint, space);
      if (!pose) return null;
      const p = pose.transform.position;
      joints[name] = [p.x, p.y, p.z];
      if (name === 'wrist') wrist = pose.transform.matrix;
    }
    matrix.fromArray(wrist);
    side.setFromMatrixColumn(matrix, 0).normalize();
    const hand = readHand(joints, side.toArray());
    return hand && { matrix: matrix.clone(), ...hand };
  }

  /** Une manette : la main qui la tient. */
  function controllerPose(source, frame, space, s) {
    const pose = source.gripSpace && frame.getPose(source.gripSpace, space);
    if (!pose) return null;
    const hand = controllerHand(source.gamepad);
    return { matrix: new THREE.Matrix4().fromArray(pose.transform.matrix).multiply(GRIP_TO_HAND[s]), ...hand };
  }

  const offFrame = render.onFrame(() => {
    const hands = render.lab && render.lab.hands;
    const session = app.xr && app.xr.session;
    if (!hands || !hands.inVR || !session) return;
    const [frame, space] = frameAndSpace();
    if (!frame || !space) return;
    const seen = { [-1]: null, [1]: null };
    for (const source of session.inputSources || []) {
      if (source.handedness !== 'left' && source.handedness !== 'right') continue;
      const s = source.handedness === 'left' ? -1 : 1;
      if (source.hand) {
        const hand = trackedHand(source, frame, space);
        seen[s] = hand;
        // Fermer la main : comme serrer la poignée d'une manette (reprendre, débrancher, reposer).
        const closed = hand ? nextFist(fists[source.handedness], hand.grip) : false;
        if (closed && !fists[source.handedness] && grab) grab(source.handedness);
        fists[source.handedness] = closed;
      } else {
        seen[s] = controllerPose(source, frame, space, s);
      }
    }
    hands.track(-1, seen[-1]);
    hands.track(1, seen[1]);
  });

  return {
    dispose() {
      offFrame();
      const hands = render.lab && render.lab.hands;
      if (hands) { hands.track(-1, null); hands.track(1, null); }
    },
  };
}
