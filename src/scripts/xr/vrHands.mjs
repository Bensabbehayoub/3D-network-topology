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
//
// Fonctions WebXR exploitées (règle du projet : WebXR d'abord, une solution maison seulement en repli) :
//   - XRFrame.fillPoses : les 25 articulations d'une main en un seul appel (getJointPose en repli) ;
//   - XRFrame.fillJointRadii : leur rayon, et leurs positions : la main de Steve prend la TAILLE de la main de
//     l'utilisateur (paume, longueur et épaisseur de chaque doigt : handPose.mjs, measureHand, handFit) ;
//   - XRPose.linearVelocity / angularVelocity (poignée de la manette, ou de la main) : ce que Steve tient a de
//     l'inertie (labHands.mjs) ;
//   - XRPose.emulatedPosition : une manette sans suivi de position (3 degrés de liberté) est placée par un modèle de bras ;
//   - XRFrame.body (Body Tracking, « body-tracking ») : épaules et coudes réels quand le casque les suit, sinon estimés.
// Les poses sont déjà prédites par le casque pour l'instant d'affichage (predictedDisplayTime) : on ne les extrapole pas.

import * as THREE from 'three';
import { rememberCapabilities } from './features.mjs';
import { JOINTS, readHand, controllerHand, nextFist, nextPinch, measureHand, handFit, blendFit, armOf } from './handPose.mjs';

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
 * @param {{ grab?: (handedness: string) => void, onState?: (states: Object, dt: number) => void }} hooks
 *   grab : la main suivie se ferme sans rien toucher (reprendre ce que vise le rayon) ;
 *   onState : à chaque image, l'état de chaque main pour la manipulation directe (directHands.mjs)
 */
export function initVRHands(app, rig, { grab = null, onState = null } = {}) {
  const { render } = app;
  const fists = { left: false, right: false };
  const pinches = { left: false, right: false };
  let lastTime = null;
  const matrix = new THREE.Matrix4();
  const side = new THREE.Vector3();
  const fits = { left: null, right: null }; // taille de chaque main, moyennée sur les images
  let headEmulated = false; // la tête elle-même n'a qu'une position émulée (XRViewerPose.emulatedPosition)
  let headPosition = null; // position de la tête à cette image (monde)
  const anchors = new WeakMap(); // source → { first: [x, y, z] relatif à la tête, moves: boolean }
  /** La pose « émulée » de cette source a-t-elle déjà bougé par rapport à la tête ? */
  function movesFreely(source, grip) {
    if (!headPosition) return false;
    const p = grip.transform.position;
    const rel = [p.x - headPosition.x, p.y - headPosition.y, p.z - headPosition.z];
    let seen = anchors.get(source);
    if (!seen) { seen = { first: rel, moves: false }; anchors.set(source, seen); }
    if (!seen.moves && Math.hypot(rel[0] - seen.first[0], rel[1] - seen.first[1], rel[2] - seen.first[2]) > 0.03) seen.moves = true;
    return seen.moves;
  }
  const buffers = new Map(); // XRHand → { spaces, poses: Float32Array(25 × 16), radii: Float32Array(25) }
  // Ce que le casque a fourni (panneau « Technologies ») : fonctions WebXR effectivement utilisées.
  const used = { fillPoses: false, jointRadii: false, velocity: false, emulated: false, body: false };
  const note = (key) => {
    if (used[key]) return;
    used[key] = true;
    if (app.xr && app.xr.observed) {
      app.xr.observed = { ...app.xr.observed, handData: { ...used } };
      rememberCapabilities(app.xr.observed);
    }
  };

  function frameAndSpace() {
    if (typeof rig.getFrame === 'function') return [rig.getFrame(), rig.getReferenceSpace && rig.getReferenceSpace()];
    return [rig.frame, rig.space];
  }

  /** Les 25 articulations d'une main : XRFrame.fillPoses (un appel), getJointPose en repli. */
  function jointsOf(source, frame, space) {
    let buffer = buffers.get(source.hand);
    if (!buffer) {
      buffer = { spaces: JOINTS.map((name) => source.hand.get(name)), poses: new Float32Array(JOINTS.length * 16), radii: new Float32Array(JOINTS.length) };
      buffers.set(source.hand, buffer);
    }
    if (buffer.spaces.some((joint) => !joint)) return null;
    if (typeof frame.fillPoses === 'function') {
      if (!frame.fillPoses(buffer.spaces, space, buffer.poses)) return null;
      note('fillPoses');
    } else {
      for (let i = 0; i < JOINTS.length; i += 1) {
        const pose = frame.getJointPose && frame.getJointPose(buffer.spaces[i], space);
        if (!pose) return null;
        buffer.poses.set(pose.transform.matrix, i * 16);
        buffer.radii[i] = pose.radius || 0;
      }
    }
    // Rayons des articulations (taille des doigts) : XRFrame.fillJointRadii.
    let hasRadii = false;
    if (typeof frame.fillJointRadii === 'function' && frame.fillJointRadii(buffer.spaces, buffer.radii)) { hasRadii = true; note('jointRadii'); }
    else hasRadii = buffer.radii.some((r) => r > 0);
    const joints = {};
    const radii = hasRadii ? {} : null;
    JOINTS.forEach((name, i) => {
      joints[name] = [buffer.poses[i * 16 + 12], buffer.poses[i * 16 + 13], buffer.poses[i * 16 + 14]];
      if (radii) radii[name] = buffer.radii[i];
    });
    return { joints, radii, wrist: buffer.poses.subarray(0, 16) };
  }

  /** Une main suivie : sa pose, ses doigts, sa taille ; null si une articulation manque à cette image. */
  function trackedHand(source, frame, space) {
    const read = jointsOf(source, frame, space);
    if (!read) return null;
    matrix.fromArray(read.wrist);
    side.setFromMatrixColumn(matrix, 0).normalize();
    const hand = readHand(read.joints, side.toArray());
    if (!hand) return null;
    const measure = measureHand(read.joints, read.radii);
    if (measure) fits[source.handedness] = blendFit(fits[source.handedness], handFit(measure));
    const tipRadius = read.radii ? read.radii['index-finger-tip'] : 0;
    return { matrix: matrix.clone(), ...hand, fit: fits[source.handedness], ...motionOf(source, frame, space), tip: read.joints['index-finger-tip'], thumbTip: read.joints['thumb-tip'], tipRadius };
  }

  /** Vitesse de la main ou de la manette (XRPose.linearVelocity / angularVelocity), et position émulée ou non. */
  function motionOf(source, frame, space, pose = null) {
    const grip = pose || (source.gripSpace && frame.getPose(source.gripSpace, space));
    if (!grip) return {};
    const out = {};
    if (grip.linearVelocity) { out.velocity = [grip.linearVelocity.x, grip.linearVelocity.y, grip.linearVelocity.z]; note('velocity'); }
    if (grip.angularVelocity) out.angular = [grip.angularVelocity.x, grip.angularVelocity.y, grip.angularVelocity.z];
    // Position émulée (XRPose.emulatedPosition) : une manette à 3 degrés de liberté, placée par un modèle de bras.
    // Garde : une position marquée émulée qui bouge VRAIMENT par rapport à la tête (plus de 3 cm) est suivie — un
    // émulateur (IWER) marque ainsi des appareils dont il suit pourtant la position.
    if (grip.emulatedPosition && !headEmulated && !movesFreely(source, grip)) { out.emulated = true; note('emulated'); }
    return out;
  }

  /** Épaule et coude suivis (XRFrame.body, Body Tracking), ou null. */
  function bodyArm(frame, space, s) {
    const body = frame.body;
    if (!body || typeof body.get !== 'function') return null;
    const arm = armOf(s, (name) => {
      const joint = body.get(name);
      const pose = joint && frame.getPose(joint, space);
      if (!pose) return null;
      const p = pose.transform.position;
      return [p.x, p.y, p.z];
    });
    if (arm) note('body');
    return arm;
  }

  /** Une manette : la main qui la tient. */
  function controllerPose(source, frame, space, s) {
    const pose = source.gripSpace && frame.getPose(source.gripSpace, space);
    if (!pose) return null;
    const hand = controllerHand(source.gamepad);
    return { matrix: new THREE.Matrix4().fromArray(pose.transform.matrix).multiply(GRIP_TO_HAND[s]), ...hand, ...motionOf(source, frame, space, pose) };
  }

  const offFrame = render.onFrame(() => {
    const hands = render.lab && render.lab.hands;
    const session = app.xr && app.xr.session;
    if (!hands || !hands.inVR || !session) return;
    const [frame, space] = frameAndSpace();
    if (!frame || !space) return;
    const seen = { [-1]: null, [1]: null };
    const states = {};
    const viewer = frame.getViewerPose && frame.getViewerPose(space);
    headEmulated = !!(viewer && viewer.emulatedPosition);
    headPosition = viewer ? viewer.transform.position : null;
    for (const source of session.inputSources || []) {
      if (source.handedness !== 'left' && source.handedness !== 'right') continue;
      const s = source.handedness === 'left' ? -1 : 1;
      if (source.hand) {
        const hand = trackedHand(source, frame, space);
        seen[s] = hand;
        // Fermer la main : comme serrer la poignée d'une manette (reprendre, débrancher, reposer).
        const closed = hand ? nextFist(fists[source.handedness], hand.grip) : false;
        const pinching = hand ? nextPinch(pinches[source.handedness], hand.pinch) : false;
        // Manipulation directe d'abord (ce que la main touche) ; sinon le rayon (grab).
        const touched = closed && !fists[source.handedness] && onState && app.xr.direct && app.xr.direct.touching(source.handedness);
        if (closed && !fists[source.handedness] && grab && !touched) grab(source.handedness);
        fists[source.handedness] = closed;
        pinches[source.handedness] = pinching;
        if (hand) {
          const pinchAt = hand.tip.map((v, i) => (v + hand.thumbTip[i]) / 2); // entre le pouce et l'index
          states[source.handedness] = stateOf(s, 'hand', hand.matrix, closed, pinching, pinchAt, hand.tipRadius || 0.009, hand);
        }
      } else {
        seen[s] = controllerPose(source, frame, space, s);
        const pose = source.gripSpace && frame.getPose(source.gripSpace, space);
        if (pose) {
          const grip = new THREE.Matrix4().fromArray(pose.transform.matrix);
          const buttons = (source.gamepad && source.gamepad.buttons) || [];
          // Le bout de la manette (10 cm devant la poignée) tient lieu de bout du doigt ; poignée : main fermée ; gâchette : pincer.
          const tip = new THREE.Vector3(0, 0, -0.1).applyMatrix4(grip).toArray();
          states[source.handedness] = stateOf(s, 'controller', grip, !!(buttons[1] && buttons[1].pressed), !!(buttons[0] && buttons[0].pressed), tip, 0.02, seen[s]);
        }
      }
      if (seen[s]) {
        const arm = bodyArm(frame, space, s);
        if (arm) Object.assign(seen[s], arm);
      }
    }
    hands.track(-1, seen[-1]);
    hands.track(1, seen[1]);
    const now = frame.predictedDisplayTime || performance.now();
    const dt = lastTime === null ? 0 : Math.min(100, now - lastTime);
    lastTime = now;
    if (onState) onState(states, dt);
  });

  /**
   * L'état d'une main pour la manipulation directe : où est son creux (`palm`) et le point qui touche (`tip` : bout de
   * l'index, ou bout de la manette ; pour une main, le point de pincement), son orientation (`quat`), la direction des
   * doigts (`forward`), son rayon de contact (fillJointRadii), main fermée (`closed`) ou pinçante (`pinch`).
   */
  function stateOf(side, kind, wristMatrix, closed, pinch, tip, radius, data) {
    const quat = new THREE.Quaternion().setFromRotationMatrix(wristMatrix);
    return {
      side, kind, closed, pinch, radius,
      palm: new THREE.Vector3(0, -0.035, -0.06).applyMatrix4(wristMatrix),
      tip: new THREE.Vector3(...tip),
      quat,
      forward: new THREE.Vector3(0, 0, -1).applyQuaternion(quat),
      velocity: data && data.velocity ? new THREE.Vector3(...data.velocity) : null,
    };
  }

  return {
    dispose() {
      offFrame();
      const hands = render.lab && render.lab.hands;
      if (hands) { hands.track(-1, null); hands.track(1, null); }
    },
  };
}
